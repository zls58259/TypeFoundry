import type {
  CompileWarning,
  Contour,
  Glyph,
  Layer,
  Project,
} from "../shared/types.ts";
import { transformContour } from "./geometry.ts";
import { effectiveContours } from "./cornerRounding.ts";
import { interpolateKerning, layerAt, nearestMaster } from "./interpolate.ts";
import { buildQuadContours, encodeSimpleGlyph } from "./ttf/glyf.ts";
import { buildFont, type BuildGlyph } from "./ttf/writer.ts";
import type { GlyphData } from "./ttf/glyf.ts";

export type CompileOptions = {
  familyName?: string;
  styleName?: string;
  weightClass?: number;
  tolerance?: number;
};

export type CompileStats = {
  ms: number;
  glyphCount: number;
  contourCount: number;
  pointCount: number;
  cmapCount: number;
  kerningPairs: number;
  bytes: number;
  weight: number;
};

export type CompileResult = {
  bytes: Uint8Array;
  warnings: CompileWarning[];
  stats: CompileStats;
  familyName: string;
  styleName: string;
};

type CachedGlyph = GlyphData;

const encodedLayerCache = new WeakMap<Layer, Map<number, CachedGlyph>>();

function encodeLayerCached(layer: Layer, contours: Contour[], tolerance: number): GlyphData {
  const cacheable = layer.components.length === 0;
  if (cacheable) {
    let byTolerance = encodedLayerCache.get(layer);
    if (!byTolerance) {
      byTolerance = new Map();
      encodedLayerCache.set(layer, byTolerance);
    }
    const cached = byTolerance.get(tolerance);
    if (cached) return cached;
    // Avoid a stale cache if the same layer object is later mutated outside Immer.
    const data = encodeSimpleGlyph(buildQuadContours(contours, tolerance));
    byTolerance.set(tolerance, data);
    return data;
  }
  return encodeSimpleGlyph(buildQuadContours(contours, tolerance));
}

/** Exposed for tests and diagnostics; does not clear the WeakMap eagerly. */
export function compiledGlyphCacheInfo(): string {
  return "weak-cache";
}

function now(): number {
  return typeof performance !== "undefined" ? performance.now() : Date.now();
}

function unicodeList(glyph: Glyph): number[] {
  return glyph.unicodes.filter(
    (cp) => Number.isInteger(cp) && cp >= 0 && cp <= 0x10ffff && !(cp >= 0xd800 && cp <= 0xdfff),
  );
}

export function defaultStyleName(project: Project, location: number): string {
  const instances = [...project.instances].sort((a, b) =>
    Math.abs(a.weight - location) - Math.abs(b.weight - location),
  );
  const exact = project.instances.find((i) => Math.abs(i.weight - location) < 1e-6);
  return exact?.styleName ?? instances[0]?.styleName ?? project.font.styleName;
}

/**
 * Compile the project at an arbitrary interpolation location into a real TTF.
 * Components are flattened, contours converted to quadratic glyf outlines.
 */
export function compileProject(
  project: Project,
  location: number,
  options: CompileOptions = {},
): CompileResult {
  const start = now();
  const warnings: CompileWarning[] = [];
  const seenWarnings = new Set<string>();
  const warn = (w: CompileWarning): void => {
    const key = `${w.code}|${w.glyph ?? ""}`;
    if (seenWarnings.has(key)) return;
    seenWarnings.add(key);
    warnings.push(w);
  };

  if (project.masters.length === 0) throw new Error("项目没有主控");
  const masters = project.masters;
  const bracket = nearestMaster(masters, location);
  const familyName = options.familyName || project.font.familyName || "Untitled";
  const styleName = options.styleName || defaultStyleName(project, location);
  const weightClass = options.weightClass ?? Math.max(1, Math.min(1000, Math.round(location)));

  const layerCache = new Map<string, Layer>();
  const getLayer = (name: string): Layer | undefined => {
    const cached = layerCache.get(name);
    if (cached) return cached;
    const glyph = project.glyphs[name];
    if (!glyph) return undefined;
    const result = layerAt(glyph, masters, location);
    if (result.fallback) {
      warn({
        code: "incompatible",
        glyph: name,
        message: `${name} 在 ${location} 处主控结构不兼容，使用最近主控回退`,
      });
    }
    layerCache.set(name, result.layer);
    return result.layer;
  };

  const resolveGlyphContours = (name: string, stack: string[]): Contour[] => {
    if (stack.includes(name)) {
      warn({ code: "component-cycle", glyph: name, message: `组件循环引用：${[...stack, name].join(" → ")}` });
      return [];
    }
    const glyph = project.glyphs[name];
    const layer = getLayer(name);
    if (!glyph || !layer) {
      warn({ code: "missing-component", glyph: name, message: `缺少组件引用字形 ${name}` });
      return [];
    }
    const contours: Contour[] = layer.contours.map((c) => ({
      ...c,
      nodes: c.nodes.map((n) => ({ ...n })),
    }));
    for (const comp of layer.components) {
      const ref = project.glyphs[comp.ref];
      if (!ref) {
        warn({ code: "missing-component", glyph: comp.ref, message: `${name} 引用了不存在的字形 ${comp.ref}` });
        continue;
      }
      const sub = resolveGlyphContours(comp.ref, [...stack, name]);
      const m = { a: comp.a, b: comp.b, c: comp.c, d: comp.d, e: comp.e, f: comp.f };
      for (const c of sub) contours.push(transformContour(c, m));
    }
    return effectiveContours(contours);
  };

  const order: string[] = [".notdef"];
  for (const name of project.glyphOrder) {
    if (name === ".notdef") continue;
    const glyph = project.glyphs[name];
    if (!glyph || !glyph.export) continue;
    order.push(name);
  }
  if (!project.glyphs[".notdef"]) {
    warn({ code: "missing-notdef", message: "项目缺少 .notdef，已自动添加空白字形" });
  }

  const buildGlyphs: BuildGlyph[] = [];
  const gidByName = new Map<string, number>();
  const usedCodepoints = new Map<number, string>();
  let contourTotal = 0;
  let pointTotal = 0;
  const tolerance = options.tolerance ?? 0.35;

  for (const name of order) {
    const glyph = project.glyphs[name];
    const layer = glyph ? getLayer(name) : undefined;
    const contours = glyph ? resolveGlyphContours(name, []) : [];
    const data = encodeLayerCached(layer ?? { width: 0, contours: [], components: [], anchors: [] }, contours, tolerance);
    const bbox = data.bbox;
    const width = layer ? Math.max(0, layer.width) : 0;
    if (layer && layer.width < 0) {
      warn({ code: "invalid-width", glyph: name, message: `${name} 字宽为负，已按 0 处理` });
    }
    const lsb = data.pointCount > 0 ? bbox.xMin : 0;
    const unicodes = glyph ? unicodeList(glyph) : [];
    for (const cp of unicodes) {
      const existing = usedCodepoints.get(cp);
      if (existing) {
        warn({
          code: "duplicate-unicode",
          glyph: name,
          message: `Unicode U+${cp.toString(16).toUpperCase()} 同时映射到 ${existing} 与 ${name}，仅保留先出现者`,
        });
      } else {
        usedCodepoints.set(cp, name);
      }
    }
    gidByName.set(name, buildGlyphs.length);
    contourTotal += data.contourCount;
    pointTotal += data.pointCount;
    buildGlyphs.push({
      name,
      unicodes: unicodes.filter((cp) => usedCodepoints.get(cp) === name),
      advance: width,
      lsb,
      bbox,
      data: data.bytes,
      pointCount: data.pointCount,
      contourCount: data.contourCount,
    });
  }

  const kerningValues = interpolateKerning(project, location);
  const kerning: { left: number; right: number; value: number }[] = [];
  for (const [key, value] of kerningValues) {
    const [left, right] = key.split("\u0000");
    const leftGid = gidByName.get(left);
    const rightGid = gidByName.get(right);
    if (leftGid == null || rightGid == null) {
      warn({
        code: "kerning-missing-glyph",
        message: `字距对 ${left}/${right} 引用了未导出的字形，已跳过`,
      });
      continue;
    }
    if (Math.round(value) !== 0) kerning.push({ left: leftGid, right: rightGid, value: Math.round(value) });
  }

  if (usedCodepoints.size === 0) {
    warn({ code: "no-codepoints", message: "字体没有任何 Unicode 映射" });
  }
  if (buildGlyphs.length <= 1) {
    warn({ code: "empty-font", message: "字体没有可导出的字形" });
  }

  const isBold = weightClass >= 600;
  const bytes = buildFont({
    familyName,
    styleName,
    version: project.font.version || "Version 1.000",
    copyright: project.font.copyright || `Copyright ${familyName}`,
    designer: project.font.designer,
    license: project.font.license,
    upem: project.font.unitsPerEm,
    ascender: project.font.ascender,
    descender: project.font.descender,
    capHeight: project.font.capHeight,
    xHeight: project.font.xHeight,
    italicAngle: project.font.italicAngle,
    weightClass,
    isBold,
    isItalic: Math.abs(project.font.italicAngle) > 0.01,
    glyphs: buildGlyphs,
    kerning,
    created: new Date(project.meta.createdAt || Date.now()),
    modified: new Date(project.meta.modifiedAt || Date.now()),
  });

  return {
    bytes,
    warnings,
    familyName,
    styleName,
    stats: {
      ms: Math.round((now() - start) * 10) / 10,
      glyphCount: buildGlyphs.length,
      contourCount: contourTotal,
      pointCount: pointTotal,
      cmapCount: usedCodepoints.size,
      kerningPairs: kerning.length,
      bytes: bytes.length,
      weight: location,
    },
  };
}
