import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {deserializeProject, serializeProject} from "../src/core/project.ts";
import {projectLibraryRequest,projectSpecimen} from "../src/renderer/projectLibrary.ts";
import {ink} from "../src/renderer/theme.ts";
import {APP_BUNDLE_ID,APP_VERSION} from "../src/shared/brand.ts";
import {defaults} from "../src/renderer/layout.ts";
import {LIGHT_CANVAS,DARK_CANVAS} from "../src/renderer/canvas/render.ts";
import type {RecentEntry} from "../src/shared/ipc.ts";

const data = readFileSync(new URL("../assets/sample/typefoundry-sample.typefoundry",import.meta.url),"utf8");
test("the home specimen comes from the chosen outline and leaves the project untouched",()=>{
  const p=deserializeProject(data);
  const before=serializeProject(p);
  const r=projectSpecimen(p,"R")!;
  assert.match(r,/^M[\d.]+ [\d.]+/);
  assert.match(r,/C/);
  assert.ok(!r.includes("NaN") && r.length<=12000);
  assert.notEqual(r,projectSpecimen(p,"H"));
  assert.equal(before,serializeProject(p));
});
test("existing recent rows remain readable and cached summaries stay outside project JSON",()=>{
  const legacy:RecentEntry={path:"/type.typefoundry",name:"Type",modifiedAt:0};
  assert.equal(legacy.specimen,undefined);
  const p=deserializeProject(data);
  const {glyphCount,masterCount,specimen}=projectLibraryRequest(p,legacy.path);
  assert.equal(glyphCount,96);
  assert.equal(masterCount,2);
  assert.ok(specimen);
  const json=JSON.parse(serializeProject(p));
  assert.equal(json.version,1);
  assert.equal(json.schema,"typefoundry/project");
  assert.ok(!("specimen" in json) && !("specimen" in json.meta));
});
test("oversized outlines fall back to a text sample",()=>{
  const p=deserializeProject(data);
  const glyph=p.glyphs.R;
  const layer=glyph.layers[p.masters[0].id];
  layer.contours=Array.from({length:400},()=>layer.contours[0]);
  assert.equal(projectSpecimen(p,"R"),undefined);
});
test("preview identity, layout and shared canvas accents",()=>{
  assert.equal(APP_VERSION,"0.15.0");
  assert.equal(APP_BUNDLE_ID,"com.typefoundry.app.preview015");
  assert.deepEqual([defaults.left,defaults.right,defaults.bottom],[220,264,120]);
  assert.equal(LIGHT_CANVAS.selected,ink.light.accent);
  assert.equal(DARK_CANVAS.selected,ink.dark.accent);
});
