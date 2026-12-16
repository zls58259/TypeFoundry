// Packaged application test through macOS Launch Services. Only temporary projects are passed to open.
import {spawnSync} from "node:child_process";
import path from "node:path";
import fs from "node:fs";
import os from "node:os";
import assert from "node:assert/strict";

const application=path.resolve(process.argv[2]);
const working=fs.mkdtempSync(path.join(os.tmpdir(),"tf-launch-"));
const content=fs.readFileSync("assets/sample/typefoundry-sample.typefoundry","utf8");
const project=JSON.parse(content);
project.meta.name="Finder 测试";
const file=path.join(working,"finder.typefoundry");
fs.writeFileSync(file,JSON.stringify(project));
async function inspect(recover){
  const s=window.__gf.store;
  const first=!!document.querySelector(".recovery-summary");
  if(recover && first) {
    document.querySelector(".modal-foot .ghost-btn").click();
    await new Promise(r=>setTimeout(r,700));
  }
  return {first,editor:!!document.querySelector(".glyph-canvas"),name:s.getState().project.meta.name,
    version:!!document.querySelector(".go-home"),dirty:s.getState().ui.dirty};
}
for(const recover of [false,true]){
  const dir=path.join(working,String(recover));
  fs.mkdirSync(dir);
  if(recover) fs.writeFileSync(path.join(dir,"autosave.json"),JSON.stringify({
    json:content,sourcePath:null,savedAt:Date.now(),projectName:"上次编辑"
  }));
  const output=path.join(dir,"result.log");
  const env={GF_USER_DATA:dir,GF_SHOT_DIR:dir,GF_SHOT_JS:"("+inspect.toString()+")("+recover+")"};
  const child=spawnSync("/usr/bin/open",["-n","-W","-g","-a",application,"--stdout",output,
    ...Object.entries(env).flatMap(([k,v])=>["--env",k+"="+v]),file],{encoding:"utf8",timeout:30000});
  assert.equal(child.status,0,child.stderr);
  const res=fs.readFileSync(output,"utf8");
  const match=res.match(/eval result: (.*)/);
  assert.ok(match,res);
  console.log("Launch Services",match[1]);
  assert.deepEqual(JSON.parse(match[1]),{first:recover,editor:true,name:project.meta.name,version:true,dirty:false});
  assert.equal(fs.existsSync(path.join(dir,"autosave.json")),false);
}
