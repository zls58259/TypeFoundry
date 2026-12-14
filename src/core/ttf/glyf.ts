import type { Bounds, Segment } from "../geometry.ts";
import { contourSegments, cubicAt, distance, emptyBounds, extendBounds, quadraticAt } from "../geometry.ts";
import type { Contour, Vec2 } from "../../shared/types.ts";
import { ByteWriter } from "./binary.ts";

export type QuadSeg = { p0: Vec2; q: Vec2; p2: Vec2 };

export type QuadPoint = { x: number; y: number; onCurve: boolean };
export type QuadContour = {
  points: QuadPoint[];
  bounds: Bounds;
};

const TOLERANCE = 0.35;
const MAX_DEPTH = 12;

function quadForCubic(a: Vec2, c1: Vec2, c2: Vec2, d: Vec2): QuadSeg {
  const mid = cubicAt(a, c1, c2, d, 0.5);
  const q = {
    x: 2 * mid.x - (a.x + d.x) / 2,
    y: 2 * mid.y - (a.y + d.y) / 2,
  };
  return { p0: a, q, p2: d };
}

function quadError(a: Vec2, c1: Vec2, c2: Vec2, d: Vec2, q: Vec2): number {
  let worst = 0;
  for (const t of [0.2, 0.35, 0.5, 0.65, 0.8]) {
    const c = cubicAt(a, c1, c2, d, t);
    const p = quadraticAt(a, q, d, t);
    worst = Math.max(worst, distance(c, p));
  }
  return worst;
}

export function cubicToQuadratics(a: Vec2, c1: Vec2, c2: Vec2, d: Vec2, tol = TOLERANCE): QuadSeg[] {
  if (distance(a, d) < 1e-9 && distance(a, c1) < 1e-9 && distance(a, c2) < 1e-9) return [];
  const q = quadForCubic(a, c1, c2, d);
  if (quadError(a, c1, c2, d, q.q) <= tol) return [q];
  return splitAndApprox(a, c1, c2, d, tol, 0);
}

function splitAndApprox(a: Vec2, c1: Vec2, c2: Vec2, d: Vec2, tol: number, depth: number): QuadSeg[] {
  if (depth >= MAX_DEPTH) return [quadForCubic(a, c1, c2, d)];
  const t = 0.5;
  const p01 = mid(a, c1, t);
  const p12 = mid(c1, c2, t);
  const p23 = mid(c2, d, t);
  const p012 = mid(p01, p12, t);
  const p123 = mid(p12, p23, t);
  const p = mid(p012, p123, t);
  return [
    ...cubicToQuadratics(a, p01, p012, p, tol),
    ...cubicToQuadratics(p, p123, p23, d, tol),
  ];
}

function mid(a: Vec2, b: Vec2, t: number): Vec2 {
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
}

function samePoint(a: Vec2, b: Vec2): boolean {
  return Math.abs(a.x - b.x) < 1e-7 && Math.abs(a.y - b.y) < 1e-7;
}

export function contourToQuadPoints(contour: Contour, tol = TOLERANCE): QuadPoint[] {
  const segments = contourSegments(contour);
  if (segments.length === 0) return [];
  const points: QuadPoint[] = [];
  const start = contour.nodes[0];
  points.push({ x: start.x, y: start.y, onCurve: true });

  for (const seg of segments) {
    if (seg.line) {
      points.push({ x: seg.d.x, y: seg.d.y, onCurve: true });
      continue;
    }
    const quads = cubicToQuadratics(seg.a, seg.c1, seg.c2, seg.d, tol);
    if (quads.length === 0) {
      points.push({ x: seg.d.x, y: seg.d.y, onCurve: true });
      continue;
    }
    for (const q of quads) {
      points.push({ x: q.q.x, y: q.q.y, onCurve: false });
      points.push({ x: q.p2.x, y: q.p2.y, onCurve: true });
    }
  }

  if (contour.closed && points.length > 1) {
    const first = points[0];
    while (points.length > 2) {
      const last = points[points.length - 1];
      if (Math.abs(last.x - first.x) < 1e-7 && Math.abs(last.y - first.y) < 1e-7) points.pop();
      else break;
    }
  }
  // Remove consecutive identical points (can appear between quads).
  const cleaned: QuadPoint[] = [];
  for (const p of points) {
    const prev = cleaned[cleaned.length - 1];
    if (prev && prev.onCurve === p.onCurve && Math.abs(prev.x - p.x) < 1e-7 && Math.abs(prev.y - p.y) < 1e-7) {
      continue;
    }
    cleaned.push(p);
  }
  return cleaned;
}

export function quadContourBounds(points: QuadPoint[]): Bounds {
  const b = emptyBounds();
  for (const p of points) extendBounds(b, p);
  return b;
}

export function buildQuadContours(contours: Contour[], tol = TOLERANCE): QuadContour[] {
  const out: QuadContour[] = [];
  for (const contour of contours) {
    const points = contourToQuadPoints(contour, tol);
    if (points.length < 2) continue;
    const bounds = quadContourBounds(points);
    if (bounds.empty) continue;
    out.push({ points, bounds });
  }
  return out;
}

export type GlyphData = {
  bytes: Uint8Array;
  bbox: { xMin: number; yMin: number; xMax: number; yMax: number };
  pointCount: number;
  contourCount: number;
};

/** Encode a simple glyph (all components already flattened). */
export function encodeSimpleGlyph(contours: QuadContour[]): GlyphData {
  const allPoints: QuadPoint[] = [];
  const endPts: number[] = [];
  for (const contour of contours) {
    for (const p of contour.points) allPoints.push(p);
    endPts.push(allPoints.length - 1);
  }
  const bbox = { xMin: 0, yMin: 0, xMax: 0, yMax: 0 };
  if (allPoints.length > 0) {
    bbox.xMin = Math.floor(Math.min(...allPoints.map((p) => p.x)));
    bbox.yMin = Math.floor(Math.min(...allPoints.map((p) => p.y)));
    bbox.xMax = Math.ceil(Math.max(...allPoints.map((p) => p.x)));
    bbox.yMax = Math.ceil(Math.max(...allPoints.map((p) => p.y)));
  }
  const w = new ByteWriter();
  w.u16(contours.length);
  w.i16(bbox.xMin);
  w.i16(bbox.yMin);
  w.i16(bbox.xMax);
  w.i16(bbox.yMax);
  for (const end of endPts) w.u16(end);
  w.u16(0); // no instructions

  const xDeltas: number[] = [];
  const yDeltas: number[] = [];
  const flags: number[] = [];
  let prevX = 0;
  let prevY = 0;
  for (const p of allPoints) {
    const x = Math.round(p.x);
    const y = Math.round(p.y);
    const dx = x - prevX;
    const dy = y - prevY;
    xDeltas.push(dx);
    yDeltas.push(dy);
    let flag = p.onCurve ? 0x01 : 0;
    if (dx === 0) flag |= 0x10;
    else if (Math.abs(dx) <= 255) flag |= 0x02 | (dx > 0 ? 0x10 : 0);
    if (dy === 0) flag |= 0x20;
    else if (Math.abs(dy) <= 255) flag |= 0x04 | (dy > 0 ? 0x20 : 0);
    flags.push(flag);
    prevX = x;
    prevY = y;
  }
  // flag run-length compression
  const encodedFlags: number[] = [];
  for (let i = 0; i < flags.length; i++) {
    const f = flags[i];
    let repeat = 0;
    while (i + repeat + 1 < flags.length && flags[i + repeat + 1] === f && repeat < 255) repeat++;
    if (repeat > 0) {
      encodedFlags.push(f | 0x08, repeat);
      i += repeat;
    } else {
      encodedFlags.push(f);
    }
  }
  for (const f of encodedFlags) w.u8(f);
  for (let i = 0; i < allPoints.length; i++) {
    const dx = xDeltas[i];
    if (dx === 0) continue;
    if (Math.abs(dx) <= 255) w.u8(Math.abs(dx));
    else w.i16(dx);
  }
  for (let i = 0; i < allPoints.length; i++) {
    const dy = yDeltas[i];
    if (dy === 0) continue;
    if (Math.abs(dy) <= 255) w.u8(Math.abs(dy));
    else w.i16(dy);
  }
  return {
    bytes: w.toUint8Array(),
    bbox,
    pointCount: allPoints.length,
    contourCount: contours.length,
  };
}

/** Legacy helper retained for tests; returns exact cubic bbox of the source contours. */
export function sourceBounds(segments: Segment[]): Bounds {
  const b = emptyBounds();
  for (const seg of segments) {
    extendBounds(b, seg.a);
    extendBounds(b, seg.d);
    for (const t of [0.25, 0.5, 0.75]) extendBounds(b, cubicAt(seg.a, seg.c1, seg.c2, seg.d, t));
  }
  return b;
}
