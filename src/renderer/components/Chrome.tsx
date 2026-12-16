import {BrandMark} from "./BrandMark.tsx";
import type { Master } from "../../shared/types.ts";
import { useStore } from "../hooks.ts";
import { store } from "../store.ts";
import { Icon, IconButton } from "./Controls.tsx";
import { Tooltip } from "./Tooltip.tsx";
import { info } from "../toolDescriptions.ts";

function ToolbarIcon({
  id,
  icon,
  active,
  onClick,
}: {
  id: string;
  icon: string;
  active?: boolean;
  onClick: () => void;
}) {
  const t = info(id);
  return (
    <Tooltip label={t.label} shortcut={t.shortcut} description={t.description}>
      <IconButton icon={icon} title={t.label} nativeTitle={false} active={active} onClick={onClick} />
    </Tooltip>
  );
}

export function Toolbar({
  onHome, onSave, onExport,
  onImport,
  onCommand,
  onProjectLibrary,
  onAiBatch,
}: {
  onHome:()=>void; onSave:()=>void; onExport:()=>void;
  onImport: () => void;
  onCommand: () => void;
  onProjectLibrary: () => void;
  onAiBatch: () => void;
}) {
  const projectName = useStore((s) => s.project.meta.name);
  const dirty = useStore((s) => s.ui.dirty);
  const isSample = useStore((s) => s.ui.isSample);
  const saving = useStore(s=>s.ui.saving);
  const layout = useStore(s=>s.ui.layout);
  const focus = useStore(s=>s.ui.focusMode);
  const appearance = useStore(s=>s.ui.appearance);
  const panel = (key:"sidebar"|"inspector")=>{
    store.setUI({focusMode:false});
    store.setLayout({[key]:focus || !layout[key]});
  };
  const view = useStore((s) => s.ui.view);
  const grid = useStore((s) => s.ui.grid);

  const previewOpen = useStore((s) => s.ui.previewOpen);
  const showFontBox = useStore((s) => s.ui.showFontBox);
  const showReference = useStore((s) => s.ui.showReference);
  const masters = useStore((s) => s.project.masters);
  const currentMasterId = useStore((s) => s.ui.currentMasterId);
  return (
    <header className="toolbar">
      <button onClick={onHome} className="go-home" aria-label="返回项目首页" title="返回项目首页"><BrandMark/></button>
      <div className="doc-title">
        <span className="doc-name" title={projectName}>{projectName || "未命名字体"}</span>
        {isSample && <span className="badge-sample">示例</span>}
        {dirty && <span className="doc-dirty" title="尚未保存" />}
      </div>
      <IconButton icon="sidebar" active={layout.sidebar&&!focus} title="显示或隐藏字形栏" onClick={()=>panel("sidebar")} />
      <div className="view-tabs">
        {(
          [
            ["editor", "编辑"],
            ["overview", "概览"],
            ["kerning", "字距"],
          ] as const
        ).map(([id, label]) => {
          const t = info(id);
          return (
            <Tooltip key={id} label={t.label} shortcut={t.shortcut} description={t.description}>
              <button
                className={`view-tab ${view === id ? "active" : ""}`}
                aria-pressed={view===id} onClick={() => store.setView(id)}
              >
                {label}
              </button>
            </Tooltip>
          );
        })}
      </div>
      <div className="toolbar-spacer" />
      <Tooltip label={info("master").label} description={info("master").description}>
        <div className="master-picker">
          <Icon name="master" size={14} />
          <select aria-label="当前编辑主控"
            value={currentMasterId}
            onChange={(e) => store.setMaster(e.target.value)}
            className="bare-select"
          >
            {masters.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name} · {m.weight}
              </option>
            ))}
          </select>
          <Icon name="chevron" size={12} />
        </div>
      </Tooltip>
      <Tooltip
        label={info("ai").label}
        shortcut={info("ai").shortcut}
        description={info("ai").description}
      >
        <button className="ai-text-btn" aria-label="AI 批量设计" onClick={onAiBatch}>
          AI
        </button>
      </Tooltip>
      <div className="toolbar-spacer" />
      <ToolbarIcon id="preview" icon="eye" active={previewOpen&&!focus} onClick={()=>store.togglePreview()} />
      <div className="tool-sep" />
      <ToolbarIcon id="command" icon="command" onClick={onCommand} />
      <IconButton icon="focus" active={focus} title="专注模式 ⇧⌘F" onClick={()=>store.toggleFocus()} />
      <IconButton icon="inspector" active={layout.inspector&&!focus} title="显示或隐藏属性栏" onClick={()=>panel("inspector")} />
      <button className="save-action" disabled={saving} onClick={onSave} title="保存项目 ⌘S">{saving?"保存中…":"保存"}</button>
      <button className="export-action" disabled={saving} onClick={onExport}><Icon name="export" size={14}/>导出</button>
      <button className="icon-btn" popoverTarget="studio-menu" aria-label="更多操作与外观" title="更多操作与外观"><Icon name="more"/></button>
      <div popover="auto" id="studio-menu" className="studio-menu" onClick={e=>{
        if ((e.target as Element).closest("button")) e.currentTarget.hidePopover();
      }}>
        <button onClick={onProjectLibrary}>项目库<span>⌥⌘O</span></button>
        <button onClick={onImport}>导入字体…</button>
        <button onClick={()=>store.resetLayout()}>恢复默认布局</button>
        <div className="menu-label">画布辅助</div>
        <button aria-pressed={grid} onClick={()=>store.toggleGrid()}>网格<span>{grid?"✓":""}</span></button>
        <button aria-pressed={showFontBox} onClick={()=>store.setShowFontBox(!showFontBox)}>字体辅助框<span>{showFontBox?"✓":""}</span></button>
        <button aria-pressed={showReference} onClick={()=>store.setShowReference(!showReference)}>参考字<span>{showReference?"✓":""}</span></button>
        <div className="menu-label">外观</div>
        {([["system","跟随系统"],["light","浅色"],["dark","深色"]] as const).map(([id,label])=>
          <button key={id} aria-pressed={appearance===id} onClick={()=>store.setTheme(id)}>{label}<span>{appearance===id?"✓":""}</span></button>)}
        <hr/>
        <button onClick={()=>store.setUI({shortcutsOpen:true})}>键盘快捷键</button>
        <button onClick={()=>store.setUI({aboutOpen:true})}>关于铸字工场</button>
      </div>
    </header>
  );
}

export function StatusBar({
  autosaveAt,
}: {
  autosaveAt: number | null;
}) {
  const compile = useStore(s=>s.ui.compile);
  const cursor = useStore((s) => s.ui.cursor);
  const selection = useStore((s) => s.ui.selection);
  const warnings = useStore((s) => s.ui.compile.warnings);
  const scale = useStore((s) => s.ui.viewport.scale);
  const upm = useStore((s) => s.project.font.unitsPerEm);
  const nodeCount = useStore((s) => {
    const glyph = s.project.glyphs[s.ui.currentGlyph];
    const layer = glyph?.layers[s.ui.currentMasterId];
    return layer ? layer.contours.reduce((n, c) => n + c.nodes.length, 0) : 0;
  });
  return (
    <footer className="statusbar">
      <div className="status-left">
        <span role="status" className={compile.status==="error"?"status-warn":""}>{compile.status==="error"?"编译错误":compile.status==="compiling"?"正在编译…":"就绪"}</span>
        <span className="status-sep" />
        <span className="mono">
          X {cursor ? Math.round(cursor.x) : "—"} · Y {cursor ? Math.round(cursor.y) : "—"}
        </span>
        <span className="status-sep" />
        <span>
          {nodeCount} 节点 · 选中 {selection.nodes.length + selection.anchors.length + selection.components.length}
        </span>
      </div>
      <div className="status-right">
        {warnings.length ? (
          <span className="status-warn">
            {warnings.length} 警告
          </span>
        ) : (
          <span>0 警告</span>
        )}
        <span className="status-sep" />
        <span>{autosaveAt ? `已自动保存 ${new Date(autosaveAt).toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" })}` : "自动保存已开启"}</span>
        <span className="status-sep" />
        <span>{Math.round(scale * 100)}%</span>
        <span className="status-sep" />
        <span>{upm} UPM</span>
      </div>
    </footer>
  );
}

export function MasterDots({ masters, currentId }: { masters: Master[]; currentId: string }) {
  return (
    <span className="master-dots">
      {masters.map((m) => (
        <span key={m.id} className={`master-dot ${m.id === currentId ? "current" : ""}`} title={`${m.name} ${m.weight}`} />
      ))}
    </span>
  );
}
