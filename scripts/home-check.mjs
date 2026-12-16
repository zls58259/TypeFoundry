// Run after npm run build. Each profile and document belongs to this test.
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {electronBinary} from "./lib/electron.mjs";
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),"tf-home-"));
const source=fs.readFileSync("assets/sample/typefoundry-sample.typefoundry","utf8");
const dest=path.resolve("artifacts/layout");
const target=path.join(tmp,"saved.typefoundry");
const incoming=path.join(tmp,"opened.typefoundry");
const sample=JSON.parse(source);
sample.meta.name="节奏练习";
sample.meta.sampleText="A";
fs.writeFileSync(incoming,JSON.stringify(sample));
const profile=path.join(tmp,"navigation");
const pkg=process.argv[2];
function run(name,userData,fn,args=[],width=1440,height=900){
  const env={...process.env,GF_SHOT_DIR:dest,GF_SHOT_NAME:name,GF_USER_DATA:userData,GF_OPEN_PATH:incoming,
    GF_SAVE_PATH:target,GF_SHOT_FOCUS:fn===home?"1":"0",GF_SHOT_WIDTH:String(width),GF_SHOT_HEIGHT:String(height),
    GF_SHOT_JS:"("+fn.toString()+")(..."+JSON.stringify(args)+")"};
  delete env.ELECTRON_RUN_AS_NODE;
  delete env.GF_VIEW;
  const res=spawnSync(pkg?path.join(pkg,"Contents/MacOS/Type Foundry"):electronBinary(),pkg?[]:["dist"],{env,encoding:"utf8",timeout:30000});
  const text=res.stdout+" "+res.stderr;
  const match=text.match(/eval result: (.*)/);
  assert.ok(res.status===0 && match,text);
  const info=JSON.parse(match[1]);
  console.log(name,JSON.stringify(info));
  assert.deepEqual(info.errors,[]);
}
async function home(theme) {
  const $=q=>document.querySelector(q),errors=[];
  const s=window.__gf.store;
  s.setTheme(theme);
  await new Promise(r=>setTimeout(r,250));
  if(!$(".home") || $(".workbench") || !$(".poster-glyph path"))errors.push("default page");
  for(const q of [".home-browser",".home-actions",".home-tabs",".poster-bottom",".home-top"]){
    const el=$(q);
    if(el.scrollWidth>el.clientWidth+1||el.scrollHeight>el.clientHeight+1)errors.push(q);
  }
  if($(".home-list").clientHeight<58)errors.push("list too short");
  const c=document.activeElement;
  if(!c.matches(".home-top button:focus-visible") || getComputedStyle(c).outlineStyle==="none")errors.push(["focus",c.tagName,document.hasFocus(),getComputedStyle(c).outlineStyle]);
  c.blur();
  return {errors,window:[innerWidth,innerHeight],title:$(".poster h2").textContent,theme:document.documentElement.dataset.theme};
}
async function navigation(){
  const errors=[],s=window.__gf.store,$=q=>document.querySelector(q),wait=(ms=140)=>new Promise(r=>setTimeout(r,ms));
  s.setTheme("light");
  $(".home-list button").dispatchEvent(new KeyboardEvent("keydown",{key:"Enter",bubbles:true}));
  await wait();
  if(!$(".toolbar") || $(".home")) errors.push("sample Enter");
  s.setCurrentGlyph("R");
  s.setGlyphWidth(1423);
  s.setView("overview");
  const snapshot=s.getState().project;
  await wait();
  $(".go-home").click();await wait();
  if(!$(".workbench").inert || !$(".home-list").textContent.includes("未保存"))errors.push("dirty at home");
  let prompts=0;
  window.confirm=()=>{prompts++;return false};
  $(".home-actions button").click();
  window.__gf.command("open");await wait(500);
  if(prompts!==2 || snapshot!==s.getState().project || !$(".home"))errors.push(["cancel new/open",prompts]);
  $(".home-browser footer button").click();await wait();
  if(!$(".overview") || s.getState().ui.currentGlyph!=="R" || !s.getState().ui.dirty || !s.getState().history.canUndo) errors.push("resume");
  s.setView("editor");
  window.__gf.command("save-as");await wait(850);
  const [cached]=await window.typefoundry.recentList();
  if(!cached?.specimen || cached.masterCount!==2 || cached.glyphCount!==96)errors.push("summary on save");
  window.__gf.command("open");await wait(550);
  if(s.getState().project.meta.name!=="节奏练习") errors.push("open");
  const [fresh]=await window.typefoundry.recentList();
  if(!fresh?.specimen || cached?.specimen===fresh.specimen)errors.push("summary on open");
  s.setGlyphWidth(1384);await wait();
  $(".go-home").click();await wait();
  const other=$(".home-list button:nth-child(2)");
  other.click();await wait();
  if($(".poster h2").textContent!==cached.name || s.getState().project.meta.name!=="节奏练习")errors.push("single click");
  if($(".poster-glyph path").getAttribute("d")!==cached.specimen) errors.push("cached path");
  other.dispatchEvent(new MouseEvent("dblclick",{bubbles:true}));await wait(450);
  if(prompts!==3 || !s.getState().ui.dirty || !$(".home"))errors.push("cancel recent");
  window.confirm=()=>true;
  other.dispatchEvent(new MouseEvent("dblclick",{bubbles:true}));await wait(550);
  if($(".home") || s.getState().ui.projectPath!==cached.path || s.getState().ui.dirty)errors.push("confirm recent");
  s.setUI({toast:null});
  $(".go-home").click();await wait();
  return {errors,prompts,recent:(await window.typefoundry.recentList()).length};
}
async function recovery(restore) {
  const s=window.__gf.store,errors=[];
  if(document.querySelector(".home") || !document.querySelector(".recovery-summary") || !s.getState().ui.dirty)errors.push("recovery not first");
  document.querySelector(restore?".modal-foot .primary-btn":".modal-foot .ghost-btn").click();
  await new Promise(r=>setTimeout(r,500));
  const backup=await window.typefoundry.autosaveRead();
  if(!!document.querySelector(".home")===restore || !!backup!==restore || s.getState().ui.dirty!==restore || s.getState().ui.recovery)errors.push("recovery decision");
  return {errors,restore};
}
for(const [w,h] of [[1100,700],[1280,800],[1440,900],[1920,1080]]){
  for(const theme of ["light","dark"])run("home-"+theme+"-"+w,path.join(tmp,"home-"+theme),home,[theme],w,h);
}
run("recent-light-1440",profile,navigation);
for(const restore of [true,false]){
  const dir=path.join(tmp,"recovery-"+restore);
  fs.mkdirSync(dir);
  fs.writeFileSync(path.join(dir,"autosave.json"),JSON.stringify({json:source,sourcePath:null,savedAt:Date.now(),projectName:"恢复样张"}));
  run("recovery-"+restore,dir,recovery,[restore]);
}
