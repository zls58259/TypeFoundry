import test from "node:test";
import assert from "node:assert/strict";
import { addKerningPair, createEmptyProject, createGlyph, deleteGlyph, makeMaster, renameGlyph, scaleProjectUpem } from "../src/core/model.ts";

test("renameGlyph updates components and kerning", () => {
  const project = createEmptyProject("T");
  const m = project.masters[0];
  project.glyphs.A = createGlyph("A", project.masters, [65]);
  project.glyphs.V = createGlyph("V", project.masters, [86]);
  project.glyphOrder.push("A", "V");
  project.glyphs.A.layers[m.id].components.push({ id: "cp1", ref: "V", a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 });
  project.kerning.push({ left: "A", right: "V", values: { [m.id]: -60 } });
  renameGlyph(project, "V", "W");
  assert.ok(project.glyphs.W);
  assert.equal(project.glyphs.A.layers[m.id].components[0].ref, "W");
  assert.equal(project.kerning[0].right, "W");
});

test("deleteGlyph removes kerning and components", () => {
  const project = createEmptyProject("T");
  const m = project.masters[0];
  project.glyphs.A = createGlyph("A", project.masters, [65]);
  project.glyphs.V = createGlyph("V", project.masters, [86]);
  project.glyphOrder.push("A", "V");
  project.glyphs.A.layers[m.id].components.push({ id: "cp1", ref: "V", a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 });
  addKerningPair(project, "A", "V", -50);
  deleteGlyph(project, "V");
  assert.equal(project.glyphs.V, undefined);
  assert.equal(project.glyphs.A.layers[m.id].components.length, 0);
  assert.equal(project.kerning.length, 0);
});

test("scaleProjectUpem scales geometry and metrics", () => {
  const project = createEmptyProject("T");
  const m = project.masters[0];
  const layer = project.glyphs.H.layers[m.id];
  layer.contours.push({
    id: "c",
    closed: true,
    nodes: [{ x: 100, y: 200, inX: 10, inY: 0, outX: 0, outY: 10, type: "corner" }],
  });
  layer.anchors.push({ id: "a", name: "top", x: 50, y: 60 });
  project.kerning.push({ left: "H", right: "o", values: { [m.id]: -40 } });
  scaleProjectUpem(project, 2048);
  assert.equal(project.font.unitsPerEm, 2048);
  assert.equal(layer.contours[0].nodes[0].x, 204.8);
  assert.equal(layer.anchors[0].x, 102.4);
  assert.equal(project.kerning[0].values[m.id], -82);
});

test("master ordering helper", () => {
  const m1 = makeMaster("Regular", 400);
  const m2 = makeMaster("Bold", 700);
  assert.ok(m1.id !== m2.id);
});
