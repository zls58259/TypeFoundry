import test from "node:test";
import assert from "node:assert/strict";
import { compatibilityReport, findBracket, interpolateKerning, interpolateLayer, layerAt } from "../src/core/interpolate.ts";
import { createGlyph, createEmptyProject, makeMaster, emptyLayer, createNode, createContour, uid } from "../src/core/model.ts";
import type { Layer, Project } from "../src/shared/types.ts";

function layer(contours: number, nodes: number, width = 500): Layer {
  return {
    width,
    contours: Array.from({ length: contours }, (_, i) => ({
      id: `c${i}`,
      closed: true,
      nodes: Array.from({ length: nodes }, (_, j) => createNode(j * 100, i * 100)),
    })),
    components: [],
    anchors: [{ id: "a1", name: "top", x: 10, y: 20 }],
  };
}

test("findBracket selects neighboring masters and clamps", () => {
  const m1 = makeMaster("Regular", 400);
  const m2 = makeMaster("Bold", 700);
  assert.deepEqual(findBracket([m1, m2], 550), { lower: m1, upper: m2, t: 0.5 });
  assert.equal(findBracket([m1, m2], 100)?.t, 0);
  assert.equal(findBracket([m1, m2], 900)?.t, 0);
});

test("interpolateLayer lerps nodes and width", () => {
  const a = layer(1, 2, 400);
  const b = layer(1, 2, 600);
  a.contours[0].nodes[0].x = 0;
  b.contours[0].nodes[0].x = 100;
  const mid = interpolateLayer(a, b, 0.5);
  assert.equal(mid.width, 500);
  assert.equal(mid.contours[0].nodes[0].x, 50);
  assert.equal(mid.anchors[0].x, 10);
});

test("layerAt interpolates compatible masters and falls back otherwise", () => {
  const m1 = makeMaster("Regular", 400);
  const m2 = makeMaster("Bold", 700);
  const project = createEmptyProject("T");
  project.masters = [m1, m2];
  const glyph = createGlyph("A", project.masters, [65]);
  glyph.layers[m1.id] = layer(1, 2, 400);
  glyph.layers[m2.id] = layer(1, 2, 600);
  glyph.layers[m1.id].contours[0].nodes[1].x = 200;
  glyph.layers[m2.id].contours[0].nodes[1].x = 400;
  const mid = layerAt(glyph, project.masters, 550);
  assert.equal(mid.fallback, false);
  assert.equal(mid.layer.width, 500);
  assert.equal(mid.layer.contours[0].nodes[1].x, 300);
  glyph.layers[m2.id].contours[0].nodes.push(createNode(1, 1));
  const fallback = layerAt(glyph, project.masters, 650);
  assert.equal(fallback.fallback, true);
});

test("compatibilityReport counts compatible glyphs", () => {
  const m1 = makeMaster("Regular", 400);
  const m2 = makeMaster("Bold", 700);
  const project = createEmptyProject("T");
  project.masters = [m1, m2];
  project.glyphs = {};
  project.glyphOrder = [];
  for (const [name, contourCount, nodeCount] of [["A", 1, 4], ["B", 1, 5], ["C", 2, 4]] as const) {
    const g = createGlyph(name, project.masters, [name.charCodeAt(0)]);
    g.layers[m1.id] = layer(contourCount, nodeCount);
    g.layers[m2.id] = layer(contourCount, nodeCount);
    project.glyphs[name] = g;
    project.glyphOrder.push(name);
  }
  project.glyphs.B.layers[m2.id].contours[0].nodes.push(createNode(1, 1));
  const report = compatibilityReport(project);
  assert.equal(report.total, 3);
  assert.equal(report.compatible, 2);
  assert.equal(report.incompatible, 1);
});

test("interpolateKerning blends master values", () => {
  const m1 = makeMaster("Regular", 400);
  const m2 = makeMaster("Bold", 700);
  const project = createEmptyProject("T");
  project.masters = [m1, m2];
  project.kerning = [{ left: "A", right: "V", values: { [m1.id]: -100, [m2.id]: -200 } }];
  const map = interpolateKerning(project, 550);
  assert.equal(map.get("A\u0000V"), -150);
});
