import test from "node:test";
import assert from "node:assert/strict";
import { contourArea, contourBounds } from "../src/core/geometry.ts";
import { createShape, defaultShapeSettings, shapeBounds } from "../src/core/shapes.ts";

const settings = { ...defaultShapeSettings(1000), width: 200, height: 200, rectRadius: 0 };

test("creates a four-node rectangle with optional live corner radius", () => {
  const rect = createShape("rectangle", { x: 100, y: 100 }, { x: 400, y: 300 }, settings);
  assert.equal(rect.closed, true);
  assert.equal(rect.nodes.length, 4);
  const b = contourBounds(rect);
  assert.equal(Math.round(b.xMin), 100);
  assert.equal(Math.round(b.xMax), 400);
  assert.equal(rect.nodes.every((n) => (n.cornerRadius ?? 0) === 0), true);
  const rounded = createShape("rectangle", { x: 100, y: 100 }, { x: 400, y: 300 }, { ...settings, rectRadius: 40 });
  assert.ok(rounded.nodes.every((n) => (n.cornerRadius ?? 0) > 0));
});

test("creates a closed four-node ellipse with smooth handles", () => {
  const ellipse = createShape("ellipse", { x: 0, y: 0 }, { x: 400, y: 200 }, settings);
  assert.equal(ellipse.closed, true);
  assert.equal(ellipse.nodes.length, 4);
  assert.ok(ellipse.nodes.every((n) => n.type === "smooth"));
  assert.ok(ellipse.nodes.some((n) => Math.abs(n.outX) + Math.abs(n.outY) > 0));
  assert.ok(Math.abs(contourArea(ellipse)) > 10000);
});

test("creates polygons with the requested number of sides", () => {
  for (const sides of [3, 6, 12, 24]) {
    const polygon = createShape("polygon", { x: 0, y: 0 }, { x: 200, y: 200 }, { ...settings, polygonSides: sides });
    assert.equal(polygon.nodes.length, sides);
    assert.equal(polygon.closed, true);
  }
});

test("creates a filled line strip with the requested thickness", () => {
  const line = createShape("line", { x: 0, y: 0 }, { x: 400, y: 0 }, { ...settings, lineThickness: 20 });
  assert.equal(line.closed, true);
  assert.equal(line.nodes.length, 4);
  const b = contourBounds(line);
  assert.ok(Math.abs(b.yMax - 10) < 0.01);
  assert.ok(Math.abs(b.yMin + 10) < 0.01);
});

test("normalizes drag bounds and uses defaults for a click", () => {
  const b = shapeBounds({ x: 400, y: 300 }, { x: 100, y: 100 }, settings);
  assert.equal(b.xMin, 100);
  assert.equal(b.yMin, 100);
  const click = shapeBounds({ x: 100, y: 100 }, { x: 100, y: 100 }, settings);
  assert.equal(click.xMax - click.xMin, 200);
  assert.equal(click.yMax - click.yMin, 200);
});
