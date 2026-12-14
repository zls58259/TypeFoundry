import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import type { Glyph, Project } from "../src/shared/types.ts";
import { getReferenceGlyph } from "../src/renderer/referenceFont.ts";

const root = path.resolve(import.meta.dirname, "..");
const seedFiles: Record<string, string> = {
  "chinese-regular": path.join(root, "assets/seed/TypeFoundryCNSSeed-Regular.ttf"),
  "english-regular": path.join(root, "assets/sample/source/Roboto-Regular.ttf"),
  "english-bold": path.join(root, "assets/sample/source/Roboto-Bold.ttf"),
};

(globalThis as unknown as { window: unknown }).window = {
  typefoundry: {
    readSeed: async (kind: string) => new Uint8Array(fs.readFileSync(seedFiles[kind])),
  },
};

function fakeProject(upm: number): Project {
  return { font: { unitsPerEm: upm } } as Project;
}

function fakeGlyph(name: string, cp: number, category: Glyph["category"]): Glyph {
  return { name, unicodes: [cp], category, export: true, layers: {} };
}

test("reference font auto-selects Noto for CJK and Roboto for Latin", async () => {
  const cjk = await getReferenceGlyph(fakeProject(1000), fakeGlyph("uni6C38", 0x6c38, "Han"), "auto");
  assert.equal(cjk?.source, "noto");
  assert.equal(cjk?.sourceLabel, "Noto Sans SC");
  assert.ok((cjk?.contours.length ?? 0) > 0);
  assert.ok((cjk?.width ?? 0) > 0);

  const latin = await getReferenceGlyph(fakeProject(2048), fakeGlyph("A", 65, "Letter"), "auto");
  assert.equal(latin?.source, "roboto");
  assert.equal(latin?.sourceLabel, "Roboto");
  assert.ok((latin?.contours.length ?? 0) > 0);
});

test("reference font returns null for unencoded glyphs and missing codepoints", async () => {
  assert.equal(await getReferenceGlyph(fakeProject(1000), { ...fakeGlyph(".notdef", 0, "Other"), unicodes: [] }, "auto"), null);
  assert.equal(await getReferenceGlyph(fakeProject(1000), fakeGlyph("uniFFFF", 0xffff, "Other"), "noto"), null);
});
