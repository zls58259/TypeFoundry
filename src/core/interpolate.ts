import type {
  CompatibilityReport,
  Glyph,
  GlyphIssue,
  KerningPair,
  Layer,
  Master,
  Project,
} from "../shared/types.ts";
import { contoursStructurallyEqual, lerpNum } from "./geometry.ts";
import { emptyLayer } from "./model.ts";

export type Bracket = { lower: Master; upper: Master; t: number };

export function sortedMasters(masters: Master[]): Master[] {
  return [...masters].sort((a, b) => a.weight - b.weight);
}

export function findBracket(masters: Master[], location: number): Bracket | null {
  if (masters.length === 0) return null;
  const sorted = sortedMasters(masters);
  if (sorted.length === 1) return { lower: sorted[0], upper: sorted[0], t: 0 };
  if (location <= sorted[0].weight) return { lower: sorted[0], upper: sorted[0], t: 0 };
  if (location >= sorted[sorted.length - 1].weight) {
    const last = sorted[sorted.length - 1];
    return { lower: last, upper: last, t: 0 };
  }
  for (let i = 0; i < sorted.length - 1; i++) {
    const a = sorted[i];
    const b = sorted[i + 1];
    if (location >= a.weight && location <= b.weight) {
      const span = b.weight - a.weight;
      return { lower: a, upper: b, t: span <= 0 ? 0 : (location - a.weight) / span };
    }
  }
  return { lower: sorted[0], upper: sorted[0], t: 0 };
}

export function interpolateLayer(a: Layer, b: Layer, t: number): Layer {
  const out: Layer = {
    width: lerpNum(a.width, b.width, t),
    contours: [],
    components: [],
    anchors: [],
  };
  const n = Math.min(a.contours.length, b.contours.length);
  for (let i = 0; i < n; i++) {
    const ca = a.contours[i];
    const cb = b.contours[i];
    const nodeCount = Math.min(ca.nodes.length, cb.nodes.length);
    const nodes = [];
    for (let j = 0; j < nodeCount; j++) {
      const na = ca.nodes[j];
      const nb = cb.nodes[j];
      const cornerRadius =
        na.cornerRadius != null || nb.cornerRadius != null
          ? lerpNum(na.cornerRadius ?? 0, nb.cornerRadius ?? 0, t)
          : undefined;
      nodes.push({
        x: lerpNum(na.x, nb.x, t),
        y: lerpNum(na.y, nb.y, t),
        inX: lerpNum(na.inX, nb.inX, t),
        inY: lerpNum(na.inY, nb.inY, t),
        outX: lerpNum(na.outX, nb.outX, t),
        outY: lerpNum(na.outY, nb.outY, t),
        type: t < 0.5 ? na.type : nb.type,
        ...(cornerRadius != null ? { cornerRadius } : {}),
      });
    }
    out.contours.push({ id: ca.id, closed: ca.closed, nodes });
  }
  const compCount = Math.min(a.components.length, b.components.length);
  for (let i = 0; i < compCount; i++) {
    const ca = a.components[i];
    const cb = b.components[i];
    out.components.push({
      id: ca.id,
      ref: t < 0.5 ? ca.ref : cb.ref,
      a: lerpNum(ca.a, cb.a, t),
      b: lerpNum(ca.b, cb.b, t),
      c: lerpNum(ca.c, cb.c, t),
      d: lerpNum(ca.d, cb.d, t),
      e: lerpNum(ca.e, cb.e, t),
      f: lerpNum(ca.f, cb.f, t),
    });
  }
  for (const anchorA of a.anchors) {
    const anchorB = b.anchors.find((x) => x.name === anchorA.name);
    if (!anchorB) continue;
    out.anchors.push({
      id: anchorA.id,
      name: anchorA.name,
      x: lerpNum(anchorA.x, anchorB.x, t),
      y: lerpNum(anchorA.y, anchorB.y, t),
    });
  }
  return out;
}

export type LayerAtResult = { layer: Layer; fallback: boolean; nearestMasterId: string };

export function layerAt(glyph: Glyph, masters: Master[], location: number): LayerAtResult {
  const bracket = findBracket(masters, location);
  if (!bracket) return { layer: emptyLayer(), fallback: false, nearestMasterId: "" };
  const { lower, upper, t } = bracket;
  const a = glyph.layers[lower.id] ?? emptyLayer();
  const b = glyph.layers[upper.id] ?? emptyLayer();
  if (lower.id === upper.id || t === 0) {
    return { layer: a, fallback: false, nearestMasterId: lower.id };
  }
  if (!contoursStructurallyEqual(a, b)) {
    const nearest = t < 0.5 ? lower : upper;
    return {
      layer: glyph.layers[nearest.id] ?? emptyLayer(),
      fallback: true,
      nearestMasterId: nearest.id,
    };
  }
  return { layer: interpolateLayer(a, b, t), fallback: false, nearestMasterId: lower.id };
}

export function interpolateKerning(project: Project, location: number): Map<string, number> {
  const bracket = findBracket(project.masters, location);
  const out = new Map<string, number>();
  if (!bracket) return out;
  const { lower, upper, t } = bracket;
  for (const pair of project.kerning) {
    const a = pair.values[lower.id] ?? 0;
    const b = pair.values[upper.id] ?? 0;
    out.set(`${pair.left}\u0000${pair.right}`, a === b ? a : lerpNum(a, b, t));
  }
  return out;
}

export function kerningValueAt(pair: KerningPair, project: Project, location: number): number {
  const bracket = findBracket(project.masters, location);
  if (!bracket) return 0;
  const a = pair.values[bracket.lower.id] ?? 0;
  const b = pair.values[bracket.upper.id] ?? 0;
  return bracket.t === 0 ? a : lerpNum(a, b, bracket.t);
}

const reports = new WeakMap<Master[], WeakMap<Glyph, GlyphIssue[]>>();

export function compatibilityReport(project: Project): CompatibilityReport {
  const masters = project.masters;
  let compatible = 0;
  let incompatible = 0;
  const issues: CompatibilityReport["issues"] = [];
  if (masters.length < 2) {
    return { compatible: project.glyphOrder.length, incompatible: 0, total: project.glyphOrder.length, issues: [] };
  }
  for (const name of project.glyphOrder) {
    const glyph = project.glyphs[name];
    if (!glyph) continue;
    let cache = reports.get(masters);
    if (!cache) reports.set(masters, cache = new WeakMap());
    let detail = cache.get(glyph);
    if (!detail || !Object.isFrozen(glyph)) {
      detail = [];
      const base = glyph.layers[masters[0].id];
      if (!base) {
        detail.push({ glyph: name, code: "contours", message: "缺少主控图层" });
      } else {
        for (let i = 1; i < masters.length; i++) {
          const layer = glyph.layers[masters[i].id];
          if (!layer) {
            detail.push({ glyph: name, code: "contours", message: `缺少 ${masters[i].name} 图层` });
            continue;
          }
          if (layer.contours.length !== base.contours.length) {
            detail.push({
              glyph: name,
              code: "contours",
              message: `${masters[i].name}: 轮廓数 ${layer.contours.length} ≠ ${base.contours.length}`,
            });
          } else {
            for (let c = 0; c < base.contours.length; c++) {
              if (layer.contours[c].nodes.length !== base.contours[c].nodes.length) {
                detail.push({
                  glyph: name,
                  code: "nodes",
                  message: `${masters[i].name}: 第 ${c + 1} 条轮廓节点数 ${layer.contours[c].nodes.length} ≠ ${base.contours[c].nodes.length}`,
                });
                break;
              }
              if (layer.contours[c].closed !== base.contours[c].closed) {
                detail.push({ glyph: name, code: "closed", message: `${masters[i].name}: 第 ${c + 1} 条轮廓开闭状态不同` });
                break;
              }
            }
          }
          if (layer.components.length !== base.components.length) {
            detail.push({
              glyph: name,
              code: "components",
              message: `${masters[i].name}: 组件数量不同`,
            });
          } else {
            for (let c = 0; c < base.components.length; c++) {
              if (layer.components[c].ref !== base.components[c].ref) {
                detail.push({ glyph: name, code: "components", message: `${masters[i].name}: 组件引用不同` });
                break;
              }
            }
          }
        }
      }
      if (Object.isFrozen(glyph)) cache.set(glyph,detail);
    }
    if (detail.length) {
      incompatible++;
      issues.push({ glyph: name, detail });
    } else {
      compatible++;
    }
  }
  return { compatible, incompatible, total: compatible + incompatible, issues };
}

/** Return the nearest master for a location (used for fallbacks). */
export function nearestMaster(masters: Master[], location: number): Master | null {
  if (!masters.length) return null;
  let best = masters[0];
  for (const m of masters) {
    if (Math.abs(m.weight - location) < Math.abs(best.weight - location)) best = m;
  }
  return best;
}
