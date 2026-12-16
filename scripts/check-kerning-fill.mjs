import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { kerningPreviewLayout } from "../src/renderer/kerningLayout.ts";
import { electronBinary } from "./lib/electron.mjs";

// Exercise real sample outlines in Chromium, including the separate overlapping
// strokes in A and V and the opposite-winding interior contour in O.
async function check(layout) {
  const store = window.__gf.store;
  const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
  const [left, right] = document.querySelectorAll(".pair-picker select");
  const canvas = document.querySelector(".kern-pair-canvas");
  const ctx = canvas.getContext("2d");
  const results = [];
  for (const theme of ["dark", "light"]) {
    store.setTheme(theme);
    for (const name of ["O", "V"]) {
      right.value = name;
      right.dispatchEvent(new Event("change", { bubbles: true }));
      await frame();
      await frame();
      await frame();
      const {project, ui} = store.getState();
      const id = ui.currentMasterId;
      const width = glyph => project.glyphs[glyph].layers[id].width;
      const kern = project.kerning.find(p => p.left === "A" && p.right === name)?.values[id] ?? 0;
      const dpr = canvas.height / canvas.clientHeight;
      const {leftX, rightX, baseline, scale} = layout(width("A"), width(name), kern,
        project.font.unitsPerEm, canvas.width / dpr, canvas.clientHeight, 26);
      const alpha = (origin, x, y) => ctx.getImageData(
        Math.floor((origin+x*scale)*dpr), Math.floor((baseline-y*scale)*dpr), 1, 1
      ).data[3];
      results.push({ theme, pair:left.value+right.value,
        leftJoin:alpha(leftX,330,460), leftCounter:alpha(leftX,665,800),
        rightInk:name==="O" ? alpha(rightX,215,730) : alpha(rightX,650,100),
        rightCounter:name==="O" ? alpha(rightX,700,730) : null });
    }
  }
  return results;
}

const app = process.argv[2];
const env = {...process.env,
  GF_USER_DATA:fs.mkdtempSync(path.join(os.tmpdir(),"tf-kern-")),
  GF_VIEW:"kerning", GF_SHOT_DIR:path.resolve("artifacts/kerning-fill"),
  GF_SHOT_NAME:process.argv[3] || "verified",
  GF_SHOT_JS:"("+check.toString()+")("+kerningPreviewLayout.toString()+")"
};
delete env.ELECTRON_RUN_AS_NODE;
const run = spawnSync(app ? path.resolve(app,"Contents/MacOS/Type Foundry") : electronBinary(),
  app ? [] : ["dist"], {env, encoding:"utf8", timeout:30000});
assert.equal(run.status,0,run.stderr);
const match = run.stdout.match(/eval result: (.*)/);
assert.ok(match,run.stderr+run.stdout);
const rows = JSON.parse(match[1]);
console.table(rows);
assert.deepEqual(rows.map(r=>r.pair),["AO","AV","AO","AV"]);
for (const row of rows) {
  assert.ok(row.leftJoin>240 && row.rightInk>240, "missing ink: "+JSON.stringify(row));
  assert.ok(row.leftCounter<90 && (row.rightCounter===null || row.rightCounter<90),
    "filled counter: "+JSON.stringify(row));
}
