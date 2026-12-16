import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { electronBinary } from "./lib/electron.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const artifacts = path.join(root, "artifacts", "e2e");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "typefoundry-e2e-"));
fs.rmSync(artifacts, { recursive: true, force: true });
fs.mkdirSync(artifacts, { recursive: true });

const electron = electronBinary();
let index = 0;

function makeUserData() {
  const dir = path.join(tmp, `userdata-${++index}`);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function runCase(name, options = {}) {
  const userData = options.userData ?? makeUserData();
  const env = {
    ...process.env,
    GF_USER_DATA: userData,
    GF_SHOT_DIR: artifacts,
    GF_SHOT_NAME: name,
    GF_VIEW: options.view ?? "editor",
    ...(options.js ? { GF_SHOT_JS: options.js } : {}),
    ...(options.env ?? {}),
  };
  delete env.ELECTRON_RUN_AS_NODE;
  const result = spawnSync(electron, [root], {
    cwd: root,
    env,
    encoding: "utf8",
    timeout: 120000,
  });
  if (result.status !== 0) {
    console.error(result.stdout);
    console.error(result.stderr);
    throw new Error(`case ${name} exited with ${result.status}`);
  }
  const combined = `${result.stdout ?? ""}\n${result.stderr ?? ""}`;
  const match = combined.match(/\[shot\] eval result: (.*)/);
  let evalResult = null;
  if (match) {
    try {
      evalResult = JSON.parse(match[1]);
    } catch {
      evalResult = match[1];
    }
  }
  if (options.js && !match) {
    console.error(combined);
    throw new Error(`case ${name} produced no eval result`);
  }
  const shot = path.join(artifacts, `shot-${name}.png`);
  assert.ok(fs.existsSync(shot), `missing screenshot for ${name}`);
  assert.ok(fs.statSync(shot).size > 8000, `suspiciously small screenshot for ${name}`);
  console.log(`✔ ${name}`);
  return { evalResult, shot };
}

function validateFont(fontPath) {
  const python = process.env.GF_TEST_PYTHON || path.join(root, ".venv", "bin", "python");
  if (!fs.existsSync(python)) {
    console.log("• skipping fontTools validation (.venv missing)");
    return null;
  }
  const result = spawnSync(
    python,
    [path.join(root, "scripts", "validate-font.py"), fontPath],
    { encoding: "utf8" },
  );
  if (result.status !== 0) {
    console.error(result.stdout);
    console.error(result.stderr);
    throw new Error("fontTools validation failed");
  }
  const report = JSON.parse(result.stdout);
  assert.equal(report.ok, true);
  assert.ok(report.numGlyphs >= 2);
  assert.ok(report.cmapCount > 0);
  if ((report.hanCodepoints ?? 0) >= 100) {
    assert.ok(report.hanCodepoints >= 100);
  } else {
    assert.ok(report.kerningPairs > 0);
  }
  return report;
}

function cnScript(body) {
  return `(async()=>{
    const s=window.__gf.store;
    window.__gf.command("new-library");
    await new Promise(r=>setTimeout(r,450));
    const card=[...document.querySelectorAll(".preset-card")].find(c=>c.textContent.includes("中文常用字库"));
    card?.click();
    await new Promise(r=>setTimeout(r,250));
    document.querySelector(".next-step")?.click();
    await new Promise(r=>setTimeout(r,100));
    const create=[...document.querySelectorAll(".modal-foot button")].find(b=>b.textContent.includes("创建字库"));
    create?.click();
    const t0=performance.now();
    while(performance.now()-t0<25000){await new Promise(r=>setTimeout(r,120)); if(s.getState().project.glyphOrder.length>4000) break;}
    await new Promise(r=>setTimeout(r,1200));
    ${body}
  })()`;
}

console.log("• building");
execFileSync(process.execPath, [path.join(root, "scripts", "build.mjs")], {
  cwd: root,
  stdio: "ignore",
});

// 1. Boot + real compiled preview
const boot = runCase("01-editor", {
  js: `(async()=>{await new Promise(r=>setTimeout(r,500)); const s=window.__gf.store.getState(); return {booted:s.ui.booted,glyphs:s.project.glyphOrder.length,masters:s.project.masters.length,compile:s.ui.compile.status,hash:s.ui.compile.hash,glyphsCompiled:s.ui.compile.glyphs,fontLoaded:[...document.fonts].some(f=>f.family.startsWith("GFPreview")&&f.status==="loaded"),active:s.ui.currentGlyph};})()`,
});
assert.equal(boot.evalResult.booted, true);
assert.equal(boot.evalResult.glyphs, 96);
assert.equal(boot.evalResult.masters, 2);
assert.equal(boot.evalResult.compile, "ok");
assert.equal(boot.evalResult.glyphsCompiled, 96);
assert.equal(boot.evalResult.fontLoaded, true);
assert.equal(boot.evalResult.hash.length, 64);
assert.equal(boot.evalResult.active, "H");

// 2. Interpolation slider compiles a real bold instance
const interp = runCase("02-interpolation", {
  js: `(async()=>{const s=window.__gf.store; s.setLocation(700); await new Promise(r=>setTimeout(r,1300)); const st=s.getState(); return {weight:st.ui.compile.weight,style:st.ui.compile.styleName,status:st.ui.compile.status};})()`,
});
assert.equal(interp.evalResult.weight, 700);
assert.equal(interp.evalResult.style, "Bold");
assert.equal(interp.evalResult.status, "ok");

// 3. Views
runCase("03-overview", { view: "overview" });
runCase("04-kerning", { view: "kerning" });

// 4. Export a real TTF and validate it
const exportPath = path.join(tmp, "e2e-export.ttf");
const exported = runCase("05-export", {
  js: `(async()=>{
    await new Promise(r=>setTimeout(r,700));
    const hex = (buf) => [...new Uint8Array(buf)].map(b=>b.toString(16).padStart(2,"0")).join("");
    const c = window.__gf.compile;
    const st0 = window.__gf.store.getState();
    const previewHash = st0.ui.compile.hash;
    const rPreview = c.compileForExport("Type Foundry Sample","Regular",400,400);
    const recompiledHash = hex(await crypto.subtle.digest("SHA-256", rPreview.bytes.slice().buffer));
    const r = c.compileForExport("E2E Sample","Bold",700,700);
    const res = await window.typefoundry.exportFont({path:${JSON.stringify(exportPath)},bytes:r.bytes,suggestedName:"E2E-Sample-Bold"});
    return {path:res?.path ?? null, previewHash, recompiledHash, equal:previewHash===recompiledHash, bytes:r.bytes.length, warnings:r.warnings.length};
  })()`,
});
assert.equal(exported.evalResult.path, exportPath);
assert.equal(exported.evalResult.equal, true);
console.log(`  preview hash equals recompiled bytes: ${exported.evalResult.previewHash.slice(0, 12)}…`);
const report = validateFont(exportPath);
if (report) {
  assert.equal(report.family, "E2E Sample");
  assert.equal(report.style, "Bold");
  assert.equal(report.weightClass, 700);
  console.log(`  fontTools: ${report.numGlyphs} glyphs, ${report.cmapCount} cmap, ${report.kerningPairs} kern pairs`);
}

// 5. Save and open through the real IPC paths
const savePath = path.join(tmp, "e2e-project.typefoundry");
const saved = runCase("06-save", {
  env: { GF_SAVE_PATH: savePath },
  js: `(async()=>{const s=window.__gf.store; s.setFontInfo({familyName:"E2E Saved"}); await new Promise(r=>setTimeout(r,200)); window.__gf.command("save"); await new Promise(r=>setTimeout(r,1500)); const st=s.getState(); return {path:st.ui.projectPath,dirty:st.ui.dirty};})()`,
});
assert.equal(saved.evalResult.path, savePath);
assert.equal(saved.evalResult.dirty, false);
assert.ok(fs.existsSync(savePath));
const opened = runCase("06b-open", {
  env: { GF_OPEN_PATH: savePath },
  js: `(async()=>{window.__gf.command("open"); await new Promise(r=>setTimeout(r,900)); const st=window.__gf.store.getState(); return {path:st.ui.projectPath,family:st.project.font.familyName,glyphs:st.project.glyphOrder.length};})()`,
});
assert.equal(opened.evalResult.path, savePath);
assert.equal(opened.evalResult.family, "E2E Saved");
assert.equal(opened.evalResult.glyphs, 96);

// 5b. Legacy .glyphforge schema opens and normalizes to the new schema
const legacyPath = path.join(tmp, "legacy-project.glyphforge");
const legacyData = JSON.parse(fs.readFileSync(savePath, "utf8"));
legacyData.schema = "glyphforge/project";
fs.writeFileSync(legacyPath, JSON.stringify(legacyData, null, 2));
const legacyOpened = runCase("06c-legacy-open", {
  env: { GF_OPEN_PATH: legacyPath },
  js: `(async()=>{window.__gf.command("open"); await new Promise(r=>setTimeout(r,900)); const st=window.__gf.store.getState(); return {path:st.ui.projectPath,schema:st.project.schema,family:st.project.font.familyName,glyphs:st.project.glyphOrder.length};})()`,
});
assert.equal(legacyOpened.evalResult.path, legacyPath);
assert.equal(legacyOpened.evalResult.schema, "typefoundry/project");
assert.equal(legacyOpened.evalResult.family, "E2E Saved");
assert.equal(legacyOpened.evalResult.glyphs, 96);

// 5c. Font Club legacy .fontclub schema also opens and normalizes
const fontClubLegacyPath = path.join(tmp, "fontclub-legacy.fontclub");
const fontClubData = JSON.parse(fs.readFileSync(savePath, "utf8"));
fontClubData.schema = "fontclub/project";
fs.writeFileSync(fontClubLegacyPath, JSON.stringify(fontClubData, null, 2));
const fontClubOpened = runCase("06d-fontclub-legacy-open", {
  env: { GF_OPEN_PATH: fontClubLegacyPath },
  js: `(async()=>{window.__gf.command("open"); await new Promise(r=>setTimeout(r,900)); const st=window.__gf.store.getState(); return {schema:st.project.schema,family:st.project.font.familyName,glyphs:st.project.glyphOrder.length};})()`,
});
assert.equal(fontClubOpened.evalResult.schema, "typefoundry/project");
assert.equal(fontClubOpened.evalResult.family, "E2E Saved");
assert.equal(fontClubOpened.evalResult.glyphs, 96);

// 6. Import dialog and imported project
const importFile = path.join(root, "assets", "sample", "source", "Roboto-Bold.ttf");
const imported = runCase("07-import", {
  env: { GF_IMPORT_PATH: importFile },
  js: `(async()=>{window.__gf.command("import-font"); await new Promise(r=>setTimeout(r,1000)); const btn=[...document.querySelectorAll(".modal-foot button")].find(b=>b.textContent.includes("导入为新项目")); btn?.click(); await new Promise(r=>setTimeout(r,1700)); const st=window.__gf.store.getState(); return {family:st.project.font.familyName,masters:st.project.masters.length,glyphs:st.project.glyphOrder.length,compile:st.ui.compile.status};})()`,
});
assert.equal(imported.evalResult.family, "Roboto");
assert.equal(imported.evalResult.masters, 1);
assert.equal(imported.evalResult.glyphs, 96);
assert.equal(imported.evalResult.compile, "ok");

// 7. Dialogs and theme
runCase("08-export-dialog", {
  js: `(async()=>{window.__gf.openExport(); await new Promise(r=>setTimeout(r,700)); return {dialog:!!document.querySelector(".modal")};})()`,
});
runCase("09-theme-light", {
  js: `(async()=>{window.__gf.store.setTheme("light"); await new Promise(r=>setTimeout(r,600)); return document.documentElement.dataset.theme;})()`,
});
runCase("10-palette", {
  js: `(async()=>{window.__gf.store.openCommandPalette(true); await new Promise(r=>setTimeout(r,450)); return !!document.querySelector(".palette");})()`,
});

// 8. Canvas interaction: drag a node, undo restores it
const drag = runCase("11-drag-undo", {
  js: `(async()=>{const s=window.__gf.store; const st=s.getState(); const g=st.project.glyphs["H"]; const n=g.layers[st.ui.currentMasterId].contours[0].nodes[0]; const canvas=document.querySelector(".glyph-canvas"); const r=canvas.getBoundingClientRect(); const vp=st.ui.viewport; const sx=r.left+vp.x+n.x*vp.scale, sy=r.top+vp.y-n.y*vp.scale; const opts={bubbles:true,clientX:sx,clientY:sy,pointerId:9,button:0,buttons:1,pointerType:"mouse",isPrimary:true}; canvas.dispatchEvent(new PointerEvent("pointerdown",opts)); canvas.dispatchEvent(new PointerEvent("pointermove",{...opts,clientX:sx+40,clientY:sy-30})); canvas.dispatchEvent(new PointerEvent("pointerup",{...opts,clientX:sx+40,clientY:sy-30,buttons:0})); await new Promise(r=>setTimeout(r,300)); const moved=s.getState().project.glyphs["H"].layers[st.ui.currentMasterId].contours[0].nodes[0]; window.__gf.command("undo"); await new Promise(r=>setTimeout(r,250)); const undone=s.getState().project.glyphs["H"].layers[st.ui.currentMasterId].contours[0].nodes[0]; return {beforeX:n.x, movedX:moved.x, undoneX:undone.x};})()`,
});
assert.ok(Math.abs(drag.evalResult.movedX - drag.evalResult.beforeX) > 10);
assert.ok(Math.abs(drag.evalResult.undoneX - drag.evalResult.beforeX) < 0.001);

// 9. Autosave recovery banner (persistent userData within this pair of cases)
const recoveryUserData = makeUserData();
runCase("12-autosave-write", {
  userData: recoveryUserData,
  js: `(async()=>{const s=window.__gf.store; s.setFontInfo({familyName:"Recovery E2E"}); await new Promise(r=>setTimeout(r,200)); const p=s.getState().project; await window.typefoundry.autosaveWrite({json:JSON.stringify(p),sourcePath:null,savedAt:Date.now(),projectName:"Recovery E2E"}); return true;})()`,
});
const recovered = runCase("13-recovery", { userData: recoveryUserData });
assert.ok(fs.existsSync(path.join(artifacts, "shot-13-recovery.png")));

// 10. New library dialog (Chinese preset selected)
runCase("14-library-dialog", {
  js: `(async()=>{window.__gf.store.setTheme("dark"); window.__gf.command("new-library"); await new Promise(r=>setTimeout(r,500)); const card=[...document.querySelectorAll(".preset-card")].find(c=>c.textContent.includes("中文常用字库")); card?.click(); await new Promise(r=>setTimeout(r,300)); return {dialog:!!document.querySelector(".library-dialog"), cards:document.querySelectorAll(".preset-card").length, count:document.querySelector(".modal-foot .primary-btn")?.textContent};})()`,
});

// 11. Create a Chinese standard library through the UI
const cnCreated = runCase("15-library-cn", {
  js: cnScript(`const st=s.getState(); let han=0, drawn=0; const mid=st.ui.currentMasterId; for(const g of Object.values(st.project.glyphs)){if(g.category==="Han") han++; const layer=g.layers[mid]; if(layer && (layer.contours.length>0||layer.components.length>0)) drawn++;} return {glyphs:st.project.glyphOrder.length, han, drawn, active:st.ui.currentGlyph, family:st.project.font.familyName, library:st.project.meta.library?.presetLabel, seed:st.project.meta.library?.seed, compile:st.ui.compile.status};`),
});
assert.equal(cnCreated.evalResult.glyphs, 4533);
assert.equal(cnCreated.evalResult.han, 3755);
assert.ok(cnCreated.evalResult.drawn >= 20);
assert.equal(cnCreated.evalResult.active, "uni6C38");
assert.equal(cnCreated.evalResult.library, "中文常用字库（一级字）");
assert.equal(cnCreated.evalResult.seed, "noto-sample");
assert.equal(cnCreated.evalResult.compile, "ok");

// 12. Virtualized Chinese overview
const cnOverview = runCase("16-library-overview", {
  js: cnScript(`s.setView('overview'); await new Promise(r=>setTimeout(r,800)); const st=s.getState(); return {glyphs:st.project.glyphOrder.length, view:st.ui.view, cards:document.querySelectorAll('.glyph-card').length};`),
});
assert.equal(cnOverview.evalResult.glyphs, 4533);
assert.equal(cnOverview.evalResult.view, "overview");
assert.ok(cnOverview.evalResult.cards < 200, `overview rendered too many cards: ${cnOverview.evalResult.cards}`);

// 13. Chinese TTF export + fontTools/CoreText validation
const cnFont = path.join(tmp, "cn-library.ttf");
const cnExport = runCase("17-library-export", {
  js: cnScript(`const st=s.getState(); const c=window.__gf.compile; const r=c.compileForExport("E2E CN Library","Regular",400,400); const res=await window.typefoundry.exportFont({path:${JSON.stringify(cnFont)},bytes:r.bytes,suggestedName:"E2E-CN"}); return {path:res?.path??null, glyphs:st.project.glyphOrder.length, cmap:r.stats.cmapCount, bytes:r.bytes.length, warnings:r.warnings.length};`),
});
assert.equal(cnExport.evalResult.path, cnFont);
const cnReport = validateFont(cnFont);
if (cnReport) {
  assert.ok(cnReport.hanCodepoints >= 3700, `CJK cmap too small: ${cnReport.hanCodepoints}`);
  assert.equal(cnReport.numGlyphs, 4533);
  console.log(`  fontTools CJK: ${cnReport.numGlyphs} glyphs, ${cnReport.hanCodepoints} Han codepoints`);
}
const ct = spawnSync("bash", [path.join(root, "tools", "run-ct-validate.sh"), cnFont], {
  encoding: "utf8",
  timeout: 120000,
});
if (ct.status === 0) {
  assert.match(ct.stdout, /family=E2E CN Library/);
  console.log("  CoreText: Chinese library loads");
}

// 14. Save and reopen a Chinese library project
const cnProject = path.join(tmp, "cn-library.typefoundry");
const cnSave = runCase("18-library-save", {
  js: cnScript(`const st=s.getState(); const res=await window.typefoundry.saveProject({path:${JSON.stringify(cnProject)},json:JSON.stringify(st.project),suggestedName:"E2E-CN"}); return {path:res?.path??null, glyphs:st.project.glyphOrder.length};`),
});
assert.equal(cnSave.evalResult.path, cnProject);
const cnOpen = runCase("18b-library-open", {
  env: { GF_OPEN_PATH: cnProject },
  js: `(async()=>{window.__gf.command("open"); await new Promise(r=>setTimeout(r,1400)); const st=window.__gf.store.getState(); let han=0, drawn=0; const mid=st.ui.currentMasterId; for(const g of Object.values(st.project.glyphs)){if(g.category==="Han") han++; const layer=g.layers[mid]; if(layer && (layer.contours.length>0||layer.components.length>0)) drawn++;} return {path:st.ui.projectPath, glyphs:st.project.glyphOrder.length, han, drawn, seed:st.project.meta.library?.seed, active:st.ui.currentGlyph, compile:st.ui.compile.status};})()`,
});
assert.equal(cnOpen.evalResult.path, cnProject);
assert.equal(cnOpen.evalResult.glyphs, 4533);
assert.equal(cnOpen.evalResult.han, 3755);
assert.ok(cnOpen.evalResult.drawn >= 20);
assert.equal(cnOpen.evalResult.seed, "noto-sample");

// 15. Pen continuation, deletion and anchor drag
const pen = runCase("19-pen-anchor", {
  js: `(async()=>{
    const s=window.__gf.store; const st0=s.getState(); const mid=st0.ui.currentMasterId;
    const canvas=document.querySelector(".glyph-canvas"); const r=canvas.getBoundingClientRect();
    const fire=(type,x,y,id)=>canvas.dispatchEvent(new PointerEvent(type,{bubbles:true,clientX:r.left+x,clientY:r.top+y,pointerId:id,button:0,buttons:type==="pointerup"?0:1,pointerType:"pen",isPrimary:true}));
    s.setTool("pen");
    fire("pointerdown",560,560,51); fire("pointerup",560,560,51);
    fire("pointerdown",690,590,52); fire("pointerup",690,590,52);
    await new Promise(r=>setTimeout(r,120)); window.__gf.canvasApi.finishPen(); await new Promise(r=>setTimeout(r,150));
    const st1=s.getState(); const layer1=st1.project.glyphs["H"].layers[mid]; const contour1=layer1.contours[layer1.contours.length-1];
    const end=contour1.nodes[contour1.nodes.length-1]; const vp=st1.ui.viewport;
    s.setTool("pen"); fire("pointerdown",vp.x+end.x*vp.scale,vp.y-end.y*vp.scale,53); fire("pointerup",vp.x+end.x*vp.scale,vp.y-end.y*vp.scale,53);
    await new Promise(r=>setTimeout(r,120)); fire("pointerdown",760,620,54); fire("pointerup",760,620,54);
    await new Promise(r=>setTimeout(r,150)); const resumedNodes=s.getState().project.glyphs["H"].layers[mid].contours[layer1.contours.length-1]?.nodes.length??0;
    const deleted=window.__gf.canvasApi.deleteLastPenNode(); await new Promise(r=>setTimeout(r,120));
    s.setTool("mark"); fire("pointerdown",500,600,55); fire("pointermove",520,585,55); fire("pointerup",520,585,55);
    await new Promise(r=>setTimeout(r,250)); const st2=s.getState(); const anchors=st2.project.glyphs["H"].layers[mid].anchors;
    return {contoursBefore:3, resumedNodes, deleted, anchors:anchors.length, anchorName:anchors[anchors.length-1]?.name, compile:st2.ui.compile.status};
  })()`,
});
assert.equal(pen.evalResult.resumedNodes, 3);
assert.equal(pen.evalResult.deleted, true);
assert.equal(pen.evalResult.anchors, 1);
assert.equal(pen.evalResult.compile, "ok");

// 15b. Vector anchor tool: path selection, double-click insertion, node type and segment bending
const vectorAnchor = runCase("20b-vector-anchor", {
  js: `(async()=>{
    const s=window.__gf.store; s.setTheme("dark"); s.setTool("anchor");
    const canvas=document.querySelector(".glyph-canvas"); const r=canvas.getBoundingClientRect();
    const fire=(type,x,y,id)=>canvas.dispatchEvent(new PointerEvent(type,{bubbles:true,clientX:r.left+x,clientY:r.top+y,pointerId:id,button:0,buttons:type==="pointerup"?0:1,pointerType:"mouse",isPrimary:true}));
    const dbl=(x,y)=>canvas.dispatchEvent(new MouseEvent("dblclick",{bubbles:true,clientX:r.left+x,clientY:r.top+y}));
    const st=s.getState(); const vp=st.ui.viewport; const sx=x=>vp.x+x*vp.scale, sy=y=>vp.y-y*vp.scale;
    const mid=st.ui.currentMasterId; const contours=()=>s.getState().project.glyphs.H.layers[mid].contours;
    const count=()=>contours().reduce((n,c)=>n+c.nodes.length,0);
    const midOf=(c)=>{const a=c.nodes[0],b=c.nodes[1];return {x:(a.x+b.x)/2,y:(a.y+b.y)/2};};
    const before=count(); const beforeContours=contours().length;
    let p=midOf(contours()[1]);
    fire("pointerdown",sx(p.x),sy(p.y),81); fire("pointerup",sx(p.x),sy(p.y),81);
    await new Promise(r=>setTimeout(r,180));
    const selectResult={nodes:s.getState().ui.selection.nodes.length,contours:s.getState().ui.selection.contourIds.length,count:count()};
    fire("pointerdown",sx(p.x),sy(p.y),82); fire("pointerup",sx(p.x),sy(p.y),82);
    fire("pointerdown",sx(p.x),sy(p.y),82); fire("pointerup",sx(p.x),sy(p.y),82); dbl(sx(p.x),sy(p.y));
    await new Promise(r=>setTimeout(r,220));
    const afterAdd=count();
    const ref=s.getState().ui.selection.nodes[0];
    const node=contours().find(c=>c.id===ref?.contourId)?.nodes[ref.index];
    const typeBefore=node?.type??null;
    const nx=node?.x??0, ny=node?.y??0;
    fire("pointerdown",sx(nx),sy(ny),83); fire("pointerup",sx(nx),sy(ny),83);
    fire("pointerdown",sx(nx),sy(ny),83); fire("pointerup",sx(nx),sy(ny),83); dbl(sx(nx),sy(ny));
    await new Promise(r=>setTimeout(r,180));
    const ref2=s.getState().ui.selection.nodes[0];
    const typeAfter=contours().find(c=>c.id===ref2?.contourId)?.nodes[ref2.index]?.type??null;
    const target=contours()[2]; const bendPoint=midOf(target); const startOut=target.nodes[0].outY;
    fire("pointerdown",sx(bendPoint.x),sy(bendPoint.y),84); fire("pointermove",sx(bendPoint.x),sy(bendPoint.y+28),84); fire("pointerup",sx(bendPoint.x),sy(bendPoint.y+28),84);
    await new Promise(r=>setTimeout(r,180));
    const outY=contours()[2].nodes[0].outY;
    return {before,beforeContours,selectResult,afterAdd,typeBefore,typeAfter,outY:Math.round(outY),startOut,contoursAfter:contours().length,compile:s.getState().ui.compile.status,tool:s.getState().ui.tool};
  })()`,
});
assert.equal(vectorAnchor.evalResult.selectResult.count, vectorAnchor.evalResult.before);
assert.equal(vectorAnchor.evalResult.selectResult.nodes, 0);
assert.equal(vectorAnchor.evalResult.selectResult.contours, 1);
assert.equal(vectorAnchor.evalResult.afterAdd, vectorAnchor.evalResult.before + 1);
assert.equal(vectorAnchor.evalResult.typeBefore, "corner");
assert.equal(vectorAnchor.evalResult.typeAfter, "smooth");
assert.ok(vectorAnchor.evalResult.outY !== vectorAnchor.evalResult.startOut, "segment drag did not bend the path");
assert.equal(vectorAnchor.evalResult.compile, "ok");
assert.equal(vectorAnchor.evalResult.tool, "anchor");

// 15c. Path selection/move/delete, V double-click entry and Inspector path actions
const pathCase = runCase("20c-path-editing", {
  js: `(async()=>{
    const s=window.__gf.store; s.setTheme("dark"); s.setTool("select");
    const canvas=document.querySelector(".glyph-canvas"); const r=canvas.getBoundingClientRect();
    const fire=(type,x,y,id)=>canvas.dispatchEvent(new PointerEvent(type,{bubbles:true,clientX:r.left+x,clientY:r.top+y,pointerId:id,button:0,buttons:type==="pointerup"?0:1,pointerType:"mouse",isPrimary:true}));
    const dbl=(x,y)=>canvas.dispatchEvent(new MouseEvent("dblclick",{bubbles:true,clientX:r.left+x,clientY:r.top+y}));
    const st=s.getState(); const vp=st.ui.viewport; const sx=x=>vp.x+x*vp.scale, sy=y=>vp.y-y*vp.scale;
    const mid=st.ui.currentMasterId; const contours=()=>s.getState().project.glyphs.H.layers[mid].contours;
    const midOf=(c)=>{const a=c.nodes[0],b=c.nodes[1];return {x:(a.x+b.x)/2,y:(a.y+b.y)/2};};
    const before=contours().length;
    let p=midOf(contours()[1]);
    fire("pointerdown",sx(p.x),sy(p.y),91); fire("pointerup",sx(p.x),sy(p.y),91);
    await new Promise(r=>setTimeout(r,160));
    const selected={nodes:s.getState().ui.selection.nodes.length,contours:s.getState().ui.selection.contourIds.length};
    const y0=contours()[1].nodes[0].y; const y1=contours()[1].nodes[1].y;
    fire("pointerdown",sx(p.x),sy(p.y),92); fire("pointermove",sx(p.x+30),sy(p.y+20),92); fire("pointerup",sx(p.x+30),sy(p.y+20),92);
    await new Promise(r=>setTimeout(r,200));
    const moved={dy0:Math.round(contours()[1].nodes[0].y-y0),dy1:Math.round(contours()[1].nodes[1].y-y1)};
    const c=contours()[1]; p=midOf(c);
    fire("pointerdown",sx(p.x),sy(p.y),93); fire("pointerup",sx(p.x),sy(p.y),93);
    fire("pointerdown",sx(p.x),sy(p.y),93); fire("pointerup",sx(p.x),sy(p.y),93); dbl(sx(p.x),sy(p.y));
    await new Promise(r=>setTimeout(r,180));
    const toolAfterDouble=s.getState().ui.tool;
    s.setInspectorTab("glyph"); await new Promise(r=>setTimeout(r,120));
    const pathButtons=[...document.querySelectorAll(".path-rail .rail-btn")].map(b=>b.getAttribute("aria-label") ?? "");
    window.dispatchEvent(new KeyboardEvent("keydown",{key:"Delete",bubbles:true}));
    await new Promise(r=>setTimeout(r,200));
    const afterDelete=contours().length;
    s.undo(); await new Promise(r=>setTimeout(r,200));
    const afterUndo=contours().length;
    return {before,selected,moved,toolAfterDouble,pathButtons,afterDelete,afterUndo,compile:s.getState().ui.compile.status};
  })()`,
});
assert.equal(pathCase.evalResult.before, 3);
assert.equal(pathCase.evalResult.selected.nodes, 0);
assert.equal(pathCase.evalResult.selected.contours, 1);
assert.equal(pathCase.evalResult.moved.dy0, pathCase.evalResult.moved.dy1);
assert.ok(pathCase.evalResult.moved.dy0 > 0);
assert.equal(pathCase.evalResult.toolAfterDouble, "anchor");
assert.ok(pathCase.evalResult.pathButtons.includes("反转方向"));
assert.ok(pathCase.evalResult.pathButtons.includes("开闭路径"));
assert.ok(pathCase.evalResult.pathButtons.includes("断开路径"));
assert.ok(pathCase.evalResult.pathButtons.includes("删除选中"));
assert.equal(pathCase.evalResult.afterDelete, 2);
assert.equal(pathCase.evalResult.afterUndo, 3);
assert.equal(pathCase.evalResult.compile, "ok");

// 15d. Canvas font boxes and standard reference font
const canvasAids = runCase("22-canvas-aids", {
  js: cnScript(`const glyph=Object.values(s.getState().project.glyphs).find(g=>g.unicodes.includes(0x4e00)); s.setCurrentGlyph(glyph.name); s.setUI({toast:null}); await new Promise(r=>setTimeout(r,2200)); const st=s.getState(); const chips=[...document.querySelectorAll(".chips .chip")].map(c=>c.textContent.trim()); s.setShowFontBox(false); await new Promise(r=>setTimeout(r,100)); const boxOff=s.getState().ui.showFontBox; s.setShowFontBox(true); s.setReferenceOpacity(0.2); await new Promise(r=>setTimeout(r,100)); return {active:st.ui.currentGlyph,status:st.ui.referenceStatus,box:st.ui.showFontBox,ref:st.ui.showReference,boxOff,opacity:s.getState().ui.referenceOpacity,edited:chips.find(t=>t.startsWith("已编辑")),unedited:chips.find(t=>t.startsWith("未编辑")),statusText:document.querySelector(".insp-group .hint")?.textContent?.trim()};`),
});
assert.equal(canvasAids.evalResult.active, "uni4E00");
assert.equal(canvasAids.evalResult.status, "ready");
assert.equal(canvasAids.evalResult.box, true);
assert.equal(canvasAids.evalResult.ref, true);
assert.equal(canvasAids.evalResult.boxOff, false);
assert.equal(canvasAids.evalResult.opacity, 0.2);
assert.equal(canvasAids.evalResult.edited, "已编辑 0");
assert.equal(canvasAids.evalResult.unedited, "未编辑 4532");

// 15e. Edited/unedited library categories and undo
const editedFilter = runCase("23-edited-filter", {
  js: cnScript(`const glyph=Object.values(s.getState().project.glyphs).find(g=>g.unicodes.includes(0x4e00)); s.setCurrentGlyph(glyph.name); s.setUI({toast:null}); await new Promise(r=>setTimeout(r,300)); const read=()=>[...document.querySelectorAll(".chips .chip")].map(c=>c.textContent.trim()).filter(t=>t.startsWith("已编辑")||t.startsWith("未编辑")); const before=read(); s.setGlyphWidth(900); await new Promise(r=>setTimeout(r,500)); const after=read(); const chip=[...document.querySelectorAll(".chips .chip")].find(c=>c.textContent.trim().startsWith("已编辑")); chip?.click(); await new Promise(r=>setTimeout(r,250)); const rows=document.querySelectorAll(".glyph-row").length; s.undo(); await new Promise(r=>setTimeout(r,350)); const afterUndo=read(); return {before,after,rows,afterUndo,edited:s.getState().project.glyphs[glyph.name].edited,compile:s.getState().ui.compile.status};`),
});
assert.deepEqual(editedFilter.evalResult.before, ["已编辑 0", "未编辑 4532"]);
assert.deepEqual(editedFilter.evalResult.after, ["已编辑 1", "未编辑 4531"]);
assert.equal(editedFilter.evalResult.rows, 1);
assert.deepEqual(editedFilter.evalResult.afterUndo, ["已编辑 0", "未编辑 4532"]);
assert.equal(editedFilter.evalResult.edited, false);
assert.equal(editedFilter.evalResult.compile, "ok");

// 15f. AI batch style design with a mocked provider
const aiBatch = runCase("24-ai-batch", {
  env: { GF_AI_MOCK: "1" },
  js: `(async()=>{
    const s=window.__gf.store;
    await new Promise(r=>setTimeout(r,300));
    await window.typefoundry.aiConfigSave({baseUrl:"https://api.deepseek.com",model:"deepseek-chat",apiKey:"mock-key"});
    s.addGlyph("ai_test",0x4E00);
    await new Promise(r=>setTimeout(r,200));
    document.querySelector(".ai-text-btn")?.click();
    await new Promise(r=>setTimeout(r,500));
    const dialogOpenBefore=s.getState().ui.aiDialogOpen;
    const generate=[...document.querySelectorAll("button")].find(b=>b.textContent.includes("生成 AI 风格方案"));
    generate?.click();
    await new Promise(r=>setTimeout(r,1600));
    const previewItems=document.querySelectorAll(".ai-preview-item").length;
    const apply=[...document.querySelectorAll("button")].find(b=>b.textContent.includes("应用到"));
    const applyLabel=apply?.textContent?.trim();
    apply?.click();
    await new Promise(r=>setTimeout(r,1000));
    const st=s.getState();
    const master=st.ui.currentMasterId;
    const layer=st.project.glyphs.ai_test.layers[master];
    const after={
      dialogOpen:st.ui.aiDialogOpen,
      contours:layer.contours.length,
      edited:st.project.glyphs.ai_test.edited,
      width:layer.width,
      previewMode:st.ui.previewMode,
      lastAi:st.ui.lastAiChars.length,
      previewInput:document.querySelector(".preview-input")?.value,
      compile:st.ui.compile.status,
      license:st.project.font.license,
    };
    s.undo();
    await new Promise(r=>setTimeout(r,350));
    return {dialogOpenBefore,previewItems,applyLabel,after,undoneContours:s.getState().project.glyphs.ai_test.layers[master].contours.length};
  })()`,
});
assert.equal(aiBatch.evalResult.dialogOpenBefore, true);
assert.equal(aiBatch.evalResult.previewItems, 1);
assert.equal(aiBatch.evalResult.applyLabel, "应用到 1 个字形");
assert.equal(aiBatch.evalResult.after.dialogOpen, false);
assert.equal(aiBatch.evalResult.after.contours, 1);
assert.equal(aiBatch.evalResult.after.edited, true);
assert.equal(aiBatch.evalResult.after.previewMode, "auto");
assert.equal(aiBatch.evalResult.after.lastAi, 1);
assert.ok(aiBatch.evalResult.after.previewInput.includes("一"));
assert.equal(aiBatch.evalResult.after.compile, "ok");
assert.ok(aiBatch.evalResult.after.license.includes("Noto Sans SC"));
assert.equal(aiBatch.evalResult.undoneContours, 0);

// 15g. Toolbar hover tooltips
const tooltips = runCase("25-tool-tooltips", {
  js: `(async()=>{
    const buttons=[...document.querySelectorAll(".tool-rail .rail-group:first-of-type .rail-btn")];
    const fire=(el,type,related=null)=>el.dispatchEvent(new PointerEvent(type,{bubbles:true,pointerType:"mouse",relatedTarget:related}));
    fire(buttons[0],"pointerover");
    await new Promise(r=>setTimeout(r,350));
    const first=document.querySelector(".app-tooltip")?.textContent?.trim() ?? "";
    fire(buttons[0],"pointerout",buttons[1]);
    fire(buttons[1],"pointerover");
    await new Promise(r=>setTimeout(r,300));
    const second=document.querySelector(".app-tooltip")?.textContent?.trim() ?? "";
    fire(buttons[1],"pointerout");
    await new Promise(r=>setTimeout(r,220));
    const hidden=!document.querySelector(".app-tooltip");
    fire(buttons[2],"pointerover");
    await new Promise(r=>setTimeout(r,300));
    const anchorText=document.querySelector(".app-tooltip")?.textContent?.trim() ?? "";
    window.dispatchEvent(new KeyboardEvent("keydown",{key:"Escape",bubbles:true}));
    await new Promise(r=>setTimeout(r,100));
    const escHidden=!document.querySelector(".app-tooltip");
    fire(buttons[3],"pointerover");
    await new Promise(r=>setTimeout(r,300));
    return {first,second,hidden,anchorText,escHidden,count:buttons.length};
  })()`,
});
assert.equal(tooltips.evalResult.count, 5);
assert.ok(tooltips.evalResult.first.includes("选择") && tooltips.evalResult.first.includes("V"));
assert.ok(tooltips.evalResult.first.includes("移动"));
assert.ok(tooltips.evalResult.second.includes("锚点") && tooltips.evalResult.second.includes("A"));
assert.equal(tooltips.evalResult.hidden, true);
assert.ok(tooltips.evalResult.anchorText.includes("钢笔") && tooltips.evalResult.anchorText.includes("P"));
assert.equal(tooltips.evalResult.escHidden, true);

// 15h. AI learns from designed examples and fills remaining glyphs
const aiLearn = runCase("26-ai-learn", {
  env: { GF_AI_MOCK: "1" },
  js: `(async()=>{
    const s=window.__gf.store;
    await new Promise(r=>setTimeout(r,300));
    await window.typefoundry.aiConfigSave({baseUrl:"https://api.deepseek.com",model:"deepseek-chat",apiKey:"mock-key"});
    s.addGlyph("ai_learn",0x4E01);
    s.setCurrentGlyph("H");
    await new Promise(r=>setTimeout(r,250));
    const sampleBefore=JSON.stringify(s.getState().project.glyphs.H.layers[s.getState().ui.currentMasterId].contours);
    document.querySelector(".ai-text-btn")?.click();
    await new Promise(r=>setTimeout(r,500));
    const tab=[...document.querySelectorAll(".ai-mode-tabs button")].find(b=>b.textContent.includes("学习"));
    tab?.click();
    await new Promise(r=>setTimeout(r,1400));
    const examples=document.querySelectorAll(".ai-example.selected").length;
    const metrics=document.querySelector(".ai-metrics")?.textContent?.replace(/\s+/g," ").trim() ?? "";
    document.querySelector(".ai-image-option .toggle")?.click();
    await new Promise(r=>setTimeout(r,150));
    const generate=[...document.querySelectorAll("button")].find(b=>b.textContent.includes("识别风格并生成方案"));
    generate?.click();
    await new Promise(r=>setTimeout(r,1600));
    const planHead=document.querySelector(".ai-plan-head .ai-foot-note")?.textContent?.replace(/\s+/g," ").trim() ?? "";
    const previewItems=document.querySelectorAll(".ai-preview-item").length;
    const apply=[...document.querySelectorAll("button")].find(b=>b.textContent.includes("应用到"));
    const applyLabel=apply?.textContent?.trim();
    apply?.click();
    await new Promise(r=>setTimeout(r,1000));
    const st=s.getState();
    const master=st.ui.currentMasterId;
    const layer=st.project.glyphs.ai_learn.layers[master];
    const after={
      dialogOpen:st.ui.aiDialogOpen,
      contours:layer.contours.length,
      edited:st.project.glyphs.ai_learn.edited,
      previewMode:st.ui.previewMode,
      lastAi:st.ui.lastAiChars.length,
      previewInput:document.querySelector(".preview-input")?.value,
      compile:st.ui.compile.status,
      learnedFrom:st.project.meta.ai?.learnedFrom ?? [],
      metrics:st.project.meta.ai?.metrics ?? null,
      sampleUnchanged:JSON.stringify(st.project.glyphs.H.layers[master].contours)===sampleBefore,
    };
    s.undo();
    await new Promise(r=>setTimeout(r,350));
    return {examples,metrics,planHead,previewItems,applyLabel,after,undoneContours:s.getState().project.glyphs.ai_learn.layers[master].contours.length};
  })()`,
});
assert.ok(aiLearn.evalResult.examples >= 1);
assert.ok(aiLearn.evalResult.metrics.includes("样本"));
assert.ok(aiLearn.evalResult.planHead.includes("含示例图片"));
assert.equal(aiLearn.evalResult.previewItems, 1);
assert.equal(aiLearn.evalResult.applyLabel, "应用到 1 个字形");
assert.equal(aiLearn.evalResult.after.dialogOpen, false);
assert.ok(aiLearn.evalResult.after.contours >= 1);
assert.equal(aiLearn.evalResult.after.edited, true);
assert.equal(aiLearn.evalResult.after.previewMode, "auto");
assert.equal(aiLearn.evalResult.after.lastAi, 1);
assert.ok(aiLearn.evalResult.after.previewInput.includes("丁"));
assert.equal(aiLearn.evalResult.after.compile, "ok");
assert.deepEqual(aiLearn.evalResult.after.learnedFrom, ["H"]);
assert.equal(aiLearn.evalResult.after.metrics.count, 1);
assert.equal(aiLearn.evalResult.after.sampleUnchanged, true);
assert.equal(aiLearn.evalResult.undoneContours, 0);

// 15i. Live corner rounding on an arbitrary-angle corner
const cornerRounding = runCase("27-corner-radius", {
  js: `(async()=>{
    const s=window.__gf.store;
    const canvas=document.querySelector(".glyph-canvas");
    const wait=(ms)=>new Promise(r=>setTimeout(r,ms));
    await wait(350);
    s.setCurrentGlyph("H");
    s.setTool("anchor");
    await wait(250);
    const st0=s.getState();
    const mid=st0.ui.currentMasterId;
    const layer=st0.project.glyphs.H.layers[mid];
    const nrm=(x,y)=>{const l=Math.hypot(x,y)||1;return {x:x/l,y:y/l};};
    const roundable=(c,i)=>{const n=c.nodes[i];if(!n||n.type!=="corner")return false;const count=c.nodes.length;if(!c.closed&&(i<=0||i>=count-1))return false;const p=c.nodes[c.closed?(i-1+count)%count:i-1];const nxt=c.nodes[c.closed?(i+1)%count:i+1];if(!p||!nxt)return false;const inLine=Math.abs(p.outX)+Math.abs(p.outY)+Math.abs(n.inX)+Math.abs(n.inY)<1e-6;const outLine=Math.abs(n.outX)+Math.abs(n.outY)+Math.abs(nxt.inX)+Math.abs(nxt.inY)<1e-6;if(!inLine||!outLine)return false;const uin=nrm(n.x-p.x,n.y-p.y),uout=nrm(nxt.x-n.x,nxt.y-n.y);return Math.abs(uin.x*uout.y-uin.y*uout.x)>1e-4&&uin.x*uout.x+uin.y*uout.y>-0.9999;};
    let contour=null,index=-1;
    for(const c of layer.contours){for(let i=0;i<c.nodes.length;i++){if(roundable(c,i)){contour=c;index=i;break;}}if(contour)break;}
    if(!contour) throw new Error("no roundable corner");
    const ref={contourId:contour.id,index};
    const select=()=>s.setSelection({nodes:[ref],handles:[],anchors:[],components:[],contourIds:[contour.id]});
    select();
    await wait(300);
    const node=()=>s.getState().project.glyphs.H.layers[mid].contours.find(c=>c.id===contour.id).nodes[index];
    const original=node();
    const baseline=window.__gf.compile.compileForExport("Corner E2E","Regular",400,400);
    const beforePoints=baseline.stats.pointCount;
    const p=contour.nodes[(index-1+contour.nodes.length)%contour.nodes.length];
    const nx=contour.nodes[(index+1)%contour.nodes.length];
    const uin=nrm(original.x-p.x,original.y-p.y),uout=nrm(nx.x-original.x,nx.y-original.y),bis=nrm(uin.x+uout.x,uin.y+uout.y);
    const scale=s.getState().ui.viewport.scale;
    const rect=canvas.getBoundingClientRect();
    const worldToClient=(pt)=>({x:rect.left+s.getState().ui.viewport.x+pt.x*scale,y:rect.top+s.getState().ui.viewport.y-pt.y*scale});
    const handleWorld={x:original.x+bis.x*(12/scale),y:original.y+bis.y*(12/scale)};
    const start=worldToClient(handleWorld);
    const opts=(x,y,buttons=1,altKey=false)=>({bubbles:true,pointerId:17,button:0,buttons,pointerType:"mouse",isPrimary:true,clientX:x,clientY:y,altKey});
    const inward=40;
    canvas.dispatchEvent(new PointerEvent("pointerdown",opts(start.x,start.y)));
    canvas.dispatchEvent(new PointerEvent("pointermove",opts(start.x+bis.x*inward*scale,start.y-bis.y*inward*scale)));
    canvas.dispatchEvent(new PointerEvent("pointerup",opts(start.x+bis.x*inward*scale,start.y-bis.y*inward*scale,0)));
    await wait(700);
    const afterDrag=node();
    const dragRadius=afterDrag.cornerRadius??0;
    const moved={x:afterDrag.x!==original.x,y:afterDrag.y!==original.y};
    document.querySelector('.path-rail .rail-btn[aria-label="圆角"]')?.click();
    await wait(150);
    const scopeButton=[...document.querySelectorAll(".rail-popover button")].find(b=>b.textContent.includes("全部角"));
    scopeButton?.click();
    await wait(400);
    const radiusCount=s.getState().project.glyphs.H.layers[mid].contours.flatMap(c=>c.nodes).filter(n=>(n.cornerRadius??0)>0).length;
    const compiled=window.__gf.compile.compileForExport("Corner E2E","Regular",400,400);
    const afterScope={radiusCount,compile:s.getState().ui.compile.status,points:compiled.stats.pointCount,contours:compiled.stats.contourCount};
    s.undo();
    await wait(300);
    s.undo();
    await wait(300);
    const undone=(node().cornerRadius??0);
    select();
    await wait(200);
    const baseNode=node();
    const nodePoint=worldToClient({x:baseNode.x,y:baseNode.y});
    canvas.dispatchEvent(new PointerEvent("pointerdown",opts(nodePoint.x,nodePoint.y,1,true)));
    canvas.dispatchEvent(new PointerEvent("pointermove",opts(nodePoint.x+bis.x*30*scale,nodePoint.y-bis.y*30*scale,1,true)));
    canvas.dispatchEvent(new PointerEvent("pointerup",opts(nodePoint.x+bis.x*30*scale,nodePoint.y-bis.y*30*scale,0,true)));
    await wait(500);
    const optionRadius=node().cornerRadius??0;
    s.undo();
    await wait(250);
    return {index,dragRadius,moved,afterScope,points:compiled.stats.pointCount,beforePoints,undone,optionRadius};
  })()`,
});
assert.ok(cornerRounding.evalResult.dragRadius > 0);
assert.equal(cornerRounding.evalResult.moved.x || cornerRounding.evalResult.moved.y, false);
assert.ok(cornerRounding.evalResult.afterScope.radiusCount > 1);
assert.equal(cornerRounding.evalResult.afterScope.compile, "ok");
assert.ok(cornerRounding.evalResult.points > 0);
assert.ok(cornerRounding.evalResult.points > cornerRounding.evalResult.beforePoints);
assert.equal(cornerRounding.evalResult.undone, 0);
assert.ok(cornerRounding.evalResult.optionRadius > 0);

// 15j. Illustrator-style rails, shape tools and boolean paths
const railsShapes = runCase("28-editor-rails-shapes", {
  js: `(async()=>{
    const s=window.__gf.store;
    const wait=(ms)=>new Promise(r=>setTimeout(r,ms));
    await wait(350);
    const topTools=document.querySelectorAll(".tool-group").length;
    const leftButtons=document.querySelectorAll(".tool-rail .rail-btn").length;
    const rightButtons=document.querySelectorAll(".path-rail .rail-btn").length;
    const options=!!document.querySelector(".inspector .tool-options");
    const ai=document.querySelector(".ai-text-btn")?.textContent?.trim();
    s.addGlyph("shape_test",0x4E02);
    await wait(250);
    s.setTool("rectangle");
    await wait(150);
    const canvas=document.querySelector(".glyph-canvas");
    const rect=canvas.getBoundingClientRect();
    const st0=s.getState();
    const vp=st0.ui.viewport;
    const client=(x,y)=>({x:rect.left+vp.x+x*vp.scale,y:rect.top+vp.y-y*vp.scale});
    const fire=(type,p,id,buttons=type==="pointerup"?0:1)=>canvas.dispatchEvent(new PointerEvent(type,{bubbles:true,clientX:p.x,clientY:p.y,pointerId:id,button:0,buttons,pointerType:"mouse",isPrimary:true}));
    const a=client(100,100), b=client(400,300);
    fire("pointerdown",a,61); fire("pointermove",b,61);
    await wait(180);
    const preview=document.querySelector(".opt-readout")?.textContent?.trim() ?? "";
    fire("pointerup",b,61);
    await wait(500);
    const layer=()=>s.getState().project.glyphs.shape_test.layers[s.getState().ui.currentMasterId];
    const afterShape={contours:layer().contours.length, selected:s.getState().ui.selection.contourIds.length, preview:s.getState().ui.shapePreview, compile:s.getState().ui.compile.status};
    const c=client(250,200), d=client(550,400);
    fire("pointerdown",c,62); fire("pointermove",d,62); fire("pointerup",d,62);
    await wait(500);
    const ids=layer().contours.map(c=>c.id);
    s.setSelection({nodes:[],handles:[],anchors:[],components:[],contourIds:ids.slice(0,2)});
    await wait(120);
    const union=[...document.querySelectorAll(".path-rail .boolean-group:not([hidden]) .rail-btn")].find(btn=>btn.getAttribute("aria-label")==="合并路径");
    if(!union?.offsetWidth)throw new Error("Missing contextual boolean operation");
    union.click();
    await wait(500);
    const afterUnion={contours:layer().contours.length,selected:s.getState().ui.selection.contourIds.length,compile:s.getState().ui.compile.status};
    s.undo(); await wait(300);
    const undone={contours:layer().contours.length};
    return {topTools,leftButtons,rightButtons,options,ai,preview,afterShape,afterUnion,undone};
  })()`,
});
assert.equal(railsShapes.evalResult.topTools, 0);
assert.equal(railsShapes.evalResult.leftButtons,9);
assert.ok(railsShapes.evalResult.rightButtons >= 9);
assert.equal(railsShapes.evalResult.options, true);
assert.equal(railsShapes.evalResult.ai, "AI");
assert.ok(railsShapes.evalResult.preview.includes("实时"));
assert.equal(railsShapes.evalResult.afterShape.contours, 1);
assert.equal(railsShapes.evalResult.afterShape.selected, 1);
assert.equal(railsShapes.evalResult.afterShape.preview, null);
assert.equal(railsShapes.evalResult.afterShape.compile, "ok");
assert.ok(railsShapes.evalResult.afterUnion.contours < 3);
assert.equal(railsShapes.evalResult.afterUnion.selected, 1);
assert.equal(railsShapes.evalResult.afterUnion.compile, "ok");
assert.equal(railsShapes.evalResult.undone.contours, 2);

// 15k. Path rail controls and moved Inspector actions
const pathRail = runCase("29-path-rail", {
  js: `(async()=>{
    const s=window.__gf.store;
    await new Promise(r=>setTimeout(r,300));
    s.setCurrentGlyph("H");
    await new Promise(r=>setTimeout(r,250));
    const st=s.getState();
    const mid=st.ui.currentMasterId;
    const layer=st.project.glyphs.H.layers[mid];
    const contour=layer.contours[0];
    const ref={contourId:contour.id,index:0};
    s.setSelection({nodes:[ref],handles:[],anchors:[],components:[],contourIds:[contour.id]});
    await new Promise(r=>setTimeout(r,250));
    const smooth=document.querySelector('.path-rail .rail-btn[aria-label="平滑节点"]');
    smooth?.click();
    await new Promise(r=>setTimeout(r,250));
    const afterSmooth=s.getState().project.glyphs.H.layers[mid].contours[0].nodes[0].type;
    const corner=document.querySelector('.path-rail .rail-btn[aria-label="直角节点"]');
    corner?.click();
    await new Promise(r=>setTimeout(r,200));
    const afterCorner=s.getState().project.glyphs.H.layers[mid].contours[0].nodes[0].type;
    const inspectorActions=document.querySelectorAll(".path-actions,.node-actions,.corner-rounding").length;
    const result={afterSmooth,afterCorner,inspectorActions,rail:document.querySelectorAll(".path-rail .rail-btn").length};
    s.undo(); s.undo(); await new Promise(r=>setTimeout(r,200));
    return result;
  })()`,
});
assert.equal(pathRail.evalResult.afterSmooth, "smooth");
assert.equal(pathRail.evalResult.afterCorner, "corner");
assert.equal(pathRail.evalResult.inspectorActions, 0);
assert.ok(pathRail.evalResult.rail >= 9);

// 15l. Live kerning input, slider and canvas preview
const kerningLive = runCase("30-kerning-live", {
  view: "kerning",
  js: `(async()=>{
    const s=window.__gf.store;
    const wait=(ms)=>new Promise(r=>setTimeout(r,ms));
    await wait(500);
    const pair=s.getState().project.kerning[0];
    if(!pair) throw new Error("no kerning pair");
    const master=s.getState().ui.currentMasterId;
    const original=pair.values[master]??0;
    const setNative=(el,value)=>{const set=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value")?.set;set?.call(el,value);el.dispatchEvent(new Event("input",{bubbles:true}));};
    const big=document.querySelector(".kern-input.big");
    big.focus(); await wait(80);
    setNative(big,"-80"); await wait(350);
    const live=s.getState().project.kerning.find(p=>p.left===pair.left&&p.right===pair.right)?.values[master]??null;
    const canvas=document.querySelector(".kern-pair-canvas");
    const preview=canvas?{w:canvas.width,h:canvas.height,data:canvas.toDataURL().length}:null;
    big.blur(); await wait(300);
    const slider=document.querySelector(".kern-slider");
    slider.focus(); await wait(50);
    setNative(slider,"-120"); await wait(300);
    const slid=s.getState().project.kerning.find(p=>p.left===pair.left&&p.right===pair.right)?.values[master]??null;
    slider.blur(); await wait(300);
    const rows=[...document.querySelectorAll(".kern-table-row .kern-input")];
    const table=rows[1]; let tableValue=null;
    if(table){table.focus();await wait(50);setNative(table,"-64");await wait(300);table.blur();await wait(300);tableValue="ok";}
    const compile=s.getState().ui.compile.status;
    s.undo(); await wait(300);
    const undone=s.getState().project.kerning.find(p=>p.left===pair.left&&p.right===pair.right)?.values[master]??null;
    return {original,live,preview,slid,tableValue,compile,undone};
  })()`,
});
assert.equal(kerningLive.evalResult.live, -80);
assert.ok(kerningLive.evalResult.preview && kerningLive.evalResult.preview.data > 1000);
assert.equal(kerningLive.evalResult.slid, -120);
assert.equal(kerningLive.evalResult.tableValue, "ok");
assert.equal(kerningLive.evalResult.compile, "ok");
assert.notEqual(kerningLive.evalResult.undone, -120);

// 16. Mainstream-style anchor point editing (group drag, shift select, marquee, align)
const anchorCase = runCase("20-anchor-editing", {
  js: `(async()=>{
    const s=window.__gf.store; s.setTheme("dark"); s.setTool("select");
    const a=s.addAnchor("top",100,400), b=s.addAnchor("center",300,400), c=s.addAnchor("bottom",500,400);
    s.setSelection({nodes:[],handles:[],anchors:[a,b],components:[],contourIds:[]});
    const canvas=document.querySelector(".glyph-canvas"); const r=canvas.getBoundingClientRect();
    const fire=(type,x,y,id,shift=false)=>canvas.dispatchEvent(new PointerEvent(type,{bubbles:true,clientX:r.left+x,clientY:r.top+y,pointerId:id,button:0,buttons:type==="pointerup"?0:1,pointerType:"mouse",isPrimary:true,shiftKey:shift}));
    const st=s.getState(); const vp=st.ui.viewport; const sx=x=>vp.x+x*vp.scale, sy=y=>vp.y-y*vp.scale;
    fire("pointerdown",sx(100),sy(400),71); fire("pointermove",sx(130),sy(400),71); fire("pointerup",sx(130),sy(400),71);
    await new Promise(r=>setTimeout(r,200));
    const layer=()=>s.getState().project.glyphs.H.layers[s.getState().ui.currentMasterId];
    const afterDrag=layer().anchors.map(a=>({x:Math.round(a.x),y:Math.round(a.y)}));
    fire("pointerdown",sx(500),sy(400),72,true); fire("pointerup",sx(500),sy(400),72,true);
    await new Promise(r=>setTimeout(r,150));
    const selectedAfterShift=s.getState().ui.selection.anchors.length;
    s.clearSelection();
    fire("pointerdown",sx(50),sy(500),73); fire("pointermove",sx(650),sy(350),73); fire("pointerup",sx(650),sy(350),73);
    await new Promise(r=>setTimeout(r,150));
    const selectedAfterMarquee=s.getState().ui.selection.anchors.length;
    s.setSelection({nodes:[],handles:[],anchors:[a,b,c],components:[],contourIds:[]});
    s.alignSelectedAnchors("x","center"); await new Promise(r=>setTimeout(r,150));
    const xs=layer().anchors.map(a=>Math.round(a.x));
    return {afterDrag,selectedAfterShift,selectedAfterMarquee,aligned:[...new Set(xs)].length,anchors:layer().anchors.length,compile:s.getState().ui.compile.status};
  })()`,
});
assert.ok(anchorCase.evalResult.afterDrag[0].x > 100 && anchorCase.evalResult.afterDrag[1].x > 300, "group drag did not move both selected anchors");
assert.equal(anchorCase.evalResult.selectedAfterShift, 3);
assert.equal(anchorCase.evalResult.selectedAfterMarquee, 3);
assert.equal(anchorCase.evalResult.aligned, 1);
assert.equal(anchorCase.evalResult.compile, "ok");

// 17. Project library: save current, add, reopen from library
const libraryUserData = makeUserData();
const libraryPath = path.join(tmp, "library-project.typefoundry");
const libraryAdd = runCase("21-project-library", {
  userData: libraryUserData,
  env: { GF_SAVE_PATH: libraryPath },
  js: `(async()=>{const s=window.__gf.store; s.setTheme("dark"); window.__gf.command("save"); await new Promise(r=>setTimeout(r,900)); window.__gf.command("project-library"); await new Promise(r=>setTimeout(r,600)); const add=[...document.querySelectorAll(".project-library-toolbar button")].find(b=>b.textContent.includes("添加当前项目")); add?.click(); await new Promise(r=>setTimeout(r,700)); const cards=[...document.querySelectorAll(".project-library-card")]; return {saved:s.getState().ui.projectPath,cards:cards.length,names:cards.map(c=>c.querySelector("strong")?.textContent),disabled:add?.disabled};})()`,
});
assert.equal(libraryAdd.evalResult.saved, libraryPath);
assert.equal(libraryAdd.evalResult.cards, 1);
assert.equal(libraryAdd.evalResult.disabled, false);
assert.ok(fs.existsSync(path.join(libraryUserData, "project-library.json")), "project library index missing");

const libraryOpen = runCase("21b-project-library-open", {
  userData: libraryUserData,
  js: `(async()=>{const s=window.__gf.store; window.__gf.command("project-library"); await new Promise(r=>setTimeout(r,700)); const card=document.querySelector(".project-library-card"); [...card?.querySelectorAll("button")??[]].find(b=>b.textContent.trim()==="打开")?.click(); const t0=performance.now(); while(performance.now()-t0<10000){await new Promise(r=>setTimeout(r,120)); if(s.getState().ui.projectPath) break;} await new Promise(r=>setTimeout(r,700)); return {path:s.getState().ui.projectPath,dialog:!!document.querySelector(".project-library"),name:s.getState().project.meta.name};})()`,
});
assert.equal(libraryOpen.evalResult.path, libraryPath);
assert.equal(libraryOpen.evalResult.dialog, false);

// 18. Project library: add from disk and remove from library without deleting the file
const libraryExtra = path.join(tmp, "library-extra.typefoundry");
fs.copyFileSync(libraryPath, libraryExtra);
const libraryFiles = runCase("21c-project-library-files", {
  userData: libraryUserData,
  env: { GF_PROJECT_LIBRARY_PICK_PATH: libraryExtra },
  js: `(async()=>{window.confirm=()=>true; const s=window.__gf.store; window.__gf.command("project-library"); await new Promise(r=>setTimeout(r,700)); const count0=document.querySelectorAll(".project-library-card").length; [...document.querySelectorAll(".project-library-toolbar button")].find(b=>b.textContent.includes("添加项目文件"))?.click(); await new Promise(r=>setTimeout(r,900)); const count1=document.querySelectorAll(".project-library-card").length; const extra=[...document.querySelectorAll(".project-library-card")].find(c=>c.textContent.includes("library-extra")); [...extra?.querySelectorAll("button")??[]].find(b=>b.textContent.trim()==="移除")?.click(); await new Promise(r=>setTimeout(r,700)); const count2=document.querySelectorAll(".project-library-card").length; return {count0,count1,count2,paths:[...document.querySelectorAll(".project-library-path")].map(e=>e.textContent)};})()`,
});
assert.equal(libraryFiles.evalResult.count0, 1);
assert.equal(libraryFiles.evalResult.count1, 2);
assert.equal(libraryFiles.evalResult.count2, 1);
assert.equal(libraryFiles.evalResult.paths[0], libraryPath);
assert.ok(fs.existsSync(libraryExtra), "removing from library must not delete the project file");

console.log("\nAll e2e checks passed.");
console.log(`Screenshots: ${artifacts}`);
console.log(`Temp: ${tmp}`);
