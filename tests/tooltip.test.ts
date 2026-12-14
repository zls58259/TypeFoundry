import test from "node:test";
import assert from "node:assert/strict";
import { clampTooltipPosition } from "../src/renderer/tooltipPosition.ts";
import { TOOLBAR_INFO, TOOL_INFO } from "../src/renderer/toolDescriptions.ts";

const viewport = { width: 800, height: 600 };

test("tooltip prefers below the anchor and centers horizontally", () => {
  const pos = clampTooltipPosition(
    { left: 100, top: 100, width: 40, height: 30, right: 140, bottom: 130 },
    { width: 200, height: 60 },
    viewport,
  );
  assert.equal(pos.placement, "bottom");
  assert.equal(pos.top, 138);
  assert.equal(pos.left, 20);
});

test("tooltip flips above when there is no room below", () => {
  const pos = clampTooltipPosition(
    { left: 300, top: 550, width: 40, height: 30, right: 340, bottom: 580 },
    { width: 200, height: 60 },
    viewport,
  );
  assert.equal(pos.placement, "top");
  assert.equal(pos.top, 482);
});

test("tooltip clamps to both horizontal viewport edges", () => {
  const left = clampTooltipPosition(
    { left: 0, top: 100, width: 30, height: 30, right: 30, bottom: 130 },
    { width: 200, height: 60 },
    viewport,
  );
  assert.equal(left.left, 8);
  const right = clampTooltipPosition(
    { left: 770, top: 100, width: 30, height: 30, right: 800, bottom: 130 },
    { width: 200, height: 60 },
    viewport,
  );
  assert.equal(right.left, 592);
});

test("tooltip returns finite coordinates in a tiny viewport", () => {
  const pos = clampTooltipPosition(
    { left: 50, top: 40, width: 20, height: 20, right: 70, bottom: 60 },
    { width: 200, height: 80 },
    { width: 100, height: 50 },
  );
  assert.equal(pos.top, 8);
  assert.equal(pos.left, 8);
  assert.ok(Number.isFinite(pos.top) && Number.isFinite(pos.left));
});

test("every toolbar entry has a name and description", () => {
  for (const [id, entry] of Object.entries({ ...TOOL_INFO, ...TOOLBAR_INFO })) {
    assert.ok(entry.label.trim(), `${id} label`);
    assert.ok(entry.description.trim(), `${id} description`);
  }
  assert.equal(TOOL_INFO.select.shortcut, "V");
  assert.ok(TOOL_INFO.anchor.description.includes("线段"));
  assert.ok(TOOLBAR_INFO.reference.description.includes("参考"));
});
