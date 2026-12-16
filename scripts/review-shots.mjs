// Supplemental comparison shots, both versions use an empty temporary profile.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {electronBinary} from "./lib/electron.mjs";
const baseline = process.argv[2];
if(!baseline) throw Error("Supply the 0.14 dist directory");
const targets = [[baseline,"Before"],["dist","After"]];
async function inspect(screen,theme){
  const s=window.__gf.store;
  s.setTheme(theme);
  if(screen==="about" || screen==="shortcuts")window.__gf.command(screen);
  if(screen==="preview")s.setLayout({bottom:184});
  if(screen==="panels")s.setLayout({sidebar:false,inspector:false});
  if(screen==="node"){
    const {project,ui}=s.getState();
    const c=project.glyphs.H.layers[ui.currentMasterId].contours[0];
    s.setSelection({nodes:[{contourId:c.id,index:0}],handles:[],anchors:[],components:[],contourIds:[c.id]});
  }
  await new Promise(r=>setTimeout(r,380));
  const box=document.querySelector(".canvas-wrap").getBoundingClientRect();
  const errors=[];
  if(screen==="about"||screen==="shortcuts"){
    if(!document.querySelector(".modal"))errors.push("missing dialog");
  }
  for(const el of document.querySelectorAll(".modal-body,.context-row,.path-rail,.tool-options,.selection-fields,.preview-head")){
    if(el.clientWidth&&el.scrollWidth>el.clientWidth+2)errors.push([el.className,el.scrollWidth-el.clientWidth]);
  }
  return {width:box.width,height:box.height,errors};
}
for(const [dist,folder] of targets){
 for(const [screen,theme,w,h] of [
   ["about","light",1440,900],["shortcuts","dark",1440,900],["node","light",1440,900],
   ["preview","dark",1440,900],["panels","dark",1280,800],
   ...([[1100,700],[1280,800],[1440,900],[1920,1080]].map(([w,h])=>["editor","light",w,h]))
 ]){
   const name=screen+"-"+theme+"-"+w;
   const dir=fs.mkdtempSync(path.join(os.tmpdir(),"tf-review-"));
   const env={...process.env,GF_USER_DATA:dir,GF_SHOT_DIR:path.resolve("artifacts/review",folder),
    GF_VIEW:"editor",GF_SHOT_WIDTH:String(w),GF_SHOT_HEIGHT:String(h),GF_SHOT_NAME:name,
    GF_SHOT_JS:"("+inspect.toString()+")("+JSON.stringify(screen)+","+JSON.stringify(theme)+")"};
   delete env.ELECTRON_RUN_AS_NODE;
   const p=spawnSync(electronBinary(),[dist],{env,encoding:"utf8",timeout:30000});
   const match=p.stdout.match(/eval result: (.*)/);
   assert.ok(match,p.stderr+p.stdout);
   const result=JSON.parse(match[1]);
   console.log(folder,name,result);
   if(folder==="After")assert.deepEqual(result.errors,[]);
 }
}
