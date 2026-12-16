import { app, BrowserWindow, dialog, ipcMain, Menu, shell } from "electron";
import fs from "node:fs";
import path from "node:path";
import { registerAiIpc } from "./ai.ts";
import { APP_DISPLAY_NAME, APP_NAME, APP_VERSION } from "../shared/brand.ts";
import { ensureProjectExtension } from "../shared/projectPath.ts";
import type {
  MenuCommand,
  ProjectLibraryEntry,
  ProjectLibraryPicked,
  ProjectLibraryRequest,
  RecentEntry,
} from "../shared/ipc";

const isDev = !app.isPackaged;
const isShot = Boolean(process.env.GF_SHOT_DIR);

app.setName(APP_NAME);
const profile = process.env.GF_USER_DATA || path.join(app.getPath("appData"), "Type Foundry Preview 0.15");
fs.mkdirSync(profile, { recursive: true });
app.setPath("userData", profile);
app.setPath("sessionData", profile);

let mainWindow: BrowserWindow | null = null;
let pendingOpenPath: string | null = null;
let rendererReady = false;
let editableFocus = false;

function userDataFile(name: string): string {
  return path.join(app.getPath("userData"), name);
}

function readJson<T>(file: string, fallback: T): T {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8")) as T;
  } catch {
    return fallback;
  }
}

function writeJsonAtomic(file: string, data: unknown): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp-${process.pid}`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), "utf8");
  fs.renameSync(tmp, file);
}

function loadRecent(): RecentEntry[] {
  const data = readJson<{ recent?: RecentEntry[] }>(userDataFile("prefs.json"), {});
  return Array.isArray(data.recent) ? data.recent.slice(0, 12) : [];
}

function storeRecent(entries: RecentEntry[]): void {
  const prefs = readJson<Record<string, unknown>>(userDataFile("prefs.json"), {});
  prefs.recent = entries.slice(0, 12);
  writeJsonAtomic(userDataFile("prefs.json"), prefs);
}

function projectLibraryFile(): string {
  return userDataFile("project-library.json");
}

function loadProjectLibrary(): ProjectLibraryEntry[] {
  const data = readJson<{ projects?: ProjectLibraryEntry[] }>(projectLibraryFile(), {});
  if (!Array.isArray(data.projects)) return [];
  return data.projects.filter(
    (entry): entry is ProjectLibraryEntry =>
      Boolean(entry) &&
      typeof entry.path === "string" &&
      typeof entry.name === "string" &&
      typeof entry.familyName === "string" &&
      Number.isFinite(entry.glyphCount) &&
      Number.isFinite(entry.masterCount),
  );
}

function storeProjectLibrary(entries: ProjectLibraryEntry[]): void {
  writeJsonAtomic(projectLibraryFile(), { projects: entries.slice(0, 200) });
}

function refreshProjectLibrary(entries = loadProjectLibrary()): ProjectLibraryEntry[] {
  return entries
    .map((entry) => {
      try {
        const stat = fs.statSync(entry.path);
        return { ...entry, exists: true, modifiedAt: stat.mtimeMs };
      } catch {
        return { ...entry, exists: false };
      }
    })
    .sort((a, b) => (b.lastOpenedAt || b.addedAt) - (a.lastOpenedAt || a.addedAt));
}

function projectLibraryRequest(request: ProjectLibraryRequest): ProjectLibraryEntry {
  return {
    path: path.resolve(request.path),
    name: request.name || projectNameFromPath(request.path),
    familyName: request.familyName || "",
    glyphCount: Math.max(0, Math.round(request.glyphCount)),
    masterCount: Math.max(0, Math.round(request.masterCount)),
    sampleText: request.sampleText || "",
    specimen: request.specimen,
    addedAt: Date.now(),
    lastOpenedAt: 0,
    modifiedAt: Date.now(),
    exists: true,
  };
}

function addRecent(entry: RecentEntry): void {
  const list = loadRecent().filter((r) => r.path !== entry.path);
  list.unshift(entry);
  storeRecent(list);
  refreshMenu();
}

function readProjectFile(file: string): { path: string; json: string; modifiedAt: number } {
  const stat = fs.statSync(file);
  return { path: file, json: fs.readFileSync(file, "utf8"), modifiedAt: stat.mtimeMs };
}

function projectNameFromPath(file: string): string {
  return path.basename(file, path.extname(file));
}

function seedAssetPath(relative: string): string {
  const candidates = [
    path.join(__dirname, "..", "assets", relative),
    path.join(app.getAppPath(), "assets", relative),
    path.join(process.cwd(), "assets", relative),
    path.join(process.cwd(), "dist", "assets", relative),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  return candidates[0];
}

function seedFile(kind: string): string | null {
  switch (kind) {
    case "english-regular":
      return seedAssetPath(path.join("sample", "source", "Roboto-Regular.ttf"));
    case "english-bold":
      return seedAssetPath(path.join("sample", "source", "Roboto-Bold.ttf"));
    case "chinese-regular":
      return seedAssetPath(path.join("seed", "TypeFoundryCNSSeed-Regular.ttf"));
    default:
      return null;
  }
}

function samplePath(): string {
  const candidates = [
    path.join(__dirname, "..", "assets", "sample", "typefoundry-sample.typefoundry"),
    path.join(app.getAppPath(), "assets", "sample", "typefoundry-sample.typefoundry"),
    path.join(process.cwd(), "assets", "sample", "typefoundry-sample.typefoundry"),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  return candidates[0];
}

function createWindow(): void {
  rendererReady = false;
  mainWindow = new BrowserWindow({
    width: isShot ? Number(process.env.GF_SHOT_WIDTH)||1440 : 1440,
    height: isShot ? Number(process.env.GF_SHOT_HEIGHT)||900 : 900,
    enableLargerThanScreen: isShot,
    minWidth: 1100,
    minHeight: 700,
    show: false,
    backgroundColor: "#F6F4EB",
    titleBarStyle: "hiddenInset",
    trafficLightPosition: { x: 16, y: 19 },
    webPreferences: {
      preload: path.join(__dirname, "../preload/preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
      backgroundThrottling: false,
    },
  });

  mainWindow.loadFile(path.join(__dirname, "../renderer/index.html"), {
    query: { view: process.env.GF_VIEW ?? "home" },
  });

  mainWindow.once("ready-to-show", () => {
    if (!isShot) mainWindow?.show();
  });
  mainWindow.on("closed", () => {
    mainWindow = null;
  });
  mainWindow.webContents.on("console-message", (_event, level, message, line, sourceId) => {
    if (isDev || isShot) console.log(`[renderer:${level}] ${message} (${sourceId}:${line})`);
  });
  mainWindow.webContents.on("did-fail-load", (_event, code, desc) => {
    console.error(`[renderer] load failed ${code} ${desc}`);
  });
  mainWindow.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  mainWindow.webContents.on("will-navigate", (event, url) => {
    if (!url.startsWith("file://")) event.preventDefault();
  });
  mainWindow.webContents.on("did-start-loading", () => { rendererReady = false; });
}

function flushPendingFile() {
  if (pendingOpenPath && mainWindow) {
    mainWindow.webContents.send("file:open", pendingOpenPath);
    pendingOpenPath = null;
  }
}

async function captureShot(): Promise<void> {
  if (!mainWindow || !process.env.GF_SHOT_DIR) return;
  const dir = process.env.GF_SHOT_DIR;
  fs.mkdirSync(dir, { recursive: true });
  await new Promise((resolve) => setTimeout(resolve, 1100));
  if (process.env.GF_SHOT_JS) {
    try {
      // A hidden window has no OS focus. Emulate focus only for keyboard UI tests.
      if (process.env.GF_SHOT_FOCUS === "1") {
        const {debugger: driver} = mainWindow.webContents;
        driver.attach();
        await driver.sendCommand("Emulation.setFocusEmulationEnabled", {enabled:true});
        await driver.sendCommand("Input.dispatchKeyEvent",{type:"rawKeyDown",key:"Tab",code:"Tab",windowsVirtualKeyCode:9});
        await driver.sendCommand("Input.dispatchKeyEvent",{type:"keyUp",key:"Tab",code:"Tab",windowsVirtualKeyCode:9});
      }
      const result = await mainWindow.webContents.executeJavaScript(process.env.GF_SHOT_JS);
      console.log(`[shot] eval result: ${JSON.stringify(result)}`);
      await new Promise((resolve) => setTimeout(resolve, 700));
    } catch (error) {
      console.error(`[shot] eval failed: ${(error as Error).message}`);
    }
  }
  const image = await mainWindow.webContents.capturePage();
  const view = process.env.GF_VIEW ?? "home";
  const shotName = process.env.GF_SHOT_NAME ?? view;
  const file = path.join(dir, `shot-${shotName}.png`);
  fs.writeFileSync(file, image.toPNG());
  console.log(`[shot] ${file}`);
  app.quit();
}

function sendCommand(command: MenuCommand): void {
  mainWindow?.webContents.send("menu:command", command);
}

function refreshMenu(): void {
  Menu.setApplicationMenu(buildMenu());
}

function editMenuItems(): Electron.MenuItemConstructorOptions[] {
  if (editableFocus) {
    // Native roles are required on macOS to route Cmd+C/V/A/Z and Delete to
    // the focused text control. Using custom click handlers breaks text editing.
    return [
      { role: "undo", label: "撤销" },
      { role: "redo", label: "重做" },
      { type: "separator" },
      { role: "cut", label: "剪切" },
      { role: "copy", label: "复制" },
      { role: "paste", label: "粘贴" },
      { role: "delete", label: "删除" },
      { type: "separator" },
      { role: "selectAll", label: "全选" },
    ];
  }
  return [
    // Canvas commands: renderer owns the contour clipboard and node selection.
    { label: "撤销", accelerator: "CmdOrCtrl+Z", click: () => sendCommand("undo") },
    { label: "重做", accelerator: "Shift+CmdOrCtrl+Z", click: () => sendCommand("redo") },
    { type: "separator" },
    { label: "剪切", accelerator: "CmdOrCtrl+X", click: () => sendCommand("cut") },
    { label: "复制", accelerator: "CmdOrCtrl+C", click: () => sendCommand("copy") },
    { label: "粘贴", accelerator: "CmdOrCtrl+V", click: () => sendCommand("paste") },
    { label: "删除", accelerator: "Delete", click: () => sendCommand("delete") },
    { type: "separator" },
    { label: "全选", accelerator: "CmdOrCtrl+A", click: () => sendCommand("select-all") },
  ];
}

function buildMenu(): Menu {
  const recent = loadRecent();
  const recentItems: Electron.MenuItemConstructorOptions[] = recent.length
    ? recent.map((entry) => ({
        label: projectNameFromPath(entry.path),
        click: () => sendCommandPath(entry.path),
      }))
    : [{ label: "（暂无）", enabled: false }];

  const template: Electron.MenuItemConstructorOptions[] = [
    {
      label: APP_NAME,
      submenu: [
        { label: `关于 ${APP_NAME}`, click: () => sendCommand("about") },
        { label: "快捷键…", accelerator: "CmdOrCtrl+/", click: () => sendCommand("shortcuts") },
        { type: "separator" },
        { role: "hide", label: `隐藏 ${APP_NAME}` },
        { role: "hideOthers", label: "隐藏其他" },
        { role: "unhide", label: "全部显示" },
        { type: "separator" },
        { role: "quit", label: `退出 ${APP_NAME}` },
      ],
    },
    {
      label: "文件",
      submenu: [
        { label: "新建字库…", accelerator: "CmdOrCtrl+N", click: () => sendCommand("new-library") },
        { label: "新建空白项目", accelerator: "Alt+CmdOrCtrl+N", click: () => sendCommand("new") },
        { label: "打开…", accelerator: "CmdOrCtrl+O", click: () => sendCommand("open") },
        { label: "打开最近", submenu: recentItems },
        { label: "项目库…", accelerator: "Alt+CmdOrCtrl+O", click: () => sendCommand("project-library") },
        { type: "separator" },
        { label: "保存", accelerator: "CmdOrCtrl+S", click: () => sendCommand("save") },
        { label: "另存为…", accelerator: "Shift+CmdOrCtrl+S", click: () => sendCommand("save-as") },
        { type: "separator" },
        { label: "导入 TTF 字体…", click: () => sendCommand("import-font") },
        { label: "导出 TTF 字体…", accelerator: "CmdOrCtrl+E", click: () => sendCommand("export-font") },
        { type: "separator" },
        { role: "close", label: "关闭窗口" },
      ],
    },
    {
      label: "编辑",
      submenu: editMenuItems(),
    },
    {
      label: "视图",
      submenu: [
        { label: "编辑", accelerator: "CmdOrCtrl+1", click: () => sendCommand("view-editor") },
        { label: "概览", accelerator: "CmdOrCtrl+2", click: () => sendCommand("view-overview") },
        { label: "字距", accelerator: "CmdOrCtrl+3", click: () => sendCommand("view-kerning") },
        { type: "separator" },
        { label: "AI 批量设计…", accelerator: "CmdOrCtrl+I", click: () => sendCommand("ai-batch") },
        { label: "实时预览", accelerator: "CmdOrCtrl+P", click: () => sendCommand("toggle-preview") },
        { label: "网格", accelerator: "CmdOrCtrl+'", click: () => sendCommand("toggle-grid") },
        { type: "separator" },
        { label: "放大", accelerator: "CmdOrCtrl+=", click: () => sendCommand("zoom-in") },
        { label: "缩小", accelerator: "CmdOrCtrl+-", click: () => sendCommand("zoom-out") },
        { label: "适配", accelerator: "CmdOrCtrl+0", click: () => sendCommand("zoom-fit") },
        { type: "separator" },
        { label: "命令面板…", accelerator: "CmdOrCtrl+K", click: () => sendCommand("command-palette") },
        { type: "separator" },
        { role: "toggleDevTools", label: "开发者工具", visible: isDev },
        { role: "togglefullscreen", label: "全屏" },
      ],
    },
    {
      label: "字形",
      submenu: [
        { label: "新建字形", accelerator: "Shift+CmdOrCtrl+N", click: () => sendCommand("new-glyph") },
        { label: "复制字形", click: () => sendCommand("duplicate-glyph") },
        { label: "删除字形", click: () => sendCommand("delete-glyph") },
        { type: "separator" },
        { label: "添加主控", click: () => sendCommand("add-master") },
        { label: "添加实例", click: () => sendCommand("add-instance") },
      ],
    },
    {
      label: "窗口",
      submenu: [{ role: "minimize", label: "最小化" }, { role: "zoom", label: "缩放" }],
    },
    {
      label: "帮助",
      submenu: [
        { label: "快捷键…", click: () => sendCommand("shortcuts") },
        { label: `关于 ${APP_NAME}`, click: () => sendCommand("about") },
      ],
    },
  ];
  return Menu.buildFromTemplate(template);
}

function sendCommandPath(file: string): void {
  mainWindow?.webContents.send("file:open", file);
}

function registerIpc(): void {
  ipcMain.handle("project:load-sample", () => {
    const file = samplePath();
    if (!fs.existsSync(file)) throw new Error(`示例项目缺失：${file}`);
    const { json } = readProjectFile(file);
    return { path: null, json, isSample: true };
  });

  ipcMain.handle("project:open", async () => {
    if (!mainWindow) return null;
    if (process.env.GF_OPEN_PATH && fs.existsSync(process.env.GF_OPEN_PATH)) {
      const data = readProjectFile(process.env.GF_OPEN_PATH);
      return { ...data, isSample: false };
    }
    const result = await dialog.showOpenDialog(mainWindow, {
      title: "打开 Type Foundry 项目",
      properties: ["openFile"],
      filters: [
        { name: "Type Foundry 项目", extensions: ["typefoundry"] },
        { name: "旧版项目", extensions: ["fontclub", "glyphforge"] },
        { name: "所有文件", extensions: ["*"] },
      ],
    });
    if (result.canceled || result.filePaths.length === 0) return null;
    const file = result.filePaths[0];
    const data = readProjectFile(file);
    return { ...data, isSample: false };
  });

  ipcMain.handle("project:open-path", (_event, file: string) => {
    const data = readProjectFile(file);
    return { ...data, isSample: false };
  });

  ipcMain.handle(
    "project:save",
    async (_event, request: { path: string | null; json: string; suggestedName?: string }) => {
      let target = request.path;
      if (!target && process.env.GF_SAVE_PATH) target = process.env.GF_SAVE_PATH;
      if (!target) {
        if (!mainWindow) throw new Error("窗口不可用");
        const result = await dialog.showSaveDialog(mainWindow, {
          title: "保存 Type Foundry 项目",
          defaultPath: path.join(
            app.getPath("documents"),
            `${request.suggestedName || "未命名字体"}.typefoundry`,
          ),
          filters: [{ name: "Type Foundry 项目", extensions: ["typefoundry"] }],
        });
        if (result.canceled || !result.filePath) return null;
        target = ensureProjectExtension(result.filePath);
      }
      const tmp = `${target}.tmp-${process.pid}`;
      fs.writeFileSync(tmp, request.json, "utf8");
      if (fs.existsSync(target)) {
        try {
          fs.copyFileSync(target, `${target}.bak`);
        } catch {
          // backup is best-effort
        }
      }
      fs.renameSync(tmp, target);
      const modifiedAt = fs.statSync(target).mtimeMs;
      return { path: target, modifiedAt };
    },
  );

  ipcMain.handle("autosave:write", (_event, payload: { json: string; sourcePath: string | null; savedAt: number; projectName: string }) => {
    writeJsonAtomic(userDataFile("autosave.json"), payload);
    return true;
  });
  ipcMain.handle("autosave:read", () => {
    const data = readJson<Record<string, unknown> | null>(userDataFile("autosave.json"), null);
    if (!data || typeof data.json !== "string") return null;
    return data;
  });
  ipcMain.handle("autosave:clear", () => {
    try {
      fs.rmSync(userDataFile("autosave.json"));
    } catch {
      // ignore
    }
  });

  ipcMain.handle("recent:list", () => loadRecent());
  ipcMain.handle("recent:clear", () => {
    storeRecent([]);
    refreshMenu();
  });

  ipcMain.handle("project-library:list", () => refreshProjectLibrary());
  ipcMain.handle("project-library:add", (_event, request: ProjectLibraryRequest) => {
    if (!request || typeof request.path !== "string") throw new Error("无效的项目路径");
    const file = path.resolve(request.path);
    if (!fs.existsSync(file)) throw new Error(`项目文件不存在：${file}`);
    const list = loadProjectLibrary();
    const previous = list.find((entry) => entry.path === file);
    const entry = {
      ...projectLibraryRequest({ ...request, path: file }),
      addedAt: previous?.addedAt ?? Date.now(),
      lastOpenedAt: previous?.lastOpenedAt ?? 0,
    };
    const next = [entry, ...list.filter((item) => item.path !== file)];
    storeProjectLibrary(next);
    return refreshProjectLibrary(next);
  });
  ipcMain.handle("project-library:update", (_event, request: ProjectLibraryRequest) => {
    if (!request || typeof request.path !== "string") return refreshProjectLibrary();
    const file = path.resolve(request.path);
    const list = loadProjectLibrary();
    const index = list.findIndex((entry) => entry.path === file);
    // Renderer calls this only for a successfully parsed or committed snapshot.
    const summary = projectLibraryRequest(request);
    if (fs.existsSync(file)) {
      const {name, familyName, glyphCount, masterCount, specimen} = summary;
      addRecent({path:file, name, familyName, glyphCount, masterCount, specimen,
        modifiedAt:fs.statSync(file).mtimeMs});
    }
    if (index < 0) return refreshProjectLibrary(list);
    const updated = {
      ...list[index],
      name: request.name || list[index].name,
      familyName: request.familyName || list[index].familyName,
      glyphCount: Math.max(0, Math.round(request.glyphCount)),
      masterCount: Math.max(0, Math.round(request.masterCount)),
      sampleText: request.sampleText || list[index].sampleText,
      specimen: request.specimen,
      modifiedAt: Date.now(),
    };
    list[index] = updated;
    storeProjectLibrary(list);
    return refreshProjectLibrary(list);
  });
  ipcMain.handle("project-library:touch", (_event, file: string) => {
    if (typeof file !== "string") return refreshProjectLibrary();
    const resolved = path.resolve(file);
    const list = loadProjectLibrary();
    const index = list.findIndex((entry) => entry.path === resolved);
    if (index >= 0) {
      list[index] = { ...list[index], lastOpenedAt: Date.now() };
      storeProjectLibrary(list);
    }
    return refreshProjectLibrary(list);
  });
  ipcMain.handle("project-library:remove", async (_event, file: string, trashFile: boolean) => {
    if (typeof file !== "string") return refreshProjectLibrary();
    const resolved = path.resolve(file);
    if (trashFile && fs.existsSync(resolved)) {
      await shell.trashItem(resolved);
    }
    const next = loadProjectLibrary().filter((entry) => entry.path !== resolved);
    storeProjectLibrary(next);
    return refreshProjectLibrary(next);
  });
  ipcMain.handle("project-library:pick", async (): Promise<ProjectLibraryPicked[]> => {
    let files: string[] = [];
    if (process.env.GF_PROJECT_LIBRARY_PICK_PATH) {
      files = process.env.GF_PROJECT_LIBRARY_PICK_PATH.split(path.delimiter).filter(Boolean);
    } else if (mainWindow) {
      const result = await dialog.showOpenDialog(mainWindow, {
        title: "添加项目到项目库",
        properties: ["openFile", "multiSelections"],
        filters: [
          { name: "Type Foundry 项目", extensions: ["typefoundry"] },
          { name: "旧版项目", extensions: ["fontclub", "glyphforge"] },
        ],
      });
      if (result.canceled) return [];
      files = result.filePaths;
    }
    const picked: ProjectLibraryPicked[] = [];
    for (const file of files) {
      try {
        if (!fs.existsSync(file)) continue;
        const stat = fs.statSync(file);
        picked.push({ path: path.resolve(file), json: fs.readFileSync(file, "utf8"), modifiedAt: stat.mtimeMs });
      } catch {
        // Skip unreadable files; the dialog remains usable.
      }
    }
    return picked;
  });

  ipcMain.handle("font:import", async () => {
    if (!mainWindow) return null;
    if (process.env.GF_IMPORT_PATH && fs.existsSync(process.env.GF_IMPORT_PATH)) {
      const file = process.env.GF_IMPORT_PATH;
      return {
        path: file,
        name: path.basename(file, path.extname(file)),
        bytes: new Uint8Array(fs.readFileSync(file)),
      };
    }
    const result = await dialog.showOpenDialog(mainWindow, {
      title: "导入 TrueType 字体",
      properties: ["openFile"],
      filters: [{ name: "TrueType 字体", extensions: ["ttf"] }],
    });
    if (result.canceled || !result.filePaths.length) return null;
    const file = process.env.GF_IMPORT_PATH || result.filePaths[0];
    return {
      path: file,
      name: path.basename(file, path.extname(file)),
      bytes: new Uint8Array(fs.readFileSync(file)),
    };
  });

  ipcMain.handle(
    "font:export",
    async (_event, request: { path: string | null; bytes: Uint8Array; suggestedName: string }) => {
      let target = request.path;
      if (!target && process.env.GF_EXPORT_PATH) target = process.env.GF_EXPORT_PATH;
      if (!target) {
        if (!mainWindow) throw new Error("窗口不可用");
        const result = await dialog.showSaveDialog(mainWindow, {
          title: "导出 TTF 字体",
          defaultPath: path.join(app.getPath("desktop"), `${request.suggestedName || APP_DISPLAY_NAME}.ttf`),
          filters: [{ name: "TrueType 字体", extensions: ["ttf"] }],
        });
        if (result.canceled || !result.filePath) return null;
        target = result.filePath.endsWith(".ttf") ? result.filePath : `${result.filePath}.ttf`;
      }
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, Buffer.from(request.bytes));
      return { path: target };
    },
  );

  ipcMain.handle("library:seed", (_event, kind: string) => {
    const file = seedFile(kind);
    if (!file || !fs.existsSync(file)) throw new Error(`字库种子字体缺失：${kind}`);
    return new Uint8Array(fs.readFileSync(file));
  });

  ipcMain.handle("app:reveal", (_event, file: string) => {
    shell.showItemInFolder(file);
  });
  ipcMain.handle("app:open-external", (_event, url: string) => {
    if (/^https?:\/\//.test(url)) void shell.openExternal(url);
  });
  ipcMain.on("window:editable-focus", (_event, focused: boolean) => {
    const next = Boolean(focused);
    if (editableFocus === next) return;
    editableFocus = next;
    refreshMenu();
  });
  ipcMain.on("window:set-title", (_event, title: string, edited: boolean) => {
    if (!mainWindow) return;
    mainWindow.setTitle(title);
    if (process.platform === "darwin") {
      mainWindow.setDocumentEdited(edited);
    }
  });
  ipcMain.on("ui:ready", () => {
    rendererReady = true;
    flushPendingFile();
    if (isShot) void captureShot();
  });
}

app.whenReady().then(() => {
  app.setAboutPanelOptions({
    applicationName: APP_DISPLAY_NAME,
    applicationVersion: APP_VERSION,
    copyright: "Copyright © 2026 Type Foundry contributors",
  });
  registerAiIpc();
  registerIpc();
  refreshMenu();
  if (!mainWindow) createWindow();
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});

app.on("open-file", (event, file) => {
  event.preventDefault();
  if (mainWindow && rendererReady) mainWindow.webContents.send("file:open", file);
  else {
    pendingOpenPath = file;
    if (!mainWindow && app.isReady()) createWindow();
  }
});
