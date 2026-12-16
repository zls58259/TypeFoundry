import { Divider } from "./components/Divider.tsx";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Anchor, Contour, Glyph, ParsedFont, Project, Vec2 } from "../shared/types.ts";
import type { MenuCommand } from "../shared/ipc.ts";
import { createEmptyProject } from "../core/model.ts";
import { deserializeProject, importAsMaster, projectFromParsedFont, serializeProject } from "../core/project.ts";
import { createLibraryProject } from "../core/library.ts";
import { projectLibraryRequest } from "./projectLibrary.ts";
import { presetById } from "../core/charsets.ts";
import { parseTTF } from "../core/ttf/parser.ts";
import { store } from "./store.ts";
import { useStore } from "./hooks.ts";
import { CompileController } from "./compileController.ts";
import { APP_NAME, APP_NAME_ZH } from "../shared/brand.ts";
import { canvasApi } from "./canvas/canvasApi.ts";
import { Sidebar } from "./components/Sidebar.tsx";
import { EditorWorkspace } from "./components/EditorWorkspace.tsx";
import { Inspector } from "./components/Inspector.tsx";
import { PreviewBar } from "./components/PreviewBar.tsx";
import { AiBatchDialog } from "./components/AiBatchDialog.tsx";
import { BrandMark } from "./components/BrandMark.tsx";
import { Home } from "./components/Home.tsx";
import { Toolbar, StatusBar } from "./components/Chrome.tsx";
import { Overview } from "./components/Overview.tsx";
import { KerningView } from "./components/KerningView.tsx";
import {
  AboutDialog,
  CommandPalette,
  ExportDialog,
  GlyphPicker,
  ImportDialog,
  RecoveryBanner,
  ShortcutsDialog,
  Toast,
  type ExportOptions,
  type ImportOptions,
  type PaletteAction,
} from "./components/Dialogs.tsx";
import { LibraryDialog, type LibraryCreateRequest } from "./components/LibraryDialog.tsx";
import { ProjectLibraryDialog } from "./components/ProjectLibraryDialog.tsx";
import { Icon } from "./components/Controls.tsx";

const gf = window.typefoundry;

type ClipboardData = { contours: Contour[]; anchors: Anchor[] };
let clipboard: ClipboardData | null = null;

function currentGlyph(project: Project, name: string): Glyph | undefined {
  return project.glyphs[name];
}

function isEditableElement(target: Element | null): boolean {
  if (!target) return false;
  const el = target as HTMLElement;
  return el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable;
}

function replaceInputSelection(el: HTMLInputElement | HTMLTextAreaElement, text: string): void {
  const start = el.selectionStart ?? el.value.length;
  const end = el.selectionEnd ?? el.value.length;
  const next = `${el.value.slice(0, start)}${text}${el.value.slice(end)}`;
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
  setter?.call(el, next);
  el.dispatchEvent(new Event("input", { bubbles: true }));
  const cursor = start + text.length;
  el.setSelectionRange?.(cursor, cursor);
}

/** Route Edit-menu clicks to the focused text control instead of the canvas. */
function applyFocusedTextCommand(command: string): boolean {
  const active = document.activeElement;
  if (!isEditableElement(active)) return false;
  const el = active as HTMLInputElement | HTMLTextAreaElement;
  switch (command) {
    case "undo":
      document.execCommand("undo");
      return true;
    case "redo":
      document.execCommand("redo");
      return true;
    case "cut":
      document.execCommand("cut");
      return true;
    case "copy":
      document.execCommand("copy");
      return true;
    case "paste":
      if (!document.execCommand("paste")) {
        void navigator.clipboard.readText().then((text) => {
          if (text) replaceInputSelection(el, text);
        }).catch(() => {});
      }
      return true;
    case "select-all":
      if (el.tagName === "INPUT" || el.tagName === "TEXTAREA") el.select();
      else document.execCommand("selectAll");
      return true;
    case "delete":
      document.execCommand("delete");
      return true;
    default:
      return false;
  }
}

export function App() {
  const booted = useStore((s) => s.ui.booted);
  const view = useStore((s) => s.ui.view);
  const recovery = useStore((s) => s.ui.recovery);
  const layout = useStore(s=>s.ui.layout);
  const focusMode = useStore(s=>s.ui.focusMode);
  const appearance = useStore(s=>s.ui.appearance);
  const previewOpen = useStore((s) => s.ui.previewOpen);
  const toast = useStore((s) => s.ui.toast);
  const project = useStore((s) => s.project);
  const projectPath = useStore((s) => s.ui.projectPath);
  const isSample = useStore((s) => s.ui.isSample);
  const dirty = useStore((s) => s.ui.dirty);
  const masterId = useStore((s) => s.ui.currentMasterId);
  const glyphName = useStore((s) => s.ui.currentGlyph);
  const location = useStore((s) => s.ui.location);
  const compile = useStore((s) => s.ui.compile);
  const saving = useStore((s) => s.ui.saving);
  const exportOpen = useStore((s) => s.ui.exportDialogOpen);
  const shortcutsOpen = useStore((s) => s.ui.shortcutsOpen);
  const aboutOpen = useStore((s) => s.ui.aboutOpen);
  const aiDialogOpen = useStore((s) => s.ui.aiDialogOpen);
  const commandPaletteOpen = useStore((s) => s.ui.commandPaletteOpen);
  const theme = useStore((s) => s.ui.theme);
  const showFontBox = useStore((s) => s.ui.showFontBox);
  const showReference = useStore((s) => s.ui.showReference);
  const referenceSource = useStore((s) => s.ui.referenceSource);
  const referenceOpacity = useStore((s) => s.ui.referenceOpacity);

  const compileRef = useRef<CompileController | null>(null);
  const [autosaveAt, setAutosaveAt] = useState<number | null>(null);
  const [picker, setPicker] = useState<{ title: string; world: Vec2 } | null>(null);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [projectLibraryOpen, setProjectLibraryOpen] = useState(false);
  const [importState, setImportState] = useState<{
    file: { name: string; path: string } | null;
    parsed: ParsedFont | null;
    error: string | null;
  } | null>(null);
  const componentWorld = useRef<Vec2>({ x: 0, y: 0 });
  const bootStarted = useRef(false);
  const [page, setPage] = useState<"start" | "work" | "return">("start");
  const [pendingFile, setPendingFile] = useState<string | null>(null);
  const [builtIn,setBuiltIn] = useState<Project|null>(null);
  const openSequence = useRef(0);
  const recent = useStore(s=>s.ui.recent);
  const enter = useCallback(() => setPage("work"), []);
  const returnHome = useCallback(() => {
    if (store.getState().ui.recovery) return;
    canvasApi.finishPen();
    setPage("return");
  }, []);

  // ---------- boot ----------
  useEffect(() => {
    if (bootStarted.current) return;
    bootStarted.current = true;
    void (async () => {
      try {
        const [recoveryPayload, recent] = await Promise.all([gf.autosaveRead(), gf.recentList()]);
        store.setRecent(recent);
        let loaded = false;
        if (recoveryPayload) {
          try {
            const project = deserializeProject(recoveryPayload.json);
            store.replaceProject(project, {
              path: recoveryPayload.sourcePath,
              isSample: false,
              dirty: true,
              keepRecovery: true,
            });
            store.setRecovery(recoveryPayload);
            enter();
            void gf.sample().then(s=>setBuiltIn(deserializeProject(s.json))).catch(()=>{});
            loaded = true;
          } catch {
            store.toast("自动保存文件已损坏，已回退到示例项目", "error");
          }
        }
        if (!loaded) {
          try {
            const sample = await gf.sample();
            const initial = deserializeProject(sample.json);
            setBuiltIn(initial);
            store.replaceProject(initial, {
              path: null,
              isSample: true,
              dirty: false,
            });
          } catch (error) {
            store.toast(`示例项目加载失败：${(error as Error).message}`, "error");
            store.replaceProject(createEmptyProject("Untitled"), { path: null, isSample: false });
          }
        }
        store.setUI({ booted: true });
        const params = new URLSearchParams(window.location.search);
        const requestedView = params.get("view");
        if (requestedView === "overview" || requestedView === "kerning" || requestedView === "editor") {
          enter();
          store.setView(requestedView);
        }
        const requestedGlyph = params.get("glyph");
        if (requestedGlyph && store.getState().project.glyphs[requestedGlyph]) {
          store.setCurrentGlyph(requestedGlyph);
        }
        compileRef.current = new CompileController(store);
        compileRef.current.schedule(0);
        (window as unknown as { __gf?: unknown }).__gf = {
          store,
          canvasApi,
          compile: compileRef.current,
        };
      } catch (error) {
        store.toast(`启动失败：${(error as Error).message}`, "error");
        store.replaceProject(createEmptyProject("Untitled"), { path: null, isSample: false });
        store.setUI({ booted: true });
        compileRef.current = new CompileController(store);
      }
    })();
    return () => {
      compileRef.current?.dispose();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(()=>{ document.documentElement.dataset.theme = theme; },[theme]);
  useEffect(()=>{
    if (appearance !== "system") return;
    const query = matchMedia("(prefers-color-scheme: dark)");
    const refresh = () => store.setTheme("system");
    query.addEventListener("change",refresh);
    return ()=>query.removeEventListener("change",refresh);
  },[appearance]);
  useEffect(()=>{
    const persist = ()=>{
      try { localStorage.setItem("gf.workspace", JSON.stringify({...layout,appearance,previewOpen})); } catch {}
    };
    const timer = window.setTimeout(persist,100);
    window.addEventListener("pagehide",persist);
    return ()=>{window.clearTimeout(timer);window.removeEventListener("pagehide",persist);};
  },[layout,appearance,previewOpen]);

  // ---------- canvas aids ----------
  useEffect(() => {
    try {
      localStorage.setItem(
        "gf.canvasAids",
        JSON.stringify({ showFontBox, showReference, referenceSource, referenceOpacity }),
      );
    } catch {
      // ignore
    }
  }, [showFontBox, showReference, referenceSource, referenceOpacity]);

  // Cursor updates must not force an IPC title change.
  useEffect(() => {
    gf?.setTitle(page==="work" ? project.meta.name+(dirty?" — 已编辑":"") : APP_NAME,dirty);
  }, [page, project.meta.name, dirty]);

  // ---------- autosave ----------
  useEffect(() => {
    let timer: number | null = null;
    let lastProject = store.getState().project;
    const unsub = store.subscribe(() => {
      const state = store.getState();
      if (!state.ui.booted || state.project === lastProject) return;
      lastProject = state.project;
      if (!state.ui.dirty) return;
      if (timer != null) window.clearTimeout(timer);
      const glyphs = state.project.glyphOrder.length;
      const delay = glyphs > 5000 ? 7000 : glyphs > 1500 ? 3500 : 1800;
      timer = window.setTimeout(() => {
        timer = null;
        const current = store.getState();
        if (!current.ui.dirty) return;
        const session = store.session;
        const controller = compileRef.current;
        if (!controller) return;
        const valid = () => store.session === session && store.getState().ui.dirty &&
          store.getState().project === current.project;
        void controller.serialize(current.project, session, true).then(async json => {
          if (!valid()) return;
          await gf.autosaveWrite({
            json, sourcePath: store.getState().ui.projectPath,
            savedAt: Date.now(), projectName: current.project.meta.name,
          });
          if (valid()) setAutosaveAt(Date.now());
        }).catch(error => console.warn("自动保存失败", error));
      }, delay);
    });
    return () => {
      if (timer != null) window.clearTimeout(timer);
      unsub();
    };
  }, []);

  // ---------- recent ----------
  const refreshRecent = useCallback(async () => {
    try {
      store.setRecent(await gf.recentList());
    } catch {
      /* ignore */
    }
  }, []);

  // ---------- project io ----------
  const confirmDiscard = useCallback((): boolean => {
    const state = store.getState();
    if (state.ui.recovery || state.ui.saving) {
      store.toast(state.ui.recovery ? "请先处理自动恢复" : "正在保存，请稍后再切换项目", "info");
      return false;
    }
    if (!state.ui.dirty) return true;
    return window.confirm("当前项目有未保存的更改。确定放弃更改并切换项目吗？");
  }, []);

  const loadResult = useCallback(
    (result: { path: string | null; json: string; isSample?: boolean }) => {
      try {
        const project = deserializeProject(result.json);
        if (!confirmDiscard()) return;
        enter();
        store.setView("editor");
        store.replaceProject(project, {
          path: result.path,
          isSample: Boolean(result.isSample),
        });
        compileRef.current?.schedule(0);
        void gf.autosaveClear();
        setAutosaveAt(null);
        if (result.path) {
          void gf.projectLibraryUpdate(projectLibraryRequest(project,result.path))
            .then(refreshRecent).catch(()=>store.toast("无法更新最近项目","error"));
          void gf.projectLibraryTouch(result.path);
        }
      } catch (error) {
        store.toast(`项目打开失败：${(error as Error).message}`, "error");
      }
    },
    [refreshRecent,confirmDiscard,enter],
  );

  const doOpenPath = useCallback(
    async (path: string) => {
      try {
        const sequence = ++openSequence.current;
        const session = store.session;
        const result = await gf.openPath(path);
        if (session === store.session && sequence === openSequence.current) loadResult(result);
      } catch (error) {
        store.toast(`无法打开文件：${(error as Error).message}`, "error");
      }
    },
    [loadResult],
  );

  const doNew = useCallback(() => {
    if (!confirmDiscard()) return;
    enter();
    store.setView("editor");
    store.replaceProject(createEmptyProject("Untitled"), { path: null, isSample: false });
    compileRef.current?.schedule(0);
    void gf.autosaveClear();
    setAutosaveAt(null);
    store.toast("已新建空白项目", "success");
  }, [confirmDiscard,enter]);

  const doOpen = useCallback(async () => {
    try {
      const sequence = ++openSequence.current;
      const session = store.session;
      const result = await gf.openProject();
      if (result && session === store.session && sequence === openSequence.current) loadResult(result);
    } catch (error) {
      store.toast(`打开失败：${(error as Error).message}`, "error");
    }
  }, [loadResult]);

  const doSave = useCallback(
    async (saveAs = false) => {
      const state = store.getState();
      if (state.ui.saving) return;
      const session = store.session;
      store.setSaving(true);
      try {
        const json = await (compileRef.current?.serialize(state.project, session) ?? serializeProject(state.project));
        if (session !== store.session) return;
        const result = await gf.saveProject({
          path: saveAs ? null : state.ui.projectPath,
          json,
          suggestedName: state.project.meta.name || "Untitled",
        });
        if (!result || session !== store.session) return;
        if (store.markSaved(result.path, session, state.project)) {
          void gf.autosaveClear();
          setAutosaveAt(null);
        }
        void gf.projectLibraryUpdate(projectLibraryRequest(state.project, result.path))
          .then(refreshRecent).catch(()=>store.toast("无法更新最近项目","error"));
        store.toast(`已保存到 ${result.path}`, "success");
      } catch (error) {
        store.toast(`保存失败：${(error as Error).message}`, "error");
      } finally {
        store.setSaving(false);
      }
    },
    [refreshRecent],
  );

  // ---------- import / export ----------
  const doImport = useCallback(async () => {
    try {
      const result = await gf.importFont();
      if (!result) return;
      try {
        const parsed = parseTTF(result.bytes);
        setImportState({
          file: { name: result.name, path: result.path },
          parsed,
          error: null,
        });
      } catch (error) {
        setImportState({
          file: { name: result.name, path: result.path },
          parsed: null,
          error: (error as Error).message,
        });
      }
    } catch (error) {
      store.toast(`导入失败：${(error as Error).message}`, "error");
    }
  }, []);

  const commitImport = useCallback(
    (options: ImportOptions) => {
      const parsed = importState?.parsed;
      if (!parsed) return;
      try {
        if (options.mode === "new") {
          if (!confirmDiscard()) return;
          const project = projectFromParsedFont(parsed, {
            scope: options.scope,
            familyName: options.familyName,
            styleName: options.styleName,
            weight: parsed.metrics.weightClass || 400,
            metaName: options.familyName,
          });
          store.setView("editor");
          store.replaceProject(project, { path: null, isSample: false, dirty: true });
          compileRef.current?.schedule(0);
          void gf.autosaveClear();
          setAutosaveAt(null);
          store.toast(`已导入 ${project.glyphOrder.length} 个字形`, "success");
        } else {
          store.updateProject((draft) => {
            importAsMaster(draft as Project, parsed, {
              weight: options.weight,
              name: options.masterName || options.styleName,
            });
          });
          compileRef.current?.schedule(0);
          store.toast(`已将 ${options.masterName} 作为主控导入`, "success");
        }
        enter();
        setImportState(null);
      } catch (error) {
        store.toast(`导入失败：${(error as Error).message}`, "error");
      }
    },
    [importState,confirmDiscard,enter],
  );

  const doExport = useCallback(
    async (options: ExportOptions) => {
      const controller = compileRef.current;
      if (!controller) return;
      const session = store.session;
      store.setSaving(true);
      try {
        const result = controller.compileForExport(options.familyName, options.styleName, options.weight, options.weight);
        const written = await gf.exportFont({
          path: null,
          bytes: result.bytes,
          suggestedName: `${options.familyName}-${options.styleName}`,
        });
        if (!written) return;
        store.openExportDialog(false);
        store.toast(`已导出 ${written.path}`, "success");
        if (options.reveal) void gf.reveal(written.path);
      } catch (error) {
        store.toast(`导出失败：${(error as Error).message}`, "error");
      } finally {
        store.setSaving(false);
      }
    },
    [],
  );

  // ---------- clipboard ----------
  const doCopy = useCallback(() => {
    const state = store.getState();
    const glyph = state.project.glyphs[state.ui.currentGlyph];
    const layer = glyph?.layers[state.ui.currentMasterId];
    if (!glyph || !layer) return;
    const selection = state.ui.selection;
    const contourIds = new Set(selection.nodes.map((n) => n.contourId));
    for (const id of selection.contourIds) contourIds.add(id);
    const contours = layer.contours.filter((c) => contourIds.has(c.id)).map((c) => structuredClone(c));
    const anchors = layer.anchors.filter((a) => selection.anchors.includes(a.id)).map((a) => structuredClone(a));
    if (!contours.length && !anchors.length) {
      store.toast("没有可复制的选区", "info");
      return;
    }
    clipboard = { contours, anchors };
    store.toast(`已复制 ${contours.length} 条轮廓`, "info");
  }, []);

  const doCut = useCallback(() => {
    doCopy();
    store.deleteSelectedNodes();
  }, [doCopy]);

  const doPaste = useCallback(() => {
    if (!clipboard) return;
    const data = clipboard;
    const state = store.getState();
    if (!state.project.glyphs[state.ui.currentGlyph]) return;
    store.updateCurrentLayer((layer) => {
      for (const contour of data.contours) {
        const copy = structuredClone(contour as Contour);
        copy.id = `ct_${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`;
        for (const node of copy.nodes) {
          node.x += 20;
          node.y -= 20;
        }
        layer.contours.push(copy as typeof layer.contours[number]);
      }
      for (const anchor of data.anchors) {
        const copy = structuredClone(anchor as Anchor);
        copy.id = `an_${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`;
        copy.x += 20;
        copy.y -= 20;
        layer.anchors.push(copy as typeof layer.anchors[number]);
      }
    });
    store.toast("已粘贴", "success");
  }, []);

  const doDuplicateGlyph = useCallback(() => {
    store.duplicateGlyph();
  }, []);

  const nextGlyph = useCallback((dir: 1 | -1) => {
    const state = store.getState();
    const order = state.project.glyphOrder;
    const i = order.indexOf(state.ui.currentGlyph);
    if (i < 0) return;
    const next = order[(i + dir + order.length) % order.length];
    store.setCurrentGlyph(next);
  }, []);

  // ---------- view / dialogs ----------
  const togglePreview = useCallback(() => {
    store.togglePreview();
  }, []);

  const openExport = useCallback(() => {
    compileRef.current?.schedule(0);
    store.openExportDialog(true);
  }, []);

  const openComponentPicker = useCallback((world: Vec2) => {
    componentWorld.current = world;
    setPicker({ title: "添加组件", world });
  }, []);

  const openComponentFromInspector = useCallback(() => {
    setPicker({ title: "添加组件", world: { x: 0, y: 0 } });
  }, []);

  // ---------- library ----------
  const createLibrary = useCallback(async (request: LibraryCreateRequest) => {
    const preset = presetById(request.presetId);
    let regular;
    let bold;
    if (request.useSeed && preset.seed !== "none") {
      await new Promise((resolve) => setTimeout(resolve, 40));
      const regularBytes = await gf.readSeed(preset.kind === "chinese" ? "chinese-regular" : "english-regular");
      regular = parseTTF(regularBytes);
      if (preset.kind === "english" && request.secondMaster) {
        const boldBytes = await gf.readSeed("english-bold");
        bold = parseTTF(boldBytes);
      }
      await new Promise((resolve) => setTimeout(resolve, 30));
    }
    const created = createLibraryProject(
      {
        presetId: request.presetId,
        familyName: request.familyName,
        styleName: request.styleName,
        useSeed: request.useSeed,
        seedMode: request.seedMode,
        secondMaster: request.secondMaster,
        customCodepoints: request.customCodepoints,
        unitsPerEm: request.unitsPerEm,
      },
      { regular, bold },
    );
    if (!confirmDiscard()) return;
    enter();
    store.setView("editor");
    store.replaceProject(created.project, { path: null, isSample: false, dirty: true });
    compileRef.current?.schedule(0);
    void gf.autosaveClear();
    setAutosaveAt(null);
    store.toast(`已创建 ${created.codepointCount} 字符的${preset.label}`, "success");
  }, [confirmDiscard,enter]);

  // ---------- commands ----------
  const handleCommand = useCallback(
    (command: MenuCommand) => {
      if (applyFocusedTextCommand(command)) return;
      if (store.getState().ui.recovery) return;
      if (page !== "work" && !["open","new","new-library","import-font","project-library","shortcuts","about"].includes(command)) {
        if (page !== "return" || !["save","save-as"].includes(command)) return;
      }
      switch (command) {
        case "new":
          doNew();
          break;
        case "new-library":
          setLibraryOpen(true);
          break;
        case "project-library":
          setProjectLibraryOpen(true);
          break;
        case "open":
          void doOpen();
          break;
        case "save":
          void doSave(false);
          break;
        case "save-as":
          void doSave(true);
          break;
        case "import-font":
          void doImport();
          break;
        case "export-font":
          openExport();
          break;
        case "undo":
          store.undo();
          break;
        case "redo":
          store.redo();
          break;
        case "cut":
          doCut();
          break;
        case "copy":
          doCopy();
          break;
        case "paste":
          doPaste();
          break;
        case "select-all":
          store.selectAllNodes();
          break;
        case "delete":
          store.deleteSelectedNodes();
          break;
        case "view-editor":
          store.setView("editor");
          break;
        case "view-overview":
          store.setView("overview");
          break;
        case "view-kerning":
          store.setView("kerning");
          break;
        case "ai-batch":
          store.openAiDialog(true);
          break;
        case "toggle-preview":
          togglePreview();
          break;
        case "toggle-grid":
          store.toggleGrid();
          break;
        case "zoom-in":
          canvasApi.zoomIn();
          break;
        case "zoom-out":
          canvasApi.zoomOut();
          break;
        case "zoom-fit":
          canvasApi.fit();
          break;
        case "new-glyph":
          store.addGlyph();
          break;
        case "duplicate-glyph":
          doDuplicateGlyph();
          break;
        case "delete-glyph":
          store.deleteCurrentGlyph();
          break;
        case "add-master":
          store.addMaster(true);
          break;
        case "add-instance":
          store.addInstance();
          break;
        case "next-glyph":
          nextGlyph(1);
          break;
        case "prev-glyph":
          nextGlyph(-1);
          break;
        case "command-palette":
          store.openCommandPalette(true);
          break;
        case "shortcuts":
          store.setUI({ shortcutsOpen: true });
          break;
        case "about":
          store.setUI({ aboutOpen: true });
          break;
        default:
          break;
      }
    },
    [page,doCopy, doCut, doDuplicateGlyph, doImport, doNew, doOpen, doPaste, doSave, nextGlyph, openExport, togglePreview],
  );

  useEffect(() => {
    if (!booted) return;
    (window as unknown as { __gf?: unknown }).__gf = {
      store,
      canvasApi,
      compile: compileRef.current,
      command: handleCommand,
      openExport,
      importFont: doImport,
    };
  }, [booted, handleCommand, openExport, doImport]);

  useEffect(() => {
    const offMenu = gf.onMenuCommand(handleCommand);
    const offOpen = gf.onOpenFile(setPendingFile);
    return () => {
      offMenu();
      offOpen();
    };
  }, [handleCommand]);

  // Finder can send before startup has finished or while recovery is pending.
  useEffect(() => {
    if (!pendingFile || !booted || recovery || saving || libraryOpen || projectLibraryOpen ||
        importState || exportOpen || aiDialogOpen || commandPaletteOpen || picker || aboutOpen || shortcutsOpen) return;
    setPendingFile(null);
    void doOpenPath(pendingFile);
  }, [pendingFile,booted,recovery,saving,libraryOpen,projectLibraryOpen,importState,exportOpen,
      aiDialogOpen,commandPaletteOpen,picker,aboutOpen,shortcutsOpen,doOpenPath]);

  // ---------- keyboard ----------
  useEffect(() => {
    const isEditable = (target: EventTarget | null): boolean => {
      const el = target as HTMLElement | null;
      if (!el) return false;
      const tag = el.tagName;
      return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || el.isContentEditable;
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (document.querySelector(".home, .modal-backdrop, .palette-backdrop, :popover-open")) return;
      if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase()==="f") {
        e.preventDefault(); store.toggleFocus(); return;
      }
      if (e.key === "Escape") {
        if (canvasApi.cancelDrag()) return;
        if (store.getState().ui.commandPaletteOpen) {
          store.openCommandPalette(false);
          return;
        }
        canvasApi.finishPen();
        if (store.getState().ui.tool === "anchor" || store.getState().ui.tool === "mark") {
          store.setTool("select");
        }
        store.clearSelection();
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "f") {
        e.preventDefault();
        store.setUI({focusMode:false});
        store.setLayout({sidebar:true});
        requestAnimationFrame(()=>document.querySelector<HTMLInputElement>(".sidebar .searchbox input")?.focus());
        return;
      }
      if (isEditable(e.target)) return;
      if ((e.key==="Enter" || e.key===" ") && e.target instanceof HTMLButtonElement && e.target.matches(":focus-visible")) return;
      if (e.metaKey || e.ctrlKey) return;
      const state = store.getState();
      switch (e.key) {
        case "v":
        case "V":
          store.setTool("select");
          break;
        case "p":
        case "P":
          store.setTool("pen");
          break;
        case "a":
        case "A":
          store.setTool("anchor");
          break;
        case "m":
        case "M":
          store.setTool("mark");
          break;
        case "c":
        case "C":
          store.setTool("component");
          break;
        case "r":
        case "R":
          store.setTool("rectangle");
          break;
        case "e":
        case "E":
          store.setTool("ellipse");
          break;
        case "g":
        case "G":
          store.setTool("polygon");
          break;
        case "l":
        case "L":
          store.setTool("line");
          break;
        case "Delete":
        case "Backspace":
          if (store.getState().ui.tool === "pen" && canvasApi.deleteLastPenNode()) break;
          store.deleteSelection();
          break;
        case "ArrowLeft":
          store.nudgeSelected(e.shiftKey ? -10 : -1, 0);
          break;
        case "ArrowRight":
          store.nudgeSelected(e.shiftKey ? 10 : 1, 0);
          break;
        case "ArrowUp":
          store.nudgeSelected(0, e.shiftKey ? 10 : 1);
          break;
        case "ArrowDown":
          store.nudgeSelected(0, e.shiftKey ? -10 : -1);
          break;
        case "+":
        case "=":
          canvasApi.zoomIn();
          break;
        case "-":
          canvasApi.zoomOut();
          break;
        case "0":
          canvasApi.fit();
          break;
        case "1":
          canvasApi.actualSize();
          break;
        case "Enter":
          canvasApi.finishPen();
          break;
        case " ":
          e.preventDefault();
          canvasApi.setSpaceDown(true);
          break;
        default:
          return;
      }
      e.preventDefault();
      void state;
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === " ") canvasApi.setSpaceDown(false);
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, []);

  // ---------- editable focus -> native Edit menu roles ----------
  useEffect(() => {
    const report = () => window.typefoundry.setEditableFocus(isEditableElement(document.activeElement));
    const onFocusIn = () => queueMicrotask(report);
    const onFocusOut = () => window.setTimeout(report, 0);
    document.addEventListener("focusin", onFocusIn, true);
    document.addEventListener("focusout", onFocusOut, true);
    report();
    return () => {
      document.removeEventListener("focusin", onFocusIn, true);
      document.removeEventListener("focusout", onFocusOut, true);
      window.typefoundry.setEditableFocus(false);
    };
  }, []);

  // ---------- recovery ----------
  const restoreRecovery = useCallback(() => {
    store.setRecovery(null);
    compileRef.current?.schedule(0);
    store.toast("已恢复自动保存的更改", "success");
  }, []);

  const discardRecovery = useCallback(async () => {
    try {
      const sample = deserializeProject((await gf.sample()).json);
      await gf.autosaveClear();
      setBuiltIn(sample);
      setAutosaveAt(null);
      store.replaceProject(sample, {path:null,isSample:true});
      compileRef.current?.schedule(0);
      setPage("start");
      store.toast("已忽略自动保存", "info");
    } catch {
      store.toast("无法载入示例，已保留恢复记录", "error");
    }
  }, []);

  const openSample = useCallback(async () => {
    const current = store.getState().ui;
    if (current.isSample && !current.dirty) return enter();
    try { loadResult(await gf.sample()); }
    catch { store.toast("示例项目加载失败", "error"); }
  }, [enter,loadResult]);

  // ---------- palette ----------
  const paletteActions: PaletteAction[] = useMemo(() => {
    const items: PaletteAction[] = [
      { id: "save", group: "文件", label: "保存项目", hint: "⌘S", run: () => void doSave(false) },
      { id: "save-as", group: "文件", label: "另存为…", hint: "⇧⌘S", run: () => void doSave(true) },
      { id: "open", group: "文件", label: "打开项目…", hint: "⌘O", run: () => void doOpen() },
      { id: "new-library", group: "文件", label: "新建字库…", hint: "⌘N", run: () => setLibraryOpen(true) },
      { id: "new", group: "文件", label: "新建空白项目", hint: "⌥⌘N", run: doNew },
      { id: "project-library", group: "文件", label: "项目库…", hint: "⌥⌘O", run: () => setProjectLibraryOpen(true) },
      { id: "import", group: "文件", label: "导入 TTF 字体…", run: () => void doImport() },
      { id: "export", group: "文件", label: "导出 TTF 字体…", hint: "⌘E", run: openExport },
      { id: "undo", group: "编辑", label: "撤销", hint: "⌘Z", run: () => store.undo() },
      { id: "redo", group: "编辑", label: "重做", hint: "⇧⌘Z", run: () => store.redo() },
      { id: "copy", group: "编辑", label: "复制选区", hint: "⌘C", run: doCopy },
      { id: "paste", group: "编辑", label: "粘贴", hint: "⌘V", run: doPaste },
      { id: "delete", group: "编辑", label: "删除选中节点/路径/锚点", hint: "Delete", run: () => store.deleteSelection() },
      { id: "select-all", group: "编辑", label: "全选节点与锚点", hint: "⌘A", run: () => store.selectAllNodes() },
      { id: "view-editor", group: "视图", label: "切换到编辑视图", hint: "⌘1", run: () => store.setView("editor") },
      { id: "view-overview", group: "视图", label: "切换到字体概览", hint: "⌘2", run: () => store.setView("overview") },
      { id: "view-kerning", group: "视图", label: "切换到字距视图", hint: "⌘3", run: () => store.setView("kerning") },
      { id: "ai-batch", group: "工具", label: "AI 批量设计…", hint: "⌘I", run: () => store.openAiDialog(true) },
      { id: "preview", group: "视图", label: "显示/隐藏实时预览", hint: "⌘P", run: togglePreview },
      { id: "grid", group: "视图", label: "显示/隐藏网格", run: () => store.toggleGrid() },
      { id: "focus", group:"视图", label:"切换专注模式", hint:"⌘⇧F", run:()=>store.toggleFocus() },
      { id: "theme", group: "视图", label: theme === "dark" ? "切换到浅色主题" : "切换到深色主题", run: () => store.toggleTheme() },
      { id: "fit", group: "视图", label: "适配画布", hint: "0", run: () => canvasApi.fit() },
      { id: "actual", group: "视图", label: "实际大小 100%", hint: "1", run: () => canvasApi.actualSize() },
      { id: "tool-select", group: "工具", label: "选择工具", hint: "V", run: () => store.setTool("select") },
      { id: "tool-pen", group: "工具", label: "钢笔工具", hint: "P", run: () => store.setTool("pen") },
      { id: "tool-anchor", group: "工具", label: "锚点工具（矢量节点）", hint: "A", run: () => store.setTool("anchor") },
      { id: "tool-mark", group: "工具", label: "标记锚点工具", hint: "M", run: () => store.setTool("mark") },
      { id: "tool-component", group: "工具", label: "组件工具", hint: "C", run: () => store.setTool("component") },
      { id: "tool-rect", group: "形状", label: "矩形工具", hint: "R", run: () => store.setTool("rectangle") },
      { id: "tool-ellipse", group: "形状", label: "椭圆工具", hint: "E", run: () => store.setTool("ellipse") },
      { id: "tool-polygon", group: "形状", label: "多边形工具", hint: "G", run: () => store.setTool("polygon") },
      { id: "tool-line", group: "形状", label: "线条工具", hint: "L", run: () => store.setTool("line") },
      { id: "bool-union", group: "路径", label: "合并路径", run: () => void store.applyBoolean("union") },
      { id: "bool-subtract", group: "路径", label: "减去路径", run: () => void store.applyBoolean("subtract") },
      { id: "bool-intersect", group: "路径", label: "交集路径", run: () => void store.applyBoolean("intersect") },
      { id: "bool-exclude", group: "路径", label: "排除路径", run: () => void store.applyBoolean("exclude") },
      { id: "new-glyph", group: "字形", label: "新建字形", run: () => store.addGlyph() },
      { id: "dup-glyph", group: "字形", label: "复制当前字形", run: () => store.duplicateGlyph() },
      { id: "del-glyph", group: "字形", label: "删除当前字形", run: () => store.deleteCurrentGlyph() },
      { id: "next-glyph", group: "字形", label: "下一个字形", run: () => nextGlyph(1) },
      { id: "prev-glyph", group: "字形", label: "上一个字形", run: () => nextGlyph(-1) },
      { id: "master", group: "主控", label: "添加主控（复制当前轮廓）", run: () => store.addMaster(true) },
      { id: "instance", group: "主控", label: "添加实例", run: () => store.addInstance() },
      { id: "compat", group: "主控", label: "检查主控兼容性", run: () => store.setInspectorTab("masters") },
      { id: "shortcuts", group: "帮助", label: "键盘快捷键…", hint: "⌘/", run: () => store.setUI({ shortcutsOpen: true }) },
      { id: "about", group: "帮助", label: `关于 ${APP_NAME}`, run: () => store.setUI({ aboutOpen: true }) },
    ];
    for (const entry of recent.slice(0, 5)) {
      items.push({
        id: `recent-${entry.path}`,
        group: "最近",
        label: entry.name,
        hint: entry.path,
        run: () => void doOpenPath(entry.path),
      });
    }
    return items;
  }, [recent,doCopy, doImport, doNew, doOpen, doOpenPath, doPaste, doSave, nextGlyph, openExport, togglePreview, theme]);

  const pickGlyph = useCallback(
    (name: string) => {
      store.addComponent(name, componentWorld.current.x, componentWorld.current.y);
    },
    [],
  );

  if (!booted) {
    return (
      <div className="boot-screen">
        <BrandMark size={80} />
        <h1>{APP_NAME}</h1>
        <p>{APP_NAME_ZH} · 正在准备字体引擎…</p>
      </div>
    );
  }

  return (
    <div className="app" style={{
      "--sidebar-w":layout.left+"px","--inspector-w":layout.right+"px","--preview-h":layout.bottom+"px"
    } as React.CSSProperties}>
      {page !== "work" && <Home
        current={page==="return" ? project : null} sample={builtIn} recent={recent}
        dirty={dirty} onResume={enter} onOpen={()=>void doOpen()} onOpenPath={doOpenPath}
        onNew={doNew} onSample={openSample} onImport={()=>void doImport()}
        onLibrary={()=>setLibraryOpen(true)} onManage={()=>setProjectLibraryOpen(true)}
        managing={projectLibraryOpen}
      />}
      {page !== "start" && <div className="workbench" inert={page !== "work" || !!recovery} aria-hidden={page !== "work" || !!recovery}>
      <Toolbar onHome={returnHome} onSave={()=>void doSave(false)} onExport={openExport}
        onImport={() => void doImport()}
        onCommand={() => store.openCommandPalette(true)}
        onProjectLibrary={() => setProjectLibraryOpen(true)}
        onAiBatch={() => store.openAiDialog(true)}
      />
      <div className="workspace">
        {layout.sidebar && !focusMode && <><Sidebar onNewLibrary={() => setLibraryOpen(true)} /><Divider edge="left" /></>}
        <main className="center" key={store.session}>
          {view === "editor" ? (
            <EditorWorkspace onPickComponent={openComponentPicker} onOpenGlyph={(name) => store.setCurrentGlyph(name)} />
          ) : view === "overview" ? (
            <Overview />
          ) : (
            <KerningView />
          )}
        </main>
        {layout.inspector && !focusMode && <><Divider edge="right" /><Inspector onPickComponent={openComponentFromInspector} /></>}
      </div>
      {!focusMode && previewOpen && <PreviewBar />}
      <StatusBar autosaveAt={autosaveAt} />
      </div>}
      {recovery && <RecoveryBanner payload={recovery} onRestore={restoreRecovery} onDiscard={() => void discardRecovery()} />}
      <AiBatchDialog
        open={aiDialogOpen}
        onClose={() => store.openAiDialog(false)}
        onApplied={() => {
          compileRef.current?.schedule(0);
          store.setView("editor");
        }}
      />
      <CommandPalette
        open={commandPaletteOpen}
        actions={paletteActions}
        onClose={() => store.openCommandPalette(false)}
      />
      <ExportDialog
        open={exportOpen}
        project={project}
        compile={compile}
        location={location}
        saving={saving}
        onClose={() => store.openExportDialog(false)}
        onExport={(options) => void doExport(options)}
      />
      <LibraryDialog open={libraryOpen} onClose={() => setLibraryOpen(false)} onCreate={createLibrary} />
      <ProjectLibraryDialog
        open={projectLibraryOpen}
        project={project}
        projectPath={projectPath}
        isSample={isSample}
        dirty={dirty}
        onClose={() => setProjectLibraryOpen(false)}
        onOpen={(path) => {
          setProjectLibraryOpen(false);
          void doOpenPath(path);
        }}
      />
      <ImportDialog
        file={importState?.file ?? null}
        parsed={importState?.parsed ?? null}
        project={project}
        error={importState?.error ?? null}
        onClose={() => setImportState(null)}
        onConfirm={commitImport}
      />
      <ShortcutsDialog open={shortcutsOpen} onClose={() => store.setUI({ shortcutsOpen: false })} />
      <AboutDialog open={aboutOpen} onClose={() => store.setUI({ aboutOpen: false })} />
      <GlyphPicker
        open={picker !== null}
        title={picker?.title ?? "选择字形"}
        project={project}
        masterId={masterId}
        onClose={() => setPicker(null)}
        onPick={pickGlyph}
      />
      <Toast toast={toast} onClose={() => store.setUI({ toast: null })} />
      {page === "work" && (!glyphName || !currentGlyph(project, glyphName)) ? (
        <div className="empty-overlay">选择或新建一个字形开始</div>
      ) : null}
    </div>
  );
}
