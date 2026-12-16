import {spawnSync} from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import assert from "node:assert/strict";

async function inspect(){
  const {store:s,compile:c,command}=window.__gf;
  const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
  const worker=c.tasks.worker instanceof Worker;
  const sample=s.getState().project;
  const start=s.getState().ui.compile.hash;
  s.setFontInfo({familyName:"Saved snapshot"});
  command("save-as");
  s.setFontInfo({familyName:"New edits"});
  await sleep(600);
  const dirty=s.getState().ui.dirty;
  const measurements=[];
  for(let i=0;i<30;i++){
    s.replaceProject(sample,{path:null,isSample:true});
    s.setGlyphWidth(900+i);
    s.undo();
    s.redo();
    await sleep(110);
    if(i%5===4) measurements.push(performance.memory?.usedJSHeapSize);
  }
  // Change the target before an in-flight compile has returned.
  await sleep(200);
  const stale=[];
  const stop=s.subscribe(()=>{
    const {compile,location}=s.getState().ui;
    if(compile.status==="ok" && compile.weight!==location) stale.push(compile.weight);
  });
  s.setUI({location:500});
  const pending=c.compileNow();
  s.setUI({location:700});
  await pending;
  await sleep(1700);
  stop();
  const {compile}=s.getState().ui;
  const r=c.compileForExport("Type Foundry Sample","Bold",700,700);
  const hash=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",r.bytes)),n=>n.toString(16).padStart(2,"0")).join("");
  return {worker,dirty,measurements,stale,weight:compile.weight,hashMatches:hash===compile.hash,changed:compile.hash!==start,
    status:compile.status,faces:[...document.fonts].filter(f=>f.family.startsWith('GFPreview')).length};
}

const dir=fs.mkdtempSync(path.join(os.tmpdir(),"tf-smoke-"));
const file=path.join(dir,"saved.typefoundry");
const env={...process.env,GF_VIEW:"editor",GF_SHOT_DIR:dir,GF_USER_DATA:dir,GF_SAVE_PATH:file,GF_SHOT_JS:"("+inspect.toString()+")()"};
delete env.ELECTRON_RUN_AS_NODE;
const proc=spawnSync(path.join(process.argv[2],"Contents/MacOS/Type Foundry"),[],{env,encoding:"utf8",timeout:90000});
console.log(proc.stdout,proc.stderr);
assert.equal(proc.status,0);
const data=JSON.parse(proc.stdout.match(/eval result: (.*)/)[1]);
assert.equal(JSON.parse(fs.readFileSync(file,"utf8")).font.familyName,"Saved snapshot");
assert.ok(data.worker && data.changed && data.dirty && data.hashMatches);
assert.equal(data.faces,1);
assert.equal(data.weight,700);
assert.equal(data.status,"ok");
assert.deepEqual(data.stale,[]);
