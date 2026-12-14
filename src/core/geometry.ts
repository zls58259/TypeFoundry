import type { Component, Contour, Glyph, Layer, Node, Project, Vec2 } from "../shared/types.ts";
import { createNode, uid } from "./model.ts";

export const EPS = 1e-7;

export const v = (x = 0, y = 0): Vec2 => ({ x, y });
export const add = (a: Vec2, b: Vec2): Vec2 => ({ x: a.x + b.x, y: a.y + b.y });
export const sub = (a: Vec2, b: Vec2): Vec2 => ({ x: a.x - b.x, y: a.y - b.y });
export const mul = (a: Vec2, s: number): Vec2 => ({ x: a.x * s, y: a.y * s });
export const dot = (a: Vec2, b: Vec2): number => a.x * b.x + a.y * b.y;
export const cross = (a: Vec2, b: Vec2): number => a.x * b.y - a.y * b.x;
export const length = (a: Vec2): number => Math.hypot(a.x, a.y);
export const distance = (a: Vec2, b: Vec2): number => Math.hypot(a.x - b.x, a.y - b.y);
export const lerp = (a: Vec2, b: Vec2, t: number): Vec2 => ({
  x: a.x + (b.x - a.x) * t,
  y: a.y + (b.y - a.y) * t,
});
export const lerpNum = (a: number, b: number, t: number): number => a + (b - a) * t;
export const eq = (a: number, b: number, eps = 1e-6): boolean => Math.abs(a - b) <= eps;

export type Segment = { a: Vec2; c1: Vec2; c2: Vec2; d: Vec2; line: boolean };

export function nodePoint(n: Node): Vec2 {
  return { x: n.x, y: n.y };
}

export function nodeIn(n: Node): Vec2 {
  return { x: n.x + n.inX, y: n.y + n.inY };
}

export function nodeOut(n: Node): Vec2 {
  return { x: n.x + n.outX, y: n.y + n.outY };
}

/** All cubic segments of a contour, respecting open/closed. */
export function contourSegments(contour: Contour): Segment[] {
  const nodes = contour.nodes;
  const n = nodes.length;
  const segments: Segment[] = [];
  if (n < 2) return segments;
  const count = contour.closed ? n : n - 1;
  for (let i = 0; i < count; i++) {
    const start = nodes[i];
    const end = nodes[(i + 1) % n];
    const line = Math.abs(start.outX) < 1e-6 && Math.abs(start.outY) < 1e-6 &&
      Math.abs(end.inX) < 1e-6 && Math.abs(end.inY) < 1e-6;
    segments.push({
      a: nodePoint(start),
      c1: nodeOut(start),
      c2: nodeIn(end),
      d: nodePoint(end),
      line,
    });
  }
  return segments;
}

export function cubicAt(p0: Vec2, p1: Vec2, p2: Vec2, p3: Vec2, t: number): Vec2 {
  const mt = 1 - t;
  const a = mt * mt * mt;
  const b = 3 * mt * mt * t;
  const c = 3 * mt * t * t;
  const d = t * t * t;
  return {
    x: a * p0.x + b * p1.x + c * p2.x + d * p3.x,
    y: a * p0.y + b * p1.y + c * p2.y + d * p3.y,
  };
}

export function quadraticAt(p0: Vec2, q: Vec2, p2: Vec2, t: number): Vec2 {
  const mt = 1 - t;
  return {
    x: mt * mt * p0.x + 2 * mt * t * q.x + t * t * p2.x,
    y: mt * mt * p0.y + 2 * mt * t * q.y + t * t * p2.y,
  };
}

/** De Casteljau split of a cubic at t, returning two cubics. */
export function splitCubic(
  a: Vec2,
  b: Vec2,
  c: Vec2,
  d: Vec2,
  t: number,
): { left: [Vec2, Vec2, Vec2, Vec2]; right: [Vec2, Vec2, Vec2, Vec2] } {
  const p01 = lerp(a, b, t);
  const p12 = lerp(b, c, t);
  const p23 = lerp(c, d, t);
  const p012 = lerp(p01, p12, t);
  const p123 = lerp(p12, p23, t);
  const p = lerp(p012, p123, t);
  return {
    left: [a, p01, p012, p],
    right: [p, p123, p23, d],
  };
}

function cubicExtrema1(p0: number, p1: number, p2: number, p3: number): number[] {
  const a = -p0 + 3 * p1 - 3 * p2 + p3;
  const b = 2 * (p0 - 2 * p1 + p2);
  const c = -p0 + p1;
  const out: number[] = [];
  if (Math.abs(a) < 1e-12) {
    if (Math.abs(b) > 1e-12) {
      const t = -c / b;
      if (t > 0 && t < 1) out.push(t);
    }
    return out;
  }
  const disc = b * b - 4 * a * c;
  if (disc < 0) return out;
  const sq = Math.sqrt(disc);
  for (const t of [(-b + sq) / (2 * a), (-b - sq) / (2 * a)]) {
    if (t > 0 && t < 1) out.push(t);
  }
  return out;
}

export type Bounds = { xMin: number; yMin: number; xMax: number; yMax: number; empty: boolean };

export function emptyBounds(): Bounds {
  return { xMin: Infinity, yMin: Infinity, xMax: -Infinity, yMax: -Infinity, empty: true };
}

export function extendBounds(b: Bounds, p: Vec2): void {
  b.xMin = Math.min(b.xMin, p.x);
  b.yMin = Math.min(b.yMin, p.y);
  b.xMax = Math.max(b.xMax, p.x);
  b.yMax = Math.max(b.yMax, p.y);
  b.empty = false;
}

export function segmentBounds(seg: Segment): Bounds {
  const b = emptyBounds();
  if (seg.line) {
    extendBounds(b, seg.a);
    extendBounds(b, seg.d);
    return b;
  }
  extendBounds(b, seg.a);
  extendBounds(b, seg.d);
  for (const t of cubicExtrema1(seg.a.x, seg.c1.x, seg.c2.x, seg.d.x)) extendBounds(b, cubicAt(seg.a, seg.c1, seg.c2, seg.d, t));
  for (const t of cubicExtrema1(seg.a.y, seg.c1.y, seg.c2.y, seg.d.y)) extendBounds(b, cubicAt(seg.a, seg.c1, seg.c2, seg.d, t));
  return b;
}

export function contourBounds(contour: Contour): Bounds {
  const b = emptyBounds();
  for (const seg of contourSegments(contour)) {
    const sb = segmentBounds(seg);
    if (sb.empty) continue;
    b.xMin = Math.min(b.xMin, sb.xMin);
    b.yMin = Math.min(b.yMin, sb.yMin);
    b.xMax = Math.max(b.xMax, sb.xMax);
    b.yMax = Math.max(b.yMax, sb.yMax);
    b.empty = false;
  }
  for (const n of contour.nodes) extendBounds(b, nodePoint(n));
  return b;
}

export function unionBounds(a: Bounds, b: Bounds): Bounds {
  if (a.empty) return b;
  if (b.empty) return a;
  return {
    xMin: Math.min(a.xMin, b.xMin),
    yMin: Math.min(a.yMin, b.yMin),
    xMax: Math.max(a.xMax, b.xMax),
    yMax: Math.max(a.yMax, b.yMax),
    empty: false,
  };
}

export function boundsWidth(b: Bounds): number {
  return b.empty ? 0 : b.xMax - b.xMin;
}

export function boundsHeight(b: Bounds): number {
  return b.empty ? 0 : b.yMax - b.yMin;
}

/** Flatten a segment into approximate points (excluding the start point). */
export function flattenSegment(seg: Segment, steps = 12): Vec2[] {
  if (seg.line) return [seg.d];
  const pts: Vec2[] = [];
  for (let i = 1; i <= steps; i++) pts.push(cubicAt(seg.a, seg.c1, seg.c2, seg.d, i / steps));
  return pts;
}

export function flattenContour(contour: Contour, steps = 12): Vec2[] {
  if (contour.nodes.length === 0) return [];
  const pts: Vec2[] = [nodePoint(contour.nodes[0])];
  for (const seg of contourSegments(contour)) pts.push(...flattenSegment(seg, steps));
  if (contour.closed && pts.length > 1) {
    const first = pts[0];
    const last = pts[pts.length - 1];
    if (distance(first, last) < 1e-7) pts.pop();
  }
  return pts;
}

export function nearestOnSegment(seg: Segment, p: Vec2): { t: number; point: Vec2; distance: number } {
  if (seg.line) {
    const ab = sub(seg.d, seg.a);
    const denom = dot(ab, ab);
    const t = denom < EPS ? 0 : Math.max(0, Math.min(1, dot(sub(p, seg.a), ab) / denom));
    const point = lerp(seg.a, seg.d, t);
    return { t, point, distance: distance(p, point) };
  }
  let bestT = 0;
  let best = seg.a;
  let bestD = Infinity;
  const steps = 40;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const q = cubicAt(seg.a, seg.c1, seg.c2, seg.d, t);
    const d = distance(p, q);
    if (d < bestD) {
      bestD = d;
      bestT = t;
      best = q;
    }
  }
  // golden-ish refine around the best sample using ternary search
  let lo = Math.max(0, bestT - 1 / steps);
  let hi = Math.min(1, bestT + 1 / steps);
  for (let i = 0; i < 24; i++) {
    const m1 = lo + (hi - lo) / 3;
    const m2 = hi - (hi - lo) / 3;
    const d1 = distance(p, cubicAt(seg.a, seg.c1, seg.c2, seg.d, m1));
    const d2 = distance(p, cubicAt(seg.a, seg.c1, seg.c2, seg.d, m2));
    if (d1 < d2) hi = m2;
    else lo = m1;
  }
  const t = (lo + hi) / 2;
  const point = cubicAt(seg.a, seg.c1, seg.c2, seg.d, t);
  return { t, point, distance: distance(p, point) };
}

export function contourContainsPoint(contour: Contour, p: Vec2): boolean {
  const poly = flattenContour(contour, 10);
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i];
    const b = poly[j];
    if (
      a.y > p.y !== b.y > p.y &&
      p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y || EPS) + a.x
    ) {
      inside = !inside;
    }
  }
  return inside;
}

export function contourArea(contour: Contour): number {
  const poly = flattenContour(contour, 16);
  let area = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    area += a.x * b.y - b.x * a.y;
  }
  return area / 2;
}

export function reverseContour(contour: Contour): Contour {
  const nodes = [...contour.nodes].reverse().map((n) => ({
    ...n,
    inX: n.outX,
    inY: n.outY,
    outX: n.inX,
    outY: n.inY,
  }));
  return { ...contour, nodes };
}

/** Rotate node order so `index` is first (closed contours only). */
export function setStartPoint(contour: Contour, index: number): Contour {
  if (!contour.closed || index <= 0 || index >= contour.nodes.length) return contour;
  const nodes = [...contour.nodes.slice(index), ...contour.nodes.slice(0, index)];
  return { ...contour, nodes };
}

/** Split a segment at t and insert a node, preserving the curve exactly. */
export function splitContourSegment(contour: Contour, segmentIndex: number, t: number): Contour {
  const nodes = contour.nodes.map((n) => ({ ...n }));
  const count = contour.closed ? nodes.length : nodes.length - 1;
  if (segmentIndex < 0 || segmentIndex >= count) return contour;
  const startIdx = segmentIndex;
  const endIdx = (segmentIndex + 1) % nodes.length;
  const start = nodes[startIdx];
  const end = nodes[endIdx];
  const seg = contourSegments(contour)[segmentIndex];
  if (!seg) return contour;
  if (seg.line) {
    const p = lerp(seg.a, seg.d, Math.max(0.001, Math.min(0.999, t)));
    nodes.splice(startIdx + 1, 0, createNode(p.x, p.y, "corner"));
    return { ...contour, nodes };
  }
  const { left, right } = splitCubic(seg.a, seg.c1, seg.c2, seg.d, Math.max(0.001, Math.min(0.999, t)));
  start.outX = left[1].x - start.x;
  start.outY = left[1].y - start.y;
  end.inX = right[2].x - end.x;
  end.inY = right[2].y - end.y;
  const p = left[3];
  const inserted: Node = {
    x: p.x,
    y: p.y,
    inX: left[2].x - p.x,
    inY: left[2].y - p.y,
    outX: right[1].x - p.x,
    outY: right[1].y - p.y,
    type: "smooth",
  };
  nodes.splice(startIdx + 1, 0, inserted);
  return { ...contour, nodes };
}

/** Drag a segment by (dx,dy), moving both adjacent handles and preserving smooth tangents. */
export function bendContourSegment(contour: Contour, segmentIndex: number, dx: number, dy: number): Contour {
  const nodes = contour.nodes.map((n) => ({ ...n }));
  const count = contour.closed ? nodes.length : nodes.length - 1;
  if (nodes.length < 2 || segmentIndex < 0 || segmentIndex >= count) return contour;
  const start = nodes[segmentIndex];
  const end = nodes[(segmentIndex + 1) % nodes.length];
  start.outX += dx;
  start.outY += dy;
  end.inX += dx;
  end.inY += dy;

  // Keep smooth points smooth: mirror the opposite handle while preserving its length.
  if (start.type === "smooth") {
    const outLen = Math.hypot(start.outX, start.outY);
    const inLen = Math.hypot(start.inX, start.inY);
    if (outLen > 1e-6) {
      const scale = (inLen > 1e-6 ? inLen : outLen) / outLen;
      start.inX = -start.outX * scale;
      start.inY = -start.outY * scale;
    }
  }
  if (end.type === "smooth") {
    const inLen = Math.hypot(end.inX, end.inY);
    const outLen = Math.hypot(end.outX, end.outY);
    if (inLen > 1e-6) {
      const scale = (outLen > 1e-6 ? outLen : inLen) / inLen;
      end.outX = -end.inX * scale;
      end.outY = -end.inY * scale;
    }
  }
  return { ...contour, nodes };
}

/**
 * Break a path at a node. Closed contours open at the node; interior nodes of
 * open contours split into two open contours with coincident endpoints.
 */
export function breakContourAtNode(contour: Contour, index: number): Contour[] {
  if (contour.nodes.length < 2 || index < 0 || index >= contour.nodes.length) return [contour];
  if (contour.closed) {
    const rotated = setStartPoint(contour, index);
    return [{ ...rotated, closed: false }];
  }
  if (index === 0 || index === contour.nodes.length - 1) return [contour];

  const firstNodes = contour.nodes.slice(0, index + 1).map((n) => ({ ...n }));
  const secondNodes = contour.nodes.slice(index).map((n) => ({ ...n }));
  const firstEnd = firstNodes[firstNodes.length - 1];
  firstEnd.outX = 0;
  firstEnd.outY = 0;
  firstEnd.type = "corner";
  const secondStart = secondNodes[0];
  secondStart.inX = 0;
  secondStart.inY = 0;
  secondStart.type = "corner";

  return [
    { ...contour, nodes: firstNodes, closed: false },
    { ...contour, id: uid("ct"), nodes: secondNodes, closed: false },
  ];
}

/** True if all control points are collinear with the node (smooth-ish). */
export function computeNodeType(n: Node): Node["type"] {
  const inV = { x: n.inX, y: n.inY };
  const outV = { x: n.outX, y: n.outY };
  if ((Math.abs(inV.x) + Math.abs(inV.y) < 1e-6) || (Math.abs(outV.x) + Math.abs(outV.y) < 1e-6)) {
    return "corner";
  }
  const c = cross(inV, outV);
  const d = dot(inV, outV);
  const scale = length(inV) * length(outV);
  if (scale < 1e-9) return "corner";
  return Math.abs(c) / scale < 0.02 && d > 0 ? "smooth" : "corner";
}

/** Move a node and all of its handles by dx/dy. */
export function translateNode(n: Node, dx: number, dy: number): Node {
  return { ...n, x: n.x + dx, y: n.y + dy };
}

export type Matrix = { a: number; b: number; c: number; d: number; e: number; f: number };

export const IDENTITY: Matrix = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };

export function multiplyMatrix(m1: Matrix, m2: Matrix): Matrix {
  // m1 * m2, applying m2 first then m1.
  return {
    a: m1.a * m2.a + m1.c * m2.b,
    b: m1.b * m2.a + m1.d * m2.b,
    c: m1.a * m2.c + m1.c * m2.d,
    d: m1.b * m2.c + m1.d * m2.d,
    e: m1.a * m2.e + m1.c * m2.f + m1.e,
    f: m1.b * m2.e + m1.d * m2.f + m1.f,
  };
}

export function applyMatrix(m: Matrix, p: Vec2): Vec2 {
  return { x: m.a * p.x + m.c * p.y + m.e, y: m.b * p.x + m.d * p.y + m.f };
}

export function applyMatrixVector(m: Matrix, p: Vec2): Vec2 {
  return { x: m.a * p.x + m.c * p.y, y: m.b * p.x + m.d * p.y };
}

export function transformContour(contour: Contour, m: Matrix): Contour {
  return {
    ...contour,
    nodes: contour.nodes.map((n) => {
      const p = applyMatrix(m, nodePoint(n));
      const i = applyMatrixVector(m, { x: n.inX, y: n.inY });
      const o = applyMatrixVector(m, { x: n.outX, y: n.outY });
      return { ...n, x: p.x, y: p.y, inX: i.x, inY: i.y, outX: o.x, outY: o.y };
    }),
  };
}

export function componentMatrix(c: Component): Matrix {
  return { a: c.a, b: c.b, c: c.c, d: c.d, e: c.e, f: c.f };
}

export function componentTransform(layer: Layer, componentId?: string): Matrix {
  const c = layer.components.find((x) => x.id === componentId);
  return c ? componentMatrix(c) : IDENTITY;
}

export function translateLayer(layer: Layer, dx: number, dy: number): void {
  for (const contour of layer.contours) {
    for (const n of contour.nodes) {
      n.x += dx;
      n.y += dy;
    }
  }
  for (const a of layer.anchors) {
    a.x += dx;
    a.y += dy;
  }
  for (const c of layer.components) {
    c.e += dx;
    c.f += dy;
  }
}

/** Bounds of raw contours (no components), including handles. */
export function layerContourBounds(layer: Layer): Bounds {
  let b = emptyBounds();
  for (const contour of layer.contours) b = unionBounds(b, contourBounds(contour));
  return b;
}

export function layerBounds(layer: Layer): Bounds {
  let b = layerContourBounds(layer);
  for (const c of layer.components) {
    // component bounds unknown without resolving; include origin + rough offset
    extendBounds(b, { x: c.e, y: c.f });
  }
  return b;
}

/** Resolve components (flatten) into contours at a layer. Cycle-safe. */
export function flattenComponents(
  glyphName: string,
  getLayer: (name: string) => Layer | undefined,
  seen: Set<string> = new Set(),
): Contour[] {
  const layer = getLayer(glyphName);
  if (!layer) return [];
  const out: Contour[] = layer.contours.map((c) => ({
    ...c,
    nodes: c.nodes.map((n) => ({ ...n })),
  }));
  for (const comp of layer.components) {
    if (seen.has(comp.ref)) continue;
    const nextSeen = new Set(seen);
    nextSeen.add(glyphName);
    const sub = flattenComponents(comp.ref, getLayer, nextSeen);
    const m = componentMatrix(comp);
    for (const c of sub) out.push(transformContour(c, m));
  }
  return out;
}

export function resolveLayerForGlyph(
  project: Project,
  glyph: Glyph,
  masterId: string,
): { contours: Contour[]; layer: Layer } {
  const layer = glyph.layers[masterId];
  if (!layer) return { contours: [], layer: { width: 0, contours: [], components: [], anchors: [] } };
  const contours = flattenComponents(glyph.name, (name) => project.glyphs[name]?.layers[masterId]);
  return { contours, layer };
}

/** Bounds including components, using the whole project for references. */
export function glyphBounds(project: Project, glyph: Glyph, masterId: string): Bounds {
  const { contours } = resolveLayerForGlyph(project, glyph, masterId);
  let b = emptyBounds();
  for (const c of contours) b = unionBounds(b, contourBounds(c));
  return b;
}

/** Exact comparison of contour structure used for interpolation compatibility. */
export function contoursStructurallyEqual(a: Layer, b: Layer): boolean {
  if (a.contours.length !== b.contours.length) return false;
  for (let i = 0; i < a.contours.length; i++) {
    const ca = a.contours[i];
    const cb = b.contours[i];
    if (ca.closed !== cb.closed || ca.nodes.length !== cb.nodes.length) return false;
  }
  if (a.components.length !== b.components.length) return false;
  for (let i = 0; i < a.components.length; i++) {
    if (a.components[i].ref !== b.components[i].ref) return false;
  }
  const namesA = a.anchors.map((x) => x.name).sort();
  const namesB = b.anchors.map((x) => x.name).sort();
  if (namesA.length !== namesB.length || namesA.some((n, i) => n !== namesB[i])) return false;
  return true;
}

/** Insert a new contour node at the closest point on a contour. */
export function insertPointOnContour(contour: Contour, world: Vec2): { contour: Contour; index: number; t: number } {
  const segments = contourSegments(contour);
  let best = { seg: 0, t: 0, distance: Infinity, point: world };
  for (let i = 0; i < segments.length; i++) {
    const hit = nearestOnSegment(segments[i], world);
    if (hit.distance < best.distance) best = { seg: i, t: hit.t, distance: hit.distance, point: hit.point };
  }
  const next = splitContourSegment(contour, best.seg, best.t);
  return { contour: next, index: best.seg + 1, t: best.t };
}

export function makeContourFromPoints(points: Vec2[], closed = true): Contour {
  return {
    id: uid("ct"),
    closed,
    nodes: points.map((p) => createNode(p.x, p.y)),
  };
}

export function directionSign(contour: Contour): number {
  return Math.sign(contourArea(contour));
}

/** Ensure outer contours clockwise and holes counter-clockwise (glyf convention). */
export function normalizeContourDirections(contours: Contour[]): Contour[] {
  const areas = contours.map((c) => contourArea(c));
  const polys = contours.map((c) => flattenContour(c, 8));
  return contours.map((contour, i) => {
    const testPoint = polys[i].length ? polys[i][0] : { x: 0, y: 0 };
    let depth = 0;
    for (let j = 0; j < contours.length; j++) {
      if (i === j) continue;
      if (contours[j].closed && contourContainsPoint(contours[j], testPoint)) depth++;
    }
    const wantNegative = depth % 2 === 0;
    const isNegative = areas[i] < 0;
    return isNegative === wantNegative ? contour : reverseContour(contour);
  });
}
