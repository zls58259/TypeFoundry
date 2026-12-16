import React, { useEffect, useMemo, useState } from "react";
import { LIBRARY_PRESETS, parseCharacterSetInput, presetById } from "../../core/charsets.ts";
import type { SeedMode } from "../../core/library.ts";
import { Icon, Modal } from "./Controls.tsx";

export type LibraryCreateRequest = {
  presetId: string;
  familyName: string;
  styleName: string;
  useSeed: boolean;
  seedMode: SeedMode;
  secondMaster: boolean;
  customCodepoints?: number[];
  unitsPerEm: number;
};

const KIND_LABEL: Record<string, string> = {
  english: "英文字库",
  chinese: "中文字库",
  blank: "自定义 / 空白",
};

function defaultFamily(id: string): string {
  if (id.startsWith("chinese")) return "我的中文字体";
  if (id.startsWith("english")) return "My English";
  return "Untitled";
}

export function LibraryDialog({
  open,
  onClose,
  onCreate,
}: {
  open: boolean;
  onClose: () => void;
  onCreate: (request: LibraryCreateRequest) => Promise<void>;
}) {
  const [step,setStep]=useState(1);
  const [presetId, setPresetId] = useState("english-basic");
  const [familyName, setFamilyName] = useState("My English");
  const [styleName, setStyleName] = useState("Regular");
  const [useSeed, setUseSeed] = useState(true);
  const [seedMode, setSeedMode] = useState<SeedMode>("full");
  const [secondMaster, setSecondMaster] = useState(true);
  const [customInput, setCustomInput] = useState("");
  const [familyTouched, setFamilyTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const preset = presetById(presetId);

  const customCodepoints = useMemo(
    () => (customInput.trim() ? parseCharacterSetInput(customInput) : []),
    [customInput],
  );
  const glyphCount = presetId === "blank" && customCodepoints.length ? customCodepoints.length : preset.chars.length;
  const seeded = useSeed && preset.seed !== "none";

  useEffect(() => {
    if (!open) return;
    setStep(1);
    setPresetId("english-basic");
    setFamilyName(defaultFamily("english-basic"));
    setStyleName("Regular");
    setUseSeed(true);
    setSeedMode("full");
    setSecondMaster(true);
    setCustomInput("");
    setFamilyTouched(false);
    setBusy(false);
    setError(null);
  }, [open]);

  const selectPreset = (id: string) => {
    setPresetId(id);
    const next = presetById(id);
    if (!familyTouched) setFamilyName(defaultFamily(id));
    setUseSeed(next.seed !== "none");
    setSeedMode(next.kind === "chinese" ? "sample" : next.seed === "roboto" ? "full" : "none");
    setSecondMaster(next.kind === "english" && next.seed === "roboto");
    setError(null);
  };

  if (!open) return null;

  const submit = async () => {
    if (busy) return;
    if (!familyName.trim()) {
      setError("请填写字族名");
      return;
    }
    if (preset.kind === "chinese" && seedMode === "full" && useSeed) {
      const confirmed = window.confirm(
        "完整 GB2312 轮廓会让项目文件达到约 80–130MB，创建、保存与自动保存都会明显变慢。继续？",
      );
      if (!confirmed) return;
    }
    setBusy(true);
    setError(null);
    try {
      await onCreate({
        presetId,
        familyName: familyName.trim(),
        styleName: styleName.trim() || "Regular",
        useSeed: seeded,
        seedMode: seeded ? seedMode : "none",
        secondMaster,
        customCodepoints: presetId === "blank" && customCodepoints.length ? customCodepoints : undefined,
        unitsPerEm: preset.kind === "chinese" ? 1000 : preset.seed === "roboto" ? 2048 : preset.upm,
      });
      onClose();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title="新建字库"
      subtitle={step===1?"第 1 步，共 2 步　选择语言和字符集":"第 2 步，共 2 步　"+preset.label+" · 设置字库信息与初始轮廓"}
      wide
      onClose={busy ? () => {} : onClose}
      footer={
        <>
          <button className="ghost-btn small" onClick={onClose} disabled={busy}>
            取消
          </button>
          {step===1?<button className="primary-btn next-step" disabled={!glyphCount} onClick={()=>setStep(2)}>下一步 · {glyphCount} 字符</button>:<>
          <button className="ghost-btn small" disabled={busy} onClick={()=>setStep(1)}>上一步</button>
          <button className="primary-btn" onClick={() => void submit()} disabled={busy || glyphCount === 0}>
            {busy ? "正在创建字库…" : `创建字库（${glyphCount} 字符）`}
          </button></>}
        </>
      }
    >
      <div className="library-dialog">
        {step===1?<>
        <section className="dialog-section">
          <h3>字符集</h3>
          <div className="preset-cards">
            {LIBRARY_PRESETS.map((item) => {
              const count = item.id === "blank" ? customCodepoints.length : item.chars.length;
              return (
                <button
                  key={item.id}
                  className={`preset-card ${presetId === item.id ? "active" : ""}`}
                  aria-pressed={presetId===item.id} onClick={() => selectPreset(item.id)}
                  type="button"
                >
                  <span className="preset-kind">{KIND_LABEL[item.kind]}</span>
                  <span className="preset-specimen" aria-hidden="true">{({"english-basic":"Aa 09","english-extended":"Åé ß","chinese-gb2312":"铸 字","chinese-common":"永 心"} as Record<string,string>)[item.id] ?? "＋"}</span>
                  <strong>{item.label}</strong>
                  <em>{item.description}</em>
                  <span className="preset-count">{count ? `${count} 字符` : "由下方自定义"}</span>
                </button>
              );
            })}
          </div>
        </section>

        {presetId === "blank" ? (
          <section className="dialog-section">
            <h3>自定义字符</h3>
            <textarea
              className="custom-charset"
              value={customInput}
              onChange={(e) => setCustomInput(e.target.value)}
              placeholder="粘贴字符，或输入范围，如：永字八法 你好世界 / U+4E00-U+9FFF / 0041-005A"
              spellCheck={false}
            />
            <div className="charset-preview">
              {customCodepoints.length ? (
                <>
                  <span>{customCodepoints.length} 个字符</span>
                  <span className="charset-sample">
                    {[...customCodepoints.slice(0, 32)].map((cp) => String.fromCodePoint(cp)).join("")}
                    {customCodepoints.length > 32 ? "…" : ""}
                  </span>
                </>
              ) : (
                <span>也可以创建不含字形的空项目，之后在「字库」检查器中补齐字符集。</span>
              )}
            </div>
          </section>
        ) : null}

        </>:<>
        <section className="dialog-section">
          <h3>字库信息</h3>
          <div className="inline-fields">
            <label>
              <span>字族名</span>
              <input
                value={familyName}
                onChange={(e) => {
                  setFamilyName(e.target.value);
                  setFamilyTouched(true);
                }}
                spellCheck={false}
              />
            </label>
            <label>
              <span>样式名</span>
              <input value={styleName} onChange={(e) => setStyleName(e.target.value)} spellCheck={false} />
            </label>
            <label>
              <span>Units per em</span>
              <input
                value={preset.kind === "chinese" ? "1000（跟随种子）" : preset.kind === "english" ? "2048（跟随种子）" : "1000"}
                readOnly
                className="readonly"
              />
            </label>
          </div>
        </section>

        <section className="dialog-section">
          <h3>初始轮廓</h3>
          {preset.seed === "none" ? (
            <div className="dialog-hint">空白项目没有示例轮廓；可在创建后使用导入 TTF 或「字库」检查器补齐字符。</div>
          ) : (
            <div className="seed-options">
              <label className={`seed-option ${useSeed ? "active" : ""}`}>
                <input type="checkbox" checked={useSeed} onChange={(e) => setUseSeed(e.target.checked)} />
                <span>
                  <strong>
                    {preset.seed === "noto"
                      ? "使用 Noto Sans SC 示例轮廓（OFL 1.1）"
                      : "使用 Roboto 示例轮廓（OFL 1.1）"}
                  </strong>
                  <em>
                    {preset.seed === "noto"
                      ? "仅示例字使用真实轮廓，其余为空白字形；可逐字编辑。"
                      : "英文预设会带入完整 Roboto 轮廓；Regular/Bold 可建立双主控。"}
                  </em>
                </span>
              </label>
              {useSeed && preset.seed === "noto" ? (
                <div className="seed-mode">
                  <button
                    className={seedMode === "sample" ? "active" : ""}
                    onClick={() => setSeedMode("sample")}
                    type="button"
                  >
                    <strong>示例轮廓</strong>
                    <span>约 28 个示例字/标点 · 项目轻量，推荐</span>
                  </button>
                  <button
                    className={seedMode === "full" ? "active" : ""}
                    onClick={() => setSeedMode("full")}
                    type="button"
                  >
                    <strong>全部轮廓</strong>
                    <span>完整 GB2312 · 项目文件约 80–130MB，较慢</span>
                  </button>
                </div>
              ) : null}
              {useSeed ? (
                <label className="checkbox-line">
                  <input type="checkbox" checked={secondMaster} onChange={(e) => setSecondMaster(e.target.checked)} />
                  创建第二主控（{preset.kind === "english" ? "Roboto Bold" : "复制当前轮廓，重量 700"}）
                </label>
              ) : null}
            </div>
          )}
        </section>

        <div className="library-summary">
          <Icon name="list" size={14} />
          <span>
            将创建 <strong>{glyphCount}</strong> 个字形 · {secondMaster ? "2 个主控" : "1 个主控"} ·{" "}
            {glyphCount > 2000 ? "侧栏与概览使用虚拟列表" : "轻量项目"}
          </span>
        </div>
        </>}
        {error ? <div className="dialog-error">{error}</div> : null}
        {busy ? (
          <div className="library-busy">
            <span className="spinner" /> 正在解析示例字体并构建字库，请稍候…
          </div>
        ) : null}
      </div>
    </Modal>
  );
}
