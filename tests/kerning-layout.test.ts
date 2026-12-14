import test from "node:test";
import assert from "node:assert/strict";
import { kerningPreviewLayout } from "../src/renderer/kerningLayout.ts";

test("kerning layout moves the right glyph by the kerning value", () => {
  const positive = kerningPreviewLayout(500, 500, 100, 1000, 620, 210);
  const negative = kerningPreviewLayout(500, 500, -100, 1000, 620, 210);
  assert.ok(positive.rightX > negative.rightX);
  assert.ok(Number.isFinite(positive.rightX) && Number.isFinite(positive.baseline));
  assert.ok(positive.scale > 0);
});

test("kerning layout keeps negative pairs inside the canvas", () => {
  const layout = kerningPreviewLayout(800, 800, -600, 1000, 620, 210);
  assert.ok(layout.leftX >= 0);
  assert.ok(layout.rightX >= 0);
  assert.ok(layout.baseline <= 210);
  assert.ok(Number.isFinite(layout.scale));
});

test("kerning layout handles zero/empty widths", () => {
  const layout = kerningPreviewLayout(0, 0, 0, 1000, 620, 210);
  assert.ok(Number.isFinite(layout.scale));
  assert.ok(Number.isFinite(layout.leftX));
  assert.ok(Number.isFinite(layout.rightX));
  assert.ok(Number.isFinite(layout.baseline));
});
