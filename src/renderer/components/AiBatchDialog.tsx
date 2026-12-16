import { resolvedContours } from "../canvas/render.ts";
import React, { useEffect, useMemo, useRef, useState } from "react";
import type { AiConfigView, AiStylePlan } from "../../shared/ai.ts";
import type { Glyph } from "../../shared/types.ts";
import { parseCharacterSetInput } from "../../core/charsets.ts";
import { DEFAULT_AI_STYLE, selectAiTargets } from "../../core/aiStyle.ts";
import type { StyleAnalysis } from "../../core/styleAnalyzer.ts";
import { isDrawn, isGlyphEdited } from "../../core/library.ts";
import { displayGlyphName, unicodeLabel } from "../../core/model.ts";
import { useStore } from "../hooks.ts";
import { store } from "../store.ts";
import { buildAiBatchPreview, type AiBatchPreviewItem } from "../aiBatch.ts";
import { analyzeDesignedGlyphs } from "../aiLearn.ts";
import { renderStyleMontage } from "../styleMontage.ts";
import { Modal, Toggle } from "./Controls.tsx";
import { ContourThumb } from "./ContourThumb.tsx";

type Scope = "undrawn" | "unedited" | "filter" | "custom";
type AiMode = "prompt" | "examples";

const DEFAULT_STYLE_PROMPT = "现代中文黑体，横细竖粗，字面略小，适合屏幕阅读";

const PROVIDERS = {
  deepseek: { baseUrl: "https://api.deepseek.com", model: "deepseek-chat", label: "DeepSeek" },
  openai: { baseUrl: "https://api.openai.com/v1", model: "gpt-4o-mini", label: "OpenAI" },
  ollama: { baseUrl: "http://127.0.0.1:11434/v1", model: "llama3.1", label: "Ollama / 本地" },
} as const;

const KEY_URLS: Record<keyof typeof PROVIDERS, string> = {
  deepseek: "https://platform.deepseek.com/api_keys",
  openai: "https://platform.openai.com/api-keys",
  ollama: "https://ollama.com/download",
};

function searchMatch(glyph: Glyph, query: string): boolean {
  if (!query.trim()) return true;
  const q = query.trim().toLowerCase();
  if (glyph.name.toLowerCase().includes(q)) return true;
  for (const cp of glyph.unicodes) {
    const label = unicodeLabel(cp).toLowerCase();
    if (label.includes(q)) return true;
    try {
      if (String.fromCodePoint(cp).toLowerCase() === q) return true;
    } catch {
      // ignore
    }
  }
  return false;
}

function codepointChar(cp: number): string {
  try {
    return String.fromCodePoint(cp);
  } catch {
    return "";
  }
}

function keyUrlFor(baseUrl: string): string {
  if (/api\.openai\.com/i.test(baseUrl)) return KEY_URLS.openai;
  if (isLocalUrl(baseUrl)) return KEY_URLS.ollama;
  return KEY_URLS.deepseek;
}

function keyLabelFor(baseUrl: string): string {
  if (/api\.openai\.com/i.test(baseUrl)) return "OpenAI API Keys";
  if (isLocalUrl(baseUrl)) return "Ollama 下载";
  return "DeepSeek API Keys";
}

function isLocalUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.hostname === "localhost" || url.hostname === "127.0.0.1" || url.hostname === "::1";
  } catch {
    return false;
  }
}

const PLAN_FIELDS: { key: keyof Pick<AiStylePlan, "weight" | "width" | "slant" | "verticalScale" | "baselineShift" | "tracking">; label: string; min: number; max: number; step: number; format: (value: number) => string }[] = [
  { key: "weight", label: "字重", min: 0, max: 1, step: 0.01, format: (v) => `${Math.round(v * 100)}` },
  { key: "width", label: "字宽", min: 0.85, max: 1.15, step: 0.01, format: (v) => `${Math.round(v * 100)}%` },
  { key: "slant", label: "倾斜", min: -12, max: 12, step: 0.5, format: (v) => `${v.toFixed(1)}°` },
  { key: "verticalScale", label: "纵向", min: 0.92, max: 1.08, step: 0.01, format: (v) => `${Math.round(v * 100)}%` },
  { key: "baselineShift", label: "基线", min: -0.02, max: 0.02, step: 0.001, format: (v) => `${Math.round(v * 1000)}‰` },
  { key: "tracking", label: "字距", min: -0.04, max: 0.04, step: 0.001, format: (v) => `${Math.round(v * 1000)}‰` },
];

export function AiBatchDialog({
  open,
  onClose,
  onApplied,
}: {
  open: boolean;
  onClose: () => void;
  onApplied: (applied: number, firstGlyph: string | null, codepoints: number[]) => void;
}) {
  const theme = useStore(s=>s.ui.theme);
  const project = useStore((s) => s.project);
  const masterId = useStore((s) => s.ui.currentMasterId);
  const currentGlyph = useStore((s) => s.ui.currentGlyph);
  const glyphSearch = useStore((s) => s.ui.glyphSearch);
  const glyphFilter = useStore((s) => s.ui.glyphFilter);
  const editFilter = useStore((s) => s.ui.editFilter);
  const undrawnOnly = useStore((s) => s.ui.undrawnOnly);
  const [config, setConfig] = useState<AiConfigView | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [baseUrl, setBaseUrl] = useState<string>(PROVIDERS.deepseek.baseUrl);
  const [model, setModel] = useState<string>(PROVIDERS.deepseek.model);
  const [apiKey, setApiKey] = useState("");
  const [rememberKey, setRememberKey] = useState(false);
  const [configBusy, setConfigBusy] = useState(false);
  const [testing, setTesting] = useState(false);
  const [mode, setMode] = useState<AiMode>("prompt");
  const [exampleNames, setExampleNames] = useState<string[]>([]);
  const [analysis, setAnalysis] = useState<StyleAnalysis | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const [planSource, setPlanSource] = useState<"local" | "ai" | null>(null);
  const [useImages, setUseImages] = useState(false);
  const [usedImages, setUsedImages] = useState<boolean | null>(null);
  const [scope, setScope] = useState<Scope>("undrawn");
  const [customInput, setCustomInput] = useState("");
  const [allowOverwrite, setAllowOverwrite] = useState(false);
  const [prompt, setPrompt] = useState(DEFAULT_STYLE_PROMPT);
  const [plan, setPlan] = useState<AiStylePlan | null>(null);
  const [generating, setGenerating] = useState(false);
  const [requestId, setRequestId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<AiBatchPreviewItem[]>([]);
  const [skipped, setSkipped] = useState<{ name: string; reason: string }[]>([]);
  const beforeContours=useMemo(()=>new Map(preview.slice(0,12).map(({glyph})=>{
    const {own,components}=resolvedContours(project,glyph,masterId);
    return [glyph.name,[...own,...components.map(c=>c.contour)]] as const;
  })),[preview,project,masterId]);
  const [previewSource, setPreviewSource] = useState<"noto" | "roboto" | "mixed">("noto");
  const [previewing, setPreviewing] = useState(false);
  const [applying, setApplying] = useState(false);
  const previewToken = useRef(0);

  useEffect(() => {
    if (!open) {
      if (requestId) {
        void window.typefoundry.aiCancel(requestId);
        setRequestId(null);
        setGenerating(false);
      }
      return;
    }
    setMode("prompt");
    setExampleNames([]);
    setAnalysis(null);
    setAnalysisError(null);
    setPlanSource(null);
    setUseImages(false);
    setUsedImages(null);
    setPlan(null);
    setError(null);
    setPreview([]);
    setSkipped([]);
    setScope("undrawn");
    setCustomInput("");
    setAllowOverwrite(false);
    setSettingsOpen(false);
    setApiKey("");
    setRememberKey(false);
    void window.typefoundry.aiConfigGet().then((value) => {
      setConfig(value);
      setBaseUrl(value.baseUrl);
      setModel(value.model);
      setRememberKey(value.persistedKey);
      if (!value.hasKey && !isLocalUrl(value.baseUrl)) setSettingsOpen(true);
    });
  }, [open]);

  const master = project.masters.find((m) => m.id === masterId) ?? project.masters[0];
  const allGlyphs = useMemo(
    () => project.glyphOrder.map((name) => project.glyphs[name]).filter((g): g is Glyph => Boolean(g)),
    [project],
  );

  const drawnExamples = useMemo(
    () =>
      allGlyphs.filter(
        (glyph) =>
          glyph.name !== ".notdef" &&
          glyph.unicodes.length > 0 &&
          glyph.category !== "Separator" &&
          isDrawn(glyph, master.id),
      ),
    [allGlyphs, master.id],
  );
  const exampleGlyphs = useMemo(
    () => exampleNames.map((name) => project.glyphs[name]).filter((g): g is Glyph => Boolean(g)),
    [exampleNames, project],
  );
  const exampleKey = exampleNames.join("|");
  const exampleSet = useMemo(() => new Set(exampleNames), [exampleNames]);
  const visibleExamples = useMemo(() => {
    const selected = drawnExamples.filter((glyph) => exampleSet.has(glyph.name));
    const rest = drawnExamples.filter((glyph) => !exampleSet.has(glyph.name));
    return [...selected, ...rest].slice(0, 24);
  }, [drawnExamples, exampleSet]);

  const chooseDefaultExamples = () => {
    const edited = drawnExamples.filter((glyph) => isGlyphEdited(glyph, master.id)).slice(0, 6);
    const current = drawnExamples.find((glyph) => glyph.name === currentGlyph);
    const initial = edited.length ? edited : current ? [current] : drawnExamples.slice(0, 1);
    setExampleNames(initial.map((glyph) => glyph.name));
  };

  const customCodepoints = useMemo(
    () => (customInput.trim() ? parseCharacterSetInput(customInput) : []),
    [customInput],
  );

  const candidates = useMemo(() => {
    if (scope === "custom") {
      const cps = new Set(customCodepoints);
      return allGlyphs.filter((g) => g.unicodes.some((cp) => cps.has(cp)));
    }
    return allGlyphs.filter((glyph) => {
      if (mode === "examples" && exampleSet.has(glyph.name)) return false;
      if (scope === "undrawn" && isDrawn(glyph, master.id)) return false;
      if (scope === "unedited" && isGlyphEdited(glyph, master.id)) return false;
      if (scope === "filter") {
        if (glyphFilter !== "all" && glyph.category !== glyphFilter) return false;
        if (editFilter === "edited" && !isGlyphEdited(glyph, master.id)) return false;
        if (editFilter === "unedited" && isGlyphEdited(glyph, master.id)) return false;
        if (undrawnOnly && isDrawn(glyph, master.id)) return false;
        if (!searchMatch(glyph, glyphSearch)) return false;
      }
      return true;
    });
  }, [allGlyphs, mode, exampleSet, scope, master.id, glyphFilter, editFilter, undrawnOnly, glyphSearch, customCodepoints]);

  const selection = useMemo(
    () => selectAiTargets(project, master.id, candidates.map((g) => g.name), allowOverwrite),
    [project, master.id, candidates, allowOverwrite],
  );
  const targets = useMemo(() => selection.glyphs.slice(0, 60), [selection.glyphs]);
  const omitted = selection.glyphs.length - targets.length;
  const targetKey = targets.map((g) => g.name).join("|");

  const generatedAt = useMemo(() => {
    const now = new Date();
    return now.toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" });
  }, [open]);

  useEffect(() => {
    if (!open || mode !== "examples") return;
    if (!exampleGlyphs.length) {
      setAnalysis(null);
      setAnalyzing(false);
      setAnalysisError(null);
      setPlan(null);
      setPlanSource(null);
      setUsedImages(null);
      return;
    }
    let active = true;
    setAnalyzing(true);
    setAnalysisError(null);
    setPlan(null);
    setPlanSource(null);
    setUsedImages(null);
    void analyzeDesignedGlyphs(project, master.id, exampleGlyphs)
      .then((result) => {
        if (!active) return;
        setAnalysis(result);
        setPlan(result.plan);
        setPlanSource("local");
        setError(null);
      })
      .catch((err) => {
        if (!active) return;
        setAnalysis(null);
        setPlan(null);
        setPlanSource(null);
        setAnalysisError((err as Error).message);
      })
      .finally(() => {
        if (active) setAnalyzing(false);
      });
    return () => {
      active = false;
    };
  }, [open, mode, exampleKey, master.id, project]);

  const saveConfig = async (notify = true): Promise<AiConfigView | null> => {
    setConfigBusy(true);
    try {
      const value = await window.typefoundry.aiConfigSave({
        baseUrl,
        model,
        apiKey: apiKey.trim() || undefined,
      });
      setConfig(value);
      setApiKey("");
      if (notify) store.toast("AI 连接设置已保存", "success");
      return value;
    } catch (err) {
      setError((err as Error).message);
      return null;
    } finally {
      setConfigBusy(false);
    }
  };

  const testConnection = async () => {
    setTesting(true);
    setError(null);
    try {
      const saved = await saveConfig(false);
      if (!saved) return;
      const result = await window.typefoundry.aiTest();
      if (result.ok) store.toast(`AI 连接正常 · ${result.model}`, "success");
      else setError(result.error);
    } finally {
      setTesting(false);
    }
  };

  const generatePlan = async () => {
    if (generating) return;
    setError(null);
    setPreview([]);
    setUsedImages(null);
    setGenerating(true);
    const id = `ai_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    setRequestId(id);
    try {
      const saved = await saveConfig(false);
      if (!saved) return;
      const categories = [...new Set(targets.map((g) => g.category))];
      const metrics = mode === "examples" ? analysis?.metrics : undefined;
      let images: string[] | undefined;
      if (mode === "examples" && useImages && exampleGlyphs.length) {
        const montage = renderStyleMontage(project, exampleGlyphs, master.id);
        if (montage) images = [montage];
      }
      const result = await window.typefoundry.aiGenerate({
        requestId: id,
        mode,
        prompt,
        codepoints: targets.flatMap((g) => g.unicodes).slice(0, 80),
        categories,
        count: targets.length,
        familyName: project.font.familyName,
        upm: project.font.unitsPerEm,
        source: "auto",
        metrics,
        images,
        exampleLabels: mode === "examples" ? analysis?.used : undefined,
      });
      if (!result.ok) {
        if (mode === "examples" && analysis) {
          setPlan(analysis.plan);
          setPlanSource("local");
          setError(`${result.error} 已保留本地测量方案，可直接应用。`);
        } else {
          setError(result.error);
        }
        return;
      }
      setPlan(result.plan);
      setPlanSource("ai");
      setUsedImages(Boolean(result.usedImages));
      store.toast(`AI 风格方案：${result.plan.name}`, "success");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setGenerating(false);
      setRequestId(null);
    }
  };

  const switchMode = (next: AiMode) => {
    if (generating || next === mode) return;
    setMode(next);
    setPlan(null);
    setPlanSource(null);
    setUsedImages(null);
    setPreview([]);
    setError(null);
    if (next === "examples" && !exampleNames.length) chooseDefaultExamples();
    if (next === "examples") {
      setPrompt((current) => (current === DEFAULT_STYLE_PROMPT ? "" : current));
    }
  };

  const toggleExample = (name: string) => {
    setError(null);
    setExampleNames((current) => {
      if (current.includes(name)) return current.filter((item) => item !== name);
      if (current.length >= 6) {
        store.toast("最多选择 6 个示例字形", "info");
        return current;
      }
      return [...current, name];
    });
  };

  const useLocalPlan = () => {
    if (!analysis) return;
    setPlan(analysis.plan);
    setPlanSource("local");
    setUsedImages(null);
    setError(null);
    store.toast("已使用本地测量方案", "success");
  };

  const cancelGenerate = async () => {
    if (!requestId) return;
    await window.typefoundry.aiCancel(requestId);
    setGenerating(false);
    setRequestId(null);
    setError("已取消 AI 请求");
  };

  useEffect(() => {
    if (!open || !plan || !targets.length || !master) {
      setPreview([]);
      setSkipped([]);
      return;
    }
    const token = ++previewToken.current;
    setPreviewing(true);
    setError(null);
    const timer = window.setTimeout(() => {
      void buildAiBatchPreview(project, master.id, targets, plan)
        .then((result) => {
          if (token !== previewToken.current) return;
          setPreview(result.items);
          setSkipped(result.skipped);
          setPreviewSource(result.source);
        })
        .catch((err) => {
          if (token !== previewToken.current) return;
          setError((err as Error).message);
        })
        .finally(() => {
          if (token === previewToken.current) setPreviewing(false);
        });
    }, 220);
    return () => {
      window.clearTimeout(timer);
    };
    // project changes intentionally rebuild the in-memory preview; nothing is written.
  }, [open, plan, targetKey, master?.id, project]);

  const apply = () => {
    if (!plan || !preview.length || applying) return;
    if (!allowOverwrite && preview.some((item) => isDrawn(item.glyph, master.id))) {
      setError("预览中包含已有轮廓的字形，请勾选允许覆盖或缩小范围");
      return;
    }
    if (allowOverwrite && !window.confirm(`将覆盖 ${preview.length} 个已有/空白字形的轮廓，确定继续？`)) return;
    setApplying(true);
    const applied = store.applyAiBatch(
      preview.map((item) => ({ name: item.glyph.name, contours: item.contours, width: item.width })),
      {
        styleName: plan.name,
        description: plan.description,
        plan,
        model: config?.model || "unknown",
        source: previewSource,
        learnedFrom: mode === "examples" ? analysis?.used : undefined,
        metrics: mode === "examples" ? analysis?.metrics : undefined,
      },
    );
    setApplying(false);
    if (!applied) {
      setError("没有可应用的字形，请检查参考轮廓或目标范围");
      return;
    }
    const first = preview[0]?.glyph.name ?? null;
    const chars = preview.flatMap((item) => item.glyph.unicodes).slice(0, 24);
    if (first) store.setCurrentGlyph(first);
    store.setLastAiChars(chars);
    store.setPreviewMode("auto");
    store.setInspectorTab("glyph");
    store.toast(`已应用 AI 风格到 ${applied} 个字形，可 ⌘Z 撤销`, "success");
    onApplied(applied, first, chars);
    onClose();
  };

  const configurePreset = (id: keyof typeof PROVIDERS) => {
    const preset = PROVIDERS[id];
    setBaseUrl(preset.baseUrl);
    setModel(preset.model);
  };

  const currentLayer = currentGlyph ? project.glyphs[currentGlyph]?.layers[master.id] : undefined;
  const noKeyNeeded = isLocalUrl(baseUrl);
  const keyReady = Boolean(config?.hasKey || noKeyNeeded || apiKey.trim());
  const examplesReady = mode !== "examples" || Boolean(analysis && exampleGlyphs.length && !analyzing);
  const canGenerate = targets.length > 0 && !generating && keyReady && examplesReady;
  const canApply = Boolean(plan && preview.length && !previewing && !applying && (mode !== "examples" || !analyzing));
  const canUseLocal = mode === "examples" && Boolean(analysis) && targets.length > 0;
  const canSwitchToUnedited = allGlyphs.some(
    (glyph) => !isGlyphEdited(glyph, master.id) && isDrawn(glyph, master.id),
  );
  const blockReason =
    mode === "examples" && !exampleNames.length
      ? "请先选择至少一个已设计字形作为示例。"
      : mode === "examples" && analyzing
        ? "正在测量示例字形…"
        : mode === "examples" && analysisError
          ? analysisError
          : mode === "examples" && !keyReady
            ? "AI 识别需要 API Key；当前可使用本地测量方案，或先在「AI 连接」配置 Key。"
            : !keyReady
              ? "尚未配置 API Key。Type Foundry 不内置 Key；请在「AI 连接」填写你从服务商获取的 Key。"
              : targets.length === 0
                ? scope === "undrawn" && canSwitchToUnedited
                  ? "当前项目没有空白字形。可以切换到「未编辑」并允许覆盖已有轮廓，或新建一个中文字库。"
                  : "当前范围没有可生成字形；请调整范围或检查标准参考字库是否包含这些字符。"
                : null;

  if (!open) return null;

  return (
    <Modal
      title="AI 批量设计"
      subtitle={
        mode === "examples"
          ? "AI 先测量已设计字形的笔画、宽高和字距，再生成统一样式；轮廓仍由本地标准字参考生成，不会上传。"
          : "AI 只规划风格参数；轮廓由本地标准字参考生成。字符列表和描述会发送到你配置的 AI 服务，轮廓不会上传。"
      }
      wide
      onClose={onClose}
      footer={
        <>
          <span className="ai-foot-note">
            {targets.length} 个目标{omitted > 0 ? ` · 已截断 ${omitted}` : ""} · 当前主控 {master?.name}
          </span>
          <button className="ghost-btn small" onClick={onClose} disabled={applying || generating}>
            取消
          </button>
          <button className="primary-btn" onClick={apply} disabled={!canApply || configBusy}>
            {applying ? "正在应用…" : plan ? `应用到 ${preview.length} 个字形` : "生成方案后可应用"}
          </button>
        </>
      }
    >
      <div className="ai-dialog">
        <div className="ai-mode-tabs" role="tablist" aria-label="AI 设计方式">
          <button
            className={mode === "prompt" ? "active" : ""}
            role="tab"
            aria-selected={mode === "prompt"}
            onClick={() => switchMode("prompt")}
            disabled={generating}
          >
            从描述生成
            <span>用文字描述风格</span>
          </button>
          <button
            className={mode === "examples" ? "active" : ""}
            role="tab"
            aria-selected={mode === "examples"}
            onClick={() => switchMode("examples")}
            disabled={generating}
          >
            学习已设计字形
            <span>从你画好的字提取规律</span>
          </button>
        </div>
        <div className="ai-parameters">
        <section className="ai-panel">
          <div className="ai-panel-head">
            <h3>1. AI 连接</h3>
            <button className="ai-link" onClick={() => setSettingsOpen(!settingsOpen)}>
              {settingsOpen ? "收起" : "设置"}
            </button>
          </div>
          <div className="ai-provider-row">
            {(Object.keys(PROVIDERS) as (keyof typeof PROVIDERS)[]).map((id) => (
              <button key={id} className="ai-provider" onClick={() => configurePreset(id)}>
                {PROVIDERS[id].label}
              </button>
            ))}
            <span className={`ai-config-status ${config?.hasKey || noKeyNeeded ? "ok" : "warn"}`}>
              {config?.hasKey
                ? config.persistedKey
                  ? `Key 已保存${config.secureStorage ? "（钥匙串加密）" : ""}`
                  : "Key 本次会话"
                : noKeyNeeded
                  ? "本地服务无需 Key"
                  : "未配置 Key"}
            </span>
            {!config?.hasKey && !noKeyNeeded ? (
              <button
                className="ai-key-link"
                onClick={() => void window.typefoundry.openExternal(keyUrlFor(baseUrl))}
                title={`在浏览器中打开 ${keyLabelFor(baseUrl)}`}
              >
                获取 {keyLabelFor(baseUrl)} ↗
              </button>
            ) : null}
          </div>
          {settingsOpen ? (
            <div className="ai-settings">
              <div className="ai-fields">
                <label>
                  <span>Base URL</span>
                  <input value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} spellCheck={false} />
                </label>
                <label>
                  <span>模型</span>
                  <input value={model} onChange={(e) => setModel(e.target.value)} spellCheck={false} />
                </label>
                <label>
                  <span>API Key</span>
                  <input
                    value={apiKey}
                    onChange={(e) => setApiKey(e.target.value)}
                    type="password"
                    autoComplete="off"
                    placeholder={config?.hasKey ? "已保存；留空保持" : "sk-…"}
                  />
                </label>
              </div>
              <div className="ai-actions">
                <button onClick={() => void saveConfig()} disabled={configBusy}>
                  保存设置
                </button>
                <button onClick={() => void testConnection()} disabled={testing || configBusy}>
                  {testing ? "测试中…" : "测试连接"}
                </button>
                <button
                  onClick={async () => {
                    const value = await window.typefoundry.aiConfigSave({ baseUrl, model, clearKey: true });
                    setConfig(value);
                    setApiKey("");
                    setRememberKey(false);
                    store.toast("已清除 API Key", "success");
                  }}
                  disabled={configBusy}
                >
                  清除 Key
                </button>
              </div>
              <div className="ai-remember">
                <Toggle
                  label={rememberKey ? "在本机钥匙串记住 Key" : "Key 仅本次会话有效"}
                  checked={rememberKey}
                  onChange={setRememberKey}
                />
                <span className="hint">
                  {rememberKey
                    ? "保存时可能请求 macOS 钥匙串权限；新构建签名变化时可能再次询问。"
                    : "默认不写入磁盘；重启应用后需重新输入。"}
                </span>
              </div>
              <div className="hint">
                OpenAI 兼容接口；支持 DeepSeek、OpenAI、Ollama/LM Studio。Key 不写入项目，也不会上传到 AI 服务之外。
                没有内置 Key；可
                <button className="ai-inline-link" onClick={() => void window.typefoundry.openExternal(keyUrlFor(baseUrl))}>
                  打开 {keyLabelFor(baseUrl)}
                </button>
                ，或使用本地 Ollama。
              </div>
            </div>
          ) : null}
        </section>

        {mode === "examples" ? (
          <section className="ai-panel">
            <div className="ai-panel-head">
              <h3>2. 示例字形</h3>
              <span className="ai-foot-note">
                已选 {exampleNames.length}/6 · {exampleNames.join("、") || "未选择"} · 当前主控 {master?.name}
              </span>
            </div>
            {drawnExamples.length ? (
              <>
                <div className="ai-example-grid" data-example-names={exampleNames.join(",")}>
                  {visibleExamples.map((glyph) => {
                    const selected = exampleNames.includes(glyph.name);
                    return (
                      <label key={glyph.name} className={`ai-example ${selected ? "selected" : ""}`}>
                        <input
                          type="checkbox"
                          checked={selected}
                          onChange={() => toggleExample(glyph.name)}
                        />
                        <strong>{displayGlyphName(glyph)}</strong>
                        <small>{glyph.unicodes.length ? unicodeLabel(glyph.unicodes[0]) : displayGlyphName(glyph)}</small>
                      </label>
                    );
                  })}
                </div>
                {drawnExamples.length > visibleExamples.length ? (
                  <div className="hint">还有 {drawnExamples.length - visibleExamples.length} 个已绘制字形；本轮先显示前 24 个。</div>
                ) : null}
                <div className="ai-example-actions">
                  <span className="hint">默认选择已编辑字形；最多 6 个，参与测量。</span>
                  <button
                    className="ai-link"
                    onClick={() => setExampleNames(drawnExamples.filter((g) => isGlyphEdited(g, master.id)).slice(0, 6).map((g) => g.name))}
                  >
                    选择已编辑
                  </button>
                  <button className="ai-link" onClick={() => setExampleNames([])}>
                    清空
                  </button>
                </div>
              </>
            ) : (
              <div className="hint">当前主控还没有已绘制字形。请先在画布上设计一个字，再回来学习风格。</div>
            )}
            {analyzing ? <div className="hint">正在测量示例字形…</div> : null}
            {analysis ? (
              <div className="ai-metrics">
                <span><b>{analysis.metrics.count}</b> 个样本</span>
                <span>笔画 <b>{analysis.metrics.strokeRatio.toFixed(2)}×</b></span>
                <span>字宽 <b>{analysis.metrics.widthRatio.toFixed(2)}×</b></span>
                <span>字高 <b>{analysis.metrics.heightRatio.toFixed(2)}×</b></span>
                <span>字距 <b>{analysis.metrics.advanceRatio.toFixed(2)}×</b></span>
                <span>基线 <b>{Math.round(analysis.metrics.baselineDelta * 1000)}‰</b></span>
              </div>
            ) : null}
            {analysis?.skipped.length ? (
              <div className="hint">
                未参与：{analysis.skipped.slice(0, 4).map((item) => `${item.name}（${item.reason}）`).join("；")}
                {analysis.skipped.length > 4 ? "…" : ""}
              </div>
            ) : null}
            {analysisError ? <div className="ai-error">{analysisError}</div> : null}
            <div className="ai-image-option">
              <Toggle
                label="发送示例图片给 AI（需视觉模型）"
                checked={useImages}
                onChange={setUseImages}
              />
              <span className="hint">
                默认只发送测量值和字符名；勾选后发送白字黑底 PNG，不上传字体文件或轮廓 JSON。
              </span>
            </div>
          </section>
        ) : null}

        <section className="ai-panel">
          <div className="ai-panel-head">
            <h3>{mode === "examples" ? "3." : "2."} 批量范围</h3>
            <span className="ai-foot-note">每批最多 60 个 · 当前主控</span>
          </div>
          <div className="ai-scope-row">
            {(
              [
                ["undrawn", "未绘制", "空白字形"],
                ["unedited", "未编辑", "已带入但未改过"],
                ["filter", "当前筛选", "跟随侧栏条件"],
                ["custom", "自定义", "粘贴字符"],
              ] as const
            ).map(([id, label, hint]) => (
              <button key={id} className={`ai-scope ${scope === id ? "active" : ""}`} onClick={() => setScope(id)}>
                <strong>{label}</strong>
                <span>{hint}</span>
              </button>
            ))}
          </div>
          {scope === "custom" ? (
            <textarea
              className="custom-charset ai-custom"
              value={customInput}
              onChange={(e) => setCustomInput(e.target.value)}
              placeholder="永字八法 你好世界 / U+4E00-U+9FFF"
              spellCheck={false}
            />
          ) : null}
          <div className="ai-target-line">
            <span>
              目标 <strong>{targets.length}</strong>
              {omitted > 0 ? `（超过 60，已截断 ${omitted}）` : ""}
              {selection.skipped.some((s) => s.reason === "drawn") ? ` · ${selection.skipped.filter((s) => s.reason === "drawn").length} 个已有轮廓已跳过` : ""}
            </span>
            <Toggle label="允许覆盖已有轮廓" checked={allowOverwrite} onChange={setAllowOverwrite} />
          </div>
          {targets.length ? (
            <div className="ai-target-chars">
              {targets.slice(0, 48).map((glyph) => (
                <span key={glyph.name}>{displayGlyphName(glyph)}</span>
              ))}
              {targets.length > 48 ? <span>…</span> : null}
            </div>
          ) : (
            <div className="ai-empty-actions">
              <div className="hint">当前范围没有可生成的字形。</div>
              {scope === "undrawn" && canSwitchToUnedited ? (
                <button
                  className="ghost-btn small"
                  onClick={() => {
                    setScope("unedited");
                    setAllowOverwrite(true);
                  }}
                >
                  切换到未编辑并允许覆盖
                </button>
              ) : null}
            </div>
          )}
        </section>

        <section className="ai-panel">
          <div className="ai-panel-head">
            <h3>{mode === "examples" ? "4." : "3."} {mode === "examples" ? "补充说明（可选）" : "风格描述"}</h3>
            <span className="ai-foot-note">{generatedAt} 更新</span>
          </div>
          <textarea
            className="ai-prompt"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            rows={3}
            placeholder={
              mode === "examples"
                ? "可选：例如保留横细竖粗、圆润转角，或说明目标用途"
                : "例如：现代中文黑体，横细竖粗，字面略小，圆润，适合屏幕阅读"
            }
          />
          <div className="ai-actions">
            {mode === "examples" ? (
              <button className="ghost-btn small" onClick={useLocalPlan} disabled={!canUseLocal || generating}>
                使用本地测量方案
              </button>
            ) : null}
            <button className="primary-mini" onClick={() => void generatePlan()} disabled={!canGenerate || generating}>
              {generating
                ? "AI 正在规划…"
                : mode === "examples"
                  ? planSource === "ai"
                    ? "重新识别风格"
                    : "识别风格并生成方案"
                  : plan
                    ? "重新生成方案"
                    : "生成 AI 风格方案"}
            </button>
            {generating ? (
              <button className="ghost-btn small" onClick={() => void cancelGenerate()}>
                取消请求
              </button>
            ) : null}
            <span className="ai-foot-note">
              {currentLayer ? `当前字形宽 ${Math.round(currentLayer.width)}` : "当前字形无图层"} · 产生 API 费用
            </span>
          </div>
          {blockReason ? <div className="ai-block-reason">{blockReason}</div> : null}
          {error ? <div className="ai-error">{error}</div> : null}
        </section>

        </div>
        {plan ? (
          <section className="ai-panel ai-plan-panel">
            <div className="ai-panel-head">
              <h3>{mode === "examples" ? "5." : "4."} 方案与预览</h3>
              <span className="ai-foot-note">
                {previewing ? "正在生成本地矢量…" : `${preview.length} 个预览 · ${previewSource === "mixed" ? "Noto + Roboto" : previewSource === "noto" ? "Noto" : "Roboto"} 参考`}
              </span>
            </div>
            <div className="ai-plan-head">
              <div>
                <strong>{plan.name}</strong>
                <p>{plan.description || "AI 风格方案"}</p>
              </div>
              <span className="ai-foot-note">
                {mode === "examples" && planSource
                  ? `${planSource === "ai" ? "AI 识别" : "本地测量"} · ${usedImages ? "含示例图片" : "纯指标"} · 可调参数`
                  : "本地生成 · 可调参数"}
              </span>
            </div>
            <div className="ai-sliders">
              {PLAN_FIELDS.map((field) => (
                <label key={field.key} className="ai-slider">
                  <span>{field.label}</span>
                  <input
                    type="range"
                    min={field.min}
                    max={field.max}
                    step={field.step}
                    value={plan[field.key]}
                    onChange={(e) => setPlan({ ...plan, [field.key]: Number(e.target.value) })}
                  />
                  <em>{field.format(plan[field.key])}</em>
                </label>
              ))}
            </div>
            {skipped.length ? (
              <div className="hint">
                跳过 {skipped.length} 个字形：{skipped.slice(0, 4).map((s) => `${s.name} (${s.reason})`).join("；")}
                {skipped.length > 4 ? "…" : ""}
              </div>
            ) : null}
            <div className="ai-preview-grid">
              {preview.slice(0, 12).map((item) => (
                <div className="ai-preview-item" key={item.glyph.name}>
                  <div className="compare-glyphs">
                    <figure><ContourThumb contours={beforeContours.get(item.glyph.name) ?? []} size={88} color={theme==="light"?"#62656b":"#b5b8bf"}/><figcaption>当前</figcaption></figure>
                    <figure><ContourThumb contours={item.contours} size={88} color={theme==="light"?"#1d1d1f":"#f5f5f7"}/><figcaption>方案</figcaption></figure>
                  </div>
                  <span>{displayGlyphName(item.glyph)}</span>
                  <small>{item.sourceLabel}</small>
                </div>
              ))}
              {!preview.length && !previewing ? <div className="hint">没有可用参考轮廓。</div> : null}
            </div>
            <div className="ai-legal">
              生成轮廓来自 Noto Sans SC / Roboto（SIL OFL 1.1）。导出时保留许可，不要使用 Noto、Source、Roboto 等保留名/商标名。
              {mode === "examples"
                ? " 示例指标在本机提取；仅勾选图片时发送渲染 PNG，不上传轮廓或字体文件。"
                : " AI 只接收字符列表与风格描述，不上传轮廓。"}
            </div>
          </section>
        ) : <section className="ai-empty-preview"><div aria-hidden="true" className="ai-illustration">A<span>A</span></div><strong>字形对比</strong><p>选择目标字形并生成方案后，在这里比较当前轮廓与新方案。</p></section>}
      </div>
    </Modal>
  );
}
