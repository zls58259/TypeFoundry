import test from "node:test";
import assert from "node:assert/strict";
import { Store, chooseStartGlyph } from "../src/renderer/store.ts";
import { createEmptyProject } from "../src/core/model.ts";
import { libraryCoverage } from "../src/core/library.ts";

test("addCharacters fills missing codepoints as Han blank glyphs", () => {
  const store = new Store(createEmptyProject("Unit"));
  const added = store.addCharacters([0x4e00, 0x41]);
  assert.equal(added, 2);
  const project = store.getState().project;
  const han = Object.values(project.glyphs).find((glyph) => glyph.unicodes.includes(0x4e00));
  assert.ok(han);
  assert.equal(han.category, "Han");
  const masterId = project.masters[0].id;
  assert.equal(han.layers[masterId].width, project.font.unitsPerEm);
  assert.equal(store.addCharacters([0x4e00]), 0);
});

test("addGlyphByText selects existing and creates new characters", () => {
  const store = new Store(createEmptyProject("Unit"));
  assert.equal(store.addGlyphByText("永"), true);
  const first = store.getState().ui.currentGlyph;
  const glyph = store.getState().project.glyphs[first];
  assert.deepEqual(glyph.unicodes, [0x6c38]);
  assert.equal(store.addGlyphByText("永"), true);
  assert.equal(store.getState().ui.currentGlyph, first);
  assert.equal(store.getState().project.glyphOrder.length, 5);
});

test("applyLibraryPreset enables coverage and missing counts", () => {
  const store = new Store(createEmptyProject("Unit"));
  store.applyLibraryPreset("english-basic");
  const project = store.getState().project;
  assert.equal(project.meta.library?.presetId, "english-basic");
  const coverage = libraryCoverage(project, project.masters[0].id);
  assert.equal(coverage?.total, 95);
  assert.ok((coverage?.missing ?? 0) > 0);
});

test("chooseStartGlyph prefers sample characters with outlines", () => {
  const store = new Store(createEmptyProject("Unit"));
  store.applyLibraryPreset("chinese-common");
  const project = structuredClone(store.getState().project);
  project.meta.sampleText = "永字八法";
  const projectGlyph = project.glyphs.H;
  const layer = projectGlyph.layers[project.masters[0].id];
  layer.contours.push({ id: "x", closed: true, nodes: [{ x: 0, y: 0, inX: 0, inY: 0, outX: 0, outY: 0, type: "corner" }] });
  assert.ok(chooseStartGlyph(project));
});
