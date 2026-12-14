import type { AiStylePlan } from "../shared/ai.ts";
import type { Contour, Glyph, Project } from "../shared/types.ts";
import { generateStyledGlyph } from "../core/aiStyle.ts";
import { getReferenceGlyph } from "./referenceFont.ts";

export type AiBatchPreviewItem = {
  glyph: Glyph;
  contours: Contour[];
  width: number;
  source: "noto" | "roboto";
  sourceLabel: string;
};

export type AiBatchBuildResult = {
  items: AiBatchPreviewItem[];
  skipped: { name: string; reason: string }[];
  source: "noto" | "roboto" | "mixed";
};

/** Build styled contours in memory; nothing is written to the project. */
export async function buildAiBatchPreview(
  project: Project,
  masterId: string,
  glyphs: Glyph[],
  plan: AiStylePlan,
): Promise<AiBatchBuildResult> {
  const items: AiBatchPreviewItem[] = [];
  const skipped: { name: string; reason: string }[] = [];
  const sources = new Set<"noto" | "roboto">();
  for (const glyph of glyphs) {
    const reference = await getReferenceGlyph(project, glyph, "auto");
    if (!reference) {
      skipped.push({ name: glyph.name, reason: "标准参考字库无此字形" });
      continue;
    }
    sources.add(reference.source);
    const layer = glyph.layers[masterId];
    const targetWidth = layer?.width && layer.width > 0 ? layer.width : reference.width;
    const generated = generateStyledGlyph(
      reference.contours,
      reference.width,
      targetWidth,
      project.font.unitsPerEm,
      plan,
      `ai_${glyph.name.replace(/[^a-zA-Z0-9_-]/g, "_")}`,
    );
    items.push({
      glyph,
      contours: generated.contours,
      width: generated.width,
      source: reference.source,
      sourceLabel: reference.sourceLabel,
    });
  }
  const source = sources.size === 1 ? [...sources][0] : sources.size > 1 ? "mixed" : "noto";
  return { items, skipped, source };
}
