import type { Contour, Node, Vec2 } from "../shared/types.ts";
import { contourSegments } from "./geometry.ts";

const MAX_INSET_RATIO = 0.45;
const HANDLE_RATIO = 0.5523;
const EPSILON = 1e-6;

type CornerBasis = {
  prev: Node;
  next: Node;
  uIn: Vec2;
  uOut: Vec2;
  prevLen: number;
  nextLen: number;
  bisector: Vec2;
  dot: number;
  cross: number;
};

function normalize(v: Vec2): Vec2 | null {
  const len = Math.hypot(v.x, v.y);
  return len < EPSILON ? null : { x: v.x / len, y: v.y / len };
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function point(value: Vec2): Vec2 {
  return { x: value.x, y: value.y };
}

function neighborIndices(contour: Contour, index: number): { prev: number; next: number } | null {
  const count = contour.nodes.length;
  if (contour.closed) {
    if (count < 3) return null;
    return { prev: (index - 1 + count) % count, next: (index + 1) % count };
  }
  if (index <= 0 || index >= count - 1) return null;
  return { prev: index - 1, next: index + 1 };
}

/** Both adjacent segments must be straight lines. Curved corners use smooth handles instead. */
export function isRoundableCorner(contour: Contour, index: number): boolean {
  const node = contour.nodes[index];
  if (!node || node.type !== "corner") return false;
  const indices = neighborIndices(contour, index);
  if (!indices) return false;
  const segments = contourSegments(contour);
  const count = contour.nodes.length;
  const incoming = contour.closed ? (index - 1 + count) % count : index - 1;
  const outgoing = index;
  const incomingSeg = segments[incoming];
  const outgoingSeg = segments[outgoing];
  if (!incomingSeg?.line || !outgoingSeg?.line) return false;
  const basis = cornerBasis(contour, index);
  return Boolean(basis);
}

function cornerBasis(contour: Contour, index: number): CornerBasis | null {
  const node = contour.nodes[index];
  const indices = neighborIndices(contour, index);
  if (!node || !indices) return null;
  const prev = contour.nodes[indices.prev];
  const next = contour.nodes[indices.next];
  if (!prev || !next) return null;
  const uIn = normalize({ x: node.x - prev.x, y: node.y - prev.y });
  const uOut = normalize({ x: next.x - node.x, y: next.y - node.y });
  if (!uIn || !uOut) return null;
  const prevLen = Math.hypot(node.x - prev.x, node.y - prev.y);
  const nextLen = Math.hypot(next.x - node.x, next.y - node.y);
  if (prevLen < EPSILON || nextLen < EPSILON) return null;
  const dot = uIn.x * uOut.x + uIn.y * uOut.y;
  const cross = uIn.x * uOut.y - uIn.y * uOut.x;
  // Collinear and 180-degree reversals have no stable fillet.
  if (Math.abs(cross) < 1e-4 || dot < -0.9999) return null;
  const bisector = normalize({ x: uIn.x + uOut.x, y: uIn.y + uOut.y });
  if (!bisector) return null;
  return { prev, next, uIn, uOut, prevLen, nextLen, bisector, dot, cross };
}

export function cornerRadiusAxis(contour: Contour, index: number): Vec2 | null {
  const basis = cornerBasis(contour, index);
  return basis ? point(basis.bisector) : null;
}

export function maxCornerRadius(contour: Contour, index: number): number {
  const node = contour.nodes[index];
  const indices = neighborIndices(contour, index);
  if (!node || !indices) return 0;
  const prev = contour.nodes[indices.prev];
  const next = contour.nodes[indices.next];
  if (!prev || !next) return 0;
  const prevLen = Math.hypot(node.x - prev.x, node.y - prev.y);
  const nextLen = Math.hypot(next.x - node.x, next.y - node.y);
  return Math.max(0, Math.min(prevLen, nextLen) * MAX_INSET_RATIO);
}

export function cornerRadiusHandlePosition(
  contour: Contour,
  index: number,
  scale: number,
  offsetPx = 12,
): Vec2 | null {
  if (!isRoundableCorner(contour, index)) return null;
  const basis = cornerBasis(contour, index);
  const node = contour.nodes[index];
  if (!basis || !node) return null;
  const inset = clamp(node.cornerRadius ?? 0, 0, maxCornerRadius(contour, index));
  const distance = offsetPx / Math.max(scale, 0.0001) + inset;
  return { x: node.x + basis.bisector.x * distance, y: node.y + basis.bisector.y * distance };
}

/**
 * Expand live rounded corners into a temporary contour for rendering/compilation.
 * Source nodes are never mutated. Only sharp corners between straight segments are rounded.
 */
export function roundContourCorners(contour: Contour): Contour {
  if (!contour.nodes.length) return contour;
  const out: Node[] = [];
  let changed = false;
  for (let index = 0; index < contour.nodes.length; index++) {
    const node = contour.nodes[index];
    const radius = node.cornerRadius ?? 0;
    if (node.type !== "corner" || radius <= EPSILON || !isRoundableCorner(contour, index)) {
      out.push(node);
      continue;
    }
    const basis = cornerBasis(contour, index);
    if (!basis) {
      out.push(node);
      continue;
    }
    const inset = clamp(radius, 0, maxCornerRadius(contour, index));
    if (inset <= EPSILON) {
      out.push(node);
      continue;
    }
    const p1 = { x: node.x - basis.uIn.x * inset, y: node.y - basis.uIn.y * inset };
    const p2 = { x: node.x + basis.uOut.x * inset, y: node.y + basis.uOut.y * inset };
    const handle = inset * HANDLE_RATIO;
    out.push({
      x: p1.x,
      y: p1.y,
      inX: 0,
      inY: 0,
      outX: basis.uIn.x * handle,
      outY: basis.uIn.y * handle,
      type: "smooth",
    });
    out.push({
      x: p2.x,
      y: p2.y,
      inX: -basis.uOut.x * handle,
      inY: -basis.uOut.y * handle,
      outX: 0,
      outY: 0,
      type: "smooth",
    });
    changed = true;
  }
  return changed ? { ...contour, nodes: out } : contour;
}

export function effectiveContours(contours: Contour[]): Contour[] {
  return contours.map(roundContourCorners);
}
