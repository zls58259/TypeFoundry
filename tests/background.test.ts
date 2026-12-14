import test from "node:test";
import assert from "node:assert/strict";
import {createEmptyProject} from "../src/core/model.ts";
import {createLibraryProject,libraryCoverage} from "../src/core/library.ts";
import {compileProject} from "../src/core/compile.ts";
import {serializeProject,deserializeProject} from "../src/core/project.ts";
import {Store} from "../src/renderer/store.ts";
import {applyUpdate,diffProject,type Request} from "../src/renderer/projectSync.ts";
import {ProjectTasks} from "../src/renderer/projectTasks.ts";
import {libraryIndex} from "../src/renderer/libraryIndex.ts";

test("worker mirror preserves unchanged layers and matches export after edits, deletion and undo",()=>{
  const a=createEmptyProject(), b=structuredClone(a);
  b.glyphs.H.layers[b.masters[0].id].width++;
  delete b.glyphs.o;
  b.glyphOrder.pop();
  b.meta.name="changed";
  b.glyphs.space=a.glyphs.space;
  const mirror=applyUpdate(null,structuredClone(diffProject(null,a)));
  const space=mirror.glyphs.space;
  applyUpdate(mirror,structuredClone(diffProject(a,b)));
  assert.equal(mirror.glyphs.space,space);
  assert.deepEqual(compileProject(mirror,400).bytes,compileProject(b,400).bytes);
  assert.deepEqual(mirror,b);
  applyUpdate(mirror,structuredClone(diffProject(b,a)));
  assert.deepEqual(mirror,a);
  assert.deepEqual(deserializeProject(serializeProject(mirror,true)),deserializeProject(serializeProject(a)));
});

test("save completion only clears dirty for its exact session and snapshot",()=>{
  const store=new Store();
  const first=store.getState().project;
  store.updateProject(d=>{d.meta.name="two"});
  assert.equal(store.markSaved("a",0,first),false);
  assert.equal(store.getState().ui.dirty,true);
  assert.equal(store.markSaved("a",0,store.getState().project),true);
  store.replaceProject(first,{path:"b",isSample:false,dirty:true});
  assert.equal(store.markSaved("a",0,first),false);
  assert.equal(store.getState().ui.projectPath,"b");
  assert.equal(store.getState().ui.dirty,true);
});

test("transaction defers indexing and edit/undo restores coverage",()=>{
  const {project}=createLibraryProject({presetId:"english-basic",useSeed:false});
  const store=new Store(project), mid=project.masters[0].id;
  const initial=libraryIndex(project,mid);
  store.beginTransaction();
  store.updateProject(d=>{d.glyphs[d.glyphOrder[5]].edited=true});
  assert.equal(store.settledProject,project);
  store.commitTransaction();
  const edited=libraryIndex(store.settledProject,mid);
  assert.deepEqual(edited.coverage,libraryCoverage(store.settledProject,mid));
  assert.equal(edited.editedCount,initial.editedCount+1);
  store.undo();
  assert.deepEqual(libraryIndex(store.settledProject,mid),initial);
});

test("worker retries with full snapshot, changes sessions and falls back after repeated failure",async()=>{
  const calls:Request[]=[];
  const tasks=new ProjectTasks(), project=createEmptyProject();
  const previous=Object.getOwnPropertyDescriptor(globalThis,"Worker");
  let failures=0;
  class FakeWorker {
    onerror!:()=>void;
    onmessage!:(message:unknown)=>void;
    postMessage(req:Request){
      calls.push(req);
      if(failures>0){failures--;this.onerror();return}
      this.onmessage({data:{id:req.id,session:req.session,json:"ok"}});
    }
    terminate(){}
  }
  Object.defineProperty(globalThis,"Worker",{value:FakeWorker,configurable:true});
  try {
    const run=(session:number)=>tasks.run(project,session,{kind:"save",compact:false});
    await run(1);
    failures=1;
    await run(1);
    await run(2);
    assert.deepEqual(calls.map(c=>"full" in c.update),[true,false,true,true]);
    failures=2;
    assert.equal(await run(2),null);
    assert.equal(await run(2),null);
    assert.equal(calls.length,6);
  } finally {
    tasks.dispose();
    if(previous) Object.defineProperty(globalThis,"Worker",previous);
    else Reflect.deleteProperty(globalThis,"Worker");
  }
});

test("incremental coverage tracks separator drawing, undo and transaction cancellation",()=>{
  const {project}=createLibraryProject({presetId:"english-basic",useSeed:false});
  const store=new Store(project), mid=project.masters[0].id;
  const name=project.glyphOrder.find(n=>project.glyphs[n].unicodes.includes(32))!;
  libraryIndex(project,mid);
  store.updateProject(d=>{d.glyphs[name].layers[mid].width=0});
  const changed=store.getState().project;
  assert.deepEqual(libraryIndex(changed,mid).coverage,libraryCoverage(changed,mid));
  store.markSaved("test",0,changed);
  store.beginTransaction();
  store.updateProject(d=>{d.glyphs[name].layers[mid].width=900});
  store.cancelTransaction();
  assert.equal(store.getState().ui.dirty,false);
  store.undo();
  assert.deepEqual(libraryIndex(store.settledProject,mid).coverage,libraryCoverage(project,mid));
});
