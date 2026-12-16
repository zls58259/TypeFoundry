import {Divider} from "./Divider.tsx";
import React from "react";
import { useStore } from "../hooks.ts";
import { store } from "../store.ts";
import { Icon } from "./Controls.tsx";
import { buildAutoPreviewText } from "../../core/aiStyle.ts";

const LATIN_PRESETS = [
  "Hamburgefontsiv",
  "The quick brown fox jumps over the lazy dog",
  "AVATAR To. WAVE 0123456789",
];

const HAN_PRESETS = [
  "永字八法 · 你好，世界",
  "汉字设计 · 中国文字",
  "永字八法 · 字库编辑 · 主控插值",
];

export function PreviewBar() {
  const open = useStore((s) => s.ui.previewOpen);
  const text = useStore((s) => s.ui.previewText);
  const size = useStore((s) => s.ui.previewSize);
  const dark = useStore((s) => s.ui.previewDark);
  const compile = useStore((s) => s.ui.compile);
  const previewMode = useStore((s) => s.ui.previewMode);
  const lastAiChars = useStore((s) => s.ui.lastAiChars);
  const currentGlyph = useStore((s) => s.project.glyphs[s.ui.currentGlyph]);
  const sampleText = useStore((s) => s.project.meta.sampleText);
  const family = compile.family;
  const layout = useStore(s=>s.ui.layout);
  const location = useStore(s=>s.ui.location);
  const masters = useStore(s=>s.project.masters);
  const minWeight = Math.min(...masters.map(m=>m.weight));
  const maxWeight = Math.max(...masters.map(m=>m.weight));
  const settled = useStore(()=>store.settledProject);
  const hasHan = React.useMemo(()=>settled.glyphOrder.some(name =>
    settled.glyphs[name].category === "Han" && settled.glyphs[name].unicodes.length > 0),[settled]);
  const autoText = buildAutoPreviewText(sampleText, currentGlyph, lastAiChars);
  const effectiveText = previewMode === "auto" ? autoText : text;
  if (!open) return null;
  return (
    <section className="previewbar">
      <Divider edge="bottom" />
      <div className="preview-head">
        <div className="preview-title">
          <span className={`live-dot ${compile.status === "error" ? "bad" : ""}`} />
          {previewMode === "auto" ? "自动实时预览" : "实时预览"}
          <span className="preview-sub">
            {compile.status === "ok"
              ? `真实字体 ${Math.round(compile.ms)}ms · ${(compile.bytes / 1024).toFixed(1)}KB · ${compile.glyphs} 字形`
              : compile.status === "compiling"
                ? "正在编译字体…"
                : compile.status === "error"
                  ? "编译失败，保留上一份字体"
                  : "等待编译"}
          </span>
        </div>
        <div className="preview-controls">
          <input
            className="preview-input" aria-label="预览文字"
            value={effectiveText}
            onChange={(e) => {
              store.setPreviewMode("custom");
              store.setPreviewText(e.target.value);
            }}
            spellCheck={false}
            placeholder="输入预览文本…"
          />
          <button
            className={`ai-auto-preview ${previewMode === "auto" ? "active" : ""}`}
            title="自动跟随当前字形和最近 AI 批次"
            onClick={() => store.setPreviewMode(previewMode === "auto" ? "custom" : "auto")}
          >
            自动
          </button>
          <div className="preview-presets">
            {(hasHan ? HAN_PRESETS : LATIN_PRESETS).map((preset, i) => (
              <button
                key={preset}
                className={`preview-chip ${(previewMode === "custom" ? text : effectiveText) === preset ? "active" : ""}`}
                onClick={() => {
                  store.setPreviewMode("custom");
                  store.setPreviewText(preset);
                }}
                title={preset}
              >
                {hasHan
                  ? i === 0
                    ? "永字八法"
                    : i === 1
                      ? "汉字设计"
                      : "字库编辑"
                  : i === 0
                    ? "Hamburgefonts"
                    : i === 1
                      ? "Quick fox"
                      : "AVATAR To."}
              </button>
            ))}
          </div>
        <div className="interp">
        <span className="interp-label">预览字重</span>
        <input
          className="slider"
          type="range"
          min={minWeight}
          max={maxWeight}
          step={1} disabled={minWeight===maxWeight}
            value={Math.min(maxWeight, Math.max(minWeight, location))}
            onChange={(e) => store.setLocation(Number(e.target.value))}
            aria-label="预览插值位置（不影响当前编辑主控）"
          />
          <span className="interp-value">{Math.round(location)}</span>
        </div>
          <span className="preview-size">{size} px</span>
          <input
            className="mini-slider"
            type="range"
            aria-label="预览字号" min={18}
            max={180}
            value={size}
            onChange={(e) => store.setPreviewSize(Number(e.target.value))}
          />
          <button
            className="icon-btn"
            title={dark ? "切换到浅色预览" : "切换到深色预览"}
            onClick={() => store.setPreviewDark(!dark)}
          >
            <Icon name={dark ? "eye" : "eyeOff"} size={14} />
          </button>
          <button className="icon-btn" title="收起预览 (⌘P)" onClick={() => store.setUI({ previewOpen: false })}>
            <Icon name="chevron" size={13} />
          </button>
        </div>
      </div>
      <div className={`preview-stage ${dark ? "dark" : "light"}`} style={{ fontFamily: "var(--preview-font)" }}>
        {compile.status === "error" ? (
          <div className="preview-error">
            <strong>字体编译失败</strong>
            <span>{compile.error}</span>
          </div>
        ) : (
          <>
            <div className="preview-text big" style={{ fontSize: size }}>
              {effectiveText || "Hamburgefontsiv"}
            </div>
            {layout.bottom >= 168 && <div className="preview-text small" style={{ fontSize: Math.max(13, Math.round(size * 0.3)) }}>
              {!family
                ? "字体加载中…"
                : hasHan
                  ? `${effectiveText} · 字库编辑 · 主控插值`
                  : "0123456789 — ABCDEFGHIJKLMNOPQRSTUVWXYZ abcdefghijklmnopqrstuvwxyz"}
            </div>}
          </>
        )}
      </div>
    </section>
  );
}
