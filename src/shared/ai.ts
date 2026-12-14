export type AiStylePlan = {
  name: string;
  description: string;
  /** 0..1; 0.5 is the reference weight. */
  weight: number;
  /** Horizontal scale, 0.85..1.15. */
  width: number;
  /** Degrees, -12..12. */
  slant: number;
  /** 0.92..1.08. */
  verticalScale: number;
  /** Fraction of em, -0.02..0.02. */
  baselineShift: number;
  /** Fraction of em, -0.04..0.04. */
  tracking: number;
};

export type AiConfigView = {
  baseUrl: string;
  model: string;
  hasKey: boolean;
  /** Whether the key is persisted in the OS keychain (vs. this session only). */
  persistedKey: boolean;
  /** Whether the key can be persisted with safeStorage on this machine. */
  secureStorage: boolean;
};

export type AiConfigUpdate = {
  baseUrl: string;
  model: string;
  apiKey?: string;
  clearKey?: boolean;
  /** Persist the key in the OS keychain. Off by default; may prompt on macOS. */
  rememberKey?: boolean;
};

export type AiStyleMetrics = {
  count: number;
  /** User stroke estimate divided by the standard reference estimate. */
  strokeRatio: number;
  /** User bounding-box width divided by the reference width. */
  widthRatio: number;
  /** User bounding-box height divided by the reference height. */
  heightRatio: number;
  /** User advance divided by the reference advance. */
  advanceRatio: number;
  /** User baseline bottom minus reference baseline bottom, in em. */
  baselineDelta: number;
  categories: string[];
  sources: ("noto" | "roboto")[];
};

export type AiStyleRequest = {
  requestId: string;
  /** Prompt generation by default; examples learns from selected designed glyphs. */
  mode?: "prompt" | "examples";
  prompt: string;
  /** Codepoints only. Glyph outlines are never sent to the provider. */
  codepoints: number[];
  categories: string[];
  count: number;
  familyName: string;
  upm: number;
  source: "auto" | "noto" | "roboto";
  /** Local measurements from designed examples; never contains outlines. */
  metrics?: AiStyleMetrics;
  /** Optional rendered example PNG data URLs, only when the user explicitly enables images. */
  images?: string[];
  exampleLabels?: string[];
};

export type AiGenerateResult =
  | { ok: true; plan: AiStylePlan; model: string; usedImages?: boolean }
  | { ok: false; error: string; code: "config" | "network" | "provider" | "parse" | "cancelled" };

export type AiTestResult = { ok: true; model: string } | { ok: false; error: string };

export const AI_DEFAULT_CONFIG = {
  baseUrl: "https://api.deepseek.com",
  model: "deepseek-chat",
} as const;
