import React, { useMemo } from "react";
import { useStore } from "../hooks.ts";
import { store } from "../store.ts";
import { Icon } from "./Controls.tsx";
import { Tooltip } from "./Tooltip.tsx";
import { BOOLEAN_INFO, info } from "../toolDescriptions.ts";

const COMMON_TOOLS = ["select", "anchor", "pen", "component", "mark"] as const;
const SHAPE_TOOLS = ["rectangle", "ellipse", "polygon", "line"] as const;
const BOOLEAN_TOOLS = ["union", "subtract", "intersect", "exclude"] as const;
const SHAPE_ICON = { rectangle: "rectangle", ellipse: "ellipse", polygon: "polygon", line: "line" } as const;
const BOOLEAN_ICON = {
  union: "boolean-union",
  subtract: "boolean-subtract",
  intersect: "boolean-intersect",
  exclude: "boolean-exclude",
} as const;

export function ToolRail() {
  const tool = useStore((s) => s.ui.tool);
  const selection = useStore((s) => s.ui.selection);
  const selectedPaths = useMemo(() => {
    const ids = new Set(selection.contourIds);
    for (const ref of selection.nodes) ids.add(ref.contourId);
    return ids.size;
  }, [selection]);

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
                aria-label={`${t.label} (${t.shortcut})`}
              >
                <Icon name={SHAPE_ICON[id]} size={17} />
              </button>
            </Tooltip>
          );
        })}
      </div>
      <div className="rail-sep" hidden={selectedPaths<2} />
      <div className="rail-group" hidden={selectedPaths<2}>
        {BOOLEAN_TOOLS.map((id) => {
          const t = BOOLEAN_INFO[id];
          return (
            <Tooltip
              key={id}
              label={t.label}
              description={`${t.description} 至少需要两条闭合路径。`}
            >
              <button
                className="rail-btn"
                disabled={selectedPaths < 2}
                onClick={() => void store.applyBoolean(id)}
                aria-label={`${t.label}路径`}
              >
                <Icon name={BOOLEAN_ICON[id]} size={17} />
              </button>
            </Tooltip>
          );
        })}
      </div>
      <div className="rail-spacer" />
      <div className="rail-foot">
        <span>{selectedPaths > 0 ? `${selectedPaths} 路径` : "未选路径"}</span>
      </div>
    </aside>
  );
}
