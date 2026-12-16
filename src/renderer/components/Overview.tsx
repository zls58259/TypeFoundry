import {ink} from "../theme.ts";
import { libraryIndex } from "../libraryIndex.ts";
import React, { useEffect, useMemo, useRef, useState } from "react";
import type { Glyph } from "../../shared/types.ts";
import { displayGlyphName, unicodeLabel } from "../../core/model.ts";
import { compatibilityReport } from "../../core/interpolate.ts";
import { glyphContentBounds } from "../canvas/render.ts";
import { isDrawn } from "../../core/library.ts";
import { useStore } from "../hooks.ts";
import { store } from "../store.ts";
import { GlyphThumb } from "./GlyphThumb.tsx";
import { Icon } from "./Controls.tsx";

type Rhythm = { lsb: number; rsb: number; score: number };

function median(values: number[]): number {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

const CARD_HEIGHT = 176;
const CARD_GAP = 8;
const CARD_MIN_WIDTH = 136;
const GRID_PAD = 24;

export function Overview() {
  const project = useStore(() => store.settledProject);
  const masterId = useStore((s) => s.ui.currentMasterId);
  const currentGlyph = useStore((s) => s.ui.currentGlyph);
  const search = useStore((s) => s.ui.glyphSearch);
  const filter = useStore((s) => s.ui.glyphFilter);
  const editFilter = useStore((s) => s.ui.editFilter);
  const undrawnOnly = useStore((s) => s.ui.undrawnOnly);
  const theme = useStore((s) => s.ui.theme);
  const [rhythm, setRhythm] = useState(true);
  const report = useMemo(() => compatibilityReport(project), [project]);

  const scrollRef = useRef<HTMLDivElement>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [viewport, setViewport] = useState({ width: 1000, height: 600 });

  const {rows:glyphs, coverage} = libraryIndex(project,masterId);
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return glyphs.filter((glyph) => {
      if (filter !== "all" && glyph.category !== filter) return false;
      if (editFilter !== "all") {
        if (glyph.name === ".notdef") return false;
        const edited = glyph.edited;
        if (editFilter === "edited" ? !edited : edited) return false;
      }
      if (undrawnOnly && glyph.drawn) return false;
      if (!q) return true;
      if (glyph.name.toLowerCase().includes(q)) return true;
      if (unicodeLabel(glyph.unicodes[0] ?? -1).toLowerCase().includes(q)) return true;
      try {
        return glyph.unicodes.some((cp) => String.fromCodePoint(cp).toLowerCase() === q);
      } catch {
        return false;
      }
    });
  }, [glyphs, filter, search, undrawnOnly, masterId, editFilter]);

  const rhythmMap = useMemo(() => {
    const map = new Map<string, Rhythm>();
    const groups = new Map<string, { name: string; lsb: number; rsb: number }[]>();
    for (const row of glyphs) {
      if (row.category !== "Letter" && row.category !== "Number") continue;
      const glyph = project.glyphs[row.name];
      const layer = glyph.layers[masterId];
      if (!layer || !glyph.unicodes.length) continue;
      const bounds = glyphContentBounds(project, glyph, masterId);
      if (bounds.empty) continue;
      const category = glyph.category;
      if (category !== "Letter" && category !== "Number") continue;
      const list = groups.get(category) ?? [];
      list.push({
        name: glyph.name,
        lsb: Math.round(bounds.xMin),
        rsb: Math.round(layer.width - bounds.xMax),
      });
      groups.set(category, list);
    }
    const scale = project.font.unitsPerEm;
    for (const raw of groups.values()) {
      if (raw.length < 3) continue;
      const medL = median(raw.map((r) => r.lsb));
      const medR = median(raw.map((r) => r.rsb));
      for (const r of raw) {
        const dev = Math.abs(r.lsb - medL) + Math.abs(r.rsb - medR);
        map.set(r.name, { lsb: r.lsb, rsb: r.rsb, score: dev / scale });
      }
    }
    return map;
  }, [project, glyphs, masterId]);

  const hasRhythm = rhythmMap.size > 0;
  const columns = Math.max(1, Math.floor((viewport.width - GRID_PAD * 2 + CARD_GAP) / (CARD_MIN_WIDTH + CARD_GAP)));
  const contentWidth = Math.max(0, viewport.width - GRID_PAD * 2);
  const cardWidth = columns > 0 ? (contentWidth - CARD_GAP * (columns - 1)) / columns : CARD_MIN_WIDTH;
  const rowHeight = CARD_HEIGHT + CARD_GAP;
  const totalItems = filtered.length + 1;
  const rowCount = Math.ceil(totalItems / columns);
  const startRow = Math.max(0, Math.floor(scrollTop / rowHeight) - 2);
  const endRow = Math.min(rowCount, Math.ceil((scrollTop + viewport.height) / rowHeight) + 2);
  const startIndex = startRow * columns;
  const endIndex = Math.min(totalItems, endRow * columns);

  useEffect(() => {
    const element = scrollRef.current;
    if (!element) return;
    const update = () => setViewport({ width: element.clientWidth, height: element.clientHeight });
    const observer = new ResizeObserver(update);
    observer.observe(element);
    update();
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const element = scrollRef.current;
    if (!element) return;
    element.scrollTop = 0;
    setScrollTop(0);
  }, [search, filter, undrawnOnly, masterId, editFilter]);

  useEffect(() => {
    const element = scrollRef.current;
    if (!element) return;
    const index = filtered.findIndex((glyph) => glyph.name === currentGlyph);
    if (index < 0) return;
    const row = Math.floor(index / columns);
    const top = row * rowHeight;
    if (top < element.scrollTop) element.scrollTop = top;
    else if (top + CARD_HEIGHT > element.scrollTop + element.clientHeight) {
      element.scrollTop = top + CARD_HEIGHT - element.clientHeight;
    }
  }, [currentGlyph, columns, rowHeight]);

  const visible: React.ReactNode[] = [];
  for (let index = startIndex; index < endIndex; index++) {
    const row = Math.floor(index / columns);
    const col = index % columns;
    const style: React.CSSProperties = {
      position: "absolute",
      top: row * rowHeight,
      left: col * (cardWidth + CARD_GAP),
      width: cardWidth,
      height: CARD_HEIGHT,
    };
    if (index === filtered.length) {
      visible.push(
        <button key="__add" className="glyph-card add-card" style={style} onClick={() => store.addGlyph()}>
          <Icon name="plus" size={20} />
          <span>新建字形</span>
        </button>,
      );
      continue;
    }
    const glyph = project.glyphs[filtered[index].name];
    const layer = glyph.layers[masterId];
    const r = rhythmMap.get(glyph.name);
    const level = !r ? "none" : r.score < 0.02 ? "good" : r.score < 0.06 ? "warn" : "bad";
    const drawn = isDrawn(glyph, masterId);
    visible.push(
      <button
        key={glyph.name}
        className={`glyph-card ${glyph.name === currentGlyph ? "active" : ""} ${rhythm && hasRhythm && r ? `rhythm-${level}` : ""} ${
          drawn ? "" : "undrawn"
        }`}
        style={style}
        onClick={() => store.setCurrentGlyph(glyph.name)}
        onDoubleClick={() => {
          store.setCurrentGlyph(glyph.name);
          store.setView("editor");
        }}
        title={`${glyph.name}${r ? ` · LSB ${r.lsb} / RSB ${r.rsb}` : ""}`}
      >
        <div className="glyph-card-art">
          {drawn ? (
            <GlyphThumb
              glyph={glyph}
              masterId={masterId}
              size={86}
              color={glyph.name === currentGlyph ? (theme === "light" ? ink.light.accent : ink.dark.accent) : theme === "light" ? "#26333f" : "#dbe6ee"}
            />
          ) : (
            <span className="glyph-card-placeholder">{displayGlyphName(glyph)}</span>
          )}
        </div>
        <div className="glyph-card-meta">
          <span className="glyph-card-char">{displayGlyphName(glyph)}</span>
          <span className="glyph-card-uni">{glyph.unicodes.length ? unicodeLabel(glyph.unicodes[0]) : glyph.name}</span>
        </div>
        <div className="glyph-card-foot">
          <span className="mono">{layer ? Math.round(layer.width) : 0}</span>
          {!drawn ? <span className="undrawn-label">未绘制</span> : rhythm && hasRhythm && r ? <span className={`rhythm-value ${level}`}>{r.lsb}/{r.rsb}</span> : null}
        </div>
      </button>,
    );
  }

  return (
    <div className="overview">
      <header className="overview-head">
        <div>
          <h2>字体概览</h2>
          <p>
            {glyphs.length} 个字形 · {Math.round((report.compatible / Math.max(1, report.total)) * 100)}% 主控兼容
            {coverage ? ` · 字符覆盖 ${coverage.drawn}/${coverage.total}` : ""}
            {rhythm && hasRhythm ? " · 节奏热图按同类字形侧边距中位数着色" : ""}
          </p>
        </div>
        <div className="overview-actions">
          <div className="searchbox compact">
            <Icon name="search" size={13} />
            <input value={search} onChange={(e) => store.setGlyphSearch(e.target.value)} placeholder="过滤字符…" />
          </div>
          <button
            className={`pill-btn ${undrawnOnly ? "active" : ""}`}
            onClick={() => store.setUndrawnOnly(!undrawnOnly)}
          >
            <Icon name="dot" size={13} /> 未绘制
          </button>
          {hasRhythm ? (
            <button className={`pill-btn ${rhythm ? "active" : ""}`} onClick={() => setRhythm(!rhythm)}>
              <Icon name="list" size={13} /> 节奏热图
            </button>
          ) : null}
        </div>
      </header>
      {coverage ? (
        <div className="coverage-banner">
          <span className="coverage-label">
            {coverage.presetLabel} · 已绘制 <strong>{coverage.drawn}</strong> / {coverage.total}
          </span>
          <div className="progress large">
            <span style={{ width: `${coverage.total ? (coverage.drawn / coverage.total) * 100 : 0}%` }} />
          </div>
          <span className="coverage-note">
            {coverage.byCategory.Han.total ? `汉字 ${coverage.byCategory.Han.drawn}/${coverage.byCategory.Han.total}` : ""}
          </span>
        </div>
      ) : rhythm && hasRhythm ? (
        <div className="rhythm-legend">
          <span className="legend-dot good" /> 均衡
          <span className="legend-dot warn" /> 轻微偏差
          <span className="legend-dot bad" /> 明显偏差
          <span className="legend-note">基于左侧距 / 右侧距与同字体中位数之差</span>
        </div>
      ) : null}
      <div className="overview-scroll" ref={scrollRef} onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}>
        <div className="overview-virtual" style={{ height: rowCount * rowHeight }}>
          {visible}
        </div>
        {filtered.length === 0 ? <div className="empty-note padded">没有匹配的字形</div> : null}
      </div>
    </div>
  );
}
