import {defaults, readPreferences, resolveTheme, type Appearance, type Layout} from "./layout.ts";
import { produce, type Draft } from "immer";
import type {
  CompileWarning,
  Contour,
  FontInfo,
  Glyph,
  GlyphCategory,
  Instance,
  KerningPair,
  Layer,
  Master,
  Node,
  Project,
} from "../shared/types.ts";
import type { AutosavePayload, RecentEntry } from "../shared/ipc.ts";
import {
  addKerningPair,
  categoryForCodepoint,
  createAnchor,
  createComponent,
  createEmptyProject,
  createGlyph,
  createNode,
  deleteGlyph,
  emptyLayer,
  layerOf,
  makeMaster,
  projectGlyphList,
  renameGlyph,
  scaleProjectUpem,
  uid,
  unicodeLabel,
} from "../core/model.ts";
import {
  breakContourAtNode,
  contourBounds,
  contourSegments,
  layerContourBounds,
  setStartPoint,
  splitContourSegment,
} from "../core/geometry.ts";
import { applyLibraryPreset as applyLibraryPresetCore, defaultWidthForCodepoint, isDrawn } from "../core/library.ts";
import { friendlyGlyphName, uniqueGlyphName } from "../core/names.ts";
import { isRoundableCorner, maxCornerRadius } from "../core/cornerRounding.ts";
import { defaultShapeSettings, type ShapeSettings } from "../core/shapes.ts";
import { booleanContours, type BooleanOperation } from "../core/booleanOps.ts";

export type ViewMode = "editor" | "overview" | "kerning";
export type ReferenceSource = "auto" | "noto" | "roboto";
export type ReferenceStatus = "idle" | "loading" | "ready" | "missing" | "error";
export type Tool = "select" | "pen" | "anchor" | "mark" | "component" | "rectangle" | "ellipse" | "polygon" | "line";
export type InspectorTab = "glyph" | "font" | "masters" | "kerning" | "library";

export type NodeRef = { contourId: string; index: number };
export type HandleRef = NodeRef & { side: "in" | "out" };
export type Selection = {
  nodes: NodeRef[];
  handles: HandleRef[];
  anchors: string[];
  components: string[];
  contourIds: string[];
};

export type CompileState = {
  status: "idle" | "compiling" | "ok" | "error";
  ms: number;
  warnings: CompileWarning[];
  error: string | null;
  family: string;
  hash: string;
  bytes: number;
  glyphs: number;
  weight: number;
  styleName: string;
};

export type Viewport = { x: number; y: number; scale: number };

export type UIState = {
  booted: boolean;
  theme: "dark" | "light";
  appearance: Appearance;
  layout: Layout;
  focusMode: boolean;
  view: ViewMode;
  tool: Tool;
  inspectorTab: InspectorTab;
  currentGlyph: string;
  currentMasterId: string;
  location: number;
  selection: Selection;
  viewport: Viewport;
  fitEpoch: number;
  grid: boolean;
  showHandles: boolean;
  compile: CompileState;
  dirty: boolean;
  projectPath: string | null;
  isSample: boolean;
  previewOpen: boolean;
  previewText: string;
  previewSize: number;
  previewDark: boolean;
  glyphSearch: string;
  glyphFilter: "all" | GlyphCategory;
  editFilter: "all" | "edited" | "unedited";
  undrawnOnly: boolean;
  showFontBox: boolean;
  showReference: boolean;
  referenceSource: ReferenceSource;
  referenceOpacity: number;
  referenceStatus: ReferenceStatus;
  aiDialogOpen: boolean;
  shapeSettings: ShapeSettings;
  shapePreview: { kind: Tool; contours: Contour[]; bounds: import("../core/shapes.ts").ShapeBounds } | null;
  previewMode: "auto" | "custom";
  lastAiChars: number[];
  commandPaletteOpen: boolean;
  exportDialogOpen: boolean;
  importDialogOpen: boolean;
  shortcutsOpen: boolean;
  aboutOpen: boolean;
  recovery: AutosavePayload | null;
  recent: RecentEntry[];
  pendingImport: { fileName: string; familyName: string; styleName: string; bytes: Uint8Array } | null;
  toast: { kind: "info" | "error" | "success"; message: string; at: number } | null;
  cursor: { x: number; y: number } | null;
  saving: boolean;
};

export type StoreState = {
  project: Project;
  ui: UIState;
  history: { canUndo: boolean; canRedo: boolean };
};

export function chooseStartGlyph(project: Project): string {
  const preferred = ["H", "A", "n", "o", "a", "e", "永", "字", "八", "法", "你", "好", "世", "界"];
  const firstMaster = project.masters[0]?.id;
  const hasArt = (name: string): boolean => {
    const glyph = project.glyphs[name];
    const layer = glyph?.layers[firstMaster];
    return Boolean(glyph && name !== ".notdef" && layer && (layer.contours.length > 0 || layer.components.length > 0));
  };
  for (const name of preferred) if (project.glyphs[name] && hasArt(name)) return name;
  for (const ch of [...project.meta.sampleText]) {
    const cp = ch.codePointAt(0);
    if (cp == null) continue;
    const glyph = Object.values(project.glyphs).find((g) => g.unicodes.includes(cp));
    if (glyph && hasArt(glyph.name)) return glyph.name;
  }
  for (const name of project.glyphOrder) if (hasArt(name)) return name;
  for (const ch of [...project.meta.sampleText]) {
    const cp = ch.codePointAt(0);
    if (cp == null) continue;
    const glyph = Object.values(project.glyphs).find((g) => g.unicodes.includes(cp));
    if (glyph) return glyph.name;
  }
  const han = project.glyphOrder.find((name) => project.glyphs[name]?.category === "Han");
  if (han) return han;
  const encoded = project.glyphOrder.find((name) => project.glyphs[name]?.unicodes.some((cp) => cp !== 0x20));
  return encoded ?? project.glyphOrder[1] ?? ".notdef";
}

function emptySelection(): Selection {
  return { nodes: [], handles: [], anchors: [], components: [], contourIds: [] };
}

function initialState(project: Project): StoreState {
  const first = chooseStartGlyph(project);
  const preferences = readPreferences();
  return {
    project,
    ui: {
      booted: false,
      ...preferences,
      theme: resolveTheme(preferences.appearance),
      focusMode: false,
      view: "editor",
      tool: "select",
      inspectorTab: "glyph",
      currentGlyph: first,
      currentMasterId: project.masters[0]?.id ?? "",
      location: project.masters[0]?.weight ?? 400,
      selection: emptySelection(),
      viewport: { x: 0, y: 0, scale: 0.3 },
      fitEpoch: 0,
      grid: true,
      showHandles: false,
      compile: {
        status: "idle",
        ms: 0,
        warnings: [],
        error: null,
        family: "",
        hash: "",
        bytes: 0,
        glyphs: 0,
        weight: project.masters[0]?.weight ?? 400,
        styleName: "",
      },
      dirty: false,
      projectPath: null,
      isSample: false,

      previewText: project.meta.sampleText || "Hamburgefontsiv",
      previewSize: 60,
      previewDark: resolveTheme(preferences.appearance) === "dark",
      glyphSearch: "",
      glyphFilter: "all",
      editFilter: "all",
      undrawnOnly: false,
      showFontBox: (() => {
        try {
          const stored = JSON.parse(localStorage.getItem("gf.canvasAids") ?? "{}") as { showFontBox?: boolean };
          if (typeof stored.showFontBox === "boolean") return stored.showFontBox;
        } catch {
          // ignore
        }
        return true;
      })(),
      showReference: (() => {
        try {
          const stored = JSON.parse(localStorage.getItem("gf.canvasAids") ?? "{}") as { showReference?: boolean };
          if (typeof stored.showReference === "boolean") return stored.showReference;
        } catch {
          // ignore
        }
        return true;
      })(),
      referenceSource: (() => {
        try {
          const stored = JSON.parse(localStorage.getItem("gf.canvasAids") ?? "{}") as { referenceSource?: ReferenceSource };
          if (stored.referenceSource === "auto" || stored.referenceSource === "noto" || stored.referenceSource === "roboto") {
            return stored.referenceSource;
          }
        } catch {
          // ignore
        }
        return "auto";
      })(),
      referenceOpacity: (() => {
        try {
          const stored = JSON.parse(localStorage.getItem("gf.canvasAids") ?? "{}") as { referenceOpacity?: number };
          if (typeof stored.referenceOpacity === "number" && Number.isFinite(stored.referenceOpacity)) {
            return Math.min(0.35, Math.max(0.05, stored.referenceOpacity));
          }
        } catch {
          // ignore
        }
        return 0.14;
      })(),
      referenceStatus: "idle",
      aiDialogOpen: false,
      shapeSettings: defaultShapeSettings(project.font.unitsPerEm),
      shapePreview: null,
      previewMode: "auto",
      lastAiChars: [],
      commandPaletteOpen: false,
      exportDialogOpen: false,
      importDialogOpen: false,
      shortcutsOpen: false,
      aboutOpen: false,
      recovery: null,
      recent: [],
      pendingImport: null,
      toast: null,
      cursor: null,
      saving: false,
    },
    history: { canUndo: false, canRedo: false },
  };
}

export class Store {
  private state: StoreState;
  private listeners = new Set<() => void>();
  private past: Project[] = [];
  private future: Project[] = [];
  session = 0;
  get settledProject(): Project { return this.txBefore ?? this.state.project; }
  private txBefore: Project | null = null;
  private txLabel = "";
  private txDirty = false;
  private emitQueued = false;

  constructor(project: Project = createEmptyProject("Untitled")) {
    this.state = initialState(project);
  }

  getState = (): StoreState => this.state;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  private emit(): void {
    if (this.emitQueued) return;
    this.emitQueued = true;
    queueMicrotask(() => {
      this.emitQueued = false;
      for (const listener of this.listeners) listener();
    });
  }

  private setState(next: StoreState): void {
    this.state = next;
    this.emit();
  }

  private withProject(project: Project, partialUI?: Partial<UIState>): void {
    this.setState({
      project,
      ui: { ...this.state.ui, ...partialUI },
      history: { canUndo: this.past.length > 0, canRedo: this.future.length > 0 },
    });
  }

  setUI(patch: Partial<UIState> | ((ui: UIState) => Partial<UIState>)): void {
    const next = typeof patch === "function" ? patch(this.state.ui) : patch;
    this.setState({ ...this.state, ui: { ...this.state.ui, ...next } });
  }

  toast(message: string, kind: "info" | "error" | "success" = "info"): void {
    this.setUI({ toast: { kind, message, at: Date.now() } });
  }

  // ---------- project updates / history ----------

  updateProject(recipe: (draft: Draft<Project>) => void, options: { history?: boolean } = {}): void {
    const next = produce(this.state.project, (draft) => {
      recipe(draft);
      draft.meta.modifiedAt = new Date().toISOString();
    });
    if (next === this.state.project) return;
    if (options.history !== false && !this.txBefore) {
      this.past.push(this.state.project);
      if (this.past.length > 120) this.past.shift();
      this.future = [];
    }
    this.withProject(next, { dirty: true });
  }

  beginTransaction(label = "编辑"): void {
    if (this.txBefore) return;
    this.txDirty = this.state.ui.dirty;
    this.txBefore = this.state.project;
    this.txLabel = label;
  }

  commitTransaction(): void {
    if (!this.txBefore) return;
    if (this.state.project !== this.txBefore) {
      this.past.push(this.txBefore);
      if (this.past.length > 120) this.past.shift();
      this.future = [];
    }
    this.txBefore = null;
    this.txLabel = "";
    this.withProject(this.state.project, {});
  }

  cancelTransaction(): void {
    if (!this.txBefore) return;
    const before = this.txBefore;
    this.txBefore = null;
    this.txLabel = "";
    this.withProject(before, { dirty: this.txDirty });
  }

  undo(): void {
    if (this.txBefore) {
      this.cancelTransaction();
      return;
    }
    const prev = this.past.pop();
    if (!prev) return;
    this.future.push(this.state.project);
    this.withProject(prev, { dirty: true });
    this.ensureSelectionValid();
  }

  redo(): void {
    const next = this.future.pop();
    if (!next) return;
    this.past.push(this.state.project);
    this.withProject(next, { dirty: true });
    this.ensureSelectionValid();
  }

  replaceProject(
    project: Project,
    meta: { path: string | null; isSample: boolean; dirty?: boolean; keepRecovery?: boolean },
  ): void {
    this.session++;
    this.past = [];
    this.future = [];
    this.txBefore = null;
    const firstGlyph = chooseStartGlyph(project);
    const master = project.masters[0];
    this.state = {
      project,
      ui: {
        ...this.state.ui,
        booted: true,
        currentGlyph: firstGlyph,
        currentMasterId: master?.id ?? "",
        location: master?.weight ?? 400,
        selection: emptySelection(),
        dirty: meta.dirty ?? false,
        projectPath: meta.path,
        isSample: meta.isSample,
        previewText: project.meta.sampleText || this.state.ui.previewText,
        previewMode: "auto",
        lastAiChars: [],
        aiDialogOpen: false,
        fitEpoch: this.state.ui.fitEpoch + 1,
        ...(meta.keepRecovery ? {} : { recovery: null }),
      },
      history: { canUndo: false, canRedo: false },
    };
    this.emit();
  }

  markSaved(path: string, session: number, snapshot: Project): boolean {
    if (session !== this.session) return false;
    if (this.txBefore) this.txDirty = snapshot !== this.txBefore;
    const dirty = snapshot !== this.state.project;
    this.setUI({ projectPath: path, dirty, isSample: false });
    return !dirty;
  }

  // ---------- selectors ----------

  currentGlyph(): Glyph | undefined {
    return this.state.project.glyphs[this.state.ui.currentGlyph];
  }

  currentMaster(): Master | undefined {
    return this.state.project.masters.find((m) => m.id === this.state.ui.currentMasterId) ??
      this.state.project.masters[0];
  }

  currentLayer(): Layer | undefined {
    const glyph = this.currentGlyph();
    const master = this.currentMaster();
    if (!glyph || !master) return undefined;
    return layerOf(glyph, master.id);
  }

  getCurrentSelection(): Selection {
    return this.state.ui.selection;
  }

  // ---------- ui actions ----------

  setLayout(patch: Partial<Layout>): void {
    this.setUI({layout:{...this.state.ui.layout,...patch}});
  }

  resetLayout(): void {
    this.setUI({layout:{...defaults},focusMode:false,previewOpen:true});
  }

  setTheme(appearance: Appearance): void {
    const theme = resolveTheme(appearance);
    this.setUI({appearance, theme, previewDark:theme==="dark"});
  }

  toggleTheme(): void {
    this.setTheme(this.state.ui.theme === "dark" ? "light" : "dark");
  }

  toggleFocus(): void {
    this.setUI({focusMode:!this.state.ui.focusMode});
  }

  togglePreview(): void {
    const ui = this.state.ui;
    this.setUI({focusMode:false, previewOpen:ui.focusMode || !ui.previewOpen});
  }

  setTool(tool: Tool): void {
    this.setUI({
      tool,
      shapePreview: null,
      selection: tool === "select" ? this.state.ui.selection : emptySelection(),
    });
  }

  setShapeSettings(patch: Partial<ShapeSettings>): void {
    this.setUI((ui) => ({ shapeSettings: { ...ui.shapeSettings, ...patch } }));
  }

  setShapePreview(preview: UIState["shapePreview"]): void {
    this.setUI({ shapePreview: preview });
  }

  /** Add a generated shape as one undoable operation and select it. */
  addShapeContour(contour: Contour): void {
    this.beginTransaction("创建形状");
    this.updateCurrentLayer((layer) => {
      layer.contours.push(contour as Draft<Contour>);
    }, { history: false });
    this.setSelection({ nodes: [], handles: [], anchors: [], components: [], contourIds: [contour.id] });
    this.commitTransaction();
    this.setUI({ shapePreview: null });
  }

  /** Apply a Clipper boolean to the selected contours in one undoable operation. */
  applyBoolean(operation: BooleanOperation): boolean {
    const selection = this.state.ui.selection;
    const layer = this.currentLayer();
    if (!layer) return false;
    const ids: string[] = [];
    const add = (id: string) => {
      if (!ids.includes(id)) ids.push(id);
    };
    for (const id of selection.contourIds) add(id);
    for (const ref of selection.nodes) add(ref.contourId);
    const contours = ids
      .map((id) => layer.contours.find((contour) => contour.id === id))
      .filter((contour): contour is Contour => Boolean(contour));
    if (contours.length < 2) {
      this.toast("至少选择两条闭合路径", "info");
      return false;
    }
    let result;
    try {
      result = booleanContours(contours, operation, this.state.project.font.unitsPerEm);
    } catch (error) {
      this.toast((error as Error).message, "error");
      return false;
    }
    if (!result.contours.length) {
      this.toast("布尔结果为空，未修改路径", "error");
      return false;
    }
    const selected = new Set(ids);
    const firstIndex = layer.contours.findIndex((contour) => selected.has(contour.id));
    this.beginTransaction("布尔路径");
    this.updateCurrentLayer((draft) => {
      const remaining = draft.contours.filter((contour) => !selected.has(contour.id));
      const insertAt = Math.max(0, Math.min(firstIndex, remaining.length));
      remaining.splice(insertAt, 0, ...(result.contours as Draft<Contour>[]));
      draft.contours = remaining;
      draft.anchors = draft.anchors;
    }, { history: false });
    this.setSelection({
      nodes: [],
      handles: [],
      anchors: [],
      components: [],
      contourIds: result.contours.map((contour) => contour.id),
    });
    this.commitTransaction();
    this.toast(`布尔完成 · ${result.contours.length} 条路径${result.skippedOpen ? ` · 跳过 ${result.skippedOpen} 条开放路径` : ""}`, "success");
    return true;
  }

  setView(view: ViewMode): void {
    this.setUI({ view });
  }

  setInspectorTab(tab: InspectorTab): void {
    this.setUI({ inspectorTab: tab, focusMode:false });
    if (!this.state.ui.layout.inspector) this.setLayout({inspector:true});
  }

  setCurrentGlyph(name: string): void {
    if (!this.state.project.glyphs[name]) return;
    if (this.state.ui.currentGlyph === name) return;
    this.setUI({
      currentGlyph: name,
      selection: emptySelection(),
      fitEpoch: this.state.ui.fitEpoch + 1,
    });
  }

  setMaster(masterId: string): void {
    if (!this.state.project.masters.some((m) => m.id === masterId)) return;
    this.setUI({ currentMasterId: masterId, selection: emptySelection() });
  }

  setLocation(weight: number): void {
    this.setUI({ location: weight });
  }

  setSelection(selection: Selection): void {
    this.setUI({ selection });
  }

  clearSelection(): void {
    this.setUI({ selection: emptySelection() });
  }

  selectAllNodes(): void {
    const layer = this.currentLayer();
    if (!layer) return;
    const nodes: NodeRef[] = [];
    for (const contour of layer.contours) {
      for (let i = 0; i < contour.nodes.length; i++) nodes.push({ contourId: contour.id, index: i });
    }
    this.setUI({
      selection: {
        ...emptySelection(),
        nodes,
        anchors: layer.anchors.map((anchor) => anchor.id),
        contourIds: layer.contours.map((contour) => contour.id),
      },
    });
  }

  setViewport(viewport: Viewport): void {
    this.setUI({ viewport });
  }

  fitView(): void {
    this.setUI({ fitEpoch: this.state.ui.fitEpoch + 1 });
  }

  toggleGrid(): void {
    this.setUI({ grid: !this.state.ui.grid });
  }

  setCursor(p: { x: number; y: number } | null): void {
    this.setUI({ cursor: p });
  }

  setGlyphSearch(search: string): void {
    this.setUI({ glyphSearch: search });
  }

  setGlyphFilter(filter: UIState["glyphFilter"]): void {
    this.setUI({ glyphFilter: filter });
  }

  setUndrawnOnly(value: boolean): void {
    this.setUI({ undrawnOnly: value });
  }

  setEditFilter(filter: UIState["editFilter"]): void {
    this.setUI({ editFilter: filter });
  }

  setShowFontBox(value: boolean): void {
    this.setUI({ showFontBox: value });
  }

  setShowReference(value: boolean): void {
    this.setUI({ showReference: value });
  }

  setReferenceSource(source: ReferenceSource): void {
    this.setUI({ referenceSource: source });
  }

  setReferenceOpacity(value: number): void {
    this.setUI({ referenceOpacity: Math.min(0.35, Math.max(0.05, value)) });
  }

  setReferenceStatus(status: ReferenceStatus): void {
    this.setUI({ referenceStatus: status });
  }

  openAiDialog(open: boolean): void {
    this.setUI({ aiDialogOpen: open });
  }

  setPreviewMode(mode: "auto" | "custom"): void {
    this.setUI({ previewMode: mode });
  }

  setLastAiChars(chars: number[]): void {
    this.setUI({ lastAiChars: chars.slice(0, 80) });
  }

  applyAiBatch(
    updates: { name: string; contours: import("../shared/types.ts").Contour[]; width: number }[],
    meta: {
      styleName: string;
      description: string;
      plan: import("../shared/ai.ts").AiStylePlan;
      model: string;
      source: "noto" | "roboto" | "mixed";
      learnedFrom?: string[];
      metrics?: import("../shared/ai.ts").AiStyleMetrics;
    },
  ): number {
    if (!updates.length) return 0;
    const master = this.currentMaster()?.id;
    if (!master) return 0;
    let applied = 0;
    this.updateProject((p) => {
      for (const update of updates) {
        const glyph = p.glyphs[update.name];
        if (!glyph) continue;
        const layer = glyph.layers[master] ?? (glyph.layers[master] = emptyLayer());
        layer.contours = update.contours as typeof layer.contours;
        layer.width = Math.max(0, Math.round(update.width));
        layer.components = [];
        layer.anchors = [];
        glyph.edited = true;
        applied++;
      }
      if (!applied) return;
      p.meta.ai = {
        styleName: meta.styleName,
        description: meta.description,
        plan: meta.plan,
        model: meta.model,
        source: meta.source,
        glyphCount: applied,
        appliedAt: new Date().toISOString(),
        ...(meta.learnedFrom?.length ? { learnedFrom: [...meta.learnedFrom] } : {}),
        ...(meta.metrics ? { metrics: meta.metrics } : {}),
      };
      const license =
        meta.source === "noto"
          ? "Contains outlines derived from Noto Sans SC (Copyright 2014-2021 Adobe), SIL Open Font License 1.1. See assets/seed/OFL-NotoSansSC.txt."
          : meta.source === "roboto"
            ? "Contains outlines derived from Roboto (Copyright 2011 The Roboto Project Authors), SIL Open Font License 1.1. See assets/sample/OFL-Roboto.txt."
            : "Contains outlines derived from Noto Sans SC and Roboto, SIL Open Font License 1.1.";
      const copyright =
        meta.source === "noto"
          ? "Contains outlines derived from Noto Sans SC (Copyright 2014-2021 Adobe), SIL Open Font License 1.1."
          : meta.source === "roboto"
            ? "Contains outlines derived from Roboto (Copyright 2011 The Roboto Project Authors), SIL Open Font License 1.1."
            : "Contains outlines derived from Noto Sans SC and Roboto, SIL Open Font License 1.1.";
      if (!p.font.license.trim()) p.font.license = license;
      else if (meta.source === "noto" && !/Noto Sans SC/i.test(p.font.license)) p.font.license += `\n${license}`;
      else if (meta.source === "roboto" && !/Roboto/i.test(p.font.license)) p.font.license += `\n${license}`;
      else if (meta.source === "mixed" && !/Noto Sans SC/i.test(p.font.license)) p.font.license += `\n${license}`;
      if (!p.font.copyright.trim()) p.font.copyright = copyright;
      else if (meta.source === "noto" && !/Noto Sans SC/i.test(p.font.copyright)) p.font.copyright += `\n${copyright}`;
      else if (meta.source === "roboto" && !/Roboto/i.test(p.font.copyright)) p.font.copyright += `\n${copyright}`;
      else if (meta.source === "mixed" && !/Noto Sans SC/i.test(p.font.copyright)) p.font.copyright += `\n${copyright}`;
    });
    return applied;
  }

  setCurrentGlyphByCodepoint(cp: number): string | null {
    const glyph = Object.values(this.state.project.glyphs).find((g) => g.unicodes.includes(cp));
    if (!glyph) return null;
    this.setCurrentGlyph(glyph.name);
    return glyph.name;
  }

  /** Add blank glyphs for codepoints not yet present, as one undoable edit. */
  applyLibraryPreset(presetId: string, customCodepoints?: number[]): void {
    this.updateProject((p) => {
      applyLibraryPresetCore(p as Project, presetId, customCodepoints);
    });
    this.toast("已关联字库字符集", "success");
  }

  addCharacters(codepoints: number[]): number {
    const project = this.state.project;
    const existing = new Set<number>();
    for (const glyph of Object.values(project.glyphs)) for (const cp of glyph.unicodes) existing.add(cp);
    const missing = [...new Set(codepoints)].filter((cp) => !existing.has(cp));
    if (!missing.length) return 0;
    const used = new Set(Object.keys(project.glyphs));
    const masters = project.masters;
    const upm = project.font.unitsPerEm;
    this.updateProject((draft) => {
      for (const cp of missing.sort((a, b) => a - b)) {
        const base = friendlyGlyphName(cp);
        const name = uniqueGlyphName(base, used);
        const glyph = createGlyph(name, masters as Master[], [cp]);
        glyph.category = categoryForCodepoint(cp);
        for (const layer of Object.values(glyph.layers)) layer.width = defaultWidthForCodepoint(cp, upm);
        draft.glyphs[name] = glyph as Draft<Glyph>;
        draft.glyphOrder.push(name);
      }
    });
    return missing.length;
  }

  addGlyphByText(text: string): boolean {
    const chars = [...text.trim()];
    if (!chars.length) return false;
    const cp = chars[0].codePointAt(0);
    if (cp == null) return false;
    const existing = Object.values(this.state.project.glyphs).find((g) => g.unicodes.includes(cp));
    if (existing) {
      this.setCurrentGlyph(existing.name);
      return true;
    }
    const used = new Set(Object.keys(this.state.project.glyphs));
    const name = uniqueGlyphName(friendlyGlyphName(cp), used);
    const glyph = createGlyph(name, this.state.project.masters, [cp]);
    glyph.category = categoryForCodepoint(cp);
    for (const layer of Object.values(glyph.layers)) {
      layer.width = defaultWidthForCodepoint(cp, this.state.project.font.unitsPerEm);
    }
    this.updateProject((p) => {
      p.glyphs[name] = glyph as Draft<Glyph>;
      p.glyphOrder.push(name);
    });
    this.setUI({ currentGlyph: name, selection: emptySelection(), fitEpoch: this.state.ui.fitEpoch + 1 });
    return true;
  }

  isCurrentDrawn(): boolean {
    const glyph = this.currentGlyph();
    const master = this.currentMaster();
    return Boolean(glyph && master && isDrawn(glyph, master.id));
  }

  setPreviewText(text: string): void {
    this.setUI({ previewText: text });
    this.updateProject((p) => {
      p.meta.sampleText = text;
    }, { history: false });
  }

  setPreviewSize(size: number): void {
    this.setUI({ previewSize: Math.max(16, Math.min(240, Math.round(size))) });
  }

  setPreviewDark(dark: boolean): void {
    this.setUI({ previewDark: dark });
  }

  setCompile(compile: Partial<CompileState>): void {
    this.setUI({ compile: { ...this.state.ui.compile, ...compile } });
  }

  setSaving(saving: boolean): void {
    this.setUI({ saving });
  }

  openCommandPalette(open: boolean): void {
    this.setUI({ commandPaletteOpen: open });
  }

  openExportDialog(open: boolean): void {
    this.setUI({ exportDialogOpen: open });
  }

  openImportDialog(open: boolean): void {
    this.setUI({ importDialogOpen: open });
  }

  setRecovery(recovery: AutosavePayload | null): void {
    this.setUI({ recovery });
  }

  setRecent(recent: RecentEntry[]): void {
    this.setUI({ recent });
  }

  dismissRecovery(): void {
    this.setUI({ recovery: null });
  }

  // ---------- glyph actions ----------

  updateCurrentLayer(recipe: (layer: Draft<Layer>) => void, options: { history?: boolean } = {}): void {
    const glyph = this.state.ui.currentGlyph;
    const master = this.currentMaster()?.id;
    if (!glyph || !master) return;
    this.updateProject((p) => {
      const g = p.glyphs[glyph];
      if (!g) return;
      const layer = g.layers[master] ?? (g.layers[master] = emptyLayer());
      recipe(layer);
      g.edited = true;
    }, options);
  }

  addGlyph(name?: string, unicode?: number): void {
    let base = name?.trim() || (unicode != null ? `uni${unicode.toString(16).toUpperCase().padStart(4, "0")}` : "newGlyph");
    if (this.state.project.glyphs[base]) {
      let i = 2;
      while (this.state.project.glyphs[`${base}.${i}`]) i++;
      base = `${base}.${i}`;
    }
    const glyph = createGlyph(base, this.state.project.masters, unicode != null ? [unicode] : []);
    const width = Math.round(this.state.project.font.unitsPerEm * 0.5);
    for (const layer of Object.values(glyph.layers)) layer.width = width;
    this.updateProject((p) => {
      p.glyphs[base] = glyph;
      p.glyphOrder.push(base);
    });
    this.setUI({ currentGlyph: base, selection: emptySelection(), fitEpoch: this.state.ui.fitEpoch + 1 });
    this.toast(`已创建字形 ${unicode != null ? String.fromCodePoint(unicode) : base}`, "success");
  }

  duplicateGlyph(): void {
    const glyph = this.currentGlyph();
    if (!glyph) return;
    const base = `${glyph.name}.copy`;
    let name = base;
    let i = 2;
    while (this.state.project.glyphs[name]) name = `${base}.${i++}`;
    this.updateProject((p) => {
      const copy = structuredClone(glyph) as Glyph;
      copy.name = name;
      copy.unicodes = [];
      p.glyphs[name] = copy;
      const at = p.glyphOrder.indexOf(glyph.name);
      p.glyphOrder.splice(at >= 0 ? at + 1 : p.glyphOrder.length, 0, name);
    });
    this.setUI({ currentGlyph: name, selection: emptySelection(), fitEpoch: this.state.ui.fitEpoch + 1 });
  }

  deleteCurrentGlyph(): void {
    const name = this.state.ui.currentGlyph;
    if (name === ".notdef") {
      this.toast(".notdef 不可删除", "error");
      return;
    }
    const order = this.state.project.glyphOrder;
    const idx = order.indexOf(name);
    const next = order[idx + 1] ?? order[idx - 1] ?? ".notdef";
    this.updateProject((p) => deleteGlyph(p as Project, name));
    this.setUI({ currentGlyph: next, selection: emptySelection(), fitEpoch: this.state.ui.fitEpoch + 1 });
  }

  renameCurrentGlyph(newName: string): boolean {
    const old = this.state.ui.currentGlyph;
    const clean = newName.trim();
    if (!clean || clean === old) return true;
    try {
      this.updateProject((p) => renameGlyph(p as Project, old, clean));
      this.setUI({ currentGlyph: clean });
      return true;
    } catch (error) {
      this.toast((error as Error).message, "error");
      return false;
    }
  }

  setGlyphUnicode(text: string): void {
    const name = this.state.ui.currentGlyph;
    const parsed = parseUnicodeInput(text);
    if (parsed == null) {
      this.toast("Unicode 格式无效，请输入 U+0041、0041 或单个字符", "error");
      return;
    }
    const existing = Object.values(this.state.project.glyphs).find(
      (g) => g.name !== name && g.unicodes.includes(parsed),
    );
    if (existing) {
      this.toast(`${unicodeLabel(parsed)} 已被 ${existing.name} 使用`, "error");
      return;
    }
    this.updateProject((p) => {
      const g = p.glyphs[name];
      if (!g) return;
      g.unicodes = [parsed];
      g.category = categoryForCodepoint(parsed);
    });
  }

  setGlyphCategory(category: GlyphCategory): void {
    const name = this.state.ui.currentGlyph;
    this.updateProject((p) => {
      const g = p.glyphs[name];
      if (g) g.category = category;
    });
  }

  setGlyphExport(value: boolean): void {
    const name = this.state.ui.currentGlyph;
    this.updateProject((p) => {
      const g = p.glyphs[name];
      if (g) g.export = value;
    });
  }

  setGlyphWidth(width: number): void {
    const value = Math.max(0, Math.round(width));
    if (this.currentLayer()?.width === value) return;
    this.updateCurrentLayer((layer) => {
      layer.width = value;
    });
  }

  addNodeToCurrentLayer(contourId: string | null, node: Node): void {
    this.updateCurrentLayer((layer) => {
      if (!contourId) {
        const contour: Draft<Contour> = { id: uid("ct"), closed: false, nodes: [node] };
        layer.contours.push(contour);
      } else {
        const contour = layer.contours.find((c) => c.id === contourId);
        if (contour) contour.nodes.push(node);
      }
    });
  }

  updateNodes(nodes: NodeRef[], updater: (node: Draft<Node>) => void, options: { history?: boolean } = {}): void {
    this.updateCurrentLayer((layer) => {
      for (const ref of nodes) {
        const contour = layer.contours.find((c) => c.id === ref.contourId);
        const node = contour?.nodes[ref.index];
        if (node) updater(node as Draft<Node>);
      }
    }, options);
  }

  deleteSelectedNodes(): void {
    this.deleteSelection();
  }

  /** Remove selected paths regardless of whether their nodes are also selected. */
  deleteSelectedContours(): void {
    const contourIds = this.state.ui.selection.contourIds;
    if (!contourIds.length) return;
    this.updateCurrentLayer((layer) => {
      layer.contours = layer.contours.filter((contour) => !contourIds.includes(contour.id));
    });
    this.clearSelection();
  }

  /** Delete nodes first; when only paths are selected, delete the whole paths. */
  deleteSelection(): void {
    const selection = this.state.ui.selection;
    if (
      !selection.nodes.length &&
      !selection.anchors.length &&
      !selection.components.length &&
      !selection.contourIds.length
    ) {
      return;
    }
    this.updateCurrentLayer((layer) => {
      if (selection.nodes.length) {
        const byContour = new Map<string, Set<number>>();
        for (const ref of selection.nodes) {
          const set = byContour.get(ref.contourId) ?? new Set<number>();
          set.add(ref.index);
          byContour.set(ref.contourId, set);
        }
        for (const [contourId, indices] of byContour) {
          const contour = layer.contours.find((c) => c.id === contourId);
          if (!contour) continue;
          contour.nodes = contour.nodes.filter((_, i) => !indices.has(i));
          if (contour.nodes.length < 2) layer.contours = layer.contours.filter((c) => c.id !== contourId);
        }
      } else if (selection.contourIds.length) {
        layer.contours = layer.contours.filter((contour) => !selection.contourIds.includes(contour.id));
      }
      if (selection.components.length) {
        layer.components = layer.components.filter((c) => !selection.components.includes(c.id));
      }
      if (selection.anchors.length) {
        layer.anchors = layer.anchors.filter((a) => !selection.anchors.includes(a.id));
      }
    });
    this.clearSelection();
  }

  setSelectedNodeType(type: "corner" | "smooth" | "line"): void {
    const nodes = this.state.ui.selection.nodes;
    if (!nodes.length) return;
    this.updateNodes(nodes, (node) => {
      if (type === "line") {
        node.inX = 0;
        node.inY = 0;
        node.outX = 0;
        node.outY = 0;
        node.type = "corner";
        node.cornerRadius = 0;
        return;
      }
      node.type = type;
      if (type === "smooth") {
        node.cornerRadius = 0;
        const hasIn = Math.abs(node.inX) + Math.abs(node.inY) > 1e-6;
        const hasOut = Math.abs(node.outX) + Math.abs(node.outY) > 1e-6;
        if (hasIn && !hasOut) {
          node.outX = -node.inX;
          node.outY = -node.inY;
        } else if (hasOut && !hasIn) {
          node.inX = -node.outX;
          node.inY = -node.outY;
        }
      }
    });
  }

  setSelectedCornerRadius(radius: number): void {
    const refs = this.state.ui.selection.nodes;
    const layer = this.currentLayer();
    if (!layer || !refs.length || !Number.isFinite(radius)) return;
    this.updateCurrentLayer((draft) => {
      for (const ref of refs) {
        const contour = draft.contours.find((item) => item.id === ref.contourId);
        const node = contour?.nodes[ref.index];
        if (!contour || !node || node.type !== "corner") continue;
        const max = maxCornerRadius(contour as Contour, ref.index);
        node.cornerRadius = Math.min(max, Math.max(0, radius));
      }
    });
  }

  /** Apply the current radius to every roundable corner on the selected paths. */
  applyCornerRadiusToSelectedContours(radius?: number): void {
    const selection = this.state.ui.selection;
    const layer = this.currentLayer();
    if (!layer) return;
    const ids = new Set(selection.contourIds);
    for (const ref of selection.nodes) ids.add(ref.contourId);
    if (!ids.size) return;
    const first = selection.nodes
      .map((ref) => layer.contours.find((contour) => contour.id === ref.contourId)?.nodes[ref.index])
      .find((node): node is Node => Boolean(node));
    const source = radius ?? first?.cornerRadius ?? 0;
    this.updateCurrentLayer((draft) => {
      for (const contour of draft.contours) {
        if (!ids.has(contour.id)) continue;
        contour.nodes.forEach((node, index) => {
          if (node.type !== "corner" || !isRoundableCorner(contour as Contour, index)) return;
          node.cornerRadius = Math.min(maxCornerRadius(contour as Contour, index), Math.max(0, source));
        });
      }
    });
  }

  reverseSelectedContours(): void {
    const selected = this.state.ui.selection;
    const contourIds = new Set(selected.contourIds);
    for (const ref of selected.nodes) contourIds.add(ref.contourId);
    if (!contourIds.size) return;
    this.updateCurrentLayer((layer) => {
      for (const contour of layer.contours) {
        if (!contourIds.has(contour.id)) continue;
        contour.nodes.reverse();
        for (const node of contour.nodes) {
          const inX = node.inX;
          const inY = node.inY;
          node.inX = node.outX;
          node.inY = node.outY;
          node.outX = inX;
          node.outY = inY;
        }
      }
    });
  }

  setStartPoint(): void {
    const node = this.state.ui.selection.nodes[0];
    if (!node) return;
    this.updateCurrentLayer((layer) => {
      const idx = layer.contours.findIndex((c) => c.id === node.contourId);
      if (idx < 0) return;
      const contour = layer.contours[idx];
      layer.contours[idx] = setStartPoint(contour as Contour, node.index) as Draft<Contour>;
    });
  }

  toggleContourClosed(): void {
    const selection = this.state.ui.selection;
    const contourIds = new Set(selection.contourIds);
    for (const ref of selection.nodes) contourIds.add(ref.contourId);
    if (!contourIds.size) return;
    this.updateCurrentLayer((layer) => {
      for (const contour of layer.contours) {
        if (contourIds.has(contour.id)) contour.closed = !contour.closed;
      }
    });
  }

  /** Open/split the selected path at the first selected node (or path start). */
  breakSelectedPath(): boolean {
    const selection = this.state.ui.selection;
    const layer = this.currentLayer();
    const contourId = selection.nodes[0]?.contourId ?? selection.contourIds[0];
    if (!layer || !contourId) return false;
    const index = layer.contours.findIndex((contour) => contour.id === contourId);
    if (index < 0) return false;
    const contour = layer.contours[index];
    const nodeIndex = selection.nodes.find((ref) => ref.contourId === contourId)?.index ?? 0;
    const parts = breakContourAtNode(contour, nodeIndex);
    if (parts.length === 1 && parts[0] === contour) return false;
    this.updateCurrentLayer((draft) => {
      const at = draft.contours.findIndex((item) => item.id === contourId);
      if (at >= 0) draft.contours.splice(at, 1, ...(parts as Draft<Contour>[]));
    });
    this.setSelection({
      nodes: [],
      handles: [],
      anchors: [],
      components: [],
      contourIds: parts.map((part) => part.id),
    });
    return true;
  }

  /** Toggle selected anchors between smooth and corner like Figma's double-click point. */
  toggleSelectedNodeType(): void {
    const refs = this.state.ui.selection.nodes;
    const layer = this.currentLayer();
    if (!layer || !refs.length) return;
    const nodes = refs
      .map((ref) => layer.contours.find((contour) => contour.id === ref.contourId)?.nodes[ref.index])
      .filter((node): node is Node => Boolean(node));
    if (!nodes.length) return;
    const target = nodes.every((node) => node.type === "smooth") ? "corner" : "smooth";
    this.updateCurrentLayer((draft) => {
      for (const ref of refs) {
        const contour = draft.contours.find((item) => item.id === ref.contourId);
        const node = contour?.nodes[ref.index];
        if (!contour || !node) continue;
        if (target === "corner") {
          node.type = "corner";
          node.cornerRadius = 0;
          continue;
        }
        node.type = "smooth";
        node.cornerRadius = 0;
        const hasIn = Math.abs(node.inX) + Math.abs(node.inY) > 1e-6;
        const hasOut = Math.abs(node.outX) + Math.abs(node.outY) > 1e-6;
        if (hasIn && !hasOut) {
          node.outX = -node.inX;
          node.outY = -node.inY;
          continue;
        }
        if (hasOut && !hasIn) {
          node.inX = -node.outX;
          node.inY = -node.outY;
          continue;
        }
        if (hasIn && hasOut) continue;
        const count = contour.nodes.length;
        const prev = contour.closed ? contour.nodes[(ref.index - 1 + count) % count] : contour.nodes[ref.index - 1];
        const next = contour.closed ? contour.nodes[(ref.index + 1) % count] : contour.nodes[ref.index + 1];
        const tangent = prev && next
          ? { x: next.x - prev.x, y: next.y - prev.y }
          : next
            ? { x: next.x - node.x, y: next.y - node.y }
            : prev
              ? { x: node.x - prev.x, y: node.y - prev.y }
              : { x: 1, y: 0 };
        const len = Math.hypot(tangent.x, tangent.y);
        if (len < 1e-6) continue;
        const prevDist = prev ? Math.hypot(node.x - prev.x, node.y - prev.y) : Infinity;
        const nextDist = next ? Math.hypot(next.x - node.x, next.y - node.y) : Infinity;
        const minDist = Math.min(prevDist, nextDist);
        if (!Number.isFinite(minDist)) continue;
        const handleLen = Math.max(1, minDist / 3);
        const nx = tangent.x / len;
        const ny = tangent.y / len;
        node.outX = nx * handleLen;
        node.outY = ny * handleLen;
        node.inX = -nx * handleLen;
        node.inY = -ny * handleLen;
      }
    });
  }

  insertNodeOnSelectedContour(x: number, y: number, contourId?: string): void {
    /* implemented by canvas using splitContourSegment */
  }

  alignSelectedNodes(axis: "x" | "y", mode: "min" | "center" | "max"): void {
    const layer = this.currentLayer();
    const nodes = this.state.ui.selection.nodes;
    if (!layer || !nodes.length) return;
    const points = nodes
      .map((ref) => layer.contours.find((c) => c.id === ref.contourId)?.nodes[ref.index])
      .filter((n): n is Node => Boolean(n));
    if (!points.length) return;
    const values = points.map((p) => (axis === "x" ? p.x : p.y));
    const target =
      mode === "min" ? Math.min(...values) : mode === "max" ? Math.max(...values) : (Math.min(...values) + Math.max(...values)) / 2;
    this.updateNodes(nodes, (node) => {
      if (axis === "x") node.x = target;
      else node.y = target;
    });
  }

  distributeSelectedNodes(axis: "x" | "y"): void {
    const layer = this.currentLayer();
    const nodes = this.state.ui.selection.nodes;
    if (!layer || nodes.length < 3) return;
    const entries = nodes
      .map((ref) => {
        const node = layer.contours.find((c) => c.id === ref.contourId)?.nodes[ref.index];
        return node ? { ref, value: axis === "x" ? node.x : node.y } : null;
      })
      .filter((x): x is { ref: NodeRef; value: number } => Boolean(x))
      .sort((a, b) => a.value - b.value);
    const min = entries[0].value;
    const max = entries[entries.length - 1].value;
    const step = (max - min) / (entries.length - 1);
    this.updateCurrentLayer((draft) => {
      entries.forEach((entry, i) => {
        const contour = draft.contours.find((c) => c.id === entry.ref.contourId);
        const node = contour?.nodes[entry.ref.index];
        if (!node) return;
        if (axis === "x") node.x = min + step * i;
        else node.y = min + step * i;
      });
    });
  }

  nudgeSelected(dx: number, dy: number): void {
    const { nodes, anchors, contourIds } = this.state.ui.selection;
    if (!nodes.length && !anchors.length && !contourIds.length) return;
    this.beginTransaction(
      !nodes.length && contourIds.length
        ? "移动路径"
        : nodes.length && anchors.length
          ? "移动节点与锚点"
          : anchors.length
            ? "移动锚点"
            : "移动节点",
    );
    if (nodes.length) {
      this.updateNodes(nodes, (node) => {
        node.x += dx;
        node.y += dy;
      }, { history: false });
    }
    if (anchors.length) {
      this.updateCurrentLayer((layer) => {
        for (const anchor of layer.anchors) {
          if (!anchors.includes(anchor.id)) continue;
          anchor.x += dx;
          anchor.y += dy;
        }
      }, { history: false });
    }
    if (!nodes.length && contourIds.length) {
      this.updateCurrentLayer((layer) => {
        for (const contour of layer.contours) {
          if (!contourIds.includes(contour.id)) continue;
          for (const node of contour.nodes) {
            node.x += dx;
            node.y += dy;
          }
        }
      }, { history: false });
    }
    this.commitTransaction();
  }

  addAnchor(name: string, x: number, y: number): string {
    const anchor = createAnchor(name, x, y);
    this.updateCurrentLayer((layer) => {
      layer.anchors.push(anchor as Draft<import("../shared/types.ts").Anchor>);
    });
    return anchor.id;
  }

  updateAnchor(id: string, patch: Partial<{ name: string; x: number; y: number }>): void {
    if (patch.name != null) {
      const layer = this.currentLayer();
      const duplicate = layer?.anchors.some((anchor) => anchor.id !== id && anchor.name === patch.name);
      if (duplicate) {
        this.toast(`锚点名称已存在：${patch.name}`, "error");
        return;
      }
    }
    this.updateCurrentLayer((layer) => {
      const anchor = layer.anchors.find((a) => a.id === id);
      if (anchor) Object.assign(anchor, patch);
    });
  }

  deleteAnchor(id: string): void {
    this.updateCurrentLayer((layer) => {
      layer.anchors = layer.anchors.filter((a) => a.id !== id);
    });
    if (this.state.ui.selection.anchors.includes(id)) {
      this.setUI({
        selection: {
          ...this.state.ui.selection,
          anchors: this.state.ui.selection.anchors.filter((anchorId) => anchorId !== id),
        },
      });
    }
  }

  /** Align two or more selected anchors like vector-editor point alignment. */
  alignSelectedAnchors(axis: "x" | "y", mode: "min" | "center" | "max"): void {
    const ids = this.state.ui.selection.anchors;
    const layer = this.currentLayer();
    if (!layer || ids.length < 2) return;
    const selected = layer.anchors.filter((anchor) => ids.includes(anchor.id));
    if (selected.length < 2) return;
    const values = selected.map((anchor) => (axis === "x" ? anchor.x : anchor.y));
    const target =
      mode === "min"
        ? Math.min(...values)
        : mode === "max"
          ? Math.max(...values)
          : values.reduce((sum, value) => sum + value, 0) / values.length;
    this.updateCurrentLayer((draft) => {
      for (const anchor of draft.anchors) {
        if (!ids.includes(anchor.id)) continue;
        if (axis === "x") anchor.x = target;
        else anchor.y = target;
      }
    });
  }

  /** Distribute three or more selected anchors evenly, keeping the end anchors fixed. */
  distributeSelectedAnchors(axis: "x" | "y"): void {
    const ids = this.state.ui.selection.anchors;
    const layer = this.currentLayer();
    if (!layer || ids.length < 3) return;
    const selected = layer.anchors
      .filter((anchor) => ids.includes(anchor.id))
      .map((anchor) => ({ id: anchor.id, value: axis === "x" ? anchor.x : anchor.y }))
      .sort((a, b) => a.value - b.value);
    if (selected.length < 3) return;
    const min = selected[0].value;
    const max = selected[selected.length - 1].value;
    const step = (max - min) / (selected.length - 1);
    const targets = new Map(selected.map((entry, index) => [entry.id, min + step * index]));
    this.updateCurrentLayer((draft) => {
      for (const anchor of draft.anchors) {
        const target = targets.get(anchor.id);
        if (target == null) continue;
        if (axis === "x") anchor.x = target;
        else anchor.y = target;
      }
    });
  }

  addComponent(ref: string, x = 0, y = 0): void {
    if (!this.state.project.glyphs[ref] || ref === this.state.ui.currentGlyph) {
      this.toast("无法将字形引用到自身", "error");
      return;
    }
    this.updateCurrentLayer((layer) => {
      layer.components.push(createComponent(ref, 1, 0, 0, 1, x, y) as Draft<import("../shared/types.ts").Component>);
    });
  }

  updateComponent(id: string, patch: Partial<{ a: number; b: number; c: number; d: number; e: number; f: number; ref: string }>): void {
    this.updateCurrentLayer((layer) => {
      const component = layer.components.find((c) => c.id === id);
      if (component) Object.assign(component, patch);
    });
  }

  decomposeComponent(id: string): void {
    const glyph = this.currentGlyph();
    const master = this.currentMaster();
    if (!glyph || !master) return;
    const layer = glyph.layers[master.id];
    const component = layer?.components.find((c) => c.id === id);
    if (!component) return;
    const ref = this.state.project.glyphs[component.ref];
    if (!ref) return;
    const refLayer = ref.layers[master.id];
    if (!refLayer) return;
    const imported: Contour[] = refLayer.contours.map((c) => ({
      ...structuredClone(c),
      id: uid("ct"),
    }));
    this.updateCurrentLayer((draft) => {
      for (const contour of imported) {
        for (const node of contour.nodes) {
          const x = node.x;
          const y = node.y;
          node.x = component.a * x + component.c * y + component.e;
          node.y = component.b * x + component.d * y + component.f;
          const inX = node.inX;
          const inY = node.inY;
          node.inX = component.a * inX + component.c * inY;
          node.inY = component.b * inX + component.d * inY;
          const outX = node.outX;
          const outY = node.outY;
          node.outX = component.a * outX + component.c * outY;
          node.outY = component.b * outX + component.d * outY;
        }
        draft.contours.push(contour as Draft<Contour>);
      }
      draft.components = draft.components.filter((c) => c.id !== id);
    });
  }

  // ---------- masters / instances / font ----------

  addMaster(copyFromCurrent = true): void {
    const project = this.state.project;
    const weights = project.masters.map((m) => m.weight);
    let weight = 700;
    while (weights.includes(weight)) weight += 100;
    const sourceId = this.state.ui.currentMasterId;
    const master = makeMaster(weight >= 700 ? "Bold" : `Weight ${weight}`, weight);
    const sourceLayers = new Map<string, Layer>();
    if (copyFromCurrent) {
      for (const [name, glyph] of Object.entries(this.state.project.glyphs)) {
        const layer = glyph.layers[sourceId];
        if (layer) sourceLayers.set(name, structuredClone(layer));
      }
    }
    this.updateProject((p) => {
      p.masters.push(master as Draft<Master>);
      p.masters.sort((a, b) => a.weight - b.weight);
      for (const [name, glyph] of Object.entries(p.glyphs)) {
        const source = sourceLayers.get(name);
        glyph.layers[master.id] = (source ? structuredClone(source) : emptyLayer()) as Draft<Layer>;
      }
      for (const pair of p.kerning) pair.values[master.id] = 0;
    });
    this.setUI({ currentMasterId: master.id, location: weight });
    this.toast(`已添加主控 ${master.name}`, "success");
  }

  updateMaster(id: string, patch: Partial<Pick<Master, "name" | "weight">>): void {
    this.updateProject((p) => {
      const master = p.masters.find((m) => m.id === id);
      if (!master) return;
      Object.assign(master, patch);
      p.masters.sort((a, b) => a.weight - b.weight);
    });
  }

  deleteMaster(id: string): void {
    if (this.state.project.masters.length <= 1) {
      this.toast("至少保留一个主控", "error");
      return;
    }
    this.updateProject((p) => {
      p.masters = p.masters.filter((m) => m.id !== id);
      for (const glyph of Object.values(p.glyphs)) delete glyph.layers[id];
      for (const pair of p.kerning) delete pair.values[id];
    });
    if (this.state.ui.currentMasterId === id) {
      this.setUI({ currentMasterId: this.state.project.masters[0].id });
    }
  }

  addInstance(): void {
    const weight = this.state.ui.location;
    const instance: Instance = {
      id: uid("i"),
      name: `Instance ${this.state.project.instances.length + 1}`,
      styleName: `Weight ${Math.round(weight)}`,
      weight,
    };
    this.updateProject((p) => {
      p.instances.push(instance as Draft<Instance>);
    });
  }

  updateInstance(id: string, patch: Partial<Instance>): void {
    this.updateProject((p) => {
      const instance = p.instances.find((i) => i.id === id);
      if (instance) Object.assign(instance, patch);
    });
  }

  deleteInstance(id: string): void {
    this.updateProject((p) => {
      p.instances = p.instances.filter((i) => i.id !== id);
    });
  }

  setFontInfo(patch: Partial<FontInfo>): void {
    const oldUpem = this.state.project.font.unitsPerEm;
    this.updateProject((p) => {
      Object.assign(p.font, patch);
      if (patch.unitsPerEm && patch.unitsPerEm !== oldUpem) {
        scaleProjectUpem(p as Project, patch.unitsPerEm);
      }
      if (patch.familyName) p.meta.name = patch.familyName;
    });
  }

  // ---------- kerning ----------

  setKerning(
    left: string,
    right: string,
    masterId: string,
    value: number,
    options: { history?: boolean } = {},
  ): void {
    this.updateProject((p) => {
      let pair = p.kerning.find((x) => x.left === left && x.right === right);
      if (!pair) {
        pair = { left, right, values: {} };
        for (const m of p.masters) pair.values[m.id] = 0;
        p.kerning.push(pair);
      }
      pair.values[masterId] = Math.round(value);
    }, { history: options.history });
  }

  deleteKerning(left: string, right: string): void {
    this.updateProject((p) => {
      p.kerning = p.kerning.filter((x) => !(x.left === left && x.right === right));
    });
  }

  addKerningPair(left: string, right: string): void {
    this.updateProject((p) => {
      addKerningPair(p as Project, left, right, 0);
    });
  }

  // ---------- misc ----------

  private ensureSelectionValid(): void {
    const glyph = this.state.project.glyphs[this.state.ui.currentGlyph];
    if (!glyph) {
      const next = this.state.project.glyphOrder[0] ?? ".notdef";
      this.setUI({ currentGlyph: next, selection: emptySelection() });
      return;
    }
    const masterId = this.currentMaster()?.id;
    if (!masterId || !glyph.layers[masterId]) {
      this.setUI({ currentMasterId: this.state.project.masters[0]?.id ?? "" });
    }
  }

  glyphList(): Glyph[] {
    return projectGlyphList(this.state.project);
  }

  boundsOfCurrentLayer() {
    const layer = this.currentLayer();
    return layer ? layerContourBounds(layer) : null;
  }

  addNodeOnSegment(contourId: string, segmentIndex: number, t: number): NodeRef | null {
    const glyph = this.currentGlyph();
    const master = this.currentMaster();
    if (!glyph || !master) return null;
    const layer = glyph.layers[master.id];
    const contour = layer?.contours.find((c) => c.id === contourId);
    if (!contour) return null;
    const next = splitContourSegment(contour, segmentIndex, t);
    const insertedIndex = segmentIndex + 1;
    this.updateCurrentLayer((draft) => {
      const idx = draft.contours.findIndex((c) => c.id === contourId);
      if (idx >= 0) draft.contours[idx] = next as Draft<Contour>;
    });
    return { contourId, index: insertedIndex };
  }

  contourSegmentsFor(contourId: string) {
    const contour = this.currentLayer()?.contours.find((c) => c.id === contourId);
    return contour ? contourSegments(contour) : [];
  }

  contourBoundsFor(contourId: string) {
    const contour = this.currentLayer()?.contours.find((c) => c.id === contourId);
    return contour ? contourBounds(contour) : null;
  }
}

export function parseUnicodeInput(text: string): number | null {
  const trimmed = text.trim();
  if (!trimmed) return null;
  if (/^U\+[0-9a-f]{1,6}$/i.test(trimmed)) return parseInt(trimmed.slice(2), 16);
  if (/^0x[0-9a-f]{1,6}$/i.test(trimmed)) return parseInt(trimmed.slice(2), 16);
  if (/^[0-9a-f]{4,6}$/i.test(trimmed)) return parseInt(trimmed, 16);
  if ([...trimmed].length === 1) return trimmed.codePointAt(0) ?? null;
  return null;
}

export const store = new Store();
