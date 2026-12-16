export type OpenResult = {
  path: string | null;
  json: string;
  isSample?: boolean;
  modifiedAt?: number;
};

export type SaveRequest = {
  path: string | null;
  json: string;
  suggestedName?: string;
};

export type SaveResult = { path: string; modifiedAt: number };

export type RecentEntry = {
  path: string; name: string; modifiedAt: number;
  specimen?: string; familyName?: string; glyphCount?: number; masterCount?: number;
};

export type ProjectLibraryEntry = {
  specimen?: string;
  path: string;
  name: string;
  familyName: string;
  glyphCount: number;
  masterCount: number;
  sampleText: string;
  addedAt: number;
  lastOpenedAt: number;
  modifiedAt: number;
  exists: boolean;
};

export type ProjectLibraryRequest = {
  specimen?: string;
  path: string;
  name: string;
  familyName: string;
  glyphCount: number;
  masterCount: number;
  sampleText: string;
};

export type ProjectLibraryPicked = {
  path: string;
  json: string;
  modifiedAt: number;
};

export type AutosavePayload = {
  json: string;
  sourcePath: string | null;
  savedAt: number;
  projectName: string;
};

export type ImportFontResult = {
  path: string;
  name: string;
  bytes: Uint8Array;
};

export type ExportFontRequest = {
  path: string | null;
  bytes: Uint8Array;
  suggestedName: string;
};

export type ExportFontResult = { path: string };

export type SeedFontKind = "english-regular" | "english-bold" | "chinese-regular";

export type {
  AiConfigView,
  AiConfigUpdate,
  AiGenerateResult,
  AiStyleRequest,
  AiStylePlan,
  AiTestResult,
} from "./ai.ts";

export type MenuCommand =
  | "new"
  | "new-library"
  | "project-library"
  | "open"
  | "save"
  | "save-as"
  | "import-font"
  | "export-font"
  | "undo"
  | "redo"
  | "cut"
  | "copy"
  | "paste"
  | "select-all"
  | "delete"
  | "view-editor"
  | "view-overview"
  | "view-kerning"
  | "ai-batch"
  | "toggle-preview"
  | "toggle-grid"
  | "zoom-in"
  | "zoom-out"
  | "zoom-fit"
  | "new-glyph"
  | "duplicate-glyph"
  | "delete-glyph"
  | "add-master"
  | "add-instance"
  | "command-palette"
  | "shortcuts"
  | "about"
  | "next-glyph"
  | "prev-glyph";

export type TypeFoundryApi = {
  version: string;
  chrome: string;
  platform: string;
  isShot: boolean;
  uiReady: () => void;
  sample: () => Promise<OpenResult>;
  openProject: () => Promise<OpenResult | null>;
  openPath: (path: string) => Promise<OpenResult>;
  saveProject: (request: SaveRequest) => Promise<SaveResult | null>;
  autosaveWrite: (payload: AutosavePayload) => Promise<boolean>;
  autosaveRead: () => Promise<AutosavePayload | null>;
  autosaveClear: () => Promise<void>;
  recentList: () => Promise<RecentEntry[]>;
  recentClear: () => Promise<void>;
  projectLibraryList: () => Promise<ProjectLibraryEntry[]>;
  projectLibraryAdd: (request: ProjectLibraryRequest) => Promise<ProjectLibraryEntry[]>;
  projectLibraryUpdate: (request: ProjectLibraryRequest) => Promise<ProjectLibraryEntry[]>;
  projectLibraryTouch: (path: string) => Promise<ProjectLibraryEntry[]>;
  projectLibraryRemove: (path: string, trashFile: boolean) => Promise<ProjectLibraryEntry[]>;
  projectLibraryPick: () => Promise<ProjectLibraryPicked[]>;
  importFont: () => Promise<ImportFontResult | null>;
  exportFont: (request: ExportFontRequest) => Promise<ExportFontResult | null>;
  readSeed: (kind: SeedFontKind) => Promise<Uint8Array>;
  aiConfigGet: () => Promise<import("./ai.ts").AiConfigView>;
  aiConfigSave: (update: import("./ai.ts").AiConfigUpdate) => Promise<import("./ai.ts").AiConfigView>;
  aiTest: () => Promise<import("./ai.ts").AiTestResult>;
  aiGenerate: (request: import("./ai.ts").AiStyleRequest) => Promise<import("./ai.ts").AiGenerateResult>;
  aiCancel: (requestId: string) => Promise<boolean>;
  reveal: (path: string) => Promise<void>;
  openExternal: (url: string) => Promise<void>;
  setTitle: (title: string, edited: boolean) => void;
  setEditableFocus: (focused: boolean) => void;
  onMenuCommand: (cb: (command: MenuCommand) => void) => () => void;
  onOpenFile: (cb: (path: string) => void) => () => void;
};
