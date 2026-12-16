import {ContextTools} from "./EditorWorkspace.tsx";
import { libraryIndex } from "../libraryIndex.ts";
import React, { useMemo, useState } from "react";
import type { Glyph } from "../../shared/types.ts";
import { compatibilityReport, sortedMasters } from "../../core/interpolate.ts";
import { LIBRARY_PRESETS, parseCharacterSetInput, presetById } from "../../core/charsets.ts";
import { displayGlyphName, unicodeLabel } from "../../core/model.ts";
import { glyphContentBounds } from "../canvas/render.ts";
import { useStore } from "../hooks.ts";
import { store } from "../store.ts";
import { Icon, IconButton, NumberField, SelectField, TextField, Toggle } from "./Controls.tsx";
import { KerningValueInput } from "./KerningValueInput.tsx";

const ANCHOR_PRESETS = [
  "top",
  "bottom",
  "center",
  "top_1",
  "bottom_1",
  "ogonek",
  "caret",
  "entry",
  "exit",
  "_top",
  "_bottom",
];

const CATEGORY_OPTIONS = [
  { value: "Han", label: "汉字 Han" },
  { value: "Letter", label: "字母 Letter" },
  { value: "Number", label: "数字 Number" },
  { value: "Punctuation", label: "标点 Punctuation" },
  { value: "Symbol", label: "符号 Symbol" },
  { value: "Mark", label: "附标 Mark" },
  { value: "Separator", label: "分隔 Separator" },
  { value: "Other", label: "其他 Other" },
];

export function Inspector({ onPickComponent }: { onPickComponent: () => void }) {
  const tab = useStore((s) => s.ui.inspectorTab);
  const project = useStore((s) => s.project);
  const glyphName = useStore((s) => s.ui.currentGlyph);
  const masterId = useStore((s) => s.ui.currentMasterId);
  const selection = useStore((s) => s.ui.selection);
  const hasTarget=!!(selection.nodes.length || selection.contourIds.length || selection.anchors.length);
  const body=React.useRef<HTMLDivElement>(null);
  React.useLayoutEffect(()=>{
    if(hasTarget && body.current && !body.current.contains(document.activeElement)) body.current.scrollTop=0;
  },[hasTarget]);
  const location = useStore((s) => s.ui.location);
  const compile = useStore((s) => s.ui.compile);
  const showFontBox = useStore((s) => s.ui.showFontBox);
  const showReference = useStore((s) => s.ui.showReference);
  const referenceSource = useStore((s) => s.ui.referenceSource);
  const referenceOpacity = useStore((s) => s.ui.referenceOpacity);
  const referenceStatus = useStore((s) => s.ui.referenceStatus);
  const glyph = project.glyphs[glyphName];
  const master = project.masters.find((m) => m.id === masterId) ?? project.masters[0];
  const layer = glyph?.layers[masterId];
  const bounds = useMemo(
    () => (glyph ? glyphContentBounds(project, glyph, masterId) : null),
    [project, glyph, masterId],
  );
  const settled = useStore(()=>store.settledProject);
  const report = useMemo(() => tab === "masters" ? compatibilityReport(settled) : null, [settled, tab]);
  const glyphs = useMemo(
    () => tab !== "kerning" ? [] : settled.glyphOrder.map((name) => settled.glyphs[name]).filter((item): item is Glyph => Boolean(item)),
    [settled, tab],
  );
  return (
    <aside className="inspector">
      <div className="insp-tabs">
        {(
          [
            ["glyph", "字形"],
            ["font", "字体"],
            ["masters", "主控"],
            ["kerning", "字距"],
            ["library", "字库"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            className={`insp-tab ${tab === id ? "active" : ""}`}
            onClick={() => store.setInspectorTab(id)}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="insp-body" ref={body}>
        <ContextTools/>
        {!glyph ? (
          <div className="empty-note">选择一个字形开始编辑</div>
        ) : tab === "glyph" ? (
          <>
            <PropertyGroup>
              <div className="insp-title">字形</div>
              <TextField label="名称" value={glyph.name} onCommit={(v) => store.renameCurrentGlyph(v)} mono />
              <TextField
                label="Unicode"
                value={glyph.unicodes.map((cp) => unicodeLabel(cp)).join(", ")}
                onCommit={(v) => store.setGlyphUnicode(v)}
                mono
                placeholder="U+0041"
              />
              <SelectField
                label="类别"
                value={glyph.category}
                options={CATEGORY_OPTIONS}
                onChange={(v) => store.setGlyphCategory(v as typeof glyph.category)}
              />
              <div className="field">
                <span>导出</span>
                <Toggle
                  label={glyph.export ? "参与导出" : "不导出"}
                  checked={glyph.export}
                  onChange={(v) => store.setGlyphExport(v)}
                />
              </div>
            </PropertyGroup>

            <PropertyGroup>
              <div className="insp-title">
                度量
                <span className="count">{master ? `${master.name} ${master.weight}` : ""}</span>
              </div>
              <div className="field-row">
                <NumberField
                  label="字宽"
                  value={Math.round(layer?.width ?? 0)}
                  onCommit={(v) => store.setGlyphWidth(v)}
                  min={0}
                  max={32767}
                />
                <NumberField label="左侧距" value={bounds && !bounds.empty ? Math.round(bounds.xMin) : 0} onCommit={() => {}} disabled />
                <NumberField
                  label="右侧距"
                  value={bounds && !bounds.empty ? Math.round((layer?.width ?? 0) - bounds.xMax) : 0}
                  onCommit={() => {}}
                  disabled
                />
              </div>
            </PropertyGroup>

            <PropertyGroup>
              <div className="insp-title">画布辅助</div>
              <div className="field">
                <span>字体框线</span>
                <Toggle
                  label={showFontBox ? "显示字身框 / 汉字字面框" : "已隐藏"}
                  checked={showFontBox}
                  onChange={(value) => store.setShowFontBox(value)}
                />
              </div>
              <div className="field">
                <span>参考字</span>
                <Toggle
                  label={showReference ? "低透明度垫在底层" : "已隐藏"}
                  checked={showReference}
                  onChange={(value) => store.setShowReference(value)}
                />
              </div>
              <SelectField
                label="参考来源"
                value={referenceSource}
                options={[
                  { value: "auto", label: "自动匹配语言" },
                  { value: "noto", label: "Noto Sans SC" },
                  { value: "roboto", label: "Roboto" },
                ]}
                onChange={(value) => store.setReferenceSource(value as typeof referenceSource)}
              />
              <div className="field">
                <span>透明度</span>
                <div className="inline-range">
                  <input
                    className="mini-slider" aria-label="参考字透明度"
                    type="range"
                    min={0.05}
                    max={0.35}
                    step={0.01}
                    value={referenceOpacity}
                    onChange={(event) => store.setReferenceOpacity(Number(event.target.value))}
                  />
                  <span className="mono">{Math.round(referenceOpacity * 100)}%</span>
                </div>
              </div>
              <div className="hint">
                {!showReference
                  ? "参考层已关闭"
                  : referenceStatus === "loading"
                    ? "正在加载标准字参考…"
                    : referenceStatus === "ready"
                      ? "参考字已加载，仅用于视觉对照"
                      : referenceStatus === "missing"
                        ? "当前字符在标准参考字库中无字形"
                        : referenceStatus === "error"
                          ? "标准参考字库加载失败"
                          : "等待当前字形"}
              </div>
            </PropertyGroup>

            <PropertyGroup>
              <div className="insp-title">
                轮廓 <span className="count">{layer?.contours.length ?? 0}</span>
                <span className="title-actions">
                  <button
                    className="mini-btn"
                    title="反转选中轮廓方向"
                    disabled={selection.contourIds.length === 0 && selection.nodes.length === 0}
                    onClick={() => store.reverseSelectedContours()}
                  >
                    ↺
                  </button>
                </span>
              </div>
              {(layer?.contours.length ?? 0) === 0 ? (
                <div className="empty-note">用钢笔工具（P）开始绘制轮廓</div>
              ) : (
                layer?.contours.map((contour, i) => (
                  <button
                    key={contour.id}
                    className={`outline-row ${selection.contourIds.includes(contour.id) ? "active" : ""}`}
                    onClick={(event) => {
                      const selected = selection.contourIds.includes(contour.id);
                      const contourIds = event.shiftKey
                        ? selected
                          ? selection.contourIds.filter((id) => id !== contour.id)
                          : [...selection.contourIds, contour.id]
                        : [contour.id];
                      store.setSelection({
                        nodes: [],
                        handles: [],
                        anchors: [],
                        components: [],
                        contourIds,
                      });
                    }}
                  >
                    <span className={`outline-dot ${contour.closed ? "" : "open"}`} />
                    <span>
                      轮廓 {i + 1} {contour.closed ? "" : "（开放）"}
                    </span>
                    <span className="outline-meta">{contour.nodes.length} 节点</span>
                  </button>
                ))
              )}
            </PropertyGroup>

            <PropertyGroup>
              <div className="insp-title">
                组件 <span className="count">{layer?.components.length ?? 0}</span>
                <button className="mini-btn" title="添加组件" onClick={onPickComponent}>
                  <Icon name="plus" size={12} />
                </button>
              </div>
              {(layer?.components.length ?? 0) === 0 ? (
                <div className="empty-note">组件工具（C）或 + 添加引用字形</div>
              ) : (
                layer?.components.map((component) => {
                  const ref = project.glyphs[component.ref];
                  return (
                    <div key={component.id} className="component-row">
                      <div className="component-head">
                        <span className="component-name">{ref ? displayGlyphName(ref) : "?"}</span>
                        <span className="component-ref">{component.ref}</span>
                        <button className="link-btn" onClick={() => store.setCurrentGlyph(component.ref)}>
                          打开
                        </button>
                      </div>
                      <div className="field-row compact">
                        <NumberField label="X" value={Math.round(component.e)} onCommit={(v) => store.updateComponent(component.id, { e: v })} />
                        <NumberField label="Y" value={Math.round(component.f)} onCommit={(v) => store.updateComponent(component.id, { f: v })} />
                        <NumberField
                          label="缩放"
                          value={Math.round(component.a * 100)}
                          onCommit={(v) => {
                            const s = v / 100;
                            store.updateComponent(component.id, { a: s, d: s });
                          }}
                          min={1}
                          max={1000}
                        />
                        <button className="icon-btn" title="分解组件" onClick={() => store.decomposeComponent(component.id)}>
                          <Icon name="spark" size={13} />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </PropertyGroup>

            <PropertyGroup>
              <div className="insp-title">
                标记锚点 <span className="count">{layer?.anchors.length ?? 0}</span>
                <button className="mini-btn" title="使用标记锚点工具 (M) 在画布上添加" onClick={() => store.setTool("mark")}>
                  <Icon name="plus" size={12} />
                </button>
              </div>
              {(layer?.anchors.length ?? 0) === 0 ? (
                <div className="empty-note">用标记锚点工具（M）在画布上点击添加；自动命名 top / bottom / center</div>
              ) : (
                <>
                  {layer?.anchors.map((anchor) => (
                    <div
                      key={anchor.id}
                      className={`anchor-row ${selection.anchors.includes(anchor.id) ? "active" : ""}`}
                      onClick={(event) => {
                        const selected = selection.anchors.includes(anchor.id);
                        const anchors = event.shiftKey
                          ? selected
                            ? selection.anchors.filter((id) => id !== anchor.id)
                            : [...selection.anchors, anchor.id]
                          : [anchor.id];
                        store.setSelection({ nodes: [], handles: [], anchors, components: [], contourIds: [] });
                      }}
                    >
                      <TextField label="名称" value={anchor.name} onCommit={(v) => store.updateAnchor(anchor.id, { name: v })} />
                      <div className="field-row compact">
                        <NumberField label="X" value={Math.round(anchor.x)} onCommit={(v) => store.updateAnchor(anchor.id, { x: v })} />
                        <NumberField label="Y" value={Math.round(anchor.y)} onCommit={(v) => store.updateAnchor(anchor.id, { y: v })} />
                        <button
                          className="icon-btn"
                          title="对齐基线"
                          onClick={(event) => {
                            event.stopPropagation();
                            store.updateAnchor(anchor.id, { y: 0 });
                          }}
                        >
                          <Icon name="minus" size={13} />
                        </button>
                        <button className="icon-btn" title="删除锚点" onClick={(event) => { event.stopPropagation(); store.deleteAnchor(anchor.id); }}>
                          <Icon name="trash" size={13} />
                        </button>
                      </div>
                    </div>
                  ))}
                  {(() => {
                    const selected =
                      selection.anchors.length === 1
                        ? layer?.anchors.find((a) => a.id === selection.anchors[0])
                        : null;
                    if (!selected) return null;
                    return (
                      <div className="anchor-presets">
                        <span>常用名称</span>
                        {ANCHOR_PRESETS.map((name) => (
                          <button
                            key={name}
                            className={selected.name === name ? "active" : ""}
                            onClick={() => store.updateAnchor(selected.id, { name })}
                          >
                            {name}
                          </button>
                        ))}
                        <button
                          onClick={() => store.updateAnchor(selected.id, { x: Math.round((layer?.width ?? 0) / 2) })}
                          title="将锚点移到字宽中心"
                        >
                          居中
                        </button>
                      </div>
                    );
                  })()}
                  <div className="hint">标记锚点用于 GPOS mark；Shift 点击锚点可多选，选择工具在空白处拖框可框选节点与标记锚点。</div>
                </>
              )}
            </PropertyGroup>

            <PropertyGroup>
              <div className="insp-title">编译</div>
              <div className="compile-info">
                <span className={compile.status === "error" ? "error-text" : ""}>
                  {compile.status === "ok"
                    ? `${Math.round(compile.ms)}ms · ${compile.glyphs} 字形 · ${(compile.bytes / 1024).toFixed(1)} KB`
                    : compile.status === "error"
                      ? compile.error
                      : "等待编译…"}
                </span>
                {compile.hash ? <span className="hash">SHA-256 {compile.hash.slice(0, 10)}</span> : null}
                {compile.warnings.length ? <span className="warn-text">{compile.warnings.length} 条警告</span> : null}
              </div>
            </PropertyGroup>
          </>
        ) : tab === "font" ? (
          <>
            <PropertyGroup>
              <div className="insp-title">字族</div>
              <TextField label="字族名" value={project.font.familyName} onCommit={(v) => store.setFontInfo({ familyName: v })} />
              <TextField label="样式名" value={project.font.styleName} onCommit={(v) => store.setFontInfo({ styleName: v })} />
              <TextField label="版本" value={project.font.version} onCommit={(v) => store.setFontInfo({ version: v })} mono />
            </PropertyGroup>
            <PropertyGroup>
              <div className="insp-title">垂直度量</div>
              <NumberField label="UPM" value={project.font.unitsPerEm} onCommit={(v) => store.setFontInfo({ unitsPerEm: v })} min={16} max={16384} />
              <div className="field-row">
                <NumberField label="Ascender" value={project.font.ascender} onCommit={(v) => store.setFontInfo({ ascender: v })} />
                <NumberField label="Descender" value={project.font.descender} onCommit={(v) => store.setFontInfo({ descender: v })} />
              </div>
              <div className="field-row">
                <NumberField label="Cap Height" value={project.font.capHeight} onCommit={(v) => store.setFontInfo({ capHeight: v })} />
                <NumberField label="x-Height" value={project.font.xHeight} onCommit={(v) => store.setFontInfo({ xHeight: v })} />
              </div>
              <NumberField label="Italic Angle" value={project.font.italicAngle} onCommit={(v) => store.setFontInfo({ italicAngle: v })} />
            </PropertyGroup>
            <PropertyGroup>
              <div className="insp-title">信息</div>
              <TextField label="版权" value={project.font.copyright} onCommit={(v) => store.setFontInfo({ copyright: v })} wide />
              <TextField label="设计师" value={project.font.designer} onCommit={(v) => store.setFontInfo({ designer: v })} wide />
              <TextField label="许可" value={project.font.license} onCommit={(v) => store.setFontInfo({ license: v })} wide />
            </PropertyGroup>
          </>
        ) : tab === "masters" && report ? (
          <>
            <PropertyGroup>
              <div className="insp-title">
                主控 <span className="count">{project.masters.length}</span>
                <button className="mini-btn" title="添加主控（复制当前主控轮廓）" onClick={() => store.addMaster(true)}>
                  <Icon name="plus" size={12} />
                </button>
              </div>
              {sortedMasters(project.masters).map((m) => (
                <div key={m.id} className={`master-edit-row ${m.id === masterId ? "current" : ""}`}>
                  <button className="master-select" onClick={() => store.setMaster(m.id)} title="切换到该主控编辑">
                    <span className="master-dot" />
                  </button>
                  <TextField label="" value={m.name} onCommit={(v) => store.updateMaster(m.id, { name: v })} />
                  <NumberField label="" value={m.weight} onCommit={(v) => store.updateMaster(m.id, { weight: v })} min={1} max={1000} />
                  <button className="icon-btn" title="删除主控" onClick={() => store.deleteMaster(m.id)}>
                    <Icon name="trash" size={13} />
                  </button>
                </div>
              ))}
              <div className="hint">编辑始终作用于当前主控；插值只影响预览与导出。</div>
            </PropertyGroup>

            <PropertyGroup>
              <div className="insp-title">
                实例 <span className="count">{project.instances.length}</span>
                <button className="mini-btn" title="添加实例" onClick={() => store.addInstance()}>
                  <Icon name="plus" size={12} />
                </button>
              </div>
              {project.instances.length === 0 ? (
                <div className="empty-note">导出对话框也可以直接使用当前插值位置</div>
              ) : (
                project.instances.map((instance) => (
                  <div key={instance.id} className="instance-row">
                    <TextField label="" value={instance.styleName} onCommit={(v) => store.updateInstance(instance.id, { styleName: v, name: v })} />
                    <NumberField label="" value={instance.weight} onCommit={(v) => store.updateInstance(instance.id, { weight: v })} />
                    <button
                      className="icon-btn"
                      title="预览该实例"
                      onClick={() => store.setLocation(instance.weight)}
                    >
                      <Icon name="eye" size={13} />
                    </button>
                    <button className="icon-btn" title="删除实例" onClick={() => store.deleteInstance(instance.id)}>
                      <Icon name="trash" size={13} />
                    </button>
                  </div>
                ))
              )}
              <div className="hint">预览位置：{Math.round(location)}</div>
            </PropertyGroup>

            <PropertyGroup>
              <div className="insp-title">
                兼容性
                <span className={`compat-pill ${report.incompatible ? "warn" : "ok"}`}>
                  {report.compatible}/{report.total}
                </span>
              </div>
              {report.issues.length === 0 ? (
                <div className="empty-note">所有字形的主控结构一致，可以平滑插值。</div>
              ) : (
                <div className="compat-list">
                  {report.issues.slice(0, 10).map((issue) => (
                    <button key={issue.glyph} onClick={() => store.setCurrentGlyph(issue.glyph)}>
                      <span>{issue.glyph}</span>
                      <span>{issue.detail[0]?.message}</span>
                    </button>
                  ))}
                </div>
              )}
            </PropertyGroup>
          </>
        ) : tab === "kerning" ? (
          <KerningTab
            glyphName={glyphName}
            glyphs={glyphs as Glyph[]}
            project={project}
            masterId={masterId}
          />
        ) : (
          <LibraryTab project={project} masterId={masterId} />
        )}
      </div>
    </aside>
  );
}

function KerningTab({
  glyphName,
  glyphs,
  project,
  masterId,
}: {
  glyphName: string;
  glyphs: Glyph[];
  project: ReturnType<typeof store.getState>["project"];
  masterId: string;
}) {
  const [left, setLeft] = useState(glyphName);
  const [right, setRight] = useState(glyphName);
  const pairs = project.kerning.filter((p) => p.left === glyphName || p.right === glyphName);
  return (
    <>
      <PropertyGroup>
        <div className="insp-title">
          添加字偶对
        </div>
        <div className="kerning-add">
          <select value={left} onChange={(e) => setLeft(e.target.value)}>
            {glyphs.map((g) => (
              <option key={g.name} value={g.name}>
                {displayGlyphName(g)} — {g.name}
              </option>
            ))}
          </select>
          <span className="pair-x">×</span>
          <select value={right} onChange={(e) => setRight(e.target.value)}>
            {glyphs.map((g) => (
              <option key={g.name} value={g.name}>
                {displayGlyphName(g)} — {g.name}
              </option>
            ))}
          </select>
          <button className="primary-mini" onClick={() => store.addKerningPair(left, right)}>
            添加
          </button>
        </div>
        <div className="kerning-sample" style={{ fontFamily: "var(--preview-font)" }}>
          {glyphChar(project, left)}
          {glyphChar(project, right)}
        </div>
      </PropertyGroup>
      <PropertyGroup>
        <div className="insp-title">
          当前字形的字偶对 <span className="count">{pairs.length}</span>
        </div>
        {pairs.length === 0 ? (
          <div className="empty-note">还没有与 {glyphName} 相关的字偶对</div>
        ) : (
          pairs.map((pair) => {
            const leftGlyph = project.glyphs[pair.left];
            const rightGlyph = project.glyphs[pair.right];
            return (
              <div key={`${pair.left}-${pair.right}`} className="kern-row">
                <span className="kern-pair">
                  {leftGlyph ? displayGlyphName(leftGlyph) : pair.left}
                  {rightGlyph ? displayGlyphName(rightGlyph) : pair.right}
                </span>
                <span className="kern-names">
                  {pair.left} / {pair.right}
                </span>
                <KerningValueInput
                  left={pair.left}
                  right={pair.right}
                  masterId={masterId}
                  value={pair.values[masterId] ?? 0}
                  ariaLabel={`${pair.left} ${pair.right} 间距`}
                />
                <button className="icon-btn" title="删除字偶对" onClick={() => store.deleteKerning(pair.left, pair.right)}>
                  <Icon name="trash" size={13} />
                </button>
              </div>
            );
          })
        )}
        <div className="hint">字偶对会按主控插值，并写入导出的 GPOS / kern 表；仅对左侧字形产生横向位移。</div>
      </PropertyGroup>
    </>
  );
}

function glyphChar(project: ReturnType<typeof store.getState>["project"], name: string): string {
  const glyph = project.glyphs[name];
  return glyph ? displayGlyphName(glyph) : name;
}

export function TypographySummary() {
  const compile = useStore((s) => s.ui.compile);
  const showFontBox = useStore((s) => s.ui.showFontBox);
  const showReference = useStore((s) => s.ui.showReference);
  const referenceSource = useStore((s) => s.ui.referenceSource);
  const referenceOpacity = useStore((s) => s.ui.referenceOpacity);
  const referenceStatus = useStore((s) => s.ui.referenceStatus);
  return (
    <span>
      {compile.family ? `预览字体 ${compile.family}` : "等待字体编译"} {compile.hash ? `· ${compile.hash.slice(0, 8)}` : ""}
    </span>
  );
}


function LibraryTab({
  project,
  masterId,
}: {
  project: ReturnType<typeof store.getState>["project"];
  masterId: string;
}) {
  const coverage = useMemo(() => libraryIndex(project, masterId).coverage, [project, masterId]);
  const undrawnOnly = useStore((s) => s.ui.undrawnOnly);
  const editFilter = useStore((s) => s.ui.editFilter);
  const [presetId, setPresetId] = useState(project.meta.library?.presetId ?? "english-basic");
  const [charInput, setCharInput] = useState("");
  const [customSet, setCustomSet] = useState("");

  if (!coverage) {
    const preset = presetById(presetId);
    return (
      <>
        <PropertyGroup>
          <div className="insp-title">字库</div>
          <div className="empty-note">
            当前项目还没有关联字符集。关联后可以统计覆盖率、批量补齐缺失字符，并按字符集筛选未绘制字形。
          </div>
          <SelectField
            label="字符集"
            value={presetId}
            options={LIBRARY_PRESETS.map((item) => ({
              value: item.id,
              label: `${item.label}（${item.chars.length}）`,
            }))}
            onChange={setPresetId}
          />
          {preset.id === "blank" ? (
            <div className="field wide-column">
              <span>自定义字符</span>
              <textarea
                className="inline-textarea"
                value={customSet}
                onChange={(e) => setCustomSet(e.target.value)}
                placeholder="粘贴字符或范围，如 永字八法 U+4E00-U+9FFF"
              />
            </div>
          ) : null}
          <button
            className="primary-mini wide"
            onClick={() => {
              const cps = customSet.trim() ? parseCharacterSetInput(customSet) : undefined;
              store.applyLibraryPreset(presetId, cps?.length ? cps : undefined);
            }}
          >
            关联字符集
          </button>
          <div className="hint">不会自动创建字形；关联后可使用「补齐字符集」。</div>
        </PropertyGroup>
        <PropertyGroup>
          <div className="insp-title">添加字符</div>
          <div className="inline-add">
            <input
              value={charInput}
              onChange={(e) => setCharInput(e.target.value)}
              placeholder="输入一个字符，如 永"
              spellCheck={false}
            />
            <button
              className="primary-mini"
              onClick={() => {
                if (store.addGlyphByText(charInput)) setCharInput("");
              }}
            >
              添加
            </button>
          </div>
        </PropertyGroup>
      </>
    );
  }

  return (
    <>
      <PropertyGroup>
        <div className="insp-title">
          字库
          <span className="count">{coverage.presetLabel}</span>
        </div>
        <div className="coverage-block">
          <div className="coverage-row">
            <span>已绘制</span>
            <span className="mono">
              {coverage.drawn} / {coverage.total}
            </span>
          </div>
          <div className="progress">
            <span style={{ width: `${coverage.total ? (coverage.drawn / coverage.total) * 100 : 0}%` }} />
          </div>
          <div className="coverage-row">
            <span>已编辑 / 未编辑</span>
            <span className="mono">
              {coverage.edited} / {coverage.unedited}
            </span>
          </div>
          <div className="coverage-row muted">
            <span>已包含字形</span>
            <span className="mono">
              {coverage.present} / {coverage.total}
            </span>
          </div>
          <div className="progress subtle">
            <span style={{ width: `${coverage.total ? (coverage.present / coverage.total) * 100 : 0}%` }} />
          </div>
        </div>
        <div className="library-stats">
          {(
            [
              ["Han", "汉字"],
              ["Letter", "字母"],
              ["Number", "数字"],
              ["Punctuation", "标点"],
              ["Symbol", "符号"],
            ] as const
          ).map(([key, label]) => {
            const stat = coverage.byCategory[key];
            if (!stat || !stat.total) return null;
            return (
              <div key={key} className="library-stat">
                <span>{label}</span>
                <strong className="mono">
                  {stat.drawn}/{stat.total}
                </strong>
              </div>
            );
          })}
        </div>
        <div className="library-actions">
          <div className="action-row">
            <button
              className={editFilter === "edited" ? "active" : ""}
              onClick={() => store.setEditFilter(editFilter === "edited" ? "all" : "edited")}
            >
              筛选已编辑（{coverage.edited}）
            </button>
            <button
              className={editFilter === "unedited" ? "active" : ""}
              onClick={() => store.setEditFilter(editFilter === "unedited" ? "all" : "unedited")}
            >
              筛选未编辑（{coverage.unedited}）
            </button>
          </div>
          <button
            className="primary-mini"
            disabled={coverage.missing === 0}
            onClick={() => {
              if (coverage.missing > 2000 && !window.confirm(`将补齐 ${coverage.missing} 个空白字形，继续？`)) return;
              const added = store.addCharacters(coverage.missingCodepoints);
              store.toast(`已补齐 ${added} 个字符`, "success");
            }}
          >
            补齐缺失字符（{coverage.missing}）
          </button>
          <button
            className="primary-mini"
            disabled={coverage.nextUndrawn == null}
            onClick={() => {
              if (coverage.nextUndrawn == null) return;
              const cp = coverage.nextUndrawn;
              if (!store.setCurrentGlyphByCodepoint(cp)) {
                store.addCharacters([cp]);
                store.setCurrentGlyphByCodepoint(cp);
              }
              store.setView("editor");
              store.fitView();
              store.setUndrawnOnly(true);
            }}
          >
            下一个未绘制
          </button>
          <button
            className={`ghost-btn small ${undrawnOnly ? "active" : ""}`}
            onClick={() => store.setUndrawnOnly(!undrawnOnly)}
          >
            仅显示未绘制
          </button>
        </div>
        <div className="hint">
          种子：
          {project.meta.library?.seed === "noto-sample"
            ? "Noto Sans SC 示例轮廓（OFL 1.1）"
            : project.meta.library?.seed === "noto-full"
              ? "Noto Sans SC 全部轮廓（OFL 1.1）"
              : project.meta.library?.seed === "roboto"
                ? "Roboto（OFL 1.1）"
                : "空白字形"}
          。示例轮廓来自开源字体，字库名称请使用你自己的名称。
        </div>
      </PropertyGroup>
      <PropertyGroup>
        <div className="insp-title">添加字符</div>
        <div className="inline-add">
          <input
            value={charInput}
            onChange={(e) => setCharInput(e.target.value)}
            placeholder="输入字符，如 永、A"
            spellCheck={false}
          />
          <button
            className="primary-mini"
            onClick={() => {
              if (store.addGlyphByText(charInput)) setCharInput("");
            }}
          >
            添加
          </button>
        </div>
        <div className="hint">手动添加的字符会同时出现在侧栏与概览中。</div>
      </PropertyGroup>
    </>
  );
}

function PropertyGroup({children}:{children:React.ReactNode}) {
  const [folded,setFolded]=useState(false);
  const [head,...body]=React.Children.toArray(children);
  const label=React.isValidElement<{children:React.ReactNode}>(head)
    ? React.Children.toArray(head.props.children).find(v=>typeof v==="string") : "";
  return <section className="insp-group">
    <div className="group-head">
      <button aria-expanded={!folded} aria-label={String(label||"属性分组")} className="group-toggle"
        onClick={()=>setFolded(!folded)}><Icon name="chevron" size={12}/></button>
      {head}
    </div>
    {!folded && body}
  </section>;
}
