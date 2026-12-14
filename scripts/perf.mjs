import {spawnSync} from 'node:child_process';
import {electronBinary} from './lib/electron.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

async function run(mode) {
  const s=window.__gf.store, sleep=ms=>new Promise(r=>setTimeout(r,ms));
  const frame=()=>new Promise(r=>requestAnimationFrame(()=>r(performance.now())));
  const sample=s.getState().project;
  if(mode){
    window.confirm=()=>true;
    window.__gf.command("new-library");
    await sleep(450);
    const click=(sel,label)=>[...document.querySelectorAll(sel)].find(c=>c.textContent.includes(label)).click();
    click('.preset-card',mode===2?'中文标准字库':'中文常用字库');
    await sleep(250);
    document.querySelector(".next-step")?.click(); await sleep(100);
    if(mode===2){click('.seed-mode button','全部轮廓');await sleep(150)}
    click('.modal-foot button','创建字库');
    for(let i=0;i<200 && s.getState().project===sample;i++) await sleep(100);
    await sleep(2000);
  }
  const {project:p,ui}=s.getState(), mid=ui.currentMasterId;
  const name=p.glyphOrder.find(n=>p.glyphs[n].layers[mid]?.contours[0]?.nodes.length>2 && n!=='.notdef');
  s.setCurrentGlyph(name);
  await sleep(350);
  const frames=[];
  let last=await frame();
  s.beginTransaction('bench');
  for(let i=0;i<100;i++){
    s.updateProject(d=>{d.glyphs[name].layers[mid].contours[0].nodes[0].x+=1});
    const now=await frame(); frames.push(now-last); last=now;
  }
  const hash=s.getState().ui.compile.hash;
  s.commitTransaction();
  let preview=null;
  const start=performance.now();
  let maxGap=0;
  while(performance.now()-start<(mode===2?11500:2000)){
    const t=await frame();
    if(t-start>6800) maxGap=Math.max(maxGap,t-last);
    last=t;
    if(!preview && s.getState().ui.compile.hash!==hash) preview=t-start;
  }
  const faces=()=>[...document.fonts].filter(f=>f.family.startsWith('GFPreview')).length;
  const before=faces();
  for(let i=0;i<5;i++){
    s.undo();s.redo();
    s.replaceProject(sample,{path:null,isSample:true});
    s.replaceProject(p,{path:null,isSample:false});
    await sleep(100);
  }
  await sleep(2300);
  return {mode,count:p.glyphOrder.length,name,p95:frames.sort((a,b)=>a-b)[94],preview,maxGap,before,after:faces(),status:s.getState().ui.compile.status};
}
for(const mode of [0,1,2]){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'tfperf-'));
  const env={...process.env,GF_SHOT_JS:'('+run.toString()+')('+mode+')',GF_SHOT_DIR:dir,GF_USER_DATA:dir};
  delete env.ELECTRON_RUN_AS_NODE;
  const result=spawnSync(electronBinary(),[process.argv[2]||'dist'],{env,encoding:'utf8',timeout:90000});
  console.log(result.stdout,result.stderr);
  const file=path.join(dir,'autosave.json');
  if(fs.existsSync(file))console.log('autosave bytes',fs.statSync(file).size);
  if(result.status!==0||!result.stdout.includes('eval result')) process.exit(1);
}
