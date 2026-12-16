import {ink} from "../theme.ts";
import type { Contour, Glyph, Layer, Project, Vec2 } from "../../shared/types.ts";
import { cornerRadiusHandlePosition, effectiveContours, isRoundableCorner } from "../../core/cornerRounding.ts";
import {
  contourBounds,
  contourSegments,
  flattenComponents,
  transformContour,
  unionBounds,
  type Bounds,
  type Matrix,
} from "../../core/geometry.ts";

export type CanvasTheme = {
  bg: string;
  grid: string;
  gridMajor: string;
  guide: string;
  guideText: string;
  baseline: string;
  fontBox: string;
  fontBoxCjk: string;
  fontBoxFill: string;
  fontBoxLabel: string;
  referenceFill: string;
  referenceStroke: string;
  fill: string;
  stroke: string;
  componentFill: string;
  componentStroke: string;
  node: string;
  nodeFill: string;
  handle: string;
  handleLine: string;
  smooth: string;
  selected: string;
  anchor: string;
  advance: string;
  sidebearing: string;
  text: string;
  marquee: string;
  marqueeFill: string;
  snap: string;
};

export const LIGHT_CANVAS: CanvasTheme = {
  bg: ink.light.canvas,
  grid: "#f6f6f5",
  gridMajor: "#ebedef",
  guide: "#c6d3de",
  guideText: "#62656b",
  baseline: "#a9b8c6",
  fontBox: "#6d8ca2",
  fontBoxCjk: "#4e9d93",
  fontBoxFill: "rgba(13, 148, 136, 0.05)",
  fontBoxLabel: "#58687a",
  referenceFill: "#2563eb",
  referenceStroke: "#1d4ed8",
  fill: "rgba(20, 40, 60, 0.045)",
  stroke: "#121210",
  componentFill: "rgba(13, 148, 136, 0.05)",
  componentStroke: "rgba(13, 148, 136, 0.55)",
  node: "#465362",
  nodeFill: ink.light.canvas,
  handle: "#57687c",
  handleLine: "rgba(100, 120, 140, 0.5)",
  smooth: ink.light.accent,
  selected: ink.light.accent,
  anchor: "#b45309",
  advance: "#527288",
  sidebearing: "rgba(14, 116, 144, 0.05)",
  text: "#465362",
  marquee: "rgba(13, 148, 136, 0.9)",
  marqueeFill: "rgba(13, 148, 136, 0.07)",
  snap: "#db2777",
};

export const DARK_CANVAS: CanvasTheme = {
  bg: ink.dark.canvas,
  grid: "#1f2021",
  gridMajor: "#292a2c",
  guide: "#2a3a48",
  guideText: "#9caaba",
  baseline: "#3a4654",
  fontBox: "#5d7d91",
  fontBoxCjk: "#4b9b92",
  fontBoxFill: "rgba(94, 234, 212, 0.05)",
  fontBoxLabel: "#82a0b4",
  referenceFill: "#93c5fd",
  referenceStroke: "#bfdbfe",
  fill: "rgba(226, 236, 246, 0.055)",
  stroke: "#dfe9f2",
  componentFill: "rgba(94, 234, 212, 0.035)",
  componentStroke: "rgba(94, 234, 212, 0.55)",
  node: "#8fa3b8",
  nodeFill: "#0d1217",
  handle: "#88a0b1",
  handleLine: "rgba(110, 135, 160, 0.55)",
  smooth: "#6ee7d8",
  selected: ink.dark.accent,
  anchor: "#f5b455",
  advance: "#86adc0",
  sidebearing: "rgba(56, 189, 248, 0.05)",
  text: "#7c8b9c",
  marquee: "rgba(94, 234, 212, 0.9)",
  marqueeFill: "rgba(94, 234, 212, 0.08)",
  snap: "#f472b6",
};

export type ViewTransform = { scale: number; ox: number; oy: number };

export function toScreen(v: ViewTransform, p: Vec2): Vec2 {
  return { x: v.ox + p.x * v.scale, y: v.oy - p.y * v.scale };
}

export function toWorld(v: ViewTransform, p: Vec2): Vec2 {
  return { x: (p.x - v.ox) / v.scale, y: (v.oy - p.y) / v.scale };
}

export type Hover = {
  kind: "node" | "handle" | "cornerRadius" | "anchor" | "component" | "segment" | "contour" | "advance" | "none";
  contourId?: string;
  index?: number;
  side?: "in" | "out";
  id?: string;
  segmentIndex?: number;
};

export type RenderState = {
  project: Project;
  glyph: Glyph;
  masterId: string;
  theme: CanvasTheme;
  viewport: { scale: number; x: number; y: number };
  width: number;
  height: number;
  grid: boolean;
  showHandles: boolean;
  showAnchors?: boolean;
  showFontBox?: boolean;
  reference?: { contours: Contour[]; width: number; opacity: number } | null;
  selection: {
    nodes: { contourId: string; index: number }[];
    handles: { contourId: string; index: number; side: "in" | "out" }[];
    anchors: string[];
    components: string[];
    contourIds: string[];
  };
  hover: Hover;
  penPreview: { from: Vec2; out: Vec2; to: Vec2 } | null;
  marquee: { x0: number; y0: number; x1: number; y1: number } | null;
  shapePreview?: { kind: string; contours: Contour[]; bounds: { xMin: number; yMin: number; xMax: number; yMax: number } } | null;
  snapLines: { x?: number; y?: number }[];
};

export function resolvedContours(
  project: Project,
  glyph: Glyph,
  masterId: string,
): { own: Contour[]; components: { contour: Contour; componentId: string }[] } {
  const layer = glyph.layers[masterId];
  if (!layer) return { own: [], components: [] };
  const components: { contour: Contour; componentId: string }[] = [];
  for (const comp of layer.components) {
    const sub = flattenComponents(comp.ref, (name) => project.glyphs[name]?.layers[masterId]);
    const m: Matrix = { a: comp.a, b: comp.b, c: comp.c, d: comp.d, e: comp.e, f: comp.f };
    for (const contour of sub) components.push({ contour: transformContour(contour, m), componentId: comp.id });
  }
  return {
    own: effectiveContours(layer.contours),
    components: components.map((item) => ({ ...item, contour: roundComponentContour(item.contour) })),
  };
}

function roundComponentContour(contour: Contour): Contour {
  return effectiveContours([contour])[0] ?? contour;
}

export function glyphContentBounds(project: Project, glyph: Glyph, masterId: string): Bounds {
  const { own, components } = resolvedContours(project, glyph, masterId);
  let b: Bounds = { xMin: Infinity, yMin: Infinity, xMax: -Infinity, yMax: -Infinity, empty: true };
  for (const c of own) b = unionBounds(b, contourBounds(c));
  for (const c of components) b = unionBounds(b, contourBounds(c.contour));
  return b;
}

function pathForContours(contours: Contour[], v: ViewTransform): Path2D {
  const path = new Path2D();
  for (const contour of contours) {
    if (!contour.nodes.length) continue;
    const segments = contourSegments(contour);
    if (!segments.length) continue;
    const start = toScreen(v, contour.nodes[0]);
    path.moveTo(start.x, start.y);
    for (const seg of segments) {
      const d = toScreen(v, seg.d);
      if (seg.line) {
        path.lineTo(d.x, d.y);
      } else {
        const c1 = toScreen(v, seg.c1);
        const c2 = toScreen(v, seg.c2);
        path.bezierCurveTo(c1.x, c1.y, c2.x, c2.y, d.x, d.y);
      }
    }
    if (contour.closed) path.closePath();
  }
  return path;
}

function drawGrid(ctx: CanvasRenderingContext2D, state: RenderState, v: ViewTransform): void {
  const { width, height, theme, viewport } = state;
  const worldLeft = (0 - viewport.x) / viewport.scale;
  const worldRight = (width - viewport.x) / viewport.scale;
  const worldTop = (0 - viewport.y) / -viewport.scale;
  const worldBottom = (height - viewport.y) / -viewport.scale;
  const targetPx = 32;
  let step = 10;
  const raw = targetPx / viewport.scale;
  const pow = Math.pow(10, Math.floor(Math.log10(raw)));
  const norm = raw / pow;
  step = norm <= 1 ? pow : norm <= 2 ? 2 * pow : norm <= 5 ? 5 * pow : 10 * pow;
  const major = step * 5;
  ctx.lineWidth = 1;
  const startX = Math.floor(worldLeft / step) * step;
  const endX = Math.ceil(worldRight / step) * step;
  for (let x = startX; x <= endX; x += step) {
    const sx = Math.round(v.ox + x * v.scale) + 0.5;
    ctx.strokeStyle = Math.abs(x / major - Math.round(x / major)) < 1e-6 ? theme.gridMajor : theme.grid;
    ctx.beginPath();
    ctx.moveTo(sx, 0);
    ctx.lineTo(sx, height);
    ctx.stroke();
  }
  const startY = Math.floor(worldBottom / step) * step;
  const endY = Math.ceil(worldTop / step) * step;
  for (let y = startY; y <= endY; y += step) {
    const sy = Math.round(v.oy - y * v.scale) + 0.5;
    ctx.strokeStyle = Math.abs(y / major - Math.round(y / major)) < 1e-6 ? theme.gridMajor : theme.grid;
    ctx.beginPath();
    ctx.moveTo(0, sy);
    ctx.lineTo(width, sy);
    ctx.stroke();
  }
}

function drawFontBoxes(ctx: CanvasRenderingContext2D, state: RenderState, v: ViewTransform): void {
  const layer = state.glyph.layers[state.masterId];
  if (!layer) return;
  const font = state.project.font;
  const drawBox = (x0: number, x1: number, yTop: number, yBottom: number, color: string, label: string) => {
    const left = v.ox + Math.min(x0, x1) * v.scale;
    const right = v.ox + Math.max(x0, x1) * v.scale;
    const top = v.oy - Math.max(yTop, yBottom) * v.scale;
    const bottom = v.oy - Math.min(yTop, yBottom) * v.scale;
    ctx.fillStyle = state.theme.fontBoxFill;
    ctx.fillRect(left, top, right - left, bottom - top);
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.4;
    ctx.setLineDash([5, 4]);
    ctx.strokeRect(Math.round(left) + 0.5, Math.round(top) + 0.5, Math.round(right - left), Math.round(bottom - top));
    ctx.setLineDash([]);
    ctx.fillStyle = state.theme.fontBoxLabel;
    ctx.font = "9px 'SF Mono', Menlo, monospace";
    ctx.textBaseline = "bottom";
    ctx.fillText(label, left + 5, top - 4);
  };

  drawBox(0, layer.width, font.ascender, font.descender, state.theme.fontBox, "字身框");
  if (state.glyph.category === "Han") {
    drawBox(0, font.unitsPerEm, font.unitsPerEm, 0, state.theme.fontBoxCjk, `字面框 ${font.unitsPerEm}×${font.unitsPerEm}`);
  }
}

function drawGuides(ctx: CanvasRenderingContext2D, state: RenderState, v: ViewTransform): void {
  const layer = state.glyph.layers[state.masterId];
  if (!layer) return;
  const metrics = [
    { y: 0, color: state.theme.baseline, label: "baseline", dash: [] as number[] },
    { y: state.project.font.xHeight, color: state.theme.guide, label: "x-height", dash: [4, 5] },
    { y: state.project.font.capHeight, color: state.theme.guide, label: "cap", dash: [4, 5] },
    { y: state.project.font.ascender, color: state.theme.guide, label: "ascender", dash: [5, 6] },
    { y: state.project.font.descender, color: state.theme.guide, label: "descender", dash: [5, 6] },
  ];
  ctx.font = "10px 'SF Mono', Menlo, monospace";
  ctx.textBaseline = "bottom";
  for (const m of metrics) {
    const y = Math.round(v.oy - m.y * v.scale) + 0.5;
    if (y < -20 || y > state.height + 20) continue;
    ctx.strokeStyle = m.color;
    ctx.lineWidth = 1;
    ctx.setLineDash(m.dash);
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(state.width, y);
    ctx.stroke();
    ctx.setLineDash([]);
    if (m.label) {
      ctx.fillStyle = state.theme.guideText;
      ctx.fillText(m.label, 10, y - 4);
    }
  }

  // advance width + sidebearings
  const width = layer.width;
  const sx0 = Math.round(v.ox) + 0.5;
  const sx1 = Math.round(v.ox + width * v.scale) + 0.5;
  const bounds = glyphContentBounds(state.project, state.glyph, state.masterId);
  if (!bounds.empty) {
    const xMin = v.ox + bounds.xMin * v.scale;
    const xMax = v.ox + bounds.xMax * v.scale;
    ctx.fillStyle = state.theme.sidebearing;
    ctx.fillRect(sx0, 0, Math.max(0, xMin - sx0), state.height);
    ctx.fillRect(xMax, 0, Math.max(0, sx1 - xMax), state.height);
  }
  ctx.strokeStyle = state.theme.advance;
  ctx.lineWidth = 1;
  ctx.setLineDash([3, 4]);
  ctx.beginPath();
  ctx.moveTo(sx1, 0);
  ctx.lineTo(sx1, state.height);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.beginPath();
  ctx.moveTo(sx0, 0);
  ctx.lineTo(sx0, state.height);
  ctx.stroke();
  ctx.font = "10px 'SF Mono', Menlo, monospace";
  ctx.textBaseline = "bottom";
  ctx.fillStyle = state.theme.advance;
  // Keep the last 190px free for the zoom controls.
  const right = Math.min(sx1, state.width - 196);
  ctx.save();
  ctx.textAlign = "right";
  ctx.fillText(`${Math.round(width)}`, right, state.height - 10);
  ctx.restore();
  ctx.fillStyle = state.theme.guideText;
  if (!bounds.empty) {
    ctx.fillText(`LSB ${Math.round(bounds.xMin)}`, sx0 + 6, state.height - 10);
    ctx.save();
    ctx.textAlign = "right";
    ctx.fillText(`RSB ${Math.round(width - bounds.xMax)}`, right, state.height - 26);
    ctx.restore();
  }
}

const NODE_SIZE = 4.6;
const HANDLE_SIZE = 3.6;

function drawHandlesForNode(
  ctx: CanvasRenderingContext2D,
  v: ViewTransform,
  node: { x: number; y: number; inX: number; inY: number; outX: number; outY: number },
  selected: boolean,
  theme: CanvasTheme,
): void {
  const p = toScreen(v, node);
  const inP = toScreen(v, { x: node.x + node.inX, y: node.y + node.inY });
  const outP = toScreen(v, { x: node.x + node.outX, y: node.y + node.outY });
  ctx.strokeStyle = selected ? "rgba(94,234,212,0.65)" : theme.handleLine;
  ctx.lineWidth = 1;
  if (Math.abs(node.inX) + Math.abs(node.inY) > 1e-6) {
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(inP.x, inP.y);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(inP.x, inP.y, HANDLE_SIZE, 0, Math.PI * 2);
    ctx.fillStyle = theme.nodeFill;
    ctx.fill();
    ctx.strokeStyle = selected ? theme.selected : theme.handle;
    ctx.stroke();
  }
  if (Math.abs(node.outX) + Math.abs(node.outY) > 1e-6) {
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(outP.x, outP.y);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(outP.x, outP.y, HANDLE_SIZE, 0, Math.PI * 2);
    ctx.fillStyle = theme.nodeFill;
    ctx.fill();
    ctx.strokeStyle = selected ? theme.selected : theme.handle;
    ctx.stroke();
  }
}

function drawNodes(ctx: CanvasRenderingContext2D, state: RenderState, v: ViewTransform): void {
  const layer = state.glyph.layers[state.masterId];
  if (!layer) return;
  const selectedKeys = new Set(state.selection.nodes.map((n) => `${n.contourId}:${n.index}`));
  const hover = state.hover;
  const showAll = state.showHandles;
  for (const contour of layer.contours) {
    const contourSelected = state.selection.contourIds.includes(contour.id);
    for (let i = 0; i < contour.nodes.length; i++) {
      const node = contour.nodes[i];
      const key = `${contour.id}:${i}`;
      const selected = selectedKeys.has(key);
      const isHover = hover.kind === "node" && hover.contourId === contour.id && hover.index === i;
      const hasSelectedNeighbor = state.selection.nodes.some(
        (n) => n.contourId === contour.id && (n.index === i || Math.abs(n.index - i) === 1),
      );
      if (selected || isHover || hasSelectedNeighbor || showAll) {
        drawHandlesForNode(ctx, v, node, selected, state.theme);
      }
      const p = toScreen(v, node);
      ctx.beginPath();
      if (node.type === "smooth") {
        ctx.arc(p.x, p.y, NODE_SIZE, 0, Math.PI * 2);
      } else {
        ctx.rect(p.x - NODE_SIZE, p.y - NODE_SIZE, NODE_SIZE * 2, NODE_SIZE * 2);
      }
      if (selected || isHover) {
        ctx.fillStyle = state.theme.selected;
        ctx.fill();
        ctx.strokeStyle = "#032b26";
        ctx.lineWidth = 1.5;
        ctx.stroke();
      } else {
        ctx.fillStyle = state.theme.nodeFill;
        ctx.fill();
        ctx.strokeStyle = contourSelected ? state.theme.selected : state.theme.node;
        ctx.lineWidth = 1.2;
        ctx.stroke();
      }
    }
  }
}

function drawCornerRadiusHandles(ctx: CanvasRenderingContext2D, state: RenderState, v: ViewTransform): void {
  const layer = state.glyph.layers[state.masterId];
  if (!layer) return;
  const selected = new Set(state.selection.nodes.map((node) => `${node.contourId}:${node.index}`));
  for (const contour of layer.contours) {
    for (let index = 0; index < contour.nodes.length; index++) {
      if (!selected.has(`${contour.id}:${index}`) || !isRoundableCorner(contour, index)) continue;
      const node = contour.nodes[index];
      const handle = cornerRadiusHandlePosition(contour, index, v.scale);
      if (!handle) continue;
      const p = toScreen(v, node);
      const hp = toScreen(v, handle);
      const hovered =
        state.hover.kind === "cornerRadius" &&
        state.hover.contourId === contour.id &&
        state.hover.index === index;
      ctx.save();
      ctx.strokeStyle = hovered ? ink.light.canvas : state.theme.selected;
      ctx.lineWidth = hovered ? 1.6 : 1;
      ctx.setLineDash([2, 3]);
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(hp.x, hp.y);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.arc(hp.x, hp.y, 4.5, 0, Math.PI * 2);
      ctx.fillStyle = state.theme.bg;
      ctx.fill();
      ctx.strokeStyle = state.theme.selected;
      ctx.lineWidth = 1.4;
      ctx.stroke();
      // Small corner glyph inside the round handle.
      ctx.beginPath();
      ctx.arc(hp.x - 1.1, hp.y + 1.1, 2.2, Math.PI, Math.PI * 1.5);
      ctx.strokeStyle = state.theme.selected;
      ctx.lineWidth = 1.1;
      ctx.stroke();
      ctx.restore();
    }
  }
}

function drawAnchors(ctx: CanvasRenderingContext2D, state: RenderState, v: ViewTransform): void {
  if (state.showAnchors === false) return;
  const layer = state.glyph.layers[state.masterId];
  if (!layer) return;
  for (const anchor of layer.anchors) {
    const p = toScreen(v, anchor);
    const selected = state.selection.anchors.includes(anchor.id);
    ctx.beginPath();
    ctx.moveTo(p.x, p.y - 5);
    ctx.lineTo(p.x + 5, p.y);
    ctx.lineTo(p.x, p.y + 5);
    ctx.lineTo(p.x - 5, p.y);
    ctx.closePath();
    ctx.fillStyle = selected ? state.theme.anchor : "#1a1410";
    ctx.fill();
    ctx.strokeStyle = state.theme.anchor;
    ctx.lineWidth = 1.3;
    ctx.stroke();
    ctx.font = "10px 'SF Mono', Menlo, monospace";
    ctx.fillStyle = state.theme.anchor;
    ctx.textBaseline = "bottom";
    ctx.fillText(anchor.name, p.x + 8, p.y - 4);
  }
}

export function renderCanvas(ctx: CanvasRenderingContext2D, state: RenderState): void {
  const { width, height, theme, viewport } = state;
  const v: ViewTransform = { scale: viewport.scale, ox: viewport.x, oy: viewport.y };
  ctx.save();
  ctx.fillStyle = theme.bg;
  ctx.fillRect(0, 0, width, height);
  if (state.grid) drawGrid(ctx, state, v);

  if (state.shapePreview?.contours.length) {
    const preview = pathForContours(state.shapePreview.contours, v);
    ctx.save();
    ctx.fillStyle = theme.marqueeFill;
    ctx.strokeStyle = theme.selected;
    ctx.lineWidth = 1.4;
    ctx.setLineDash([5, 4]);
    ctx.fill(preview, "nonzero");
    ctx.stroke(preview);
    ctx.setLineDash([]);
    ctx.restore();
  }

  if (state.reference && state.reference.contours.length) {
    const layer = state.glyph.layers[state.masterId];
    const offset = layer ? ((layer.width - state.reference.width) / 2) * v.scale : 0;
    ctx.save();
    ctx.globalAlpha = state.reference.opacity;
    ctx.translate(offset, 0);
    const referencePath = pathForContours(state.reference.contours, v);
    ctx.fillStyle = theme.referenceFill;
    ctx.fill(referencePath, "nonzero");
    ctx.strokeStyle = theme.referenceStroke;
    ctx.lineWidth = 1;
    ctx.stroke(referencePath);
    ctx.restore();
  }

  if (state.showFontBox !== false) drawFontBoxes(ctx, state, v);
  drawGuides(ctx, state, v);

  const { own, components } = resolvedContours(state.project, state.glyph, state.masterId);
  const allPath = pathForContours([...own, ...components.map((c) => c.contour)], v);
  ctx.fillStyle = theme.fill;
  ctx.fill(allPath, "nonzero");

  for (const c of components) {
    const p = pathForContours([c.contour], v);
    ctx.fillStyle = theme.componentFill;
    ctx.fill(p, "nonzero");
    ctx.strokeStyle = theme.componentStroke;
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 4]);
    ctx.stroke(p);
    ctx.setLineDash([]);
  }

  ctx.strokeStyle = theme.stroke;
  ctx.lineWidth = 1.35;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.stroke(pathForContours(own, v));

  for (const contourId of state.selection.contourIds) {
    const contour = own.find((c) => c.id === contourId);
    if (!contour) continue;
    ctx.strokeStyle = theme.selected;
    ctx.lineWidth = 2;
    ctx.stroke(pathForContours([contour], v));
  }

  if (state.hover.kind === "contour" && state.hover.contourId) {
    const contour = own.find((c) => c.id === state.hover.contourId);
    if (contour) {
      ctx.strokeStyle = "rgba(94,234,212,0.45)";
      ctx.lineWidth = 2;
      ctx.stroke(pathForContours([contour], v));
    }
  }

  if (state.hover.kind === "segment" && state.hover.contourId && state.hover.segmentIndex != null) {
    const contour = own.find((c) => c.id === state.hover.contourId);
    const segment = contour ? contourSegments(contour)[state.hover.segmentIndex] : null;
    if (segment) {
      const a = toScreen(v, segment.a);
      const c1 = toScreen(v, segment.c1);
      const c2 = toScreen(v, segment.c2);
      const d = toScreen(v, segment.d);
      ctx.strokeStyle = "rgba(94,234,212,0.9)";
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      if (segment.line) ctx.lineTo(d.x, d.y);
      else ctx.bezierCurveTo(c1.x, c1.y, c2.x, c2.y, d.x, d.y);
      ctx.stroke();
    }
  }

  drawNodes(ctx, state, v);
  drawCornerRadiusHandles(ctx, state, v);
  drawAnchors(ctx, state, v);

  if (state.penPreview) {
    const from = toScreen(v, state.penPreview.from);
    const out = toScreen(v, state.penPreview.out);
    const to = toScreen(v, state.penPreview.to);
    ctx.strokeStyle = "rgba(94,234,212,0.7)";
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    ctx.bezierCurveTo(out.x, out.y, to.x, to.y, to.x, to.y);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.arc(to.x, to.y, 4, 0, Math.PI * 2);
    ctx.fillStyle = theme.selected;
    ctx.fill();
  }

  if (state.marquee) {
    const { x0, y0, x1, y1 } = state.marquee;
    const x = Math.min(x0, x1);
    const y = Math.min(y0, y1);
    const w = Math.abs(x1 - x0);
    const h = Math.abs(y1 - y0);
    ctx.fillStyle = theme.marqueeFill;
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = theme.marquee;
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 3]);
    ctx.strokeRect(x + 0.5, y + 0.5, w, h);
    ctx.setLineDash([]);
  }

  for (const line of state.snapLines) {
    if (line.x != null) {
      const sx = Math.round(v.ox + line.x * v.scale) + 0.5;
      ctx.strokeStyle = theme.snap;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(sx, 0);
      ctx.lineTo(sx, height);
      ctx.stroke();
    }
    if (line.y != null) {
      const sy = Math.round(v.oy - line.y * v.scale) + 0.5;
      ctx.strokeStyle = theme.snap;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, sy);
      ctx.lineTo(width, sy);
      ctx.stroke();
    }
  }
  ctx.restore();
}

export function layerContentBounds(project: Project, glyph: Glyph, masterId: string): Bounds {
  return glyphContentBounds(project, glyph, masterId);
}

export function emptyLayerBounds(): Bounds {
  return { xMin: Infinity, yMin: Infinity, xMax: -Infinity, yMax: -Infinity, empty: true };
}

export function layerForGlyph(glyph: Glyph, masterId: string): Layer | undefined {
  return glyph.layers[masterId];
}
