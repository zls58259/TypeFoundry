import {ink} from "../theme.ts";
import { libraryIndex } from "../libraryIndex.ts";
import React, { useEffect, useMemo, useRef, useState } from "react";
import type { Glyph } from "../../shared/types.ts";
import { categoryForCodepoint, displayGlyphName, unicodeLabel } from "../../core/model.ts";
import { isDrawn } from "../../core/library.ts";
import { useStore } from "../hooks.ts";
import { store } from "../store.ts";
import { GlyphThumb } from "./GlyphThumb.tsx";
import { Icon } from "./Controls.tsx";

const CATEGORY_CHIPS = [
  { value: "all", label: "全部" },
  { value: "Han", label: "汉字" },
  { value: "Letter", label: "字母" },
  { value: "Number", label: "数字" },
  { value: "Punctuation", label: "标点" },
  { value: "Symbol", label: "符号" },
] as const;

function matchesSearch(glyph: Pick<Glyph,"name"|"unicodes">, query: string): boolean {
  if (!query) return true;
  const q = query.trim().toLowerCase();
  if (!q) return true;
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

const GlyphRow = React.memo(function GlyphRow({
  glyph,
  masterId,
  active,
  theme,
  drawn,
  top,
}: {
  glyph: Glyph;
  masterId: string;
  active: boolean;
  theme: "dark" | "light";
  drawn: boolean;
  top: number;
}) {
  const layer = glyph.layers[masterId];
  const display = displayGlyphName(glyph);
  const unicode = glyph.unicodes[0];
  return (
    <div style={{position:"absolute", top, left:0, right:0, height:52}}>
      <button
        className={`glyph-row ${active ? "active" : ""} ${drawn ? "" : "undrawn"}`}
        onClick={() => store.setCurrentGlyph(glyph.name)}
        title={`${glyph.name}${drawn ? "" : " · 未绘制"}`}
      >
        <span className="glyph-thumb">
          {drawn ? (
            <GlyphThumb
              glyph={glyph}
              masterId={masterId}
              size={40}
              color={active ? (theme === "light" ? ink.light.accent : ink.dark.accent) : theme === "light" ? "#26333f" : "#dfe9f2"}
            />
          ) : (
            <span className="glyph-thumb-text" style={{ color: active ? ink.light.accent : theme === "light" ? "#8b98a5" : "#67717d" }}>
              {display.length > 2 ? "空" : display}
            </span>
          )}
        </span>
        <span className="glyph-meta">
          <span className="glyph-name">
            {display}
            {glyph.name !== display ? <span className="glyph-key">{glyph.name}</span> : null}
          </span>
          <span className="glyph-uni">{unicode != null ? unicodeLabel(unicode) : "未编码"}</span>
        </span>
        <span className={`glyph-width ${drawn ? "" : "dim"}`}>{layer ? Math.round(layer.width) : 0}</span>
        {!drawn ? <span className="undrawn-dot" /> : null}
      </button>
    </div>
  );
});

export function Sidebar({ onNewLibrary }: { onNewLibrary: () => void }) {
  const project = useStore(() => store.settledProject);
  const masterId = useStore((s) => s.ui.currentMasterId);
  const currentGlyph = useStore((s) => s.ui.currentGlyph);
  const search = useStore((s) => s.ui.glyphSearch);
  const filter = useStore((s) => s.ui.glyphFilter);
  const editFilter = useStore((s) => s.ui.editFilter);
  const undrawnOnly = useStore((s) => s.ui.undrawnOnly);
  const theme = useStore((s) => s.ui.theme);
  const listRef = useRef<HTMLDivElement>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [viewportHeight, setViewportHeight] = useState(600);

  const {rows:glyphs, counts, undrawnCount, editedCount, uneditedCount, coverage} = libraryIndex(project,masterId);
  const searched = useMemo(
    () =>
      glyphs.filter((glyph) => {
        if (filter !== "all" && glyph.category !== filter) return false;
        if (editFilter !== "all") {
          if (glyph.name === ".notdef") return false;
          const edited = glyph.edited;
          if (editFilter === "edited" ? !edited : edited) return false;
        }
        if (undrawnOnly && glyph.drawn) return false;
        return matchesSearch(glyph, search);
      }),
    [glyphs, filter, search, undrawnOnly, masterId, editFilter],
  );
  const rowHeight = 52;
  const overscan = 8;
  const start = Math.max(0, Math.floor(scrollTop / rowHeight) - overscan);
  const end = Math.min(searched.length, Math.ceil((scrollTop + viewportHeight) / rowHeight) + overscan);
  const visible = searched.slice(start, end).map(row=>project.glyphs[row.name]);

  useEffect(() => {
    const element = listRef.current;
    if (!element) return;
    const observer = new ResizeObserver(() => setViewportHeight(element.clientHeight || 600));
    observer.observe(element);
    setViewportHeight(element.clientHeight || 600);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const element = listRef.current;
    if (!element) return;
    element.scrollTop = 0;
    setScrollTop(0);
  }, [search, filter, undrawnOnly, masterId, editFilter]);

  useEffect(() => {
    const element = listRef.current;
    if (!element) return;
    const index = searched.findIndex((glyph) => glyph.name === currentGlyph);
    if (index < 0) return;
    const top = index * rowHeight;
    if (top < element.scrollTop || top + rowHeight > element.scrollTop + element.clientHeight) {
      element.scrollTop = Math.max(0,top-Math.floor(element.clientHeight/rowHeight/2)*rowHeight);
    }
  }, [currentGlyph]);

  return (
    <aside className="sidebar">
      <div className="side-head">
        <div className="searchbox">
          <Icon name="search" size={14} />
          <input
            value={search}
            onChange={(e) => store.setGlyphSearch(e.target.value)}
            placeholder="搜索字形或编码" aria-label="搜索字符、字形或 Unicode"
            spellCheck={false}
          />
          {search ? (
            <button aria-label="清除搜索" className="search-clear" onClick={() => store.setGlyphSearch("")}>
              ×
            </button>
          ) : (
            <kbd>⌘F</kbd>
          )}
        </div>
      </div>
      <div className="glyph-filters">
        <button popoverTarget="glyph-filter" aria-label="筛选字形">
          {CATEGORY_CHIPS.find(c=>c.value===filter)?.label ?? "全部"}
          {editFilter!=="all" && (editFilter==="edited"?" · 已编辑":" · 未编辑")}
          {undrawnOnly && " · 未绘制"} <Icon name="chevron" size={12}/>
        </button>
        <span>{searched.length} / {glyphs.length}</span>
      </div>
      <div className="chips" id="glyph-filter" popover="auto" onClick={e=>{
        if ((e.target as Element).closest("button") && e.currentTarget.matches(":popover-open")) e.currentTarget.hidePopover();
      }}>
        {CATEGORY_CHIPS.filter((chip) => chip.value !== "Han" || (counts.get("Han") ?? 0) > 0).map((chip) => (
          <button
            key={chip.value} aria-pressed={filter===chip.value}
            className={`chip ${filter === chip.value ? "active" : ""}`}
            onClick={() => store.setGlyphFilter(chip.value as typeof filter)}
          >
            {chip.label}
            <span>{chip.value === "all" ? glyphs.length : (counts.get(chip.value) ?? 0)}</span>
          </button>
        ))}
        <button
          aria-pressed={editFilter==="edited"} className={`chip edited-chip ${editFilter === "edited" ? "active" : ""}`}
          onClick={() => store.setEditFilter(editFilter === "edited" ? "all" : "edited")}
          title="只显示用户编辑过的字形"
        >
          已编辑 <span>{editedCount}</span>
        </button>
        <button
          aria-pressed={editFilter==="unedited"} className={`chip unedited-chip ${editFilter === "unedited" ? "active" : ""}`}
          onClick={() => store.setEditFilter(editFilter === "unedited" ? "all" : "unedited")}
          title="只显示尚未编辑过的字形"
        >
          未编辑 <span>{uneditedCount}</span>
        </button>
        <button
          aria-pressed={undrawnOnly} className={`chip undrawn-chip ${undrawnOnly ? "active" : ""}`}
          onClick={() => store.setUndrawnOnly(!undrawnOnly)}
          title="只显示尚未绘制轮廓的字形"
        >
          未绘制 <span>{undrawnCount}</span>
        </button>
      </div>
      {coverage ? (
        <div className="coverage-mini">
          <div className="coverage-mini-head">
            <span>{coverage.presetLabel}</span>
            <span className="mono">
              {coverage.drawn}/{coverage.total}
            </span>
          </div>
          <div className="progress">
            <span style={{ width: `${coverage.total ? (coverage.drawn / coverage.total) * 100 : 0}%` }} />
          </div>
        </div>
      ) : null}
      <div className="side-section">
        <div className="side-section-title">
          字形
          <button className="mini-btn" title="新建字形 (⇧⌘N)" onClick={() => store.addGlyph()}>
            <Icon name="plus" size={12} />
          </button>
        </div>
        <div className="glyph-list" ref={listRef} onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}>
          <div style={{ height: searched.length * rowHeight, position: "relative" }}>
            {visible.map((glyph, i) => (
              <GlyphRow
                key={glyph.name}
                glyph={glyph}
                masterId={masterId}
                active={glyph.name === currentGlyph}
                theme={theme}
                drawn={isDrawn(glyph, masterId)}
                top={(start + i) * rowHeight}
              />
            ))}
          </div>
          {searched.length === 0 ? (
            <div className="empty-list">
              没有匹配的字形
              <button
                onClick={() => {
                  if ([...search].length === 1) store.addGlyphByText(search);
                  else store.addGlyph(search || undefined);
                }}
              >
                新建「{search || "字形"}」
              </button>
            </div>
          ) : null}
        </div>
      </div>
      <div className="side-foot two-buttons">
        <button className="ghost-btn" onClick={() => store.addGlyph()}>
          <Icon name="plus" size={12} /> 添加字形
        </button>
        <button className="ghost-btn accent" onClick={onNewLibrary}>
          <Icon name="folder" size={12} /> 新建字库
        </button>
      </div>
    </aside>
  );
}

export function glyphCategoryFor(glyph: Glyph): string {
  return glyph.unicodes.length ? categoryForCodepoint(glyph.unicodes[0]) : glyph.category;
}
