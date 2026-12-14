import type { AiStyleMetrics, AiStylePlan } from "../shared/ai.ts";
import type { Contour } from "../shared/types.ts";
import { AI_STYLE_LIMITS } from "./aiStyle.ts";
import { contourArea, contourBounds, flattenContour } from "./geometry.ts";

export type StyleExample = {
  name: string;
  category: string;
  contours: Contour[];
  width: number;
  referenceContours: Contour[];
  referenceWidth: number;
  referenceSource: "noto" | "roboto";
};

export type StyleAnalysis = {
  metrics: AiStyleMetrics;
  plan: AiStylePlan;
  used: string[];
  skipped: { name: string; reason: string }[];
};

type Bounds = { xMin: number; yMin: number; xMax: number; yMax: number; empty: boolean };

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function round(value: number, digits = 4): number {
  const power = 10 ** digits;
  return Math.round(value * power) / power;
}

function unionBounds(contours: Contour[]): Bounds {
  const out: Bounds = { xMin: Infinity, yMin: Infinity, xMax: -Infinity, yMax: -Infinity, empty: true };
  for (const contour of contours) {
    const b = contourBounds(contour);
    if (b.empty) continue;
    out.xMin = Math.min(out.xMin, b.xMin);
    out.yMin = Math.min(out.yMin, b.yMin);
    out.xMax = Math.max(out.xMax, b.xMax);
    out.yMax = Math.max(out.yMax, b.yMax);
    out.empty = false;
  }
  return out;
}

function netArea(contours: Contour[]): number {
  return Math.abs(contours.reduce((sum, contour) => sum + contourArea(contour), 0));
}

function perimeter(contours: Contour[]): number {
  let total = 0;
  for (const contour of contours) {
    const points = flattenContour(contour, 10);
    for (let i = 1; i < points.length; i++) {
      total += Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
    }
    if (contour.closed && points.length > 2) {
      total += Math.hypot(points[0].x - points[points.length - 1].x, points[0].y - points[points.length - 1].y);
    }
  }
  return total;
}

function median(values: number[]): number {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function measure(contours: Contour[], width: number): {
  area: number;
  perimeter: number;
  stroke: number;
  width: number;
  height: number;
  yMin: number;
  advance: number;
} | null {
  const bounds = unionBounds(contours);
  const area = netArea(contours);
  const per = perimeter(contours);
  if (bounds.empty || area <= 1 || per <= 1) return null;
  return {
    area,
    perimeter: per,
    stroke: (2 * area) / per,
    width: bounds.xMax - bounds.xMin,
    height: bounds.yMax - bounds.yMin,
    yMin: bounds.yMin,
    advance: width > 0 ? width : bounds.xMax - bounds.xMin,
  };
}

/** Infer a bounded style plan from measurable properties of designed examples. */
export function analyzeStyleExamples(examples: StyleExample[], upm: number): StyleAnalysis {
  const skipped: StyleAnalysis["skipped"] = [];
  const strokeRatios: number[] = [];
  const widthRatios: number[] = [];
  const heightRatios: number[] = [];
  const advanceRatios: number[] = [];
  const baselineDeltas: number[] = [];
  const used: string[] = [];
  const categories = new Set<string>();
  const sources = new Set<"noto" | "roboto">();

  for (const example of examples) {
    if (!example.contours.length) {
      skipped.push({ name: example.name, reason: "空轮廓" });
      continue;
    }
    if (!example.referenceContours.length) {
      skipped.push({ name: example.name, reason: "无标准参考" });
      continue;
    }
    const user = measure(example.contours, example.width);
    const ref = measure(example.referenceContours, example.referenceWidth);
    if (!user || !ref || user.stroke <= 0 || ref.stroke <= 0) {
      skipped.push({ name: example.name, reason: "轮廓面积/周长无效" });
      continue;
    }
    strokeRatios.push(user.stroke / ref.stroke);
    if (ref.width > 0) widthRatios.push(user.width / ref.width);
    if (ref.height > 0) heightRatios.push(user.height / ref.height);
    if (ref.advance > 0) advanceRatios.push(user.advance / ref.advance);
    baselineDeltas.push((user.yMin - ref.yMin) / upm);
    used.push(example.name);
    categories.add(example.category);
    sources.add(example.referenceSource);
  }

  if (!used.length) {
    const reasons = skipped.map((s) => `${s.name}: ${s.reason}`).join("；");
    throw new Error(`没有可分析的已设计字形${reasons ? `（${reasons}）` : "，请先绘制或编辑至少一个字"}。`);
  }

  const metrics: AiStyleMetrics = {
    count: used.length,
    strokeRatio: round(median(strokeRatios)),
    widthRatio: round(median(widthRatios) || 1),
    heightRatio: round(median(heightRatios) || 1),
    advanceRatio: round(median(advanceRatios) || 1),
    baselineDelta: round(median(baselineDeltas)),
    categories: [...categories].sort(),
    sources: [...sources],
  };
  return { metrics, plan: metricsToStylePlan(metrics), used, skipped };
}

/** Convert measured ratios to the same bounded style plan the AI returns. */
export function metricsToStylePlan(metrics: AiStyleMetrics): AiStylePlan {
  const weight = clamp(0.5 + (metrics.strokeRatio - 1) * 0.45, ...AI_STYLE_LIMITS.weight);
  const width = clamp(metrics.widthRatio || 1, ...AI_STYLE_LIMITS.width);
  const verticalScale = clamp(metrics.heightRatio || 1, ...AI_STYLE_LIMITS.verticalScale);
  const baselineShift = clamp(metrics.baselineDelta || 0, ...AI_STYLE_LIMITS.baselineShift);
  const tracking = clamp((metrics.advanceRatio || 1) - 1, ...AI_STYLE_LIMITS.tracking);
  return {
    name: `学习风格 · ${metrics.count} 字`,
    description: `从 ${metrics.count} 个已设计字形测得笔画 ${metrics.strokeRatio.toFixed(2)}×、字宽 ${metrics.widthRatio.toFixed(2)}×、字高 ${metrics.heightRatio.toFixed(2)}×。`,
    weight,
    width,
    slant: 0,
    verticalScale,
    baselineShift,
    tracking,
  };
}
