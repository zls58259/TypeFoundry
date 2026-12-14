import ClipperLib from "clipper-lib";
import type { Contour, Vec2 } from "../shared/types.ts";
import { distance, flattenContour, normalizeContourDirections } from "./geometry.ts";

const CLIP_SCALE = 100;

function signedArea(points: Vec2[]): number {
  let area = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    area += a.x * b.y - b.x * a.y;
  }
  return area / 2;
}

function simplifyClosed(points: Vec2[], tolerance: number): Vec2[] {
  if (points.length <= 3) return points;
  const sq = tolerance * tolerance;
  const keep = new Uint8Array(points.length);
  keep[0] = 1;
  keep[points.length - 1] = 1;
  const stack: [number, number][] = [[0, points.length - 1]];
  while (stack.length) {
    const [start, end] = stack.pop()!;
    const a = points[start];
    const b = points[end];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len2 = dx * dx + dy * dy;
    let best = -1;
    let bestD = sq;
    for (let i = start + 1; i < end; i++) {
      const p = points[i];
      let d: number;
      if (len2 < 1e-9) d = (p.x - a.x) ** 2 + (p.y - a.y) ** 2;
      else {
        const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2));
        d = (p.x - (a.x + dx * t)) ** 2 + (p.y - (a.y + dy * t)) ** 2;
      }
      if (d > bestD) {
        bestD = d;
        best = i;
      }
    }
    if (best >= 0) {
      keep[best] = 1;
      stack.push([start, best], [best, end]);
    }
  }
  return points.filter((_, i) => keep[i]);
}

function cleanRing(points: Vec2[]): Vec2[] {
  const out: Vec2[] = [];
  for (const p of points) {
    if (!out.length || distance(out[out.length - 1], p) > 1e-4) out.push(p);
  }
  if (out.length > 1 && distance(out[0], out[out.length - 1]) <= 1e-4) out.pop();
  return out;
}

function ringToContour(points: Vec2[], id: string): Contour | null {
  const clean = cleanRing(points);
  if (clean.length < 3) return null;
  const nodes = clean.map((p) => ({
    x: p.x,
    y: p.y,
    inX: 0,
    inY: 0,
    outX: 0,
    outY: 0,
    type: "corner" as const,
  }));
  return { id, closed: true, nodes };
}

/**
 * Offset closed contours with Clipper. Positive delta grows the outline.
 * Curves are flattened/re-simplified to line contours; open contours are left untouched.
 */
export function offsetContours(contours: Contour[], delta: number, upm: number): Contour[] {
  if (Math.abs(delta) < 1e-6) return contours;
  const paths: ClipperLib.Paths = [];
  for (const contour of contours) {
    if (!contour.closed || contour.nodes.length < 3) continue;
    const points = flattenContour(contour, 12);
    if (points.length < 3) continue;
    paths.push(points.map((p) => ({ X: Math.round(p.x * CLIP_SCALE), Y: Math.round(p.y * CLIP_SCALE) })));
  }
  if (!paths.length) return contours;
  const solution: ClipperLib.Paths = [];
  try {
    const co = new ClipperLib.ClipperOffset(2, Math.max(0.1, upm * 0.0005));
    co.AddPaths(paths, ClipperLib.JoinType.jtRound, ClipperLib.EndType.etClosedPolygon);
    co.Execute(solution, delta * CLIP_SCALE);
  } catch {
    return contours;
  }
  if (!solution.length) return contours;
  const converted: Contour[] = [];
  for (let i = 0; i < solution.length; i++) {
    const points = solution[i].map((p) => ({ x: p.X / CLIP_SCALE, y: p.Y / CLIP_SCALE }));
    const simplified = simplifyClosed(points, Math.max(0.35, upm * 0.0007));
    const contour = ringToContour(simplified, `offset_${i}`);
    if (contour) converted.push(contour);
  }
  if (!converted.length) return contours;
  return normalizeContourDirections(converted);
}
