import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  GB2312_ALL,
  GB2312_HANZI,
  GB2312_LEVEL1,
  ENGLISH_BASIC,
  ENGLISH_EXTENDED,
  LIBRARY_PRESETS,
  parseCharacterSetInput,
  presetById,
  presetCodepoints,
} from "../src/core/charsets.ts";
import { CJK_STARTER_TEXT, createLibraryProject, libraryCoverage, libraryCodepoints } from "../src/core/library.ts";
import { parseTTF } from "../src/core/ttf/parser.ts";
import { compileProject } from "../src/core/compile.ts";
import { serializeProject } from "../src/core/project.ts";
import { createEmptyProject } from "../src/core/model.ts";

const root = path.resolve(import.meta.dirname, "..");
const cnSeed = path.join(root, "assets/seed/TypeFoundryCNSSeed-Regular.ttf");
const robotoRegular = path.join(root, "assets/sample/source/Roboto-Regular.ttf");
const robotoBold = path.join(root, "assets/sample/source/Roboto-Bold.ttf");

function readFont(file: string) {
  return parseTTF(new Uint8Array(fs.readFileSync(file)));
}

test("character set counts and presets", () => {
  assert.equal([...ENGLISH_BASIC].length, 95);
  assert.equal([...ENGLISH_EXTENDED].length, 432);
  assert.equal([...GB2312_ALL].length, 7445);
  assert.equal([...GB2312_HANZI].length, 6763);
  assert.equal([...GB2312_LEVEL1].length, 3755);
  assert.equal(presetById("chinese-gb2312").chars.length, 7540);
  assert.equal(presetById("chinese-common").chars.length, 4532);
  assert.equal(LIBRARY_PRESETS.length, 5);
});

test("parseCharacterSetInput handles chars, ranges and hex", () => {
  const cps = parseCharacterSetInput("永 字 U+4E00-U+4E02 0041-0042");
  assert.ok(cps.includes("永".codePointAt(0)!));
  assert.ok(cps.includes("字".codePointAt(0)!));
  assert.ok(cps.includes(0x4e00) && cps.includes(0x4e01) && cps.includes(0x4e02));
  assert.ok(cps.includes(65) && cps.includes(66));
});

test("blank Chinese library has full GB2312 repertoire and no outlines", () => {
  const created = createLibraryProject({
    presetId: "chinese-common",
    useSeed: false,
    seedMode: "none",
    familyName: "Blank CN",
  });
  assert.equal(created.project.glyphOrder.length, 4533);
  assert.equal(created.project.masters.length, 1);
  const coverage = libraryCoverage(created.project, created.project.masters[0].id);
  assert.ok(coverage);
  assert.equal(coverage!.total, 4532);
  assert.equal(coverage!.present, 4532);
  assert.equal(coverage!.byCategory.Han.total, 3755);
  assert.equal(coverage!.byCategory.Han.drawn, 0);
  assert.equal(created.project.glyphs["uni4E00"].category, "Han");
  assert.equal(created.project.glyphs["uni4E00"].layers[created.project.masters[0].id].width, 1000);
  const font = compileProject(created.project, 400);
  assert.equal(font.stats.glyphCount, 4533);
  assert.ok(font.stats.bytes > 100000);
});

test("Noto sample seed creates a lightweight editable Chinese library", () => {
  const noto = readFont(cnSeed);
  const created = createLibraryProject(
    { presetId: "chinese-common", useSeed: true, seedMode: "sample", familyName: "CN Sample" },
    { regular: noto },
  );
  assert.equal(created.project.glyphOrder.length, 4533);
  assert.ok(created.seededCount >= 20);
  const coverage = libraryCoverage(created.project, created.project.masters[0].id);
  assert.ok(coverage);
  assert.ok(coverage!.drawn >= 20);
  assert.ok(coverage!.drawn < 100);
  const yong = Object.values(created.project.glyphs).find((g) => g.unicodes.includes(0x6c38));
  assert.ok(yong);
  assert.ok(yong.layers[created.project.masters[0].id].contours.length > 0);
  const json = serializeProject(created.project);
  assert.ok(json.length < 3 * 1024 * 1024, `project is too large: ${json.length}`);
  const font = compileProject(created.project, 400);
  assert.equal(font.stats.cmapCount, 4532);
  assert.ok(font.stats.bytes > 100000);
});

test("Roboto seed creates an English library with two masters", () => {
  const regular = readFont(robotoRegular);
  const bold = readFont(robotoBold);
  const created = createLibraryProject(
    { presetId: "english-basic", useSeed: true, seedMode: "full", secondMaster: true, familyName: "EN Sample" },
    { regular, bold },
  );
  assert.equal(created.project.glyphOrder.length, 96);
  assert.equal(created.project.masters.length, 2);
  assert.equal(created.project.masters[1].weight, 700);
  const coverage = libraryCoverage(created.project, created.project.masters[0].id);
  assert.ok(coverage);
  assert.equal(coverage!.total, 95);
  assert.equal(coverage!.drawn, 95);
  assert.equal(created.project.glyphs.H.unicodes[0], 72);
  assert.ok(created.project.glyphs.H.layers[created.project.masters[1].id].contours.length > 0);
  const font = compileProject(created.project, 550);
  assert.equal(font.stats.glyphCount, 96);
});

test("custom character set is stored for coverage", () => {
  const created = createLibraryProject({
    presetId: "blank",
    useSeed: false,
    seedMode: "none",
    familyName: "Custom",
    customCodepoints: [0x41, 0x6c38, 0x6c38],
  });
  assert.equal(created.project.glyphOrder.length, 3);
  assert.deepEqual(libraryCodepoints(created.project), [65, 0x6c38]);
  assert.equal(created.project.meta.library?.customCodepoints?.length, 2);
  const coverage = libraryCoverage(created.project, created.project.masters[0].id);
  assert.equal(coverage?.total, 2);
});

test("sample text characters are seeded in sample mode", () => {
  const noto = readFont(cnSeed);
  const created = createLibraryProject(
    { presetId: "chinese-common", useSeed: true, seedMode: "sample", familyName: "CN Text" },
    { regular: noto },
  );
  const masterId = created.project.masters[0].id;
  for (const ch of "永字八法你好世界") {
    const glyph = Object.values(created.project.glyphs).find((g) => g.unicodes.includes(ch.codePointAt(0)!));
    assert.ok(glyph, ch);
    assert.ok(glyph.layers[masterId].contours.length > 0, ch);
  }
  assert.ok([...CJK_STARTER_TEXT].length > 20);
});

test("apply preset to an existing project enables coverage", () => {
  const project = createEmptyProject("Existing");
  project.meta.library = {
    presetId: "english-basic",
    presetLabel: presetById("english-basic").label,
    charsetCount: 95,
    seed: "custom",
    createdAt: new Date().toISOString(),
  };
  const coverage = libraryCoverage(project, project.masters[0].id);
  assert.equal(coverage?.total, 95);
  assert.ok((coverage?.missing ?? 0) > 0);
});
