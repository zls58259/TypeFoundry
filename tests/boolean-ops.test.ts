import test from "node:test";
import assert from "node:assert/strict";
import { booleanContours } from "../src/core/booleanOps.ts";
import { createShape, defaultShapeSettings } from "../src/core/shapes.ts";
import { contourArea } from "../src/core/geometry.ts";

const settings = defaultShapeSettings(1000);
const a = createShape("rectangle", { x: 0, y: 0 }, { x: 200, y: 200 }, settings);
const b = createShape("rectangle", { x: 100, y: 100 }, { x: 300, y: 300 }, settings);

test("boolean union/intersect/subtract/exclude produce expected paths", () => {
  const union = booleanContours([a, b], "union", 1000);
  assert.equal(union.contours.length, 1);
  assert.ok(Math.abs(contourArea(union.contours[0])) > 0);

  const intersect = booleanContours([a, b], "intersect", 1000);
  assert.equal(intersect.contours.length, 1);
  assert.ok(Math.abs(contourArea(intersect.contours[0])) > 0);
  assert.ok(Math.abs(contourArea(intersect.contours[0])) < Math.abs(contourArea(union.contours[0])));

  const subtract = booleanContours([a, b], "subtract", 1000);
  assert.equal(subtract.contours.length, 1);
  assert.ok(Math.abs(contourArea(subtract.contours[0])) > 0);

  const exclude = booleanContours([a, b], "exclude", 1000);
  assert.ok(exclude.contours.length >= 1);
});

test("boolean refuses fewer than two closed paths", () => {
  assert.throws(() => booleanContours([a], "union", 1000), /至少需要两条/);
});

test("boolean can use rounded shapes", () => {
  const rounded = createShape(
    "rectangle",
    { x: 0, y: 0 },
    { x: 200, y: 200 },
    { ...settings, rectRadius: 30 },
  );
  const result = booleanContours([rounded, b], "union", 1000);
  assert.equal(result.contours.length, 1);
});
