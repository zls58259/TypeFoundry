import { app, ipcMain, safeStorage } from "electron";
import fs from "node:fs";
import path from "node:path";
import type {
  AiConfigUpdate,
  AiConfigView,
  AiGenerateResult,
  AiStyleRequest,
} from "../shared/ai.ts";
import { AI_DEFAULT_CONFIG } from "../shared/ai.ts";
import { parseAiStylePlan } from "../core/aiStyle.ts";
import { metricsToStylePlan } from "../core/styleAnalyzer.ts";

type ChatContentPart =
  | { type: "text"; text: string }
  | { type: "image_url"; image_url: { url: string } };

type ChatMessage = { role: string; content: string | ChatContentPart[] };

type StoredAiConfig = {
  baseUrl: string;
  model: string;
  encryptedKey?: string;
};

const configFile = (): string => path.join(app.getPath("userData"), "ai-config.json");
let memoryKey = "";
const activeRequests = new Map<string, AbortController>();

function readConfig(): StoredAiConfig {
  try {
    const raw = JSON.parse(fs.readFileSync(configFile(), "utf8")) as Partial<StoredAiConfig>;
    return {
      baseUrl: typeof raw.baseUrl === "string" && raw.baseUrl.trim() ? raw.baseUrl.trim() : AI_DEFAULT_CONFIG.baseUrl,
      model: typeof raw.model === "string" && raw.model.trim() ? raw.model.trim() : AI_DEFAULT_CONFIG.model,
      encryptedKey: typeof raw.encryptedKey === "string" ? raw.encryptedKey : undefined,
    };
  } catch {
    return { baseUrl: AI_DEFAULT_CONFIG.baseUrl, model: AI_DEFAULT_CONFIG.model };
  }
}

function writeConfig(config: StoredAiConfig): void {
  fs.mkdirSync(path.dirname(configFile()), { recursive: true });
  const tmp = `${configFile()}.tmp-${process.pid}`;
  fs.writeFileSync(tmp, JSON.stringify(config, null, 2), "utf8");
  fs.renameSync(tmp, configFile());
}

function encryptionAvailable(): boolean {
  try {
    return safeStorage.isEncryptionAvailable();
  } catch {
    return false;
  }
}

function keyFor(config: StoredAiConfig): string {
  if (!config.encryptedKey) return memoryKey;
  try {
    // Some platforms expose encryption before the app is ready; guard in the caller.
    return safeStorage.decryptString(Buffer.from(config.encryptedKey, "base64"));
  } catch {
    return memoryKey;
  }
}

function configView(): AiConfigView {
  const config = readConfig();
  return {
    baseUrl: config.baseUrl,
    model: config.model,
    hasKey: Boolean(config.encryptedKey || memoryKey),
    persistedKey: Boolean(config.encryptedKey),
    // Do not call safeStorage just to render the settings: on ad-hoc builds it can
    // trigger a Keychain password prompt even when no key is saved. Only touch
    // safeStorage after the user explicitly opts into remembering a key.
    secureStorage: process.platform === "darwin",
  };
}

function validateBaseUrl(value: string): string {
  const raw = value.trim().replace(/\/+$/, "");
  if (!raw) throw new Error("请填写 API base URL");
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error("API base URL 格式无效");
  }
  if (url.username || url.password) throw new Error("base URL 不能包含账号密码");
  if (url.protocol === "http:") {
    const local = url.hostname === "localhost" || url.hostname === "127.0.0.1" || url.hostname === "::1";
    if (!local) throw new Error("HTTP 只允许 localhost / 127.0.0.1 / ::1；其他地址请使用 HTTPS");
  } else if (url.protocol !== "https:") {
    throw new Error("API base URL 必须使用 HTTPS");
  }
  const clean = url.toString().replace(/\/+$/, "");
  return clean;
}

function endpointFor(baseUrl: string): string {
  const base = baseUrl.replace(/\/+$/, "");
  return /\/chat\/completions$/i.test(base) ? base : `${base}/chat/completions`;
}

function isLocalBase(baseUrl: string): boolean {
  try {
    const url = new URL(baseUrl);
    return url.hostname === "localhost" || url.hostname === "127.0.0.1" || url.hostname === "::1";
  } catch {
    return false;
  }
}

function errorCode(status: number): "config" | "provider" | "network" {
  if (status === 401 || status === 403 || status === 404) return "config";
  return "provider";
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function requestCompletion(
  baseUrl: string,
  model: string,
  apiKey: string,
  messages: ChatMessage[],
  requestId: string,
  options: { responseFormat?: boolean; signal?: AbortSignal } = {},
): Promise<{ ok: true; content: string; model: string } | { ok: false; error: string; code: AiGenerateErrorCode }> {
  const controller = new AbortController();
  const onAbort = () => controller.abort();
  options.signal?.addEventListener("abort", onAbort, { once: true });
  const timeout = setTimeout(() => controller.abort(), 60_000);
  try {
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
    const body: Record<string, unknown> = {
      model,
      temperature: 0.2,
      messages,
    };
    if (options.responseFormat !== false) body.response_format = { type: "json_object" };
    const response = await fetch(endpointFor(baseUrl), {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      signal: controller.signal,
      redirect: "error",
    });
    if (!response.ok) {
      const text = await response.text().catch(() => "");
      const suffix = text ? `: ${text.slice(0, 240)}` : "";
      return {
        ok: false,
        code: errorCode(response.status),
        error: `AI 服务返回 HTTP ${response.status}${suffix}`,
      };
    }
    const data = (await response.json()) as {
      choices?: { message?: { content?: unknown } }[];
      model?: string;
    };
    let content = data.choices?.[0]?.message?.content;
    if (Array.isArray(content)) {
      content = content
        .map((part) => (typeof part === "string" ? part : typeof part === "object" && part && "text" in part ? String((part as { text: unknown }).text) : ""))
        .join("");
    }
    if (typeof content !== "string" || !content.trim()) {
      return { ok: false, code: "parse", error: "AI 服务返回了空内容" };
    }
    return { ok: true, content, model: typeof data.model === "string" ? data.model : model };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (controller.signal.aborted && !options.signal?.aborted) {
      return { ok: false, code: "network", error: "AI 请求超时（60 秒）" };
    }
    if (controller.signal.aborted) return { ok: false, code: "cancelled", error: "AI 请求已取消" };
    return { ok: false, code: "network", error: `AI 网络请求失败：${message.slice(0, 240)}` };
  } finally {
    clearTimeout(timeout);
    options.signal?.removeEventListener("abort", onAbort);
  }
}

type AiGenerateErrorCode = "config" | "network" | "provider" | "parse" | "cancelled";

function mockPlan(request: AiStyleRequest): string {
  if (request.mode === "examples" && request.metrics) {
    const plan = metricsToStylePlan(request.metrics);
    return JSON.stringify({ ...plan, name: "Mock learned style" });
  }
  const prompt = request.prompt.toLowerCase();
  const bold = /粗|bold|重|力量|black|heavy/.test(prompt);
  const round = /圆|soft|温|friendly/.test(prompt);
  const condensed = /窄|condensed|紧凑|narrow/.test(prompt);
  return JSON.stringify({
    name: request.prompt.slice(0, 20) || "AI Batch Style",
    description: round ? "圆润、柔和、适合屏幕阅读" : "AI 生成的中性现代风格",
    weight: bold ? 0.72 : 0.5,
    width: condensed ? 0.92 : 1.02,
    slant: /斜|italic/.test(prompt) ? 6 : 0,
    verticalScale: 1,
    baselineShift: 0,
    tracking: 0,
  });
}

async function generate(request: AiStyleRequest): Promise<AiGenerateResult> {
  const requestId = request.requestId || `ai_${Date.now()}`;
  if (process.env.GF_AI_MOCK === "1") {
    return {
      ok: true,
      plan: JSON.parse(mockPlan(request)),
      model: "mock",
      usedImages: Boolean(request.images?.length),
    };
  }
  const config = readConfig();
  const key = keyFor(config);
  if (!key && !isLocalBase(config.baseUrl)) {
    return { ok: false, code: "config", error: "尚未配置 AI API Key" };
  }
  const controller = new AbortController();
  activeRequests.set(requestId, controller);
  const examplesMode = request.mode === "examples";
  const system = [
    "You are a type-design style planner for a font editor.",
    "Return ONLY a JSON object with this exact shape:",
    '{"name":string,"description":string,"weight":number,"width":number,"slant":number,"verticalScale":number,"baselineShift":number,"tracking":number}',
    "Ranges: weight 0..1 (0.5 is the reference weight), width 0.85..1.15, slant -12..12 degrees, verticalScale 0.92..1.08, baselineShift -0.02..0.02 em, tracking -0.04..0.04 em.",
    "Do not return SVG, code, markdown fences, or explanations. The app will generate vector contours locally from a standard reference font.",
    examplesMode
      ? "Infer the shared design rules from the user's designed example glyphs and measurements, then describe a coherent style that can be applied to the remaining glyphs. Images are optional rendered examples; no font files are provided."
      : "Describe a coherent typeface style for the requested character set. Prefer modest, usable values.",
  ].join("\n");
  const chars = request.codepoints
    .slice(0, 80)
    .map((cp) => {
      try {
        return String.fromCodePoint(cp);
      } catch {
        return "";
      }
    })
    .join("");
  const images = (request.images ?? [])
    .filter((url) => typeof url === "string" && /^data:image\/(png|jpeg|webp);base64,[a-z0-9+/=]+$/i.test(url) && url.length <= 3_000_000)
    .slice(0, 6);
  const text = [
    `Family: ${request.familyName || "Untitled"}`,
    `UPM: ${request.upm}`,
    `Target glyphs: ${request.count}`,
    `Character sample: ${chars || "(none)"}`,
    `Categories: ${request.categories.join(", ") || "mixed"}`,
    `Reference source: ${request.source}`,
    `Design request: ${request.prompt || (examplesMode ? "Infer the style from the designed examples." : "A clean modern typeface suitable for screen use.")}`,
    ...(examplesMode
      ? [
          `Designed example glyphs: ${(request.exampleLabels ?? []).join(", ") || "(unnamed)"}`,
          `Measured style metrics (JSON; generated locally, not outlines): ${JSON.stringify(request.metrics ?? null)}`,
          images.length
            ? "The attached image is a rendered montage of the user's designed examples (white on black). Use it only to infer style; do not OCR it."
            : "No sample images were provided; use the measurements and example labels.",
        ]
      : []),
  ].join("\n");
  const textMessages: ChatMessage[] = [
    { role: "system", content: system },
    { role: "user", content: text },
  ];
  const imageMessages: ChatMessage[] = images.length
    ? [
        { role: "system", content: system },
        {
          role: "user",
          content: [
            { type: "text", text },
            ...images.map((url) => ({ type: "image_url" as const, image_url: { url } })),
          ],
        },
      ]
    : textMessages;
  try {
    let useImages = images.length > 0;
    let messages = imageMessages;
    let result = await requestCompletion(config.baseUrl, config.model, key, messages, requestId, {
      signal: controller.signal,
    });
    if (!result.ok && useImages && (result.error.includes("HTTP 400") || result.error.includes("HTTP 422"))) {
      // Text-only OpenAI-compatible providers may reject image content.
      useImages = false;
      messages = textMessages;
      result = await requestCompletion(config.baseUrl, config.model, key, messages, requestId, {
        signal: controller.signal,
      });
    }
    if (!result.ok && (result.error.includes("HTTP 400") || result.error.includes("HTTP 422"))) {
      // Some OpenAI-compatible servers do not support response_format.
      result = await requestCompletion(config.baseUrl, config.model, key, messages, requestId, {
        signal: controller.signal,
        responseFormat: false,
      });
    }
    if (!result.ok) {
      return { ok: false, code: result.code, error: result.error };
    }
    let plan;
    try {
      plan = parseAiStylePlan(result.content);
    } catch (error) {
      return { ok: false, code: "parse", error: (error as Error).message };
    }
    return { ok: true, plan, model: result.model, usedImages: useImages };
  } finally {
    activeRequests.delete(requestId);
  }
}

export function registerAiIpc(): void {
  ipcMain.handle("ai:config:get", () => configView());
  ipcMain.handle("ai:config:save", (_event, update: AiConfigUpdate) => {
    const current = readConfig();
    const baseUrl = validateBaseUrl(update.baseUrl);
    const model = update.model.trim();
    if (!model) throw new Error("请填写模型名");
    let encryptedKey = current.encryptedKey;
    if (update.clearKey) {
      encryptedKey = undefined;
      memoryKey = "";
    } else if (typeof update.apiKey === "string" && update.apiKey.trim()) {
      memoryKey = update.apiKey.trim();
      if (update.rememberKey === true && encryptionAvailable()) {
        encryptedKey = safeStorage.encryptString(memoryKey).toString("base64");
      } else {
        encryptedKey = undefined;
      }
    } else if (update.rememberKey === false) {
      encryptedKey = undefined;
    }
    writeConfig({ baseUrl, model, encryptedKey });
    return configView();
  });
  ipcMain.handle("ai:test", async () => {
    if (process.env.GF_AI_MOCK === "1") return { ok: true, model: "mock" };
    const config = readConfig();
    const key = keyFor(config);
    if (!key && !isLocalBase(config.baseUrl)) return { ok: false, error: "尚未配置 API Key" };
    const result = await requestCompletion(
      config.baseUrl,
      config.model,
      key,
      [
        { role: "system", content: "Reply with exactly: OK" },
        { role: "user", content: "ping" },
      ],
      `test_${Date.now()}`,
      { responseFormat: false },
    );
    return result.ok ? { ok: true, model: result.model } : { ok: false, error: result.error };
  });
  ipcMain.handle("ai:generate", async (_event, request: AiStyleRequest) => {
    return generate(request);
  });
  ipcMain.handle("ai:cancel", (_event, requestId: string) => {
    activeRequests.get(requestId)?.abort();
    activeRequests.delete(requestId);
    return true;
  });
}
