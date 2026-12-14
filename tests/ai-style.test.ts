import test from "node:test";
import assert from "node:assert/strict";
import { createEmptyProject, createGlyph } from "../src/core/model.ts";
import { parseAiStylePlan, generateStyledGlyph, selectAiTargets, buildAutoPreviewText, DEFAULT_AI_STYLE } from "../src/core/aiStyle.ts";
import { offsetContours } from "../src/core/outlineOffset.ts";
import { Store } from "../src/renderer/store.ts";

function square(size = 100): any[] {
  return [{
    id: "sq",
    closed: true,
    nodes: [
      { x: 0, y: 0, inX: 0, inY: 0, outX: 0, outY: 0, type: "corner" },
      { x: size, y: 0, inX: 0, inY: 0, outX: 0, outY: 0, type: "corner" },
      { x: size, y: size, inX: 0, inY: 0, outX: 0, outY: 0, type: "corner" },
      { x: 0, y: size, inX: 0, inY: 0, outX: 0, outY: 0, type: "corner" },
    ],
  }];
}

test("AI plan parser accepts fenced JSON and clamps values", () => {
  const plan = parseAiStylePlan('Here is the plan:\n```json\n{"name":"Soft","description":"round","weight":2,"width":0.2,"slant":-40,"verticalScale":1,"baselineShift":0,"tracking":0.2}\n```');
  assert.equal(plan.name, "Soft");
  assert.equal(plan.weight, 1);
  assert.equal(plan.width, 0.85);
  assert.equal(plan.slant, -12);
  assert.equal(plan.tracking, 0.04);
});

test("AI plan parser rejects missing or non-JSON fields", () => {
  assert.throws(() => parseAiStylePlan("no json here"));
  assert.throws(() => parseAiStylePlan('{"weight":0.5}'));
});

test("local style generation fits the target width and produces finite contours", () => {
  const generated = generateStyledGlyph(square(), 100, 50, 1000, { ...DEFAULT_AI_STYLE, weight: 0.75, width: 1.05, slant: 6 });
  assert.equal(generated.width, 50);
  assert.ok(generated.contours.length > 0);
  for (const contour of generated.contours) {
    assert.equal(contour.closed, true);
    for (const node of contour.nodes) {
      assert.ok(Number.isFinite(node.x) && Number.isFinite(node.y));
    }
  }
  const xs = generated.contours.flatMap((c) => c.nodes.map((n) => n.x));
  assert.ok(Math.max(...xs) - Math.min(...xs) < 160);
});

test("contour offset preserves a hole and returns valid closed contours", () => {
  const outer = square(100);
  outer[0].id = "outer";
  const inner = square(40).map((c) => ({
    ...c,
    id: "inner",
    nodes: [...c.nodes].reverse(),
  }));
  const result = offsetContours([...outer, ...inner], 4, 1000);
  assert.equal(result.length, 2);
  assert.ok(result.every((c) => c.closed && c.nodes.length >= 3));
});

test("AI target selection skips drawn glyphs unless overwrite is enabled", () => {
  const project = createEmptyProject("AI");
  const master = project.masters[0].id;
  const blank = createGlyph("blank", project.masters, [0x4e00]);
  blank.layers[master].width = 1000;
  const drawn = createGlyph("drawn", project.masters, [0x4e01]);
  drawn.layers[master].contours = square();
  project.glyphs = { ".notdef": createGlyph(".notdef", project.masters, []), blank, drawn };
  project.glyphOrder = [".notdef", "blank", "drawn"];
  const blocked = selectAiTargets(project, master, ["blank", "drawn", ".notdef"], false);
  assert.deepEqual(blocked.glyphs.map((g) => g.name), ["blank"]);
  assert.ok(blocked.skipped.some((s) => s.reason === "drawn"));
  const allowed = selectAiTargets(project, master, ["blank", "drawn"], true);
  assert.deepEqual(allowed.glyphs.map((g) => g.name), ["blank", "drawn"]);
});

test("automatic preview text follows the current glyph and AI batch", () => {
  const project = createEmptyProject("AI");
  const glyph = createGlyph("a", project.masters, [0x4e00]);
  assert.equal(buildAutoPreviewText("Sample", glyph, []), "一 · Sample");
  assert.equal(buildAutoPreviewText("Sample", undefined, [0x4e00, 0x4e01]), "一丁 · Sample");
  const auto = "一 · Sample";
  assert.equal(auto.startsWith("一"), true);
});

test("AI batch application is one undo step and records attribution", () => {
  const project = createEmptyProject("AI");
  const master = project.masters[0].id;
  const glyph = createGlyph("a", project.masters, [0x4e00]);
  project.glyphs = { ".notdef": createGlyph(".notdef", project.masters, []), a: glyph };
  project.glyphOrder = [".notdef", "a"];
  const store = new Store(project);
  store.setCurrentGlyph("a");
  const applied = store.applyAiBatch(
    [{ name: "a", contours: square(100) as any, width: 500 }],
    { styleName: "Test", description: "", plan: DEFAULT_AI_STYLE, model: "mock", source: "noto" },
  );
  assert.equal(applied, 1);
  assert.equal(store.currentGlyph()?.edited, true);
  assert.equal(store.currentGlyph()?.layers[master].width, 500);
  assert.ok(store.getState().project.font.license.includes("Noto Sans SC"));
  store.undo();
  assert.equal(store.currentGlyph()?.layers[master].contours.length, 0);
});
