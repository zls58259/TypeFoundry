import type { Contour, Node, Vec2 } from "../shared/types.ts";
import { uid } from "./model.ts";
import { normalizeContourDirections } from "./geometry.ts";

export type ShapeKind = "rectangle" | "ellipse" | "polygon" | "line";

export type ShapeSettings = {
  width: number;
  height: number;
  rectRadius: number;
  polygonSides: number;
  lineThickness: number;
};

export type ShapeBounds = {
  xMin: number;
  yMin: number;
  xMax: number;
  yMax: number;
};

const DEFAULT_SETTINGS: ShapeSettings = {
  width: 500,
  height: 500,
  rectRadius: 0,
  polygonSides: 6,
  lineThickness: 40,
};

export function defaultShapeSettings(upm: number): ShapeSettings {
  return {
    ...DEFAULT_SETTINGS,
    width: Math.round(upm * 0.5),
    height: Math.round(upm * 0.5),
    lineThickness: Math.max(1, Math.round(upm * 0.02)),
  };
}

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

function node(x: number, y: number, type: Node["type"] = "corner"): Node {
  return { x, y, inX: 0, inY: 0, outX: 0, outY: 0, type };
}

function boundsOf(start: Vec2, end: Vec2): ShapeBounds {
  return {
    xMin: Math.round(Math.min(start.x, end.x)),
    yMin: Math.round(Math.min(start.y, end.y)),
    xMax: Math.round(Math.max(start.x, end.x)),
    yMax: Math.round(Math.max(start.y, end.y)),
  };
}

export function shapeBounds(start: Vec2, end: Vec2, settings: ShapeSettings): ShapeBounds {
  if (Math.hypot(end.x - start.x, end.y - start.y) < 2) {
    return {
      xMin: Math.round(start.x - settings.width / 2),
      yMin: Math.round(start.y - settings.height / 2),
      xMax: Math.round(start.x + settings.width / 2),
      yMax: Math.round(start.y + settings.height / 2),
    };
  }
  return boundsOf(start, end);
}

function rectangle(bounds: ShapeBounds, settings: ShapeSettings): Contour {
  const width = Math.max(1, bounds.xMax - bounds.xMin);
  const height = Math.max(1, bounds.yMax - bounds.yMin);
  const radius = clamp(settings.rectRadius, 0, Math.min(width, height) * 0.45);
  const nodes = [
    node(bounds.xMin, bounds.yMin),
    node(bounds.xMax, bounds.yMin),
    node(bounds.xMax, bounds.yMax),
    node(bounds.xMin, bounds.yMax),
  ];
  if (radius > 0) for (const n of nodes) n.cornerRadius = radius;
  return { id: uid("shape"), closed: true, nodes };
}

function ellipse(bounds: ShapeBounds): Contour {
  const cx = (bounds.xMin + bounds.xMax) / 2;
  const cy = (bounds.yMin + bounds.yMax) / 2;
  const rx = Math.max(0.5, (bounds.xMax - bounds.xMin) / 2);
  const ry = Math.max(0.5, (bounds.yMax - bounds.yMin) / 2);
  const kx = rx * 0.5522847498;
  const ky = ry * 0.5522847498;
  const nodes = [
    { ...node(cx, cy + ry), inX: -kx, inY: 0, outX: kx, outY: 0, type: "smooth" as const },
    { ...node(cx + rx, cy), inX: 0, inY: ky, outX: 0, outY: -ky, type: "smooth" as const },
    { ...node(cx, cy - ry), inX: kx, inY: 0, outX: -kx, outY: 0, type: "smooth" as const },
    { ...node(cx - rx, cy), inX: 0, inY: -ky, outX: 0, outY: ky, type: "smooth" as const },
  ];
  return { id: uid("shape"), closed: true, nodes };
}

function polygon(bounds: ShapeBounds, settings: ShapeSettings): Contour {
  const cx = (bounds.xMin + bounds.xMax) / 2;
  const cy = (bounds.yMin + bounds.yMax) / 2;
  const rx = Math.max(0.5, (bounds.xMax - bounds.xMin) / 2);
  const ry = Math.max(0.5, (bounds.yMax - bounds.yMin) / 2);
  const sides = Math.round(clamp(settings.polygonSides, 3, 24));
  const nodes: Node[] = [];
  for (let i = 0; i < sides; i++) {
    const angle = -Math.PI / 2 + (i * Math.PI * 2) / sides;
    nodes.push(node(cx + Math.cos(angle) * rx, cy + Math.sin(angle) * ry));
  }
  return { id: uid("shape"), closed: true, nodes };
}

function line(start: Vec2, end: Vec2, settings: ShapeSettings): Contour {
  let dx = end.x - start.x;
  let dy = end.y - start.y;
  if (Math.hypot(dx, dy) < 2) {
    dx = Math.max(1, settings.width);
    dy = 0;
  }
  const len = Math.hypot(dx, dy);
  const ux = dx / len;
  const uy = dy / len;
  const half = Math.max(0.5, settings.lineThickness / 2);
  const nx = -uy * half;
  const ny = ux * half;
  const nodes = [
    node(start.x + nx, start.y + ny),
    node(end.x + nx, end.y + ny),
    node(end.x - nx, end.y - ny),
    node(start.x - nx, start.y - ny),
  ];
  return { id: uid("shape"), closed: true, nodes };
}

/** Create a closed shape contour in font units. */
export function createShape(
  kind: ShapeKind,
  start: Vec2,
  end: Vec2,
  settings: ShapeSettings,
): Contour {
  const bounds = shapeBounds(start, end, settings);
  let contour: Contour;
  if (kind === "rectangle") contour = rectangle(bounds, settings);
  else if (kind === "ellipse") contour = ellipse(bounds);
  else if (kind === "polygon") contour = polygon(bounds, settings);
  else contour = line(start, end, settings);
  return normalizeContourDirections([contour])[0] ?? contour;
}
