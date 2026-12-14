import ClipperLib from "clipper-lib";
import type { Contour, Vec2 } from "../shared/types.ts";
import { effectiveContours } from "./cornerRounding.ts";
import { distance, flattenContour, normalizeContourDirections } from "./geometry.ts";

export type BooleanOperation = "union" | "subtract" | "intersect" | "exclude";

export type BooleanResult = {
  contours: Contour[];
  skippedOpen: number;
};

const CLIP_SCALE = 100;

function cleanRing(points: Vec2[]): Vec2[] {
  const out: Vec2[] = [];
  for (const point of points) {
    if (!out.length || distance(out[out.length - 1], point) > 1e-4) out.push(point);
  }
  if (out.length > 1 && distance(out[0], out[out.length - 1]) <= 1e-4) out.pop();
  return out;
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
  return points.filter((_, index) => keep[index]);
}

function ringToContour(points: Vec2[], id: string): Contour | null {
  const clean = cleanRing(points);
  if (clean.length < 3) return null;
  return {
    id,
    closed: true,
    nodes: clean.map((point) => ({
      x: point.x,
      y: point.y,
      inX: 0,
      inY: 0,
      outX: 0,
      outY: 0,
      type: "corner" as const,
    })),
  };
}

/**
 * Apply a boolean operation to selected closed contours.
 * Curves are flattened and results are simplified polygonal paths; rounded corners
 * are expanded before clipping so the boolean sees the visible outline.
 */
export function booleanContours(
  contours: Contour[],
  operation: BooleanOperation,
  upm: number,
): BooleanResult {
  const expanded = effectiveContours(contours);
  const paths: ClipperLib.Paths = [];
  let skippedOpen = 0;
  for (const contour of expanded) {
    if (!contour.closed || contour.nodes.length < 3) {
      skippedOpen++;
      continue;
    }
    const points = flattenContour(contour, 12);
    if (points.length < 3) {
      skippedOpen++;
      continue;
    }
    paths.push(points.map((point) => ({ X: Math.round(point.x * CLIP_SCALE), Y: Math.round(point.y * CLIP_SCALE) })));
  }
  if (paths.length < 2) {
    throw new Error(skippedOpen ? "至少需要两条闭合路径才能布尔" : "至少需要两条闭合路径");
  }

  const clipper = new ClipperLib.Clipper();
  const allAsSubject = operation === "union" || operation === "exclude";
  if (allAsSubject) {
    clipper.AddPaths(paths, ClipperLib.PolyType.ptSubject, true);
  } else {
    clipper.AddPath(paths[0], ClipperLib.PolyType.ptSubject, true);
    clipper.AddPaths(paths.slice(1), ClipperLib.PolyType.ptClip, true);
  }
  const solution: ClipperLib.Paths = [];
  const clipType =
    operation === "union"
      ? ClipperLib.ClipType.ctUnion
      : operation === "subtract"
        ? ClipperLib.ClipType.ctDifference
        : operation === "intersect"
          ? ClipperLib.ClipType.ctIntersection
          : ClipperLib.ClipType.ctXor;
  clipper.Execute(
    clipType,
    solution,
    ClipperLib.PolyFillType.pftNonZero,
    ClipperLib.PolyFillType.pftNonZero,
  );

  const converted: Contour[] = [];
  for (let i = 0; i < solution.length; i++) {
    const points = solution[i].map((point) => ({ x: point.X / CLIP_SCALE, y: point.Y / CLIP_SCALE }));
    const simplified = simplifyClosed(points, Math.max(0.35, upm * 0.0007));
    const contour = ringToContour(simplified, `bool_${Date.now().toString(36)}_${i}`);
    if (contour) converted.push(contour);
  }
  return {
    contours: converted.length ? normalizeContourDirections(converted) : [],
    skippedOpen,
  };
}
