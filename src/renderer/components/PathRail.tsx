import {BOOLEAN_INFO} from "../toolDescriptions.ts";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { isRoundableCorner, maxCornerRadius } from "../../core/cornerRounding.ts";
import { useStore } from "../hooks.ts";
import { store } from "../store.ts";
import { Icon, NumberField } from "./Controls.tsx";
import { Tooltip } from "./Tooltip.tsx";

const BOOLEAN_TOOLS = ["union", "subtract", "intersect", "exclude"] as const;
const BOOLEAN_ICON = {
  union: "boolean-union",
  subtract: "boolean-subtract",
  intersect: "boolean-intersect",
  exclude: "boolean-exclude",
} as const;

type AlignAction =
  | { axis: "x" | "y"; mode: "min" | "center" | "max"; label: string }
  | { axis: "x" | "y"; mode: "distribute"; label: string };

const ALIGN_ACTIONS: AlignAction[] = [
  { axis: "x", mode: "min", label: "左对齐" },
  { axis: "x", mode: "center", label: "水平居中" },
  { axis: "x", mode: "max", label: "右对齐" },
  { axis: "y", mode: "max", label: "顶部对齐" },
  { axis: "y", mode: "center", label: "垂直居中" },
  { axis: "y", mode: "min", label: "底部对齐" },
  { axis: "x", mode: "distribute", label: "水平分布" },
  { axis: "y", mode: "distribute", label: "垂直分布" },
];

export function PathRail() {
  const selection = useStore((s) => s.ui.selection);
  const layer = useStore((s) => {
    const glyph = s.project.glyphs[s.ui.currentGlyph];
    return glyph?.layers[s.ui.currentMasterId];
  });
  const [cornerOpen, setCornerOpen] = useState(false);
  const [alignOpen, setAlignOpen] = useState(false);
  const railRef = useRef<HTMLElement>(null);

  const corners = useMemo(() => {
    if (!layer) return [];
    return selection.nodes
      .map((ref) => {
        const contour = layer.contours.find((item) => item.id === ref.contourId);
        if (!contour || !isRoundableCorner(contour, ref.index)) return null;
        return {
          ref,
          max: maxCornerRadius(contour, ref.index),
          value: contour.nodes[ref.index]?.cornerRadius ?? 0,
        };
      })
      .filter((item): item is NonNullable<typeof item> => Boolean(item));
  }, [layer, selection.nodes]);
  const radius = Math.round(corners[0]?.value ?? 0);
  const max = Math.round(corners[0]?.max ?? 0);
  const hasNodes = selection.nodes.length > 0;
  const hasAnchors = selection.anchors.length > 0;
  const hasContours = selection.contourIds.length > 0 || hasNodes;
  const selectedPaths = new Set([...selection.contourIds,...selection.nodes.map(n=>n.contourId)]).size;
  const hasSelection = hasNodes || hasAnchors || hasContours;

  useEffect(() => {
    if (!cornerOpen && !alignOpen) return;
    const onDown = (event: PointerEvent) => {
      if (!railRef.current?.contains(event.target as Node)) {
        setCornerOpen(false);
        setAlignOpen(false);
      }
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      setCornerOpen(false);
      setAlignOpen(false);
    };
    window.addEventListener("pointerdown", onDown, true);
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("pointerdown", onDown, true);
      window.removeEventListener("keydown", onKey, true);
    };
  }, [cornerOpen, alignOpen]);

  const align = (action: AlignAction) => {
    if (hasAnchors && !hasNodes) {
      if (action.mode === "distribute") store.distributeSelectedAnchors(action.axis);
      else store.alignSelectedAnchors(action.axis, action.mode);
    } else if (hasNodes) {
      if (action.mode === "distribute") store.distributeSelectedNodes(action.axis);
      else store.alignSelectedNodes(action.axis, action.mode);
    }
  };

  return (
    <aside hidden={!hasSelection} className="path-rail" aria-label="路径与锚点工具" ref={railRef}>
      <div className="rail-group">
        <Tooltip label="平滑节点" description="把选中角点转换为平滑曲线节点。">
          <button className="rail-btn" disabled={!hasNodes} onClick={() => store.setSelectedNodeType("smooth")} aria-label="平滑节点">
            <Icon name="node-smooth" size={17} />
          </button>
        </Tooltip>
        <Tooltip label="直角节点" description="把选中节点转换为直角节点，并清除圆角。">
          <button className="rail-btn" disabled={!hasNodes} onClick={() => store.setSelectedNodeType("corner")} aria-label="直角节点">
            <Icon name="node-corner" size={17} />
          </button>
        </Tooltip>
        <Tooltip label="直线节点" description="清除两侧手柄，把相邻线段变成直线。">
          <button className="rail-btn" disabled={!hasNodes} onClick={() => store.setSelectedNodeType("line")} aria-label="直线节点">
            <Icon name="node-line" size={17} />
          </button>
        </Tooltip>
      </div>
      <div className="rail-sep" />
      <div className="rail-group">
        <Tooltip label="对齐与分布" description="对齐或分布选中的节点、路径或标记锚点。">
          <button
            className={`rail-btn ${alignOpen ? "active" : ""}`}
            disabled={!hasNodes && !hasAnchors}
            onClick={() => {
              setAlignOpen((value) => !value);
              setCornerOpen(false);
            }}
            aria-label="对齐与分布"
          >
            <Icon name="align-left" size={17} />
          </button>
        </Tooltip>
        <Tooltip label="圆角" description="设置选中尖角的圆角大小，或应用到本路径全部角。">
          <button
            className={`rail-btn ${cornerOpen ? "active" : ""}`}
            disabled={!corners.length}
            onClick={() => {
              setCornerOpen((value) => !value);
              setAlignOpen(false);
            }}
            aria-label="圆角"
          >
            <Icon name="spark" size={17} />
          </button>
        </Tooltip>
      </div>
      <div className="rail-sep" />
      <div className="rail-group">
        <Tooltip label="反转方向" description="反转选中路径的方向。">
          <button className="rail-btn" disabled={!hasContours} onClick={() => store.reverseSelectedContours()} aria-label="反转方向">
            <Icon name="path-reverse" size={17} />
          </button>
        </Tooltip>
        <Tooltip label="开/闭路径" description="切换选中路径的开放/闭合状态。">
          <button className="rail-btn" disabled={!hasContours} onClick={() => store.toggleContourClosed()} aria-label="开闭路径">
            <Icon name="path-open" size={17} />
          </button>
        </Tooltip>
        <Tooltip label="断开路径" description="在选中节点处断开路径。">
          <button
            className="rail-btn"
            disabled={!hasContours}
            onClick={() => {
              if (!store.breakSelectedPath()) store.toast("请选择开放路径中间的锚点，或闭合路径上的锚点", "info");
            }}
            aria-label="断开路径"
          >
            <Icon name="path-break" size={17} />
          </button>
        </Tooltip>
        <Tooltip label="删除选中" description="删除选中的节点、锚点或路径。">
          <button className="rail-btn danger" disabled={!hasSelection} onClick={() => store.deleteSelection()} aria-label="删除选中">
            <Icon name="trash" size={17} />
          </button>
        </Tooltip>
      </div>
      <div className="rail-group boolean-group" role="group" aria-label="布尔运算" hidden={selectedPaths<2}>
        <span>布尔运算</span>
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


      {cornerOpen ? (
        <div className="rail-popover corner-popover" role="dialog" aria-label="圆角设置">
          <div className="rail-popover-head">
            <strong>圆角</strong>
            <span>最大 {max}</span>
          </div>
          <NumberField
            label="大小"
            value={radius}
            onCommit={(value) => store.setSelectedCornerRadius(value)}
            min={0}
            max={max}
          />
          <button className="ghost-btn small" onClick={() => store.applyCornerRadiusToSelectedContours(radius)}>
            本路径全部角
          </button>
          <p className="hint">拖动画布上的圆角手柄，或按住 ⌥ 拖动角点。</p>
        </div>
      ) : null}

      {alignOpen ? (
        <div className="rail-popover align-popover" role="dialog" aria-label="对齐与分布">
          <div className="rail-popover-head">
            <strong>对齐 / 分布</strong>
            <span>{hasAnchors && !hasNodes ? "标记锚点" : "节点"}</span>
          </div>
          <div className="align-grid">
            {ALIGN_ACTIONS.map((action) => (
              <button
                key={`${action.axis}-${action.mode}`}
                className="align-btn"
                onClick={() => align(action)}
                disabled={action.mode === "distribute" ? (hasNodes ? selection.nodes.length < 3 : selection.anchors.length < 3) : false}
              >
                {action.label}
              </button>
            ))}
          </div>
        </div>
      ) : null}
    </aside>
  );
}
