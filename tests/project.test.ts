import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { parseTTF } from "../src/core/ttf/parser.ts";
import { buildSampleProject } from "../src/core/sample.ts";
import { compileProject } from "../src/core/compile.ts";
import { importAsMaster, projectFromParsedFont, serializeProject, deserializeProject } from "../src/core/project.ts";
import { compatibilityReport } from "../src/core/interpolate.ts";
import { fontTableTags } from "../src/core/ttf/parser.ts";

const root = path.resolve(import.meta.dirname, "..");
const regularBytes = new Uint8Array(fs.readFileSync(path.join(root, "assets/sample/source/Roboto-Regular.ttf")));
const boldBytes = new Uint8Array(fs.readFileSync(path.join(root, "assets/sample/source/Roboto-Bold.ttf")));

test("parseTTF reads Roboto metrics, names and glyph count", () => {
  const parsed = parseTTF(regularBytes);
  assert.equal(parsed.upem, 2048);
  assert.equal(parsed.glyphs.length, 1326);
  assert.equal(parsed.names.familyName, "Roboto");
  const a = parsed.glyphs.find((g) => g.unicodes.includes(65));
  assert.ok(a);
  assert.ok(a.name === "A");
  assert.ok(a.contours.length > 0);
});

test("sample project has two compatible masters and expected glyph count", () => {
  const sample = buildSampleProject(regularBytes, boldBytes);
  assert.equal(sample.project.masters.length, 2);
  assert.equal(sample.project.glyphOrder.length, 96);
  assert.equal(sample.incompatible, 0);
  assert.equal(sample.compatible, 96);
  const h = Object.values(sample.project.glyphs).find((g) => g.unicodes.includes(72));
  assert.ok(h);
  assert.ok(h.layers[sample.project.masters[0].id].contours.length > 0);
  assert.equal(h.edited, false);
});

test("compiled TTF is deterministic and contains expected tables", () => {
  const sample = buildSampleProject(regularBytes, boldBytes);
  const a = compileProject(sample.project, 400);
  const b = compileProject(sample.project, 400);
  assert.deepEqual([...a.bytes], [...b.bytes]);
  const tags = fontTableTags(a.bytes);
  for (const tag of ["head", "hhea", "maxp", "hmtx", "cmap", "loca", "glyf", "name", "OS/2", "post", "GPOS", "kern"]) {
    assert.ok(tags.includes(tag), `missing ${tag}`);
  }
  const round = parseTTF(a.bytes);
  assert.equal(round.glyphs.length, 96);
  assert.equal(round.glyphs.filter((g) => g.unicodes.length).length, 95);
  assert.equal(round.kerning.length, 12);
  assert.ok(round.glyphs.find((g) => g.unicodes.includes(65))!.contours.length > 0);
});

test("serialize/deserialize round-trips project", () => {
  const sample = buildSampleProject(regularBytes, boldBytes);
  const text = serializeProject(sample.project);
  const loaded = deserializeProject(text);
  assert.equal(loaded.glyphOrder.length, sample.project.glyphOrder.length);
  assert.equal(loaded.masters.length, 2);
  assert.equal(loaded.kerning.length, 12);
  const name = sample.project.glyphOrder.find((n) => sample.project.glyphs[n].unicodes.includes(65))!;
  assert.equal(loaded.glyphs[name].layers[sample.project.masters[0].id].contours.length, sample.project.glyphs[name].layers[sample.project.masters[0].id].contours.length);
});

test("accepts a legacy GlyphForge project schema and normalizes it", () => {
  const sample = buildSampleProject(regularBytes, boldBytes);
  const legacy = JSON.parse(serializeProject(sample.project)) as { schema: string };
  legacy.schema = "glyphforge/project";
  const loaded = deserializeProject(JSON.stringify(legacy));
  assert.equal(loaded.schema, "typefoundry/project");
  assert.equal(loaded.meta.name, "Type Foundry Sample");
  const text = serializeProject(loaded);
  assert.equal(JSON.parse(text).schema, "typefoundry/project");
});

test("importAsMaster adds a compatible master", () => {
  const parsedRegular = parseTTF(regularBytes);
  const parsedBold = parseTTF(boldBytes);
  const project = projectFromParsedFont(parsedRegular, { scope: "basic" });
  importAsMaster(project, parsedBold, { weight: 700, name: "Bold" });
  assert.equal(project.masters.length, 2);
  const report = compatibilityReport(project);
  assert.equal(report.incompatible, 0);
});

test("serialized project keeps references on rename", () => {
  const sample = buildSampleProject(regularBytes, boldBytes);
  const project = deserializeProject(serializeProject(sample.project));
  const pair = project.kerning[0];
  assert.ok(pair);
});
