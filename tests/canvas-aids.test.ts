import test from "node:test";
import assert from "node:assert/strict";
import { createGlyph, createEmptyProject } from "../src/core/model.ts";
import { createLibraryProject, isGlyphEdited, libraryCoverage } from "../src/core/library.ts";
import { deserializeProject, serializeProject } from "../src/core/project.ts";
import { Store } from "../src/renderer/store.ts";

test("new library seeds are unedited and blank glyphs stay unedited", () => {
  const created = createLibraryProject({
    presetId: "blank",
    useSeed: false,
    seedMode: "none",
    familyName: "Aids",
    customCodepoints: [0x4e00, 0x41],
  });
  const project = created.project;
  assert.equal(project.glyphs["uni4E00"].edited, false);
  assert.equal(project.glyphs.A.edited, false);
  const coverage = libraryCoverage(project, project.masters[0].id);
  assert.equal(coverage?.edited, 0);
  assert.equal(coverage?.unedited, 2);
});

test("layer edits mark a glyph edited and undo restores the flag", () => {
  const created = createLibraryProject({
    presetId: "blank",
    useSeed: false,
    seedMode: "none",
    familyName: "Aids",
    customCodepoints: [0x4e00],
  });
  const store = new Store(created.project);
  const glyphName = store.getState().project.glyphOrder[1];
  store.setCurrentGlyph(glyphName);
  assert.equal(store.currentGlyph()?.edited, false);
  store.setGlyphWidth(876);
  assert.equal(store.currentGlyph()?.edited, true);
  store.undo();
  assert.equal(store.currentGlyph()?.edited, false);
});

test("legacy glyphs without an edited flag fall back to content", () => {
  const project = createEmptyProject("Legacy");
  const master = project.masters[0].id;
  const glyph = createGlyph("test", project.masters, [0x41]);
  glyph.layers[master].contours.push({
    id: "ct_test",
    closed: false,
    nodes: [{ x: 0, y: 0, inX: 0, inY: 0, outX: 0, outY: 0, type: "corner" }],
  });
  assert.equal(isGlyphEdited(glyph, master), true);
  glyph.edited = false;
  assert.equal(isGlyphEdited(glyph, master), false);
  glyph.edited = undefined;
  glyph.layers[master].contours = [];
  assert.equal(isGlyphEdited(glyph, master), false);
});

test("edited flags survive project serialization", () => {
  const created = createLibraryProject({
    presetId: "blank",
    useSeed: false,
    seedMode: "none",
    familyName: "Aids",
    customCodepoints: [0x4e00],
  });
  const project = created.project;
  const glyph = project.glyphs["uni4E00"];
  glyph.edited = true;
  const roundTrip = deserializeProject(serializeProject(project));
  assert.equal(roundTrip.glyphs["uni4E00"].edited, true);
});
