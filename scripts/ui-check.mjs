import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {electronBinary} from './lib/electron.mjs';

async function check(theme,screen){
  const s=window.__gf.store, wait=(ms=110)=>new Promise(r=>setTimeout(r,ms));
  const $=q=>document.querySelector(q);
  const box=q=>{const b=$(q).getBoundingClientRect();return [b.width,b.height]};
  s.setTheme(theme);await wait();
  const sizes=box('.canvas-wrap'), errors=[];
  // Sample the resolved colors, including color-mix(), rather than assuming a theme.
  const ctx=document.createElement("canvas").getContext("2d",{willReadFrequently:true});
  function luminance(color){
    ctx.fillStyle=color;
    ctx.fillRect(0,0,1,1);
    const rgb=ctx.getImageData(0,0,1,1).data;
    return [0.2126,0.7152,0.0722].reduce((v,k,i)=>{
      const n=rgb[i]/255;
      return v+k*(n<=0.04045?n/12.92:((n+0.055)/1.055)**2.4);
    },0);
  }
  const colors=getComputedStyle(document.documentElement);
  const ratio=(a,b)=>{
    const x=luminance(colors.getPropertyValue("--"+a)),y=luminance(colors.getPropertyValue("--"+b));
    return Number(((Math.max(x,y)+.05)/(Math.min(x,y)+.05)).toFixed(2));
  };
  const contrast=[ratio("text","panel"),ratio("muted","panel"),ratio("accent","accent-soft"),ratio("black","red")];
  if(Math.min(...contrast)<4.5)errors.push(["contrast",contrast]);
  if($(".preview-text.small"))errors.push("extra preview row");
  s.setLayout({bottom:168}); await wait();
  if(!$(".preview-text.small")) errors.push("missing small preview");
  s.resetLayout();await wait();
  const buttons=[...document.querySelectorAll(".toolbar button")].filter(b=>b.offsetWidth);
  for(const el of buttons){
    const b=el.getBoundingClientRect();
    if(b.left<0||b.right>innerWidth||b.top<0||b.bottom>52)errors.push("toolbar button outside frame");
  }
  function inspect(...selectors){
    for(const q of selectors){
      for(const el of document.querySelectorAll(q)){
        if(el.clientWidth && el.scrollWidth>el.clientWidth+2)errors.push([q,el.scrollWidth-el.clientWidth]);
      }
    }
  }
  inspect(".toolbar",".inspector",".insp-body",".preview-head",".workspace",".side-head",".insp-tabs",".tool-options");
  const settle=()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r())));
  await settle();
  const vp=s.getState().ui.viewport;
  window.dispatchEvent(new KeyboardEvent("keydown",{metaKey:true,shiftKey:true,key:"F"}));await wait();
  await settle();
  const focus=box('.canvas-wrap');
  const centered=Math.abs(s.getState().ui.viewport.x-vp.x-(focus[0]-sizes[0])/2)<1 &&
    Math.abs(s.getState().ui.viewport.y-vp.y-(focus[1]-sizes[1])/2)<1 &&
    vp.scale===s.getState().ui.viewport.scale;
  s.toggleFocus();await wait();
  const row=$(".divider-left");
  row.dispatchEvent(new KeyboardEvent("keydown",{key:"ArrowRight",bubbles:true}));
  await wait(160);
  const persisted=JSON.parse(localStorage.getItem("gf.workspace")).left===228;
  s.resetLayout();await wait();
  const field=$(".insp-group .field-row input");
  const old=field.value;
  field.focus();field.dispatchEvent(new KeyboardEvent("keydown",{key:"ArrowUp",bubbles:true}));
  await wait();
  const adjusted=Number(field.value)===Number(old)+1;
  field.dispatchEvent(new KeyboardEvent("keydown",{key:"Escape",bubbles:true}));
  await wait();
  const reverted=field.value===old;
  for(const view of ["overview","kerning","editor"]){
    s.setView(view);await wait(140);
    inspect(".overview",".overview-head",".kerning-view",".kerning-hero",".kern-adjust",".kern-table");
  }
  if(screen==="editor"){
    const more=$(".toolbar [popovertarget]");
    more.click();await wait();
    if(!$(".studio-menu:popover-open"))errors.push("menu open");
    $(".studio-menu button[aria-pressed=true]").click();await wait();
    if($(".studio-menu:popover-open"))errors.push("menu close");
    $(".group-toggle").click(); await wait();
    if($(".group-toggle").getAttribute("aria-expanded")!=="false")errors.push("group toggle");
    $(".group-toggle").click();
    $(".toolbar button[aria-label*=字形栏]").click();await wait();
    if($(".sidebar"))errors.push("hide sidebar");
    $(".toolbar button[aria-label*=字形栏]").click();await wait();
    $(".toolbar button[aria-label*=属性栏]").click();await wait();
    if($(".inspector"))errors.push("hide inspector");
    $(".toolbar button[aria-label*=属性栏]").click();await wait();
    window.__gf.command("toggle-preview");await wait();
    if($(".previewbar"))errors.push("hide preview");
    window.__gf.command("toggle-preview");await wait();
    if(!$(".previewbar"))errors.push("show preview");
  }
  if(screen==="ai") $(".ai-text-btn").click();
  if(screen==="library")window.__gf.command("new-library");
  if(screen==="project"){
    window.__gf.command("project-library");await wait(300);
    $(".project-library-toolbar button[aria-label*=列表]").click();await wait();
    if(!$(".project-library-toolbar button[aria-label*=网格]")) errors.push("list toggle");
  }
  if(screen==="focus")s.toggleFocus();
  if(screen==="kerning"||screen==="overview")s.setView(screen);
  await wait(400);
  inspect(".modal-body",".ai-parameters",".ai-panel",".project-library-toolbar");
  return {window:[innerWidth,innerHeight],sizes,focus,centered,persisted,adjusted,reverted,contrast,errors};
}
const dest=path.resolve(process.env.UI_DEST||"artifacts/layout");
fs.mkdirSync(dest,{recursive:true});
const cases=[[1100,700,"light","editor"],[1280,800,"dark","editor"],[1440,900,"light","editor"],[1920,1080,"dark","editor"],[1100,700,"light","ai"],[1100,700,"light","kerning"],[1440,900,"light","overview"],[1440,900,"light","library"],[1440,900,"light","project"],[1440,900,"light","focus"],[1100,700,"dark","editor"],[1280,800,"light","editor"],[1440,900,"dark","editor"],[1920,1080,"light","editor"]];
for(const i of process.argv.length>2?process.argv.slice(2).map(Number):cases.keys()){
 const [w,h,theme,screen]=cases[i];
 const name=screen+"-"+theme+"-"+w;
 const env={...process.env,GF_VIEW:"editor",GF_SHOT_NAME:name,GF_USER_DATA:fs.mkdtempSync(path.join(os.tmpdir(),"tf-layout-")),GF_SHOT_DIR:dest,GF_SHOT_WIDTH:String(w),GF_SHOT_HEIGHT:String(h),GF_SHOT_JS:"("+check.toString()+")("+JSON.stringify(theme)+","+JSON.stringify(screen)+")"};
 delete env.ELECTRON_RUN_AS_NODE;
 const result=spawnSync(electronBinary(),[process.env.UI_DIST||"dist"],{env,encoding:"utf8",timeout:40000});
 const match=result.stdout.match(/eval result: (.*)/);
 if(!match)throw Error(result.stderr+result.stdout);
 const data=JSON.parse(match[1]);
 console.log(name,JSON.stringify(data));
 if(data.errors.length||!data.centered||!data.persisted||!data.adjusted||!data.reverted||data.window[0]!==w||data.window[1]!==h||data.focus[0]<=data.sizes[0])process.exitCode=1;
 assert.deepEqual(data.sizes,[w-528,h-196]);
}
