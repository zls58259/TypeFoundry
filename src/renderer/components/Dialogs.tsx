import {BrandMark} from "./BrandMark.tsx";
import React, { useEffect, useMemo, useRef, useState } from "react";
import type { Glyph, ParsedFont, Project } from "../../shared/types.ts";
import type { AutosavePayload } from "../../shared/ipc.ts";
import type { CompileState } from "../store.ts";
import { displayGlyphName, unicodeLabel } from "../../core/model.ts";
import { useStore } from "../hooks.ts";
import { APP_DISPLAY_NAME, APP_VERSION } from "../../shared/brand.ts";
import { GlyphThumb } from "./GlyphThumb.tsx";
import { Icon, IconButton, Modal, Segmented } from "./Controls.tsx";

export type PaletteAction = {
  id: string;
  label: string;
  hint?: string;
  group: string;
  run: () => void;
};

export function CommandPalette({
  open,
  actions,
  onClose,
}: {
  open: boolean;
  actions: PaletteAction[];
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return actions;
    return actions.filter(
      (a) =>
        a.label.toLowerCase().includes(q) ||
        a.group.toLowerCase().includes(q) ||
        (a.hint ?? "").toLowerCase().includes(q),
    );
  }, [actions, query]);

  useEffect(() => {
    if (open) {
      const previous=document.activeElement;
      setQuery("");
      setIndex(0);
      const frame=requestAnimationFrame(() => inputRef.current?.focus());
      return ()=>{cancelAnimationFrame(frame); if(previous instanceof HTMLElement) previous.focus({preventScroll:true});};
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if(e.isComposing) return;
      if(e.key==="Tab"){e.preventDefault();inputRef.current?.focus();return;}
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        setIndex((i) => Math.min(filtered.length - 1, i + 1));
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setIndex((i) => Math.max(0, i - 1));
      } else if (e.key === "Enter") {
        const action = filtered[index];
        if (action) {
          e.preventDefault();
          onClose();
          action.run();
        }
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [open, filtered, index, onClose]);

  useEffect(()=>{
    if(open) document.querySelector(".palette-item.active")?.scrollIntoView({block:"nearest"});
  },[index,open,filtered]);

  if (!open) return null;
  return (
    <div className="palette-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="palette" role="dialog" aria-modal="true" aria-label="命令面板">
        <div className="palette-search">
          <Icon name="command" size={15} />
          <input
            aria-label="搜索命令或快捷键" ref={inputRef}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setIndex(0);
            }}
            placeholder="输入命令…"
            spellCheck={false}
          />
          <kbd>esc</kbd>
        </div>
        <div className="palette-list">
          {filtered.length === 0 ? (
            <div className="palette-empty">没有匹配的命令</div>
          ) : (
            filtered.map((action, i) => (
              <button
                key={action.id}
                className={`palette-item ${i === index ? "active" : ""}`}
                onMouseEnter={() => setIndex(i)}
                onClick={() => {
                  onClose();
                  action.run();
                }}
              >
                <span className="palette-group">{action.group}</span>
                <span className="palette-label">{action.label}</span>
                {action.hint ? <span className="palette-hint">{action.hint}</span> : null}
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

export type ExportOptions = {
  familyName: string;
  styleName: string;
  weight: number;
  reveal: boolean;
  instanceId: string | null;
};

export function ExportDialog({
  open,
  project,
  compile,
  location,
  saving,
  onClose,
  onExport,
}: {
  open: boolean;
  project: Project;
  compile: CompileState;
  location: number;
  saving: boolean;
  onClose: () => void;
  onExport: (options: ExportOptions) => void;
}) {
  const nearest = useMemo(
    () =>
      [...project.instances].sort((a, b) => Math.abs(a.weight - location) - Math.abs(b.weight - location))[0] ??
      null,
    [project.instances, location],
  );
  const exact = project.instances.find((i) => Math.abs(i.weight - location) < 1e-6);
  const [familyName, setFamilyName] = useState(project.font.familyName);
  const [styleName, setStyleName] = useState(exact?.styleName ?? nearest?.styleName ?? project.font.styleName);
  const [weight, setWeight] = useState(Math.round(location));
  const [instanceValue, setInstanceValue] = useState<string>(exact?.id ?? "custom");
  const [reveal, setReveal] = useState(true);

  useEffect(() => {
    if (!open) return;
    setFamilyName(project.font.familyName);
    const ex = project.instances.find((i) => Math.abs(i.weight - location) < 1e-6);
    const near = [...project.instances].sort((a, b) => Math.abs(a.weight - location) - Math.abs(b.weight - location))[0];
    setStyleName(ex?.styleName ?? near?.styleName ?? project.font.styleName);
    setWeight(Math.round(location));
    setInstanceValue(ex?.id ?? "custom");
  }, [open, project.font.familyName, project.font.styleName, project.instances, location]);

  if (!open) return null;
  const warnings = compile.warnings;
  const selectedInstance = project.instances.find((i) => i.id === instanceValue) ?? null;
  return (
    <Modal
      title="导出字体"
      subtitle="TrueType 字体（.ttf） · 包含字符映射、字形度量和字距。"
      onClose={onClose}
      wide
      footer={
        <>
          <button className="ghost-btn small" onClick={onClose}>
            取消
          </button>
          <button
            className="primary-btn"
            disabled={saving || !familyName.trim() || !styleName.trim() || compile.status === "error"}
            onClick={() => onExport({ familyName: familyName.trim(), styleName: styleName.trim(), weight, reveal, instanceId: instanceValue === "custom" ? null : instanceValue })}
          >
            {saving ? "导出中…" : "导出 TTF…"}
          </button>
        </>
      }
    >
      <div className="export-grid">
        <div className="export-form">
          <section className="dialog-section">
            <h3>实例</h3>
            <select
              value={instanceValue}
              onChange={(e) => {
                setInstanceValue(e.target.value);
                const inst = project.instances.find((i) => i.id === e.target.value);
                if (inst) {
                  setStyleName(inst.styleName);
                  setWeight(inst.weight);
                }
              }}
            >
              <option value="custom">当前插值位置（{Math.round(location)}）</option>
              {project.instances.map((instance) => (
                <option key={instance.id} value={instance.id}>
                  {instance.styleName} — {instance.weight}
                </option>
              ))}
            </select>
            <div className="inline-fields">
              <label>
                <span>字族名</span>
                <input value={familyName} onChange={(e) => setFamilyName(e.target.value)} spellCheck={false} />
              </label>
              <label>
                <span>样式名</span>
                <input value={styleName} onChange={(e) => setStyleName(e.target.value)} spellCheck={false} />
              </label>
            </div>
            <label className="inline-label">
              <span>usWeightClass</span>
              <input
                type="text"
                className="mono"
                value={String(weight)}
                onChange={(e) => {
                  const n = Number(e.target.value);
                  if (Number.isFinite(n)) setWeight(Math.max(1, Math.min(1000, Math.round(n))));
                }}
              />
            </label>
            <label className="checkbox-line">
              <input type="checkbox" checked={reveal} onChange={(e) => setReveal(e.target.checked)} />
              导出后在 Finder 中显示
            </label>
            {selectedInstance ? (
              <p className="dialog-hint">已选择实例「{selectedInstance.name}」，导出名称取自实例。</p>
            ) : (
              <p className="dialog-hint">将按当前插值位置 {Math.round(location)} 生成静态 TTF。</p>
            )}
          </section>
        </div>
        <aside className="export-summary">
          <div className="export-preview" style={{ fontFamily: "var(--preview-font)" }}>
            <span style={{ fontSize: 58 }}>Aa</span>
            <span style={{ fontSize: 24 }}>Hamburgefontsiv</span>
          </div>
          <dl>
            <div>
              <dt>字形</dt>
              <dd>{compile.glyphs}</dd>
            </div>
            <div>
              <dt>字距对</dt>
              <dd>{compile.warnings.filter((w) => w.code === "kerning-missing-glyph").length ? "有警告" : "已包含"}</dd>
            </div>
            <div>
              <dt>编译耗时</dt>
              <dd>{compile.status === "ok" ? `${Math.round(compile.ms)} ms` : "—"}</dd>
            </div>
            <div>
              <dt>文件大小</dt>
              <dd>{compile.bytes ? `${(compile.bytes / 1024).toFixed(1)} KB` : "—"}</dd>
            </div>
            <div>
              <dt>SHA-256</dt>
              <dd className="mono tiny">{compile.hash ? compile.hash.slice(0, 16) : "—"}</dd>
            </div>
          </dl>
          {warnings.length ? (
            <div className="export-warnings">
              <strong>{warnings.length} 条编译警告</strong>
              <ul>
                {warnings.slice(0, 5).map((w, i) => (
                  <li key={i}>{w.message}</li>
                ))}
              </ul>
            </div>
          ) : (
            <div className="export-ok">结构与字距检查通过</div>
          )}
        </aside>
      </div>
    </Modal>
  );
}

export type ImportOptions = {
  mode: "new" | "master";
  scope: "basic" | "latin" | "all";
  familyName: string;
  styleName: string;
  weight: number;
  masterName: string;
};

export function ImportDialog({
  file,
  parsed,
  project,
  error,
  onClose,
  onConfirm,
}: {
  file: { name: string; path: string } | null;
  parsed: ParsedFont | null;
  project: Project;
  error: string | null;
  onClose: () => void;
  onConfirm: (options: ImportOptions) => void;
}) {
  const [mode, setMode] = useState<"new" | "master">("new");
  const [scope, setScope] = useState<"basic" | "latin" | "all">("basic");
  const [familyName, setFamilyName] = useState("");
  const [styleName, setStyleName] = useState("");
  const [weight, setWeight] = useState(700);
  const [masterName, setMasterName] = useState("Bold");

  useEffect(() => {
    if (!parsed) return;
    setFamilyName(parsed.names.familyName || file?.name || "Imported");
    setStyleName(parsed.names.styleName || "Regular");
    setWeight(parsed.metrics.weightClass || 700);
    setMasterName(parsed.names.styleName || "Imported");
    setMode("new");
  }, [parsed, file, project.masters.length]);

  if (!file) return null;
  const count = (sc: "basic" | "latin" | "all") => {
    if (!parsed) return 0;
    return parsed.glyphs.filter((g) => {
      if (g.id === 0) return true;
      if (sc === "all") return true;
      return g.unicodes.some((cp) => (sc === "basic" ? cp >= 0x20 && cp <= 0x7e : cp >= 0x20 && cp <= 0xff));
    }).length;
  };
  const upmMismatch = Boolean(parsed && parsed.upem !== project.font.unitsPerEm);
  return (
    <Modal
      title="导入 TrueType 字体"
      subtitle="导入后轮廓转为三次贝塞尔，可直接编辑；CFF/OTF 暂不支持。"
      onClose={onClose}
      footer={
        <>
          <button className="ghost-btn small" onClick={onClose}>
            取消
          </button>
          <button
            className="primary-btn"
            disabled={!parsed || (mode === "master" && upmMismatch)}
            onClick={() =>
              onConfirm({
                mode,
                scope,
                familyName: familyName.trim() || "Imported",
                styleName: styleName.trim() || "Regular",
                weight,
                masterName: masterName.trim() || "Imported",
              })
            }
          >
            {mode === "new" ? "导入为新项目" : "作为主控导入"}
          </button>
        </>
      }
    >
      <div className="import-body">
        <div className="file-card">
          <Icon name="folder" size={18} />
          <div className="file-card-main">
            <strong>{file.name}.ttf</strong>
            <span className="mono">{file.path}</span>
          </div>
          {parsed ? (
            <div className="file-facts">
              <span>{parsed.glyphs.length} 字形</span>
              <span>UPM {parsed.upem}</span>
              <span>{parsed.names.familyName}</span>
            </div>
          ) : null}
        </div>
        {error ? <div className="dialog-error">{error}</div> : null}
        <section className="dialog-section">
          <h3>导入方式</h3>
          <Segmented
            value={mode}
            onChange={setMode}
            options={[
              { value: "new", label: "新建项目" },
              { value: "master", label: "作为第二主控" },
            ]}
          />
          {mode === "new" ? (
            <div className="inline-fields">
              <label>
                <span>字族名</span>
                <input value={familyName} onChange={(e) => setFamilyName(e.target.value)} />
              </label>
              <label>
                <span>样式名</span>
                <input value={styleName} onChange={(e) => setStyleName(e.target.value)} />
              </label>
            </div>
          ) : (
            <>
              {upmMismatch ? (
                <div className="dialog-error">
                  UPM 不一致：项目 {project.font.unitsPerEm}，导入字体 {parsed?.upem}。请先统一 UPM 再作为主控导入。
                </div>
              ) : null}
              <div className="inline-fields">
                <label>
                  <span>主控名</span>
                  <input value={masterName} onChange={(e) => setMasterName(e.target.value)} />
                </label>
                <label>
                  <span>重量</span>
                  <input type="text" value={String(weight)} onChange={(e) => setWeight(Number(e.target.value) || 0)} />
                </label>
              </div>
            </>
          )}
          <h3 style={{ marginTop: 14 }}>导入范围</h3>
          <div className="scope-options">
            {(
              [
                ["basic", "基本拉丁", "95 个 · 演示与常用字符"],
                ["latin", "拉丁 + 标点", "约 200 个"],
                ["all", "全部字形", "包含未编码字形，可能很大"],
              ] as const
            ).map(([value, label, hint]) => (
              <label key={value} className={`scope-option ${scope === value ? "active" : ""}`}>
                <input type="radio" checked={scope === value} onChange={() => setScope(value)} />
                <span>
                  <strong>{label}</strong>
                  <em>{hint}</em>
                </span>
                <span className="scope-count mono">{count(value)}</span>
              </label>
            ))}
          </div>
        </section>
      </div>
    </Modal>
  );
}

export function ShortcutsDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  if (!open) return null;
  const rows: [string, string][] = [
    ["V / P / A / M / C", "选择 / 钢笔 / 矢量锚点 / 标记锚点 / 组件工具"],
    ["空格 + 拖拽", "平移画布"],
    ["⌘ + 滚轮 / 捏合", "以光标为中心缩放"],
    ["0 / 1", "适配画布 / 实际大小"],
    ["V 双击路径 / 线段", "进入矢量锚点编辑"],
    ["A 单击路径 / 拖线段", "选中路径 / 弯曲该段"],
    ["A 双击线段 / 双击锚点", "插入锚点 / 切换平滑直角"],
    ["双击组件", "打开引用的字形"],
    ["方向键 / ⇧方向键", "移动节点或锚点 1 / 10 units"],
    ["Shift + 拖拽节点", "约束水平或垂直"],
    ["Shift + 点击矢量节点 / 路径", "加选 / 减选节点或路径；空白处拖拽框选"],
    ["A 拖动路径内部", "移动整条闭合路径"],
    ["工具栏方框 / 虚影", "字体标准框线 / 标准字参考层"],
    ["⌘I", "AI 批量风格设计"],
    ["预览条「自动」", "自动跟随当前字形 / 最近 AI 批次"],
    ["侧栏已编辑 / 未编辑", "按是否修改过字形筛选字库"],
    ["拖动中按 Shift", "约束矢量节点/标记锚点沿水平或垂直移动"],
    ["Esc", "退出锚点/标记工具并清除选择"],
    ["⌘Z / ⇧⌘Z", "撤销 / 重做"],
    ["⌘A / Delete", "全选节点与锚点 / 删除节点或路径"],
    ["Enter", "结束钢笔"],
    ["⌘N / ⌥⌘N / ⌘O / ⌥⌘O", "新建字库 / 空白项目 / 打开 / 项目库"],
    ["⌘S / ⇧⌘S", "保存 / 另存为"],
    ["⌘E / ⌘K / ⌘/", "导出 / 命令面板 / 本表"],
    ["⌘1 / ⌘2 / ⌘3", "编辑 / 概览 / 字距视图"],
    ["⇧⌘F", "进入或退出专注模式"],
    ["⌘P", "显示或隐藏实时预览"],
  ];
  return (
    <Modal title="键盘快捷键" subtitle="键盘优先的设计流程" onClose={onClose}>
      <div className="shortcut-grid">
        {rows.map(([keys, label]) => (
          <React.Fragment key={keys}>
            <kbd className="shortcut-key">{keys}</kbd>
            <span>{label}</span>
          </React.Fragment>
        ))}
      </div>
    </Modal>
  );
}

export function AboutDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  if (!open) return null;
  return (
    <Modal title={APP_DISPLAY_NAME} subtitle="原生 macOS 字体编辑器 · 实时编译工作流" onClose={onClose}>
      <div className="about">
        <BrandMark size={88} />
        <p>
          版本 {APP_VERSION} · Electron {window.typefoundry?.version ?? ""} · Chromium {window.typefoundry?.chrome ?? ""}
        </p>
        <p>
          每次编辑都会编译出真实 TTF，预览与导出使用同一份字节。Core 轮廓为三次贝塞尔，导出时转换为
          TrueType 二次轮廓；主控由内部插值生成静态实例。
        </p>
        <p className="about-license">
          示例字体 Type Foundry Sample 的轮廓来自 Roboto（Copyright 2011 The Roboto Project Authors）。中文种子轮廓来自 Noto
          Sans SC（Copyright 2014-2021 Adobe，Reserved Font Name “Source”），子集已重命名为 Type Foundry CN
          Seed。两者均依据 SIL Open Font License 1.1 使用；完整许可见应用内 assets/sample/OFL-Roboto.txt 与
          assets/seed/OFL-NotoSansSC.txt。
        </p>
        <p className="about-foot">编辑和编译在本机完成。调用在线 AI 服务时需要网络。</p>
      </div>
    </Modal>
  );
}

export function GlyphPicker({
  open,
  title,
  project,
  masterId,
  onClose,
  onPick,
}: {
  open: boolean;
  title: string;
  project: Project;
  masterId: string;
  onClose: () => void;
  onPick: (name: string) => void;
}) {
  const [search, setSearch] = useState("");
  const theme = useStore((s) => s.ui.theme);
  const glyphs = useMemo(
    () => project.glyphOrder.map((n) => project.glyphs[n]).filter((g): g is Glyph => Boolean(g)),
    [project],
  );
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return glyphs.slice(0, 160);
    return glyphs
      .filter((g) => g.name.toLowerCase().includes(q) || g.unicodes.some((cp) => unicodeLabel(cp).toLowerCase().includes(q)))
      .slice(0, 160);
  }, [glyphs, search]);
  useEffect(() => {
    if (open) setSearch("");
  }, [open]);
  if (!open) return null;
  return (
    <Modal title={title} subtitle="选择一个字形" onClose={onClose} wide>
      <div className="picker-search searchbox">
        <Icon name="search" size={14} />
        <input autoFocus value={search} onChange={(e) => setSearch(e.target.value)} placeholder="搜索字形或 Unicode…" />
      </div>
      <div className="picker-grid">
        {filtered.map((glyph) => (
          <button
            key={glyph.name}
            className="picker-cell"
            onClick={() => {
              onPick(glyph.name);
              onClose();
            }}
          >
            <GlyphThumb glyph={glyph} masterId={masterId} size={36} color={theme === "light" ? "#26333f" : "#dfe9f2"} />
            <span>{displayGlyphName(glyph)}</span>
            <em>{glyph.unicodes.length ? unicodeLabel(glyph.unicodes[0]) : glyph.name}</em>
          </button>
        ))}
      </div>
      {filtered.length === 0 ? <div className="empty-note padded">没有匹配的字形</div> : null}
    </Modal>
  );
}

export function RecoveryBanner({
  payload,
  onRestore,
  onDiscard,
}: {
  payload: AutosavePayload;
  onRestore: () => void;
  onDiscard: () => void;
}) {
  return (
    <Modal title="恢复上次编辑" subtitle="上次退出时，有一份尚未保存的自动备份。" onClose={onRestore}
      footer={<>
        <button className="ghost-btn small" onClick={onDiscard}>忽略并清除</button>
        <button className="primary-btn" onClick={onRestore} autoFocus>继续编辑</button>
      </>}>
      <div className="recovery-summary">
        <BrandMark size={52}/>
        <div><strong>{payload.projectName}</strong><p>{new Date(payload.savedAt).toLocaleString("zh-CN")}</p></div>
      </div>
    </Modal>
  );
}

export function Toast({
  toast,
  onClose,
}: {
  toast: { kind: "info" | "error" | "success"; message: string; at: number } | null;
  onClose: () => void;
}) {
  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(onClose, 3800);
    return () => window.clearTimeout(timer);
  }, [toast?.at, onClose]);
  if (!toast) return null;
  return (
    <div className={`toast ${toast.kind}`} role={toast.kind==="error"?"alert":"status"}>
      <span>{toast.message}</span>
      <button onClick={onClose} aria-label="关闭提示">
        <Icon name="close" size={13} />
      </button>
    </div>
  );
}
