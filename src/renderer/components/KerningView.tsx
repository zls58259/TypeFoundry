import React, { useEffect, useMemo, useRef, useState } from "react";
import { displayGlyphName, unicodeLabel } from "../../core/model.ts";
import { useStore } from "../hooks.ts";
import { store } from "../store.ts";
import { Icon } from "./Controls.tsx";
import { GlyphThumb } from "./GlyphThumb.tsx";
import { KerningPairPreview } from "./KerningPairPreview.tsx";
import { KerningValueInput } from "./KerningValueInput.tsx";

export function KerningView() {
  const project = useStore((s) => s.project);
  const masterId = useStore((s) => s.ui.currentMasterId);
  const glyphName = useStore((s) => s.ui.currentGlyph);
  const theme = useStore((s) => s.ui.theme);
  const initialPair = project.kerning[0];
  const [left, setLeft] = useState(initialPair?.left ?? glyphName);
  const [right, setRight] = useState(initialPair?.right ?? glyphName);
  const [onlyCurrent, setOnlyCurrent] = useState(false);
  const sliderEditing = useRef(false);

  const glyphs = useMemo(
    () => project.glyphOrder.map((name) => project.glyphs[name]).filter(Boolean),
    [project],
  );
  const pairs = useMemo(
    () =>
      project.kerning
        .filter((pair) => !onlyCurrent || pair.left === glyphName || pair.right === glyphName)
        .slice()
        .sort((a, b) => a.left.localeCompare(b.left) || a.right.localeCompare(b.right)),
    [project.kerning, onlyCurrent, glyphName],
  );
  const currentPair = project.kerning.find((pair) => pair.left === left && pair.right === right);
  const value = currentPair?.values[masterId] ?? 0;
  const upm = project.font.unitsPerEm;
  const limit = Math.max(100, Math.round(upm * 0.5));
  const leftWidth = project.glyphs[left]?.layers[masterId]?.width ?? 0;
  const rightWidth = project.glyphs[right]?.layers[masterId]?.width ?? 0;

  const beginSlider = () => {
    if (sliderEditing.current) return;
    sliderEditing.current = true;
    store.beginTransaction("调整字偶间距");
  };
  const endSlider = () => {
    if (!sliderEditing.current) return;
    sliderEditing.current = false;
    store.commitTransaction();
  };
  useEffect(() => () => {
    if (sliderEditing.current) {
      sliderEditing.current = false;
      store.commitTransaction();
    }
  }, []);

  const setValue = (next: number) => {
    store.setKerning(left, right, masterId, next, { history: false });
  };
  const step = (delta: number) => {
    store.beginTransaction("调整字偶间距");
    setValue(value + delta);
    store.commitTransaction();
  };
  const reset = () => {
    store.beginTransaction("调整字偶间距");
    setValue(0);
    store.commitTransaction();
  };

  return (
    <div className="kerning-view">
      <header className="overview-head">
        <div>
          <h2>字偶间距</h2>
          <p>
            {project.kerning.length} 个字偶对 · 当前主控 {project.masters.find((m) => m.id === masterId)?.name ?? ""} · 实时预览 · 导出写入 GPOS + kern
          </p>
        </div>
        <div className="overview-actions">
          <span className="kern-live"><span />实时</span>
          <button className={`pill-btn ${onlyCurrent ? "active" : ""}`} onClick={() => setOnlyCurrent(!onlyCurrent)}>
            <Icon name="dot" size={13} /> 仅当前字形
          </button>
        </div>
      </header>

      <div className="kerning-hero">
        <div className="pair-preview">
          <KerningPairPreview
            project={project}
            masterId={masterId}
            left={left}
            right={right}
            value={value}
            theme={theme}
          />
          <div className="kern-adjust">
            <button className="kern-step" onClick={() => step(-10)} aria-label="减少 10 单位">−10</button>
            <input
              className="kern-slider"
              type="range"
              min={-limit}
              max={limit}
              step={1}
              value={Math.max(-limit, Math.min(limit, value))}
              aria-label="字偶间距滑块"
              onPointerDown={beginSlider}
              onPointerUp={endSlider}
              onFocus={beginSlider}
              onBlur={endSlider}
              onChange={(event) => {
                beginSlider();
                setValue(Number(event.target.value));
              }}
            />
            <button className="kern-step" onClick={() => step(10)} aria-label="增加 10 单位">+10</button>
            <KerningValueInput
              left={left}
              right={right}
              masterId={masterId}
              value={value}
              className="big"
            />
            <span className="pair-unit">units</span>
            <button className="kern-reset" onClick={reset} title="重置为 0">归零</button>
          </div>
          <div className="kern-metrics">
            <span>左 advance <b>{Math.round(leftWidth)}</b></span>
            <span>右 advance <b>{Math.round(rightWidth)}</b></span>
            <span>当前 <b>{value >= 0 ? "+" : ""}{value}</b></span>
            <span>总宽 <b>{Math.round(leftWidth + rightWidth + value)}</b></span>
          </div>
        </div>

        <div className="pair-picker">
          <div className="pair-pick-row">
            <span>左</span>
            <select value={left} onChange={(event) => setLeft(event.target.value)}>
              {glyphs.map((glyph) => (
                <option key={glyph.name} value={glyph.name}>
                  {displayGlyphName(glyph)} — {glyph.name}
                </option>
              ))}
            </select>
            <GlyphThumb
              glyph={project.glyphs[left]}
              masterId={masterId}
              size={34}
              color={theme === "light" ? "#0d9488" : "#5eead4"}
            />
          </div>
          <div className="pair-pick-row">
            <span>右</span>
            <select value={right} onChange={(event) => setRight(event.target.value)}>
              {glyphs.map((glyph) => (
                <option key={glyph.name} value={glyph.name}>
                  {displayGlyphName(glyph)} — {glyph.name}
                </option>
              ))}
            </select>
            <GlyphThumb
              glyph={project.glyphs[right]}
              masterId={masterId}
              size={34}
              color={theme === "light" ? "#0d9488" : "#5eead4"}
            />
          </div>
          <button className="primary-btn" onClick={() => store.addKerningPair(left, right)}>
            添加字偶对
          </button>
          <div className="hint">拖动滑块或用方向键调整；失焦后形成一个撤销步骤。</div>
        </div>
      </div>

      <div className="kern-table">
        <div className="kern-table-head">
          <span>左</span>
          <span>右</span>
          <span>字形名</span>
          <span>当前主控值</span>
          <span />
        </div>
        {pairs.length === 0 ? (
          <div className="empty-note padded">还没有字偶对。使用右侧选择器添加第一对（例如 A / V）。</div>
        ) : (
          pairs.map((pair) => {
            const selected = pair.left === left && pair.right === right;
            return (
              <div
                className={`kern-table-row ${selected ? "active" : ""}`}
                key={`${pair.left}-${pair.right}`}
                onClick={() => {
                  setLeft(pair.left);
                  setRight(pair.right);
                }}
              >
                <span className="kern-char" style={{ fontFamily: "var(--preview-font)" }}>
                  {charOf(project, pair.left)}
                </span>
                <span className="kern-char" style={{ fontFamily: "var(--preview-font)" }}>
                  {charOf(project, pair.right)}
                </span>
                <span className="kern-names mono">
                  {pair.left} / {pair.right}
                </span>
                <KerningValueInput
                  left={pair.left}
                  right={pair.right}
                  masterId={masterId}
                  value={pair.values[masterId] ?? 0}
                  ariaLabel={`${pair.left} ${pair.right} 间距`}
                />
                <button
                  className="icon-btn"
                  title="删除"
                  onClick={(event) => {
                    event.stopPropagation();
                    store.deleteKerning(pair.left, pair.right);
                  }}
                >
                  <Icon name="trash" size={13} />
                </button>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}

function charOf(project: ReturnType<typeof store.getState>["project"], name: string): string {
  const glyph = project.glyphs[name];
  return glyph ? displayGlyphName(glyph) : name;
}

export function kerningSummary(project: ReturnType<typeof store.getState>["project"]): string {
  return `${project.kerning.length} 字偶对 · ${unicodeLabel(project.kerning.length)}`;
}
