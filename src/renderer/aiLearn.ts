import type { Glyph, Project } from "../shared/types.ts";
import type { StyleAnalysis } from "../core/styleAnalyzer.ts";
import { analyzeStyleExamples, type StyleExample } from "../core/styleAnalyzer.ts";
import { getReferenceGlyph } from "./referenceFont.ts";

/** Load standard references and infer a local style from user-designed glyphs. */
export async function analyzeDesignedGlyphs(
  project: Project,
  masterId: string,
  glyphs: Glyph[],
): Promise<StyleAnalysis> {
  const examples: StyleExample[] = [];
  for (const glyph of glyphs.slice(0, 6)) {
    const layer = glyph.layers[masterId];
    const reference = await getReferenceGlyph(project, glyph, "auto");
    examples.push({
      name: glyph.name,
      category: glyph.category,
      contours: layer?.contours ?? [],
      width: layer?.width ?? 0,
      referenceContours: reference?.contours ?? [],
      referenceWidth: reference?.width ?? 0,
      referenceSource: reference?.source ?? "noto",
    });
  }
  return analyzeStyleExamples(examples, project.font.unitsPerEm);
}
