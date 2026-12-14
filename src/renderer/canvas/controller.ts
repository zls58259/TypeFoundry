import type { Contour, Node, Vec2 } from "../../shared/types.ts";
import {
  bendContourSegment,
  contourArea,
  contourBounds,
  contourContainsPoint,
  contourSegments,
  nearestOnSegment,
  type Bounds,
} from "../../core/geometry.ts";
import { layerOf } from "../../core/model.ts";
import { createShape, shapeBounds, type ShapeKind, type ShapeSettings } from "../../core/shapes.ts";
import {
  cornerRadiusAxis,
  cornerRadiusHandlePosition,
  isRoundableCorner,
  maxCornerRadius,
} from "../../core/cornerRounding.ts";
import type { NodeRef, Store, Viewport } from "../store.ts";
import type { ReferenceGlyph } from "../referenceFont.ts";
import { DARK_CANVAS, LIGHT_CANVAS, glyphContentBounds, renderCanvas, toScreen, toWorld, type Hover } from "./render.ts";

const MIN_SCALE = 0.015;
const MAX_SCALE = 60;

type Callbacks = {
  onPickComponent?: (world: Vec2) => void;
  onOpenGlyph?: (name: string) => void;
};

type Drag =
  | { kind: "pan"; startX: number; startY: number; viewport: Viewport }
  | {
      kind: "nodes";
      start: Vec2;
      nodes: NodeRef[];
      originals: Map<string, { x: number; y: number }>;
    }
  | {
      kind: "handle";
      ref: NodeRef;
      side: "in" | "out";
      start: Vec2;
      nodeOriginal: { x: number; y: number; inX: number; inY: number; outX: number; outY: number };
      symmetric: boolean;
    }
  | {
      kind: "anchors";
      ids: string[];
      primaryId: string;
      start: Vec2;
      originals: Map<string, { x: number; y: number }>;
    }
  | { kind: "component"; id: string; start: Vec2; original: { e: number; f: number } }
  | { kind: "width"; start: Vec2; original: number }
  | {
      kind: "contours";
      contourIds: string[];
      start: Vec2;
      originals: Map<string, Map<number, { x: number; y: number }>>;
    }
  | {
      kind: "segment";
      contourId: string;
      segmentIndex: number;
      start: Vec2;
      original: Contour;
    }
  | {
      kind: "shape";
      shape: ShapeKind;
      start: Vec2;
      current: Vec2;
    }
  | {
      kind: "cornerRadius";
      refs: NodeRef[];
      start: Vec2;
      axis: Vec2;
      originals: Map<string, number>;
    }
  | { kind: "marquee"; startScreen: Vec2; currentScreen: Vec2; additive: boolean; nodesOnly?: boolean }
  | { kind: "pen"; ref: NodeRef; start: Vec2 };

type PenState = {
  contourId: string | null;
  lastRef: NodeRef | null;
};

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

function keyOf(ref: { contourId: string; index: number }): string {
  return `${ref.contourId}:${ref.index}`;
}

function isShapeTool(tool: string): tool is ShapeKind {
  return tool === "rectangle" || tool === "ellipse" || tool === "polygon" || tool === "line";
}

export class CanvasController {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private store: Store;
  private callbacks: Callbacks;
  private ro: ResizeObserver;
  private raf = 0;
  private dirty = true;
  private disposed = false;
  private width = 0;
  private height = 0;
  private dpr = 2;
  private hover: Hover = { kind: "none" };
  private drag: Drag | null = null;
  private pen: PenState = { contourId: null, lastRef: null };
  private penPreview: Vec2 | null = null;
  private reference: ReferenceGlyph | null = null;
  private snapLines: { x?: number; y?: number }[] = [];
  private lastFitKey = "";
  private spaceDown = false;
  private unsubscribe: () => void;

  constructor(canvas: HTMLCanvasElement, store: Store, callbacks: Callbacks = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d", { alpha: false })!;
    this.store = store;
    this.callbacks = callbacks;
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(canvas.parentElement ?? canvas);
    this.resize();
    this.unsubscribe = store.subscribe(() => {
      this.dirty = true;
      this.maybeFit();
    });
    canvas.addEventListener("pointerdown", this.onPointerDown);
    canvas.addEventListener("pointermove", this.onPointerMove);
    canvas.addEventListener("pointerup", this.onPointerUp);
    canvas.addEventListener("pointercancel", this.onPointerUp);
    canvas.addEventListener("pointerleave", this.onPointerLeave);
    canvas.addEventListener("wheel", this.onWheel, { passive: false });
    canvas.addEventListener("dblclick", this.onDoubleClick);
    canvas.addEventListener("contextmenu", (e) => e.preventDefault());
    this.loop();
    this.maybeFit(true);
  }

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.ro.disconnect();
    this.unsubscribe();
    this.canvas.removeEventListener("pointerdown", this.onPointerDown);
    this.canvas.removeEventListener("pointermove", this.onPointerMove);
    this.canvas.removeEventListener("pointerup", this.onPointerUp);
    this.canvas.removeEventListener("pointercancel", this.onPointerUp);
    this.canvas.removeEventListener("pointerleave", this.onPointerLeave);
    this.canvas.removeEventListener("wheel", this.onWheel);
    this.canvas.removeEventListener("dblclick", this.onDoubleClick);
  }

  setSpaceDown(down: boolean): void {
    this.spaceDown = down;
    this.updateCursor();
  }

  setReference(reference: ReferenceGlyph | null): void {
    this.reference = reference;
    this.dirty = true;
  }

  private resize(): void {
    const parent = this.canvas.parentElement;
    if (!parent) return;
    const rect = parent.getBoundingClientRect();
    this.dpr = Math.min(3, window.devicePixelRatio || 1);
    const oldWidth=this.width, oldHeight=this.height;
    this.width = Math.max(1, Math.floor(rect.width));
    this.height = Math.max(1, Math.floor(rect.height));
    if (oldWidth && oldHeight && (oldWidth!==this.width || oldHeight!==this.height)) {
      const vp = this.viewport();
      this.store.setViewport({...vp, x:vp.x+(this.width-oldWidth)/2, y:vp.y+(this.height-oldHeight)/2});
    }
    this.canvas.width = Math.floor(this.width * this.dpr);
    this.canvas.height = Math.floor(this.height * this.dpr);
    this.canvas.style.width = `${this.width}px`;
    this.canvas.style.height = `${this.height}px`;
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.dirty = true;
  }

  private viewport(): Viewport {
    return this.store.getState().ui.viewport;
  }

  private maybeFit(force = false): void {
    const { ui, project } = this.store.getState();
    const glyph = project.glyphs[ui.currentGlyph];
    if (!glyph) return;
    const fitKey = `${ui.currentGlyph}:${ui.fitEpoch}`;
    if (!force && fitKey === this.lastFitKey) return;
    this.lastFitKey = fitKey;
    const bounds = glyphContentBounds(project, glyph, ui.currentMasterId);
    const layer = layerOf(glyph, ui.currentMasterId);
    let xMin: number;
    let yMin: number;
    let xMax: number;
    let yMax: number;
    if (bounds.empty) {
      xMin = -80;
      xMax = Math.max(400, layer.width || project.font.unitsPerEm * 0.5) + 80;
      yMin = project.font.descender - 80;
      yMax = project.font.ascender + 80;
    } else {
      xMin = bounds.xMin;
      xMax = Math.max(bounds.xMax, layer.width || bounds.xMax);
      yMin = bounds.yMin;
      yMax = bounds.yMax;
    }
    const pad = 78;
    const bw = Math.max(1, xMax - xMin);
    const bh = Math.max(1, yMax - yMin);
    const scale = clamp(
      Math.min((this.width - pad * 2) / bw, (this.height - pad * 2) / bh),
      MIN_SCALE,
      MAX_SCALE,
    );
    const vp: Viewport = {
      scale,
      x: (this.width - bw * scale) / 2 - xMin * scale,
      y: (this.height - bh * scale) / 2 + yMax * scale,
    };
    this.store.setViewport(vp);
    this.dirty = true;
  }

  fit(): void {
    this.maybeFit(true);
  }

  zoomBy(factor: number): void {
    const vp = this.viewport();
    const cx = this.width / 2;
    const cy = this.height / 2;
    this.zoomAt(cx, cy, vp.scale * factor);
  }

  zoomAt(sx: number, sy: number, nextScale: number): void {
    const vp = this.viewport();
    const scale = clamp(nextScale, MIN_SCALE, MAX_SCALE);
    const world = toWorld({ scale: vp.scale, ox: vp.x, oy: vp.y }, { x: sx, y: sy });
    this.store.setViewport({
      scale,
      x: sx - world.x * scale,
      y: sy + world.y * scale,
    });
    this.dirty = true;
  }

  actualSize(): void {
    const vp = this.viewport();
    this.store.setViewport({ ...vp, scale: 1 });
    this.dirty = true;
  }

  private transform() {
    const vp = this.viewport();
    return { scale: vp.scale, ox: vp.x, oy: vp.y };
  }

  private currentLayer() {
    const { project, ui } = this.store.getState();
    const glyph = project.glyphs[ui.currentGlyph];
    if (!glyph) return undefined;
    return glyph.layers[ui.currentMasterId];
  }

  private screenPoint(e: PointerEvent): Vec2 {
    const rect = this.canvas.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }

  private worldPoint(e: PointerEvent): Vec2 {
    return toWorld(this.transform(), this.screenPoint(e));
  }

  private isHandleVisible(contourId: string, index: number): boolean {
    const { ui } = this.store.getState();
    if (ui.showHandles) return true;
    if (ui.selection.nodes.some((n) => n.contourId === contourId && n.index === index)) return true;
    if (
      this.hover.kind === "node" &&
      this.hover.contourId === contourId &&
      this.hover.index === index
    ) {
      return true;
    }
    return ui.selection.nodes.some(
      (n) => n.contourId === contourId && Math.abs(n.index - index) === 1 && n.index !== index,
    );
  }

  private hitTest(sx: number, sy: number, options: { ignoreAnchors?: boolean } = {}): { hit: Hover; world: Vec2 } {
    const t = this.transform();
    const world = toWorld(t, { x: sx, y: sy });
    const layer = this.currentLayer();
    const ui = this.store.getState().ui;
    if (!layer) return { hit: { kind: "none" }, world };
    const near = 8;
    const handleNear = 10;
    // Selected corner-radius handles take priority over ordinary nodes.
    for (const ref of ui.selection.nodes) {
      const contour = layer.contours.find((item) => item.id === ref.contourId);
      if (!contour || !isRoundableCorner(contour, ref.index)) continue;
      const handle = cornerRadiusHandlePosition(contour, ref.index, t.scale);
      if (!handle) continue;
      const p = toScreen(t, handle);
      if (Math.hypot(p.x - sx, p.y - sy) <= handleNear) {
        return { hit: { kind: "cornerRadius", contourId: contour.id, index: ref.index }, world };
      }
    }
    // handles first
    for (const contour of layer.contours) {
      for (let i = 0; i < contour.nodes.length; i++) {
        if (!this.isHandleVisible(contour.id, i)) continue;
        const node = contour.nodes[i];
        for (const side of ["in", "out"] as const) {
          const hx = node.x + (side === "in" ? node.inX : node.outX);
          const hy = node.y + (side === "in" ? node.inY : node.outY);
          if (Math.abs(node[side === "in" ? "inX" : "outX"]) + Math.abs(node[side === "in" ? "inY" : "outY"]) < 1e-6) continue;
          const p = toScreen(t, { x: hx, y: hy });
          if (Math.hypot(p.x - sx, p.y - sy) <= handleNear) {
            return { hit: { kind: "handle", contourId: contour.id, index: i, side }, world };
          }
        }
      }
    }
    for (const contour of layer.contours) {
      for (let i = 0; i < contour.nodes.length; i++) {
        const p = toScreen(t, contour.nodes[i]);
        if (Math.hypot(p.x - sx, p.y - sy) <= near) {
          return { hit: { kind: "node", contourId: contour.id, index: i }, world };
        }
      }
    }
    if (!options.ignoreAnchors) {
      for (const anchor of layer.anchors) {
        const p = toScreen(t, anchor);
        if (Math.hypot(p.x - sx, p.y - sy) <= near) {
          return { hit: { kind: "anchor", id: anchor.id }, world };
        }
      }
    }
    for (const component of layer.components) {
      const glyph = this.store.getState().project.glyphs[component.ref];
      const masterId = ui.currentMasterId;
      if (!glyph) continue;
      const bounds = glyphContentBounds(this.store.getState().project, glyph, masterId);
      if (bounds.empty) continue;
      // approximate component bounds by transforming the rectangle corners
      const corners = [
        { x: bounds.xMin, y: bounds.yMin },
        { x: bounds.xMax, y: bounds.yMin },
        { x: bounds.xMax, y: bounds.yMax },
        { x: bounds.xMin, y: bounds.yMax },
      ].map((p) => ({
        x: component.a * p.x + component.c * p.y + component.e,
        y: component.b * p.x + component.d * p.y + component.f,
      }));
      const xs = corners.map((p) => p.x);
      const ys = corners.map((p) => p.y);
      if (
        world.x >= Math.min(...xs) &&
        world.x <= Math.max(...xs) &&
        world.y >= Math.min(...ys) &&
        world.y <= Math.max(...ys)
      ) {
        return { hit: { kind: "component", id: component.id }, world };
      }
    }
    // advance width line
    const width = layer.width;
    const advX = t.ox + width * t.scale;
    if (Math.abs(advX - sx) <= 6) {
      return { hit: { kind: "advance" }, world };
    }
    // segments
    for (const contour of layer.contours) {
      const segments = contourSegments(contour);
      for (let i = 0; i < segments.length; i++) {
        const hit = nearestOnSegment(segments[i], world);
        if (hit.distance * t.scale <= 6) {
          return { hit: { kind: "segment", contourId: contour.id, segmentIndex: i }, world };
        }
      }
    }
    // closed path interiors: prefer the smallest containing contour (inner holes first)
    const interior = layer.contours
      .filter((contour) => contour.closed && contour.nodes.length >= 3 && contourContainsPoint(contour, world))
      .sort((a, b) => Math.abs(contourArea(a)) - Math.abs(contourArea(b)));
    if (interior[0]) return { hit: { kind: "contour", contourId: interior[0].id }, world };
    return { hit: { kind: "none" }, world };
  }

  private updateCursor(): void {
    if (this.spaceDown || this.drag?.kind === "pan") {
      this.canvas.style.cursor = "grab";
      return;
    }
    const { ui } = this.store.getState();
    if (isShapeTool(ui.tool)) {
      this.canvas.style.cursor = "crosshair";
      return;
    }
    if (ui.tool === "anchor") {
      if (this.hover.kind === "node" || this.hover.kind === "handle" || this.hover.kind === "cornerRadius") this.canvas.style.cursor = "pointer";
      else if (this.hover.kind === "segment") this.canvas.style.cursor = "copy";
      else if (this.hover.kind === "contour") this.canvas.style.cursor = "move";
      else this.canvas.style.cursor = "crosshair";
      return;
    }
    if (ui.tool === "mark") {
      this.canvas.style.cursor = this.hover.kind === "anchor" ? "pointer" : "crosshair";
      return;
    }
    if (ui.tool === "pen") {
      this.canvas.style.cursor = "crosshair";
      return;
    }
    if (ui.tool === "component") {
      this.canvas.style.cursor = "copy";
      return;
    }
    if (this.hover.kind === "advance") this.canvas.style.cursor = "ew-resize";
    else if (this.hover.kind === "contour" || this.hover.kind === "segment") this.canvas.style.cursor = "move";
    else if (this.hover.kind === "node" || this.hover.kind === "handle" || this.hover.kind === "cornerRadius" || this.hover.kind === "anchor") {
      this.canvas.style.cursor = "pointer";
    } else this.canvas.style.cursor = "default";
  }

  private capturePointer(e: PointerEvent): void {
    try {
      this.canvas.setPointerCapture(e.pointerId);
    } catch {
      // synthetic test events may not have an active pointer
    }
  }

  private releasePointer(e: PointerEvent): void {
    try {
      this.canvas.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  }

  private startPan(e: PointerEvent): void {
    const vp = this.viewport();
    this.drag = { kind: "pan", startX: e.clientX, startY: e.clientY, viewport: vp };
    this.capturePointer(e);
    this.canvas.style.cursor = "grabbing";
  }

  private onPointerDown = (e: PointerEvent): void => {
    const s = this.screenPoint(e);
    const { ui } = this.store.getState();
    if (e.button === 1 || this.spaceDown) {
      this.startPan(e);
      return;
    }
    if (e.button !== 0) return;
    const { hit } = this.hitTest(s.x, s.y);
    const world = this.worldPoint(e);
    if (isShapeTool(ui.tool)) {
      this.beginShapeDrag(e, ui.tool, world);
      return;
    }
    if (ui.tool === "pen") {
      this.penDown(e, world, s);
      return;
    }
    if (ui.tool === "anchor") {
      this.vectorAnchorDown(e, s, world);
      return;
    }
    if (ui.tool === "mark") {
      if (hit.kind === "anchor" && hit.id) {
        this.anchorHitDown(e, hit.id);
      } else {
        const snapped = this.snapWorld(world);
        this.snapLines = snapped.guides;
        this.beginNewAnchor(e, snapped.point);
        this.dirty = true;
      }
      return;
    }
    if (ui.tool === "component") {
      this.callbacks.onPickComponent?.(world);
      return;
    }
    // select tool
    if (hit.kind === "cornerRadius" && hit.contourId && hit.index != null) {
      this.beginCornerRadiusDrag(e, ui.selection.nodes.length ? ui.selection.nodes : [{ contourId: hit.contourId, index: hit.index }]);
      return;
    }
    if (hit.kind === "handle" && hit.contourId && hit.index != null && hit.side) {
      this.beginHandleDrag(e, { contourId: hit.contourId, index: hit.index }, hit.side, !e.altKey);
      return;
    }
    if (hit.kind === "node" && hit.contourId && hit.index != null) {
      const ref = { contourId: hit.contourId, index: hit.index };
      const selected = ui.selection.nodes.some((n) => keyOf(n) === keyOf(ref));
      const hitContour = this.currentLayer()?.contours.find((c) => c.id === ref.contourId);
      if (e.altKey && hitContour && isRoundableCorner(hitContour, ref.index)) {
        const refs = selected && ui.selection.nodes.length ? ui.selection.nodes : [ref];
        this.selectNodeRefs(refs);
        this.beginCornerRadiusDrag(e, refs);
        return;
      }
      let nodes: NodeRef[];
      if (e.shiftKey) {
        const exists = ui.selection.nodes.some((n) => keyOf(n) === keyOf(ref));
        nodes = exists
          ? ui.selection.nodes.filter((n) => keyOf(n) !== keyOf(ref))
          : [...ui.selection.nodes, ref];
        this.selectNodeRefs(nodes);
        return;
      }
      nodes = selected ? ui.selection.nodes : [ref];
      this.selectNodeRefs(nodes);
      this.beginNodeDrag(e, nodes);
      return;
    }
    if (hit.kind === "anchor" && hit.id) {
      this.anchorHitDown(e, hit.id);
      return;
    }
    if (hit.kind === "component" && hit.id) {
      this.store.setSelection({ nodes: [], handles: [], anchors: [], components: [hit.id], contourIds: [] });
      const layer = this.currentLayer();
      const component = layer?.components.find((c) => c.id === hit.id);
      if (component) {
        this.store.beginTransaction("移动组件");
        this.drag = {
          kind: "component",
          id: hit.id,
          start: world,
          original: { e: component.e, f: component.f },
        };
        this.capturePointer(e);
      }
      return;
    }
    if (hit.kind === "advance") {
      const layer = this.currentLayer();
      if (layer) {
        this.store.beginTransaction("调整字宽");
        this.drag = { kind: "width", start: world, original: layer.width };
        this.capturePointer(e);
      }
      return;
    }
    if ((hit.kind === "segment" || hit.kind === "contour") && hit.contourId) {
      this.pathHitDown(e, hit.contourId, hit.segmentIndex ?? null, "move");
      return;
    }
    if (!e.shiftKey) this.store.clearSelection();
    this.drag = {
      kind: "marquee",
      startScreen: s,
      currentScreen: s,
      additive: e.shiftKey,
    };
    this.capturePointer(e);
    this.dirty = true;
  };

  private selectNodeRefs(nodes: NodeRef[]): void {
    const contourIds = [...new Set(nodes.map((node) => node.contourId))];
    this.store.setSelection({ nodes, handles: [], anchors: [], components: [], contourIds });
  }

  private selectContourIds(contourIds: string[]): void {
    this.store.setSelection({ nodes: [], handles: [], anchors: [], components: [], contourIds });
  }

  private toggleContourSelection(contourId: string): void {
    const current = this.store.getState().ui.selection.contourIds;
    const contourIds = current.includes(contourId)
      ? current.filter((id) => id !== contourId)
      : [...current, contourId];
    this.selectContourIds(contourIds);
  }

  private pathHitDown(
    e: PointerEvent,
    contourId: string,
    segmentIndex: number | null,
    mode: "move" | "segment",
  ): void {
    const ui = this.store.getState().ui;
    if (e.shiftKey) {
      this.toggleContourSelection(contourId);
      return;
    }
    if (mode === "segment" && segmentIndex != null) {
      this.selectContourIds([contourId]);
      this.beginSegmentDrag(e, contourId, segmentIndex);
      return;
    }
    const selected = ui.selection.contourIds.includes(contourId);
    const contourIds = selected && ui.selection.contourIds.length ? ui.selection.contourIds : [contourId];
    this.selectContourIds(contourIds);
    this.beginContourDrag(e, contourIds);
  }

  private beginContourDrag(e: PointerEvent, contourIds: string[]): void {
    const layer = this.currentLayer();
    if (!layer || !contourIds.length) return;
    const originals = new Map<string, Map<number, { x: number; y: number }>>();
    for (const contour of layer.contours) {
      if (!contourIds.includes(contour.id)) continue;
      const positions = new Map<number, { x: number; y: number }>();
      contour.nodes.forEach((node, index) => positions.set(index, { x: node.x, y: node.y }));
      originals.set(contour.id, positions);
    }
    if (!originals.size) return;
    this.store.beginTransaction("移动路径");
    this.drag = { kind: "contours", contourIds, start: this.worldPoint(e), originals };
    this.capturePointer(e);
  }

  private beginSegmentDrag(e: PointerEvent, contourId: string, segmentIndex: number): void {
    const layer = this.currentLayer();
    const contour = layer?.contours.find((item) => item.id === contourId);
    if (!contour) return;
    const segments = contourSegments(contour);
    if (!segments[segmentIndex]) return;
    this.store.beginTransaction("编辑线段");
    this.drag = {
      kind: "segment",
      contourId,
      segmentIndex,
      start: this.worldPoint(e),
      original: contour,
    };
    this.capturePointer(e);
  }

  private beginCornerRadiusDrag(e: PointerEvent, refs: NodeRef[]): void {
    const layer = this.currentLayer();
    if (!layer || !refs.length) return;
    const primary = refs.find((ref) => {
      const item = layer.contours.find((contour) => contour.id === ref.contourId);
      return Boolean(item && isRoundableCorner(item, ref.index));
    });
    if (!primary) return;
    const contour = layer.contours.find((item) => item.id === primary.contourId);
    if (!contour) return;
    const axis = cornerRadiusAxis(contour, primary.index);
    if (!axis) return;
    const originals = new Map<string, number>();
    for (const ref of refs) {
      const item = layer.contours.find((c) => c.id === ref.contourId);
      const node = item?.nodes[ref.index];
      if (item && node && isRoundableCorner(item, ref.index)) originals.set(keyOf(ref), node.cornerRadius ?? 0);
    }
    if (!originals.size) return;
    this.store.beginTransaction("圆角");
    this.drag = {
      kind: "cornerRadius",
      refs: [...originals.keys()].map((key) => {
        const [contourId, index] = key.split(":");
        return { contourId, index: Number(index) };
      }),
      start: this.worldPoint(e),
      axis,
      originals,
    };
    this.capturePointer(e);
    this.dirty = true;
  }

  private beginNodeDrag(e: PointerEvent, nodes: NodeRef[]): void {
    const layer = this.currentLayer();
    if (!layer || !nodes.length) return;
    const originals = new Map<string, { x: number; y: number }>();
    for (const ref of nodes) {
      const node = layer.contours.find((c) => c.id === ref.contourId)?.nodes[ref.index];
      if (node) originals.set(keyOf(ref), { x: node.x, y: node.y });
    }
    this.store.beginTransaction("移动节点");
    this.drag = { kind: "nodes", start: this.worldPoint(e), nodes, originals };
    this.capturePointer(e);
  }

  private beginHandleDrag(e: PointerEvent, ref: NodeRef, side: "in" | "out", symmetric: boolean): void {
    const layer = this.currentLayer();
    const node = layer?.contours.find((c) => c.id === ref.contourId)?.nodes[ref.index];
    if (!node) return;
    this.store.beginTransaction("调整手柄");
    this.drag = {
      kind: "handle",
      ref,
      side,
      start: this.worldPoint(e),
      nodeOriginal: { x: node.x, y: node.y, inX: node.inX, inY: node.inY, outX: node.outX, outY: node.outY },
      symmetric: symmetric && node.type === "smooth",
    };
    this.capturePointer(e);
    if (!this.store.getState().ui.selection.nodes.some((n) => keyOf(n) === keyOf(ref))) {
      this.store.setSelection({
        nodes: [ref],
        handles: [],
        anchors: [],
        components: [],
        contourIds: [ref.contourId],
      });
    }
  }

  /**
   * Direct-selection behavior for vector paths, modeled on Figma/Sketch:
   * click a point or segment to select, Shift-click to toggle, drag selected points as a group,
   * drag a segment to bend it, drag a closed path interior to move it,
   * double-click a segment to insert a point, drag empty space to marquee-select points.
   */
  private vectorAnchorDown(e: PointerEvent, screen: Vec2, world: Vec2): void {
    const { hit } = this.hitTest(screen.x, screen.y, { ignoreAnchors: true });
    if (hit.kind === "cornerRadius" && hit.contourId && hit.index != null) {
      const ui = this.store.getState().ui;
      this.beginCornerRadiusDrag(e, ui.selection.nodes.length ? ui.selection.nodes : [{ contourId: hit.contourId, index: hit.index }]);
      return;
    }
    if (hit.kind === "handle" && hit.contourId && hit.index != null && hit.side) {
      this.beginHandleDrag(e, { contourId: hit.contourId, index: hit.index }, hit.side, !e.altKey);
      return;
    }
    if (hit.kind === "node" && hit.contourId && hit.index != null) {
      const ref: NodeRef = { contourId: hit.contourId, index: hit.index };
      const ui = this.store.getState().ui;
      const selected = ui.selection.nodes.some((node) => keyOf(node) === keyOf(ref));
      const hitContour = this.currentLayer()?.contours.find((c) => c.id === ref.contourId);
      if (e.altKey && hitContour && isRoundableCorner(hitContour, ref.index)) {
        const refs = selected && ui.selection.nodes.length ? ui.selection.nodes : [ref];
        this.selectNodeRefs(refs);
        this.beginCornerRadiusDrag(e, refs);
        return;
      }
      if (e.shiftKey) {
        const nodes = selected
          ? ui.selection.nodes.filter((node) => keyOf(node) !== keyOf(ref))
          : [...ui.selection.nodes, ref];
        this.selectNodeRefs(nodes);
        return;
      }
      const nodes = selected ? ui.selection.nodes : [ref];
      this.selectNodeRefs(nodes);
      this.beginNodeDrag(e, nodes);
      return;
    }
    if (hit.kind === "segment" && hit.contourId && hit.segmentIndex != null) {
      if (e.shiftKey) {
        this.toggleContourSelection(hit.contourId);
        return;
      }
      this.selectContourIds([hit.contourId]);
      this.beginSegmentDrag(e, hit.contourId, hit.segmentIndex);
      return;
    }
    if (hit.kind === "contour" && hit.contourId) {
      this.pathHitDown(e, hit.contourId, null, "move");
      return;
    }
    if (!e.shiftKey) this.store.clearSelection();
    this.drag = {
      kind: "marquee",
      startScreen: screen,
      currentScreen: screen,
      additive: e.shiftKey,
      nodesOnly: true,
    };
    this.capturePointer(e);
    this.dirty = true;
  }

  /** Shared mark-anchor behavior: shift-click toggles, otherwise drag the selected group. */
  private anchorHitDown(e: PointerEvent, id: string): void {
    const ui = this.store.getState().ui;
    const selected = ui.selection.anchors.includes(id);
    if (e.shiftKey) {
      const anchors = selected
        ? ui.selection.anchors.filter((anchorId) => anchorId !== id)
        : [...ui.selection.anchors, id];
      this.store.setSelection({ ...ui.selection, anchors, handles: [] });
      return;
    }
    const ids = selected ? ui.selection.anchors : [id];
    this.store.setSelection({ nodes: [], handles: [], anchors: ids, components: [], contourIds: [] });
    this.beginAnchorDrag(e, ids);
  }

  private beginAnchorDrag(e: PointerEvent, ids: string[]): void {
    const layer = this.currentLayer();
    if (!layer || !ids.length) return;
    const originals = new Map<string, { x: number; y: number }>();
    for (const id of ids) {
      const anchor = layer.anchors.find((a) => a.id === id);
      if (anchor) originals.set(id, { x: anchor.x, y: anchor.y });
    }
    if (!originals.size) return;
    this.store.beginTransaction(originals.size > 1 ? "移动多个锚点" : "移动锚点");
    this.drag = {
      kind: "anchors",
      ids: [...originals.keys()],
      primaryId: ids.find((id) => originals.has(id)) ?? [...originals.keys()][0],
      start: this.worldPoint(e),
      originals,
    };
    this.capturePointer(e);
  }

  /** Snap a world point to nearby nodes, anchors, metric lines and the advance width. */
  private snapWorld(
    world: Vec2,
    options: { excludeNode?: NodeRef; excludeAnchorIds?: string[] } = {},
  ): { point: Vec2; guides: { x?: number; y?: number }[] } {
    const layer = this.currentLayer();
    if (!layer) return { point: world, guides: [] };
    const threshold = 6 / this.viewport().scale;
    let sx: number | null = null;
    let sy: number | null = null;
    let dx = threshold;
    let dy = threshold;
    for (const contour of layer.contours) {
      for (let i = 0; i < contour.nodes.length; i++) {
        if (
          options.excludeNode &&
          options.excludeNode.contourId === contour.id &&
          options.excludeNode.index === i
        ) {
          continue;
        }
        const node = contour.nodes[i];
        const ax = Math.abs(node.x - world.x);
        if (ax <= dx) {
          dx = ax;
          sx = node.x;
        }
        const ay = Math.abs(node.y - world.y);
        if (ay <= dy) {
          dy = ay;
          sy = node.y;
        }
      }
    }
    for (const anchor of layer.anchors) {
      if (options.excludeAnchorIds?.includes(anchor.id)) continue;
      const ax = Math.abs(anchor.x - world.x);
      if (ax <= dx) {
        dx = ax;
        sx = anchor.x;
      }
      const ay = Math.abs(anchor.y - world.y);
      if (ay <= dy) {
        dy = ay;
        sy = anchor.y;
      }
    }
    const font = this.store.getState().project.font;
    for (const value of [0, font.xHeight, font.capHeight, font.ascender, font.descender]) {
      const ay = Math.abs(value - world.y);
      if (ay <= dy) {
        dy = ay;
        sy = value;
      }
    }
    const widthDelta = Math.abs(layer.width - world.x);
    if (widthDelta <= dx) {
      dx = widthDelta;
      sx = layer.width;
    }
    const point = { x: sx ?? world.x, y: sy ?? world.y };
    const guides: { x?: number; y?: number }[] = [];
    if (sx != null) guides.push({ x: sx });
    if (sy != null) guides.push({ y: sy });
    return { point, guides };
  }

  private beginShapeDrag(e: PointerEvent, shape: ShapeKind, world: Vec2): void {
    this.store.setShapePreview(null);
    this.drag = { kind: "shape", shape, start: world, current: world };
    this.capturePointer(e);
    this.dirty = true;
  }

  private shapePreview(shape: ShapeKind, start: Vec2, end: Vec2): void {
    const settings = this.store.getState().ui.shapeSettings;
    const bounds = shapeBounds(start, end, settings);
    const contour = createShape(shape, start, end, settings);
    this.store.setShapePreview({ kind: shape, contours: [contour], bounds });
    this.dirty = true;
  }

  private beginNewAnchor(e: PointerEvent, world: Vec2): void {
    const layer = this.currentLayer();
    if (!layer) return;
    const font = this.store.getState().project.font;
    const nameBase = world.y >= font.capHeight ? "top" : world.y <= 0 ? "bottom" : "center";
    let name = nameBase;
    let i = 2;
    while (layer.anchors.some((a) => a.name === name)) name = `${nameBase}.${i++}`;
    this.store.beginTransaction("添加锚点");
    const x = Math.round(world.x);
    const y = Math.round(world.y);
    const id = this.store.addAnchor(name, x, y);
    this.store.setSelection({ nodes: [], handles: [], anchors: [id], components: [], contourIds: [] });
    this.drag = {
      kind: "anchors",
      ids: [id],
      primaryId: id,
      start: this.worldPoint(e),
      originals: new Map([[id, { x, y }]]),
    };
    this.capturePointer(e);
  }

  private penDown(e: PointerEvent, world: Vec2, screen: Vec2): void {
    const layer = this.currentLayer();
    if (!layer) return;
    let pen = this.pen;
    if (!pen.contourId || !layer.contours.some((c) => c.id === pen.contourId)) {
      pen = { contourId: null, lastRef: null };
      this.pen = pen;
    }
    // Pen tool: clicking the last node of an existing open contour resumes that contour.
    if (!pen.contourId) {
      const { hit } = this.hitTest(screen.x, screen.y);
      if (hit.kind === "node" && hit.contourId && hit.index != null) {
        const contour = layer.contours.find((c) => c.id === hit.contourId);
        if (contour && !contour.closed && hit.index === contour.nodes.length - 1) {
          const ref: NodeRef = { contourId: contour.id, index: hit.index };
          this.pen = { contourId: contour.id, lastRef: ref };
          this.store.setSelection({ nodes: [ref], handles: [], anchors: [], components: [], contourIds: [] });
          const node = contour.nodes[hit.index];
          this.penPreview = { x: node.x, y: node.y };
          this.snapLines = [];
          this.dirty = true;
          return;
        }
      }
    }
    if (pen.contourId) {
      const contour = layer.contours.find((c) => c.id === pen.contourId)!;
      if (contour.nodes.length >= 2) {
        const first = contour.nodes[0];
        const firstScreen = toScreen(this.transform(), first);
        if (Math.hypot(firstScreen.x - screen.x, firstScreen.y - screen.y) <= 10) {
          this.store.updateCurrentLayer((draft) => {
            const c = draft.contours.find((x) => x.id === pen.contourId);
            if (c) c.closed = true;
          });
          this.pen = { contourId: null, lastRef: null };
          this.penPreview = null;
          this.dirty = true;
          return;
        }
        if (pen.lastRef) {
          const last = contour.nodes[pen.lastRef.index];
          const lastScreen = toScreen(this.transform(), last);
          if (Math.hypot(lastScreen.x - screen.x, lastScreen.y - screen.y) <= 5) {
            this.pen = { contourId: null, lastRef: null };
            this.penPreview = null;
            this.dirty = true;
            return;
          }
        }
      }
    }

    if (!pen.contourId) {
      const id = `ct_${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`;
      this.store.updateCurrentLayer((draft) => {
        draft.contours.push({ id, closed: false, nodes: [] });
      });
      pen = { contourId: id, lastRef: null };
      this.pen = pen;
    }
    const contour = this.currentLayer()?.contours.find((c) => c.id === pen.contourId);
    if (!contour) return;
    let point = { ...world };
    if (e.shiftKey && pen.lastRef) {
      const last = contour.nodes[pen.lastRef.index];
      if (last) {
        const dx = point.x - last.x;
        const dy = point.y - last.y;
        const len = Math.hypot(dx, dy);
        const step = Math.PI / 4;
        const angle = Math.round(Math.atan2(dy, dx) / step) * step;
        point = { x: last.x + Math.cos(angle) * len, y: last.y + Math.sin(angle) * len };
      }
    }
    const snapped = e.shiftKey
      ? { point, guides: [] }
      : this.snapWorld(point, { excludeNode: pen.lastRef ?? undefined });
    point = snapped.point;
    this.snapLines = snapped.guides;
    const index = contour.nodes.length;
    const node: Node = {
      x: point.x,
      y: point.y,
      inX: 0,
      inY: 0,
      outX: 0,
      outY: 0,
      type: "corner",
    };
    this.store.beginTransaction("钢笔添加节点");
    this.store.updateCurrentLayer((draft) => {
      const c = draft.contours.find((x) => x.id === pen.contourId);
      if (c) c.nodes.push(node);
    }, { history: false });
    const contourId = pen.contourId;
    if (!contourId) return;
    const ref: NodeRef = { contourId, index };
    this.pen.lastRef = ref;
    this.store.setSelection({ nodes: [ref], handles: [], anchors: [], components: [], contourIds: [] });
    this.drag = { kind: "pen", ref, start: world };
    this.capturePointer(e);
    this.dirty = true;
  }

  /** Remove the most recently placed pen node; returns true when a pen stroke was active. */
  deleteLastPenNode(): boolean {
    const contourId = this.pen.contourId;
    const lastRef = this.pen.lastRef;
    if (!contourId || !lastRef) return false;
    if (this.drag?.kind === "pen") {
      this.store.commitTransaction();
      this.drag = null;
    }
    const contour = this.currentLayer()?.contours.find((c) => c.id === contourId);
    if (!contour) {
      this.pen = { contourId: null, lastRef: null };
      return false;
    }
    const index = Math.min(lastRef.index, contour.nodes.length - 1);
    this.store.beginTransaction("删除钢笔节点");
    this.store.updateCurrentLayer((layer) => {
      const target = layer.contours.find((c) => c.id === contourId);
      if (!target) return;
      target.nodes.splice(index, 1);
      if (target.nodes.length === 0) {
        layer.contours = layer.contours.filter((c) => c.id !== contourId);
      }
    }, { history: false });
    this.store.commitTransaction();
    const next = this.currentLayer()?.contours.find((c) => c.id === contourId);
    if (!next || next.nodes.length === 0) {
      this.pen = { contourId: null, lastRef: null };
      this.penPreview = null;
      this.store.clearSelection();
    } else {
      const ref: NodeRef = { contourId, index: Math.min(index, next.nodes.length - 1) };
      this.pen.lastRef = ref;
      this.store.setSelection({ nodes: [ref], handles: [], anchors: [], components: [], contourIds: [] });
      const node = next.nodes[ref.index];
      this.penPreview = { x: node.x, y: node.y };
    }
    this.dirty = true;
    return true;
  }

  finishPen(): void {
    if (this.drag?.kind === "pen") {
      this.store.commitTransaction();
      this.drag = null;
    }
    this.pen = { contourId: null, lastRef: null };
    this.penPreview = null;
    this.dirty = true;
  }

  private onPointerMove = (e: PointerEvent): void => {
    const s = this.screenPoint(e);
    const world = this.worldPoint(e);
    this.store.setCursor({ x: Math.round(world.x), y: Math.round(world.y) });
    if (!this.drag) {
      const tool = this.store.getState().ui.tool;
      const { hit } = this.hitTest(s.x, s.y, { ignoreAnchors: tool === "anchor" });
      this.hover = hit;
      this.updateCursor();
      if (this.pen.contourId && this.pen.lastRef) {
        const layer = this.currentLayer();
        const contour = layer?.contours.find((c) => c.id === this.pen.contourId);
        const last = contour?.nodes[this.pen.lastRef.index];
        if (last) {
          this.penPreview = {
            x: world.x,
            y: world.y,
          };
        }
      }
      this.dirty = true;
      return;
    }
    if (this.drag.kind === "pan") {
      const vp = this.drag.viewport;
      this.store.setViewport({
        ...vp,
        x: vp.x + (e.clientX - this.drag.startX),
        y: vp.y + (e.clientY - this.drag.startY),
      });
      return;
    }
    if (this.drag.kind === "shape") {
      const drag = this.drag;
      let end = world;
      if (e.shiftKey) {
        const dx = end.x - drag.start.x;
        const dy = end.y - drag.start.y;
        const side = Math.max(Math.abs(dx), Math.abs(dy));
        end = { x: drag.start.x + Math.sign(dx || 1) * side, y: drag.start.y + Math.sign(dy || 1) * side };
      }
      if (e.altKey) {
        const dx = end.x - drag.start.x;
        const dy = end.y - drag.start.y;
        end = { x: drag.start.x + dx * 2, y: drag.start.y + dy * 2 };
      }
      this.drag = { ...drag, current: end };
      this.shapePreview(drag.shape, drag.start, end);
      return;
    }
    if (this.drag.kind === "cornerRadius") {
      const drag = this.drag;
      const delta = (world.x - drag.start.x) * drag.axis.x + (world.y - drag.start.y) * drag.axis.y;
      this.store.updateCurrentLayer((layer) => {
        for (const ref of drag.refs) {
          const contour = layer.contours.find((item) => item.id === ref.contourId);
          const node = contour?.nodes[ref.index];
          if (!contour || !node) continue;
          const original = drag.originals.get(keyOf(ref)) ?? 0;
          const max = maxCornerRadius(contour as Contour, ref.index);
          node.cornerRadius = Math.min(max, Math.max(0, original + delta));
        }
      }, { history: false });
      this.dirty = true;
      return;
    }
    if (this.drag.kind === "nodes") {
      let dx = world.x - this.drag.start.x;
      let dy = world.y - this.drag.start.y;
      if (Math.hypot(dx, dy) * this.viewport().scale < 2) return;
      if (e.shiftKey) {
        if (Math.abs(dx) > Math.abs(dy)) dy = 0;
        else dx = 0;
      }
      const originals = this.drag.originals;
      // Snap the primary dragged node to nearby nodes, metric lines and the grid.
      const primary = this.drag.nodes[0];
      const primaryOrigin = primary ? originals.get(keyOf(primary)) : undefined;
      const layer = this.currentLayer();
      this.snapLines = [];
      if (primaryOrigin && layer && !e.shiftKey) {
        let targetX = primaryOrigin.x + dx;
        let targetY = primaryOrigin.y + dy;
        const threshold = 6 / this.viewport().scale;
        const selectedKeys = new Set(this.drag.nodes.map((n) => keyOf(n)));
        let bestX: { value: number; delta: number } | null = null;
        let bestY: { value: number; delta: number } | null = null;
        for (const contour of layer.contours) {
          for (let i = 0; i < contour.nodes.length; i++) {
            if (selectedKeys.has(`${contour.id}:${i}`)) continue;
            const n = contour.nodes[i];
            const dX = Math.abs(n.x - targetX);
            if (dX <= threshold && (!bestX || dX < bestX.delta)) bestX = { value: n.x, delta: dX };
            const dY = Math.abs(n.y - targetY);
            if (dY <= threshold && (!bestY || dY < bestY.delta)) bestY = { value: n.y, delta: dY };
          }
        }
        const font = this.store.getState().project.font;
        const metrics = [0, font.xHeight, font.capHeight, font.ascender, font.descender, layer.width];
        for (const value of metrics) {
          const d = Math.abs(value - targetY);
          if (d <= threshold && (!bestY || d < bestY.delta)) bestY = { value, delta: d };
        }
        const widthDelta = Math.abs(layer.width - targetX);
        if (widthDelta <= threshold && (!bestX || widthDelta < bestX.delta)) {
          bestX = { value: layer.width, delta: widthDelta };
        }
        if (bestX) {
          dx = bestX.value - primaryOrigin.x;
          this.snapLines.push({ x: bestX.value });
        }
        if (bestY) {
          dy = bestY.value - primaryOrigin.y;
          this.snapLines.push({ y: bestY.value });
        }
        this.dirty = true;
      }
      this.store.updateCurrentLayer((layer) => {
        for (const ref of (this.drag as Extract<Drag, { kind: "nodes" }>).nodes) {
          const node = layer.contours.find((c) => c.id === ref.contourId)?.nodes[ref.index];
          const orig = originals.get(keyOf(ref));
          if (node && orig) {
            node.x = orig.x + dx;
            node.y = orig.y + dy;
          }
        }
      }, { history: false });
      return;
    }
    if (this.drag.kind === "handle") {
      const drag = this.drag;
      const dx = world.x - drag.start.x;
      const dy = world.y - drag.start.y;
      this.store.updateCurrentLayer((layer) => {
        const node = layer.contours.find((c) => c.id === drag.ref.contourId)?.nodes[drag.ref.index];
        if (!node) return;
        if (drag.side === "out") {
          node.outX = drag.nodeOriginal.outX + dx;
          node.outY = drag.nodeOriginal.outY + dy;
          if (drag.symmetric) {
            const len = Math.hypot(node.outX, node.outY) || 1;
            const inLen = Math.hypot(drag.nodeOriginal.inX, drag.nodeOriginal.inY) || len;
            node.inX = (-node.outX / len) * inLen;
            node.inY = (-node.outY / len) * inLen;
            node.type = "smooth";
          }
        } else {
          node.inX = drag.nodeOriginal.inX + dx;
          node.inY = drag.nodeOriginal.inY + dy;
          if (drag.symmetric) {
            const len = Math.hypot(node.inX, node.inY) || 1;
            const outLen = Math.hypot(drag.nodeOriginal.outX, drag.nodeOriginal.outY) || len;
            node.outX = (-node.inX / len) * outLen;
            node.outY = (-node.inY / len) * outLen;
            node.type = "smooth";
          }
        }
      }, { history: false });
      this.dirty = true;
      return;
    }
    if (this.drag.kind === "anchors") {
      const drag = this.drag;
      const primaryOriginal = drag.originals.get(drag.primaryId);
      if (!primaryOriginal) return;
      let dx = world.x - drag.start.x;
      let dy = world.y - drag.start.y;
      if (e.shiftKey) {
        if (Math.abs(dx) >= Math.abs(dy)) dy = 0;
        else dx = 0;
      }
      const target = {
        x: primaryOriginal.x + dx,
        y: primaryOriginal.y + dy,
      };
      const snapped = e.shiftKey ? { point: target, guides: [] } : this.snapWorld(target, { excludeAnchorIds: drag.ids });
      this.snapLines = snapped.guides;
      const moveX = snapped.point.x - primaryOriginal.x;
      const moveY = snapped.point.y - primaryOriginal.y;
      this.store.updateCurrentLayer((layer) => {
        for (const anchor of layer.anchors) {
          const original = drag.originals.get(anchor.id);
          if (!original) continue;
          anchor.x = original.x + moveX;
          anchor.y = original.y + moveY;
        }
      }, { history: false });
      this.dirty = true;
      return;
    }
    if (this.drag.kind === "component") {
      const drag = this.drag;
      this.store.updateCurrentLayer((layer) => {
        const component = layer.components.find((c) => c.id === drag.id);
        if (!component) return;
        component.e = drag.original.e + (world.x - drag.start.x);
        component.f = drag.original.f + (world.y - drag.start.y);
      }, { history: false });
      return;
    }
    if (this.drag.kind === "contours") {
      const drag = this.drag;
      let dx = world.x - drag.start.x;
      let dy = world.y - drag.start.y;
      if (Math.hypot(dx, dy) * this.viewport().scale < 2) return;
      if (e.shiftKey) {
        if (Math.abs(dx) >= Math.abs(dy)) dy = 0;
        else dx = 0;
      }
      this.store.updateCurrentLayer((layer) => {
        for (const contour of layer.contours) {
          const positions = drag.originals.get(contour.id);
          if (!positions) continue;
          for (let index = 0; index < contour.nodes.length; index++) {
            const original = positions.get(index);
            if (!original) continue;
            contour.nodes[index].x = original.x + dx;
            contour.nodes[index].y = original.y + dy;
          }
        }
      }, { history: false });
      this.dirty = true;
      return;
    }
    if (this.drag.kind === "segment") {
      const drag = this.drag;
      let dx = world.x - drag.start.x;
      let dy = world.y - drag.start.y;
      if (Math.hypot(dx, dy) * this.viewport().scale < 2) return;
      if (e.shiftKey) {
        if (Math.abs(dx) >= Math.abs(dy)) dy = 0;
        else dx = 0;
      }
      const bent = bendContourSegment(drag.original, drag.segmentIndex, dx, dy);
      this.store.updateCurrentLayer((layer) => {
        const index = layer.contours.findIndex((contour) => contour.id === drag.contourId);
        if (index >= 0) layer.contours[index] = bent as typeof layer.contours[number];
      }, { history: false });
      this.dirty = true;
      return;
    }
    if (this.drag.kind === "width") {
      const drag = this.drag;
      this.store.updateCurrentLayer((layer) => {
        layer.width = Math.max(0, Math.round(drag.original + (world.x - drag.start.x)));
      }, { history: false });
      return;
    }
    if (this.drag.kind === "marquee") {
      this.drag = { ...this.drag, currentScreen: s };
      this.dirty = true;
      return;
    }
    if (this.drag.kind === "pen") {
      const dx = world.x - this.drag.start.x;
      const dy = world.y - this.drag.start.y;
      const ref = this.drag.ref;
      const symmetric = !e.altKey;
      this.store.updateCurrentLayer((layer) => {
        const node = layer.contours.find((c) => c.id === ref.contourId)?.nodes[ref.index];
        if (!node) return;
        node.outX = dx;
        node.outY = dy;
        if (symmetric) {
          node.inX = -dx;
          node.inY = -dy;
        }
        node.type = symmetric ? "smooth" : "corner";
      }, { history: false });
      this.penPreview = { x: world.x, y: world.y };
      this.dirty = true;
    }
  };

  cancelDrag(): boolean {
    if (this.drag?.kind === "shape") {
      this.drag = null;
      this.store.setShapePreview(null);
      this.dirty = true;
      return true;
    }
    if (this.drag?.kind !== "cornerRadius") return false;
    const drag = this.drag;
    this.drag = null;
    this.store.updateCurrentLayer((layer) => {
      for (const ref of drag.refs) {
        const contour = layer.contours.find((item) => item.id === ref.contourId);
        const node = contour?.nodes[ref.index];
        if (node) node.cornerRadius = drag.originals.get(keyOf(ref)) ?? 0;
      }
    }, { history: false });
    this.store.cancelTransaction();
    this.snapLines = [];
    this.dirty = true;
    return true;
  }

  private onPointerUp = (e: PointerEvent): void => {
    if (!this.drag) return;
    const drag = this.drag;
    this.drag = null;
    this.releasePointer(e);
    this.snapLines = [];
    if (drag.kind === "shape") {
      const settings = this.store.getState().ui.shapeSettings;
      const contour = createShape(drag.shape, drag.start, drag.current, settings);
      this.store.addShapeContour(contour);
      this.store.toast(`已创建${drag.shape === "rectangle" ? "矩形" : drag.shape === "ellipse" ? "椭圆" : drag.shape === "polygon" ? "多边形" : "线条"}`, "success");
      this.store.setShapePreview(null);
      this.dirty = true;
      return;
    }
    this.dirty = true;
    if (
      drag.kind === "nodes" ||
      drag.kind === "handle" ||
      drag.kind === "anchors" ||
      drag.kind === "contours" ||
      drag.kind === "segment" ||
      drag.kind === "cornerRadius" ||
      drag.kind === "component" ||
      drag.kind === "width" ||
      drag.kind === "pen"
    ) {
      this.store.commitTransaction();
    }
    if (drag.kind === "marquee") {
      const x0 = Math.min(drag.startScreen.x, drag.currentScreen.x);
      const x1 = Math.max(drag.startScreen.x, drag.currentScreen.x);
      const y0 = Math.min(drag.startScreen.y, drag.currentScreen.y);
      const y1 = Math.max(drag.startScreen.y, drag.currentScreen.y);
      const layer = this.currentLayer();
      if (layer && (x1 - x0 > 3 || y1 - y0 > 3)) {
        const t = this.transform();
        const refs: NodeRef[] = [];
        for (const contour of layer.contours) {
          contour.nodes.forEach((node, i) => {
            const p = toScreen(t, node);
            if (p.x >= x0 && p.x <= x1 && p.y >= y0 && p.y <= y1) refs.push({ contourId: contour.id, index: i });
          });
        }
        const anchorIds: string[] = [];
        for (const anchor of layer.anchors) {
          const p = toScreen(t, anchor);
          if (p.x >= x0 && p.x <= x1 && p.y >= y0 && p.y <= y1) anchorIds.push(anchor.id);
        }
        const current = this.store.getState().ui.selection;
        const nodes = drag.additive ? [...new Set([...current.nodes.map(keyOf), ...refs.map(keyOf)])].map((key) => {
          const [contourId, index] = key.split(":");
          return { contourId, index: Number(index) };
        }) : refs;
        const anchors = drag.nodesOnly
          ? []
          : drag.additive
            ? [...new Set([...current.anchors, ...anchorIds])]
            : anchorIds;
        this.store.setSelection({ nodes, handles: [], anchors, components: [], contourIds: [] });
      }
      this.dirty = true;
    }
    this.updateCursor();
    this.dirty = true;
  };

  private onPointerLeave = (): void => {
    if (!this.drag) {
      this.hover = { kind: "none" };
      this.store.setCursor(null);
      this.dirty = true;
    }
  };

  private onWheel = (e: WheelEvent): void => {
    e.preventDefault();
    const s = this.screenPoint(e as unknown as PointerEvent);
    const vp = this.viewport();
    if (e.ctrlKey || e.metaKey) {
      const factor = Math.exp(-e.deltaY * 0.0028);
      this.zoomAt(s.x, s.y, vp.scale * factor);
    } else {
      this.store.setViewport({ ...vp, x: vp.x - e.deltaX, y: vp.y - e.deltaY });
    }
  };

  private onDoubleClick = (e: MouseEvent): void => {
    const rect = this.canvas.getBoundingClientRect();
    const s = { x: e.clientX - rect.left, y: e.clientY - rect.top };
    const ui = this.store.getState().ui;
    const { hit } = this.hitTest(s.x, s.y, { ignoreAnchors: ui.tool === "anchor" });
    if (hit.kind === "component" && hit.id) {
      const layer = this.currentLayer();
      const component = layer?.components.find((c) => c.id === hit.id);
      if (component) this.callbacks.onOpenGlyph?.(component.ref);
      return;
    }
    if (ui.tool === "anchor") {
      if (hit.kind === "node" && hit.contourId && hit.index != null) {
        const ref: NodeRef = { contourId: hit.contourId, index: hit.index };
        this.selectNodeRefs([ref]);
        this.store.toggleSelectedNodeType();
        return;
      }
      if (hit.kind === "segment" && hit.contourId && hit.segmentIndex != null) {
        const layer = this.currentLayer();
        const contour = layer?.contours.find((c) => c.id === hit.contourId);
        const segment = contour ? contourSegments(contour)[hit.segmentIndex] : null;
        if (!contour || !segment) return;
        const near = nearestOnSegment(segment, toWorld(this.transform(), s));
        const ref = this.store.addNodeOnSegment(hit.contourId, hit.segmentIndex, near.t);
        if (ref) this.store.setSelection({ nodes: [ref], handles: [], anchors: [], components: [], contourIds: [hit.contourId] });
        return;
      }
      if (hit.kind === "contour" && hit.contourId) {
        this.selectContourIds([hit.contourId]);
        return;
      }
      return;
    }
    if (ui.tool === "select") {
      if (hit.kind === "node" && hit.contourId && hit.index != null) {
        this.store.setTool("anchor");
        this.selectNodeRefs([{ contourId: hit.contourId, index: hit.index }]);
        return;
      }
      if ((hit.kind === "segment" || hit.kind === "contour") && hit.contourId) {
        this.store.setTool("anchor");
        this.selectContourIds([hit.contourId]);
        return;
      }
    }
  };

  private loop = (): void => {
    if (this.disposed) return;
    if (this.dirty) {
      this.dirty = false;
      this.draw();
    }
    this.raf = requestAnimationFrame(this.loop);
  };

  private draw(): void {
    const { project, ui } = this.store.getState();
    const glyph = project.glyphs[ui.currentGlyph];
    if (!glyph) return;
    const layer = glyph.layers[ui.currentMasterId];
    const pen = this.pen;
    let penPreview = null as null | { from: Vec2; out: Vec2; to: Vec2 };
    if (this.penPreview && pen.contourId) {
      const contour = layer?.contours.find((c) => c.id === pen.contourId);
      const last = pen.lastRef ? contour?.nodes[pen.lastRef.index] : undefined;
      if (last) {
        penPreview = {
          from: { x: last.x, y: last.y },
          out: { x: last.x + last.outX, y: last.y + last.outY },
          to: this.penPreview,
        };
      }
    }
    renderCanvas(this.ctx, {
      project,
      glyph,
      masterId: ui.currentMasterId,
      theme: document.documentElement.dataset.theme === "light" ? LIGHT_CANVAS : DARK_CANVAS,
      viewport: { scale: ui.viewport.scale, x: ui.viewport.x, y: ui.viewport.y },
      width: this.width,
      height: this.height,
      grid: ui.grid,
      showHandles: ui.showHandles,
      showAnchors: ui.tool !== "anchor",
      showFontBox: ui.showFontBox,
      reference: this.reference ? { ...this.reference, opacity: ui.referenceOpacity } : null,
      selection: {
        nodes: ui.selection.nodes,
        handles: [],
        anchors: ui.selection.anchors,
        components: ui.selection.components,
        contourIds: ui.selection.contourIds,
      },
      hover: this.hover,
      shapePreview: ui.shapePreview,
      penPreview,
      marquee:
        this.drag?.kind === "marquee"
          ? {
              x0: this.drag.startScreen.x,
              y0: this.drag.startScreen.y,
              x1: this.drag.currentScreen.x,
              y1: this.drag.currentScreen.y,
            }
          : null,
      snapLines: this.snapLines,
    });
  }

  /** Bounds of the current glyph, used by UI for fit hints. */
  bounds(): Bounds | null {
    const { project, ui } = this.store.getState();
    const glyph = project.glyphs[ui.currentGlyph];
    if (!glyph) return null;
    return glyphContentBounds(project, glyph, ui.currentMasterId);
  }
}
