import type { Glyph, Project } from "../shared/types.ts";
import { categoryForCodepoint, uid } from "./model.ts";
import { parseTTF } from "./ttf/parser.ts";
import { importAsMaster, projectFromParsedFont } from "./project.ts";
import { compatibilityReport } from "./interpolate.ts";

export type SampleBuildResult = {
  project: Project;
  regular: ReturnType<typeof parseTTF>;
  bold: ReturnType<typeof parseTTF>;
  compatible: number;
  incompatible: number;
};

const KERNING_SEEDS: [string, string, number][] = [
  ["A", "V", -96],
  ["A", "W", -72],
  ["A", "Y", -96],
  ["A", "T", -72],
  ["T", "o", -96],
  ["T", "a", -72],
  ["Y", "o", -96],
  ["L", "T", -96],
  ["L", "V", -96],
  ["P", ".", -96],
  ["F", ",", -72],
  ["r", ".", -48],
];

function findGlyphByCodepoint(project: Project, cp: number): Glyph | undefined {
  return Object.values(project.glyphs).find((g) => g.unicodes.includes(cp));
}

export function buildSampleProject(regularBytes: Uint8Array, boldBytes: Uint8Array): SampleBuildResult {
  const regular = parseTTF(regularBytes);
  const bold = parseTTF(boldBytes);

  const project = projectFromParsedFont(regular, {
    scope: "basic",
    familyName: "Type Foundry Sample",
    styleName: "Regular",
    weight: 400,
    metaName: "Type Foundry Sample",
  });

  project.meta.isSample = true;
  project.meta.sampleText = "Hamburgefontsiv";
  project.font.copyright =
    regular.names.copyright ||
    "Copyright 2011 The Roboto Project Authors. Sample outlines licensed under the SIL Open Font License 1.1.";
  project.font.license =
    "Type Foundry Sample is derived from Roboto (Copyright 2011 The Roboto Project Authors), licensed under the SIL Open Font License, Version 1.1. See assets/sample/OFL-Roboto.txt.";
  project.font.designer = regular.names.designer || "Christian Robertson (Roboto); demo by Type Foundry";

  importAsMaster(project, bold, { weight: 700, name: "Bold" });

  project.masters.sort((a, b) => a.weight - b.weight);
  project.instances = [
    { id: uid("i"), name: "Regular", styleName: "Regular", weight: 400 },
    { id: uid("i"), name: "Medium", styleName: "Medium", weight: 550 },
    { id: uid("i"), name: "Bold", styleName: "Bold", weight: 700 },
  ];

  for (const [leftCh, rightCh, value] of KERNING_SEEDS) {
    const left = findGlyphByCodepoint(project, leftCh.codePointAt(0)!);
    const right = findGlyphByCodepoint(project, rightCh.codePointAt(0)!);
    if (!left || !right) continue;
    const values: Record<string, number> = {};
    for (const m of project.masters) values[m.id] = value;
    project.kerning.push({ left: left.name, right: right.name, values });
  }

  // Keep a stable, character-oriented glyph order for the demo list.
  const unencoded = project.glyphOrder.filter((n) => !project.glyphs[n]?.unicodes.length);
  const encoded = project.glyphOrder
    .filter((n) => project.glyphs[n]?.unicodes.length)
    .sort((a, b) => project.glyphs[a].unicodes[0] - project.glyphs[b].unicodes[0]);
  project.glyphOrder = [".notdef", ...encoded, ...unencoded.filter((n) => n !== ".notdef")];

  for (const glyph of Object.values(project.glyphs)) {
    if (glyph.unicodes.length) glyph.category = categoryForCodepoint(glyph.unicodes[0]);
    glyph.export = true;
    // The bundled sample is a starting point, not user-authored work.
    if (glyph.edited == null) glyph.edited = false;
  }

  const report = compatibilityReport(project);
  return {
    project,
    regular,
    bold,
    compatible: report.compatible,
    incompatible: report.incompatible,
  };
}
