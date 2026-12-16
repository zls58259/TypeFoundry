import { useStore } from "../hooks.ts";
import { store } from "../store.ts";
import { Icon } from "./Controls.tsx";
import { Tooltip } from "./Tooltip.tsx";
import { info } from "../toolDescriptions.ts";

const COMMON_TOOLS = ["select", "anchor", "pen", "component", "mark"] as const;
const SHAPE_TOOLS = ["rectangle", "ellipse", "polygon", "line"] as const;
const SHAPE_ICON = { rectangle: "rectangle", ellipse: "ellipse", polygon: "polygon", line: "line" } as const;
export function ToolRail() {
  const tool = useStore((s) => s.ui.tool);
  return (
    <aside className="tool-rail" aria-label="画布工具">
      <div className="rail-group">
        {COMMON_TOOLS.map((id) => {
          const t = info(id);
          return (
            <Tooltip key={id} label={t.label} shortcut={t.shortcut} description={t.description}>
              <button
                className={`rail-btn ${tool === id ? "active" : ""}`}
                onClick={() => store.setTool(id)}
                aria-pressed={id===tool}
                aria-label={`${t.label} (${t.shortcut})`}
              >
                <Icon name={id === "anchor" ? "nodes" : id === "mark" ? "anchor" : id} size={17} />
              </button>
            </Tooltip>
          );
        })}
      </div>
      <div className="rail-sep" />
      <div className="rail-group">
        {SHAPE_TOOLS.map((id) => {
          const t = info(id);
          return (
            <Tooltip key={id} label={t.label} shortcut={t.shortcut} description={t.description}>
              <button
                className={`rail-btn ${tool === id ? "active" : ""}`}
                onClick={() => store.setTool(id)}
                aria-pressed={id===tool}
                aria-label={`${t.label} (${t.shortcut})`}
              >
                <Icon name={SHAPE_ICON[id]} size={17} />
              </button>
            </Tooltip>
          );
        })}
      </div>
    </aside>
  );
}
