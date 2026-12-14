import test from "node:test";
import assert from "node:assert/strict";
import type { Contour, Node } from "../src/shared/types.ts";
import {
  effectiveContours,
  isRoundableCorner,
  maxCornerRadius,
  roundContourCorners,
} from "../src/core/cornerRounding.ts";
import { interpolateLayer } from "../src/core/interpolate.ts";
import { createEmptyProject } from "../src/core/model.ts";
import { roundProject } from "../src/core/project.ts";

function node(x: number, y: number, type: Node["type"] = "corner"): Node {
  return { x, y, inX: 0, inY: 0, outX: 0, outY: 0, type };
}

function polygon(points: [number, number][]): Contour {
  return { id: "shape", closed: true, nodes: points.map(([x, y]) => node(x, y)) };
}

test("rounds a right angle into two tangent nodes and a curve", () => {
  const source = polygon([[0, 0], [100, 0], [100, 100], [0, 100]]);
  source.nodes[0].cornerRadius = 20;
  assert.equal(isRoundableCorner(source, 0), true);
  assert.equal(maxCornerRadius(source, 0), 45);
  const rounded = roundContourCorners(source);
  assert.equal(rounded.nodes.length, 5);
  assert.equal(source.nodes.length, 4);
  assert.equal(source.nodes[0].x, 0);
  assert.equal(source.nodes[0].cornerRadius, 20);
  assert.ok(Math.abs(rounded.nodes[0].x) < 1e-6);
  assert.ok(Math.abs(rounded.nodes[0].y - 20) < 1e-6);
  assert.ok(Math.abs(rounded.nodes[1].x - 20) < 1e-6);
  assert.ok(Math.abs(rounded.nodes[1].y) < 1e-6);
});

test("clamps the radius to 45% of the shortest adjacent edge", () => {
  const source = polygon([[0, 0], [100, 0], [100, 20], [0, 20]]);
  source.nodes[0].cornerRadius = 1000;
  const rounded = roundContourCorners(source);
  assert.equal(rounded.nodes.length, 5);
  assert.ok(Math.abs(rounded.nodes[0].y - 9) < 1e-6);
  assert.ok(Math.abs(rounded.nodes[1].x - 9) < 1e-6);
});

test("supports acute and obtuse corners without NaN", () => {
  for (const points of [
    [[0, 0], [100, 0], [40, 30], [0, 70]] as [number, number][],
    [[0, 0], [100, 0], [120, 30], [0, 80]] as [number, number][],
  ]) {
    const source = polygon(points);
    source.nodes[1].cornerRadius = 12;
    assert.equal(isRoundableCorner(source, 1), true);
    const rounded = roundContourCorners(source);
    assert.equal(rounded.nodes.length, 5);
    assert.ok(rounded.nodes.every((n) => Number.isFinite(n.x) && Number.isFinite(n.y)));
  }
});

test("rounds a concave/reflex corner without invalid coordinates", () => {
  const source = polygon([[0, 0], [100, 0], [100, 100], [50, 50], [0, 100]]);
  source.nodes[3].cornerRadius = 12;
  assert.equal(isRoundableCorner(source, 3), true);
  const rounded = roundContourCorners(source);
  assert.equal(rounded.nodes.length, 6);
  assert.ok(rounded.nodes.every((n) => Number.isFinite(n.x) && Number.isFinite(n.y)));
});

test("does not round endpoints, curved neighbors, or radius zero", () => {
  const open: Contour = {
    id: "open",
    closed: false,
    nodes: [node(0, 0), node(50, 50), node(100, 0)],
  };
  open.nodes[0].cornerRadius = 10;
  assert.equal(isRoundableCorner(open, 0), false);
  assert.equal(roundContourCorners(open).nodes.length, 3);

  const curved = polygon([[0, 0], [100, 0], [100, 100], [0, 100]]);
  curved.nodes[0].outX = 12;
  curved.nodes[0].cornerRadius = 10;
  assert.equal(isRoundableCorner(curved, 0), false);
  assert.equal(roundContourCorners(curved).nodes.length, 4);

  const zero = polygon([[0, 0], [100, 0], [100, 100], [0, 100]]);
  assert.equal(roundContourCorners(zero).nodes.length, 4);
});

test("project serialization rounds and preserves corner radius", () => {
  const project = createEmptyProject("Radius");
  const master = project.masters[0];
  const glyph = project.glyphs.H;
  glyph.layers[master.id] = {
    width: 500,
    contours: [
      {
        id: "c",
        closed: true,
        nodes: [
          { ...node(0, 0), cornerRadius: 12.34567 },
          node(100, 0),
          node(100, 100),
          node(0, 100),
        ],
      },
    ],
    components: [],
    anchors: [],
  };
  const rounded = roundProject(project);
  assert.equal(rounded.glyphs.H.layers[master.id].contours[0].nodes[0].cornerRadius, 12.346);
});

test("interpolates corner radius and effective contours preserve source data", () => {
  const a = polygon([[0, 0], [100, 0], [100, 100], [0, 100]]);
  const b = polygon([[0, 0], [100, 0], [100, 100], [0, 100]]);
  a.nodes[0].cornerRadius = 10;
  b.nodes[0].cornerRadius = 30;
  const mid = interpolateLayer(
    { width: 500, contours: [a], components: [], anchors: [] },
    { width: 500, contours: [b], components: [], anchors: [] },
    0.5,
  );
  assert.equal(mid.contours[0].nodes[0].cornerRadius, 20);
  const effective = effectiveContours(mid.contours);
  assert.equal(effective[0].nodes.length, 5);
  assert.equal(mid.contours[0].nodes.length, 4);
  assert.equal(mid.contours[0].nodes[0].cornerRadius, 20);
});
