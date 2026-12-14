import type { AiStylePlan } from "../shared/ai.ts";
import type { Contour, Glyph, Project } from "../shared/types.ts";
import type { Bounds } from "./geometry.ts";
import { transformContour } from "./geometry.ts";
import { isDrawn, isGlyphEdited } from "./library.ts";
import { offsetContours } from "./outlineOffset.ts";

export const AI_STYLE_LIMITS = {
  weight: [0, 1] as const,
  width: [0.85, 1.15] as const,
  slant: [-12, 12] as const,
  verticalScale: [0.92, 1.08] as const,
  baselineShift: [-0.02, 0.02] as const,
  tracking: [-0.04, 0.04] as const,
};

export const DEFAULT_AI_STYLE: AiStylePlan = {
  name: "AI Style",
  description: "",
  weight: 0.5,
  width: 1,
  slant: 0,
  verticalScale: 1,
  baselineShift: 0,
  tracking: 0,
};

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function extractJsonObject(text: string): string | null {
  const trimmed = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "");
  const start = trimmed.indexOf("{");
  if (start < 0) return null;
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = start; i < trimmed.length; i++) {
    const ch = trimmed[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === "{") depth++;
    else if (ch === "}") {
      depth--;
      if (depth === 0) return trimmed.slice(start, i + 1);
    }
  }
  return null;
}

/** Parse untrusted AI output into a bounded, safe style plan. */
export function parseAiStylePlan(text: string): AiStylePlan {
  const json = extractJsonObject(text);
  if (!json) throw new Error("AI 返回内容不是 JSON 对象");
  let raw: Record<string, unknown>;
  try {
    raw = JSON.parse(json) as Record<string, unknown>;
  } catch {
    throw new Error("AI 返回的 JSON 无法解析");
  }
  const number = (key: string): number => {
    const value = raw[key];
    if (typeof value !== "number" || !Number.isFinite(value)) throw new Error(`AI 方案缺少有效字段：${key}`);
    return value;
  };
  const weight = number("weight");
  const width = number("width");
  const slant = number("slant");
  const verticalScale = number("verticalScale");
  const baselineShift = number("baselineShift");
  const tracking = number("tracking");
  const name = typeof raw.name === "string" && raw.name.trim() ? raw.name.trim().slice(0, 40) : "AI Style";
  const description = typeof raw.description === "string" ? raw.description.trim().slice(0, 240) : "";
  return {
    name,
    description,
    weight: clamp(weight, ...AI_STYLE_LIMITS.weight),
    width: clamp(width, ...AI_STYLE_LIMITS.width),
    slant: clamp(slant, ...AI_STYLE_LIMITS.slant),
    verticalScale: clamp(verticalScale, ...AI_STYLE_LIMITS.verticalScale),
    baselineShift: clamp(baselineShift, ...AI_STYLE_LIMITS.baselineShift),
    tracking: clamp(tracking, ...AI_STYLE_LIMITS.tracking),
  };
}

export type GeneratedStyleGlyph = {
  contours: Contour[];
  width: number;
  weightDelta: number;
};

function boundsOf(contours: Contour[]): Bounds {
  const bounds: Bounds = { xMin: Infinity, yMin: Infinity, xMax: -Infinity, yMax: -Infinity, empty: true };
  for (const contour of contours) {
    for (const node of contour.nodes) {
      bounds.xMin = Math.min(bounds.xMin, node.x);
      bounds.yMin = Math.min(bounds.yMin, node.y);
      bounds.xMax = Math.max(bounds.xMax, node.x);
      bounds.yMax = Math.max(bounds.yMax, node.y);
      bounds.empty = false;
    }
  }
  return bounds;
}

/**
 * Turn a standard reference glyph into a styled vector glyph.
 * Weight is a real contour offset; width/slant/vertical/tracking are affine.
 */
export function generateStyledGlyph(
  referenceContours: Contour[],
  referenceWidth: number,
  targetWidth: number,
  upm: number,
  plan: AiStylePlan,
  idPrefix = "ai",
): GeneratedStyleGlyph {
  const weightDelta = (plan.weight - 0.5) * 0.08 * upm;
  const offset = offsetContours(referenceContours, weightDelta, upm);
  const baseWidth = targetWidth > 0 ? targetWidth : referenceWidth;
  const advance = Math.max(1, Math.round(baseWidth + plan.tracking * upm));
  const tan = Math.tan((plan.slant * Math.PI) / 180);
  const fit = referenceWidth > 0 ? baseWidth / referenceWidth : 1;
  const matrix = {
    a: fit * plan.width,
    b: 0,
    c: tan,
    d: plan.verticalScale,
    e: 0,
    f: plan.baselineShift * upm,
  };
  const transformed = offset.map((contour) => transformContour(contour, matrix));
  const bounds = boundsOf(transformed);
  const dx = bounds.empty ? 0 : advance / 2 - (bounds.xMin + bounds.xMax) / 2;
  const contours = transformed.map((contour, index) => ({
    ...contour,
    id: `${idPrefix}_${index}`,
    nodes: contour.nodes.map((node) => ({ ...node, x: node.x + dx })),
  }));
  return { contours, width: advance, weightDelta };
}

export type AiTargetSelection = {
  glyphs: Glyph[];
  skipped: { name: string; reason: "notdef" | "space" | "no-unicode" | "drawn" | "missing" }[];
};

/** Validate which existing glyphs a batch may replace. Reference availability is checked later. */
export function selectAiTargets(
  project: Project,
  masterId: string,
  names: string[],
  allowOverwrite: boolean,
): AiTargetSelection {
  const seen = new Set<string>();
  const glyphs: Glyph[] = [];
  const skipped: AiTargetSelection["skipped"] = [];
  for (const name of names) {
    if (seen.has(name)) continue;
    seen.add(name);
    const glyph = project.glyphs[name];
    if (!glyph) {
      skipped.push({ name, reason: "missing" });
      continue;
    }
    if (name === ".notdef") {
      skipped.push({ name, reason: "notdef" });
      continue;
    }
    if (!glyph.unicodes.length) {
      skipped.push({ name, reason: "no-unicode" });
      continue;
    }
    if (glyph.category === "Separator" || glyph.unicodes.every((cp) => cp === 0x20)) {
      skipped.push({ name, reason: "space" });
      continue;
    }
    const layer = glyph.layers[masterId];
    const hasContent = layer ? isDrawn(glyph, masterId) : false;
    if (hasContent && !allowOverwrite) {
      skipped.push({ name, reason: "drawn" });
      continue;
    }
    glyphs.push(glyph);
  }
  return { glyphs, skipped };
}

export function buildAutoPreviewText(
  sampleText: string,
  currentGlyph: Glyph | undefined,
  lastAiChars: number[],
): string {
  const generated = lastAiChars
    .map((cp) => {
      try {
        return String.fromCodePoint(cp);
      } catch {
        return "";
      }
    })
    .join("")
    .slice(0, 24);
  const current = currentGlyph?.unicodes.length
    ? String.fromCodePoint(currentGlyph.unicodes[0])
    : "";
  const head = generated || current;
  const sample = sampleText || "Hamburgefontsiv";
  const text = head && !sample.startsWith(head) ? `${head} · ${sample}` : sample;
  return text.slice(0, 80);
}

export function isAiStyleUseful(plan: AiStylePlan): boolean {
  return (
    Math.abs(plan.weight - 0.5) > 0.01 ||
    Math.abs(plan.width - 1) > 0.005 ||
    Math.abs(plan.slant) > 0.1 ||
    Math.abs(plan.verticalScale - 1) > 0.005 ||
    Math.abs(plan.baselineShift) > 0.0005 ||
    Math.abs(plan.tracking) > 0.0005
  );
}

// Keep isGlyphEdited exported for callers that need the same target semantics.
export { isGlyphEdited };
