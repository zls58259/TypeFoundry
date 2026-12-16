import test from "node:test";
import assert from "node:assert/strict";
import { Store } from "../src/renderer/store.ts";
import { defaults,constrain,readPreferences } from "../src/renderer/layout.ts";
import { kerningPreviewLayout } from "../src/renderer/kerningLayout.ts";
import { projectLibraryRequest } from "../src/renderer/projectLibrary.ts";
import { createLibraryProject } from "../src/core/library.ts";

test("workspace defaults and safe resize limits",()=>{
  assert.deepEqual(readPreferences().layout,defaults);
  assert.equal(constrain("left",NaN),220);
  assert.equal(constrain("right",900),380);
  assert.equal(constrain("bottom",-12),112);
});
test("focus preserves layout, preview and project",()=>{
  const s=new Store(), p=s.getState().project;
  s.setLayout({sidebar:false,right:325});
  s.togglePreview();
  const layout=s.getState().ui.layout;
  s.toggleFocus();s.toggleFocus();
  assert.equal(s.getState().ui.layout,layout);
  assert.equal(s.getState().ui.previewOpen,false);
  s.resetLayout();
  assert.equal(s.getState().project,p);
  assert.deepEqual(s.getState().ui.layout,defaults);
  assert.equal(s.getState().ui.previewOpen,true);
});
test("kerning preview centered even at extreme negative spacing",()=>{
  for(const width of [300,420,820]){
    const {leftX,rightX,scale}=kerningPreviewLayout(600,700,-900,1000,width,210);
    assert.ok(Math.abs(rightX+(leftX+600*scale)-width)<0.01);
  }
});
test("library specimen derives from the saved glyph, blank projects fall back to text",()=>{
  const {project}=createLibraryProject({presetId:"english-basic",useSeed:false});
  assert.equal(projectLibraryRequest(project,"file").specimen,undefined);
  const g=project.glyphs[project.glyphOrder[4]];
  g.layers[project.masters[0].id].contours=[{id:"tri",closed:true,nodes:[[0,0],[50,100],[100,0]].map(([x,y])=>({x,y,inX:0,inY:0,outX:0,outY:0,type:"corner" as const}))}];
  assert.match(projectLibraryRequest(project,"file").specimen!,/^M.*Z$/);
});
