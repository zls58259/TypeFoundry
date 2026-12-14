import { contextBridge, ipcRenderer } from "electron";
import type {
  AutosavePayload,
  ExportFontRequest,
  TypeFoundryApi,
  MenuCommand,
  ProjectLibraryRequest,
  SaveRequest,
  SeedFontKind,
} from "../shared/ipc";

const api: TypeFoundryApi = {
  version: process.versions.electron,
  chrome: process.versions.chrome,
  platform: process.platform,
  isShot: Boolean(process.env.GF_SHOT_DIR),
  uiReady: () => ipcRenderer.send("ui:ready"),
  sample: () => ipcRenderer.invoke("project:load-sample"),
  openProject: () => ipcRenderer.invoke("project:open"),
  openPath: (path: string) => ipcRenderer.invoke("project:open-path", path),
  saveProject: (request: SaveRequest) => ipcRenderer.invoke("project:save", request),
  autosaveWrite: (payload: AutosavePayload) => ipcRenderer.invoke("autosave:write", payload),
  autosaveRead: () => ipcRenderer.invoke("autosave:read"),
  autosaveClear: () => ipcRenderer.invoke("autosave:clear"),
  recentList: () => ipcRenderer.invoke("recent:list"),
  recentClear: () => ipcRenderer.invoke("recent:clear"),
  projectLibraryList: () => ipcRenderer.invoke("project-library:list"),
  projectLibraryAdd: (request: ProjectLibraryRequest) => ipcRenderer.invoke("project-library:add", request),
  projectLibraryUpdate: (request: ProjectLibraryRequest) => ipcRenderer.invoke("project-library:update", request),
  projectLibraryTouch: (path: string) => ipcRenderer.invoke("project-library:touch", path),
  projectLibraryRemove: (path: string, trashFile: boolean) =>
    ipcRenderer.invoke("project-library:remove", path, trashFile),
  projectLibraryPick: () => ipcRenderer.invoke("project-library:pick"),
  importFont: () => ipcRenderer.invoke("font:import"),
  exportFont: (request: ExportFontRequest) => ipcRenderer.invoke("font:export", request),
  readSeed: (kind: SeedFontKind) => ipcRenderer.invoke("library:seed", kind),
  aiConfigGet: () => ipcRenderer.invoke("ai:config:get"),
  aiConfigSave: (update) => ipcRenderer.invoke("ai:config:save", update),
  aiTest: () => ipcRenderer.invoke("ai:test"),
  aiGenerate: (request) => ipcRenderer.invoke("ai:generate", request),
  aiCancel: (requestId) => ipcRenderer.invoke("ai:cancel", requestId),
  reveal: (path: string) => ipcRenderer.invoke("app:reveal", path),
  openExternal: (url: string) => ipcRenderer.invoke("app:open-external", url),
  setTitle: (title: string, edited: boolean) => ipcRenderer.send("window:set-title", title, edited),
  setEditableFocus: (focused: boolean) => ipcRenderer.send("window:editable-focus", focused),
  onMenuCommand: (cb: (command: MenuCommand) => void) => {
    const listener = (_event: unknown, command: MenuCommand) => cb(command);
    ipcRenderer.on("menu:command", listener);
    return () => ipcRenderer.removeListener("menu:command", listener);
  },
  onOpenFile: (cb: (path: string) => void) => {
    const listener = (_event: unknown, path: string) => cb(path);
    ipcRenderer.on("file:open", listener);
    return () => ipcRenderer.removeListener("file:open", listener);
  },
};

contextBridge.exposeInMainWorld("typefoundry", api);
