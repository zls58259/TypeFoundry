import React, { useMemo } from "react";
import type { Contour } from "../../shared/types.ts";
import { contourBounds, unionBounds } from "../../core/geometry.ts";
import { isRoundableCorner, maxCornerRadius } from "../../core/cornerRounding.ts";
import { useStore } from "../hooks.ts";
import { store } from "../store.ts";
import { NumberField } from "./Controls.tsx";
import { Icon } from "./Controls.tsx";
import { info } from "../toolDescriptions.ts";

const SHAPE_TOOLS = new Set(["rectangle", "ellipse", "polygon", "line"]);
const TOOL_ICON: Record<string, string> = {
  select: "select",
  pen: "pen",
  anchor: "nodes",
  mark: "anchor",
  component: "component",
  rectangle: "rectangle",
  ellipse: "ellipse",
  polygon: "polygon",
  line: "line",
};

export function ToolOptionsBar() {
  const tool = useStore((s) => s.ui.tool);
  const selection = useStore((s) => s.ui.selection);
  const layer = useStore((s) => {
    const glyph = s.project.glyphs[s.ui.currentGlyph];
    return glyph?.layers[s.ui.currentMasterId];
  });
  const settings = useStore((s) => s.ui.shapeSettings);
  const preview = useStore((s) => s.ui.shapePreview);
  const cursor = useStore((s) => s.ui.tool==="pen" || s.ui.tool==="mark" ? s.ui.cursor : null);
  const shapeMode = SHAPE_TOOLS.has(tool);
  const toolInfo = info(tool);

  const selected = useMemo(() => {
    if (!layer) return { contours: [] as Contour[], nodeCount: 0, bounds: null as ReturnType<typeof contourBounds> | null, corners: [] as { contour: Contour; index: number }[] };
    const contourIds = new Set(selection.contourIds);
    for (const ref of selection.nodes) contourIds.add(ref.contourId);
    const contours = layer.contours.filter((contour) => contourIds.has(contour.id));
    let bounds = null as ReturnType<typeof contourBounds> | null;
    for (const contour of contours) {
      const b = contourBounds(contour);
      bounds = bounds ? unionBounds(bounds, b) : b;
    }
    const corners: { contour: Contour; index: number }[] = [];
    for (const ref of selection.nodes) {
      const contour = layer.contours.find((item) => item.id === ref.contourId);
      if (contour && isRoundableCorner(contour, ref.index)) corners.push({ contour, index: ref.index });
    }
    return { contours, nodeCount: selection.nodes.length, bounds, corners };
  }, [layer, selection]);

  const primary = useMemo(() => {
    if (!layer || !selection.nodes.length) return null;
    const ref = selection.nodes[0];
    return layer.contours.find((contour) => contour.id === ref.contourId)?.nodes[ref.index] ?? null;
  }, [layer, selection.nodes]);
  const cornerRadius = Math.round(selected.corners[0]?.contour.nodes[selected.corners[0].index].cornerRadius ?? 0);
  const cornerMax = selected.corners[0]
    ? Math.round(maxCornerRadius(selected.corners[0].contour, selected.corners[0].index))
    : 0;
  const previewW = preview ? Math.round(preview.bounds.xMax - preview.bounds.xMin) : null;
  const previewH = preview ? Math.round(preview.bounds.yMax - preview.bounds.yMin) : null;

  return (
    <div className="tool-options" role="toolbar" aria-label="工具参数">
      <div className="opt-tool-name">
        <Icon name={TOOL_ICON[tool] ?? "info"} size={14} />
        <strong>{selected.contours.length && !shapeMode ? selected.nodeCount===1 ? "节点属性" : "路径变换" : toolInfo.label}</strong>
        {toolInfo.shortcut ? <kbd>{toolInfo.shortcut}</kbd> : null}
      </div>
      <span className="opt-sep" />

      {shapeMode ? (
        <>
          <NumberField
            label="W"
            value={settings.width}
            onCommit={(value) => store.setShapeSettings({ width: Math.max(1, Math.round(value)) })}
            min={1}
          />
          <NumberField
            label="H"
            value={settings.height}
            onCommit={(value) => store.setShapeSettings({ height: Math.max(1, Math.round(value)) })}
            min={1}
          />
          {tool === "rectangle" ? (
            <NumberField
              label="R"
              value={settings.rectRadius}
              onCommit={(value) => store.setShapeSettings({ rectRadius: Math.max(0, Math.round(value)) })}
              min={0}
            />
          ) : null}
          {tool === "polygon" ? (
            <NumberField
              label="Sides"
              value={settings.polygonSides}
              onCommit={(value) => store.setShapeSettings({ polygonSides: Math.min(24, Math.max(3, Math.round(value))) })}
              min={3}
              max={24}
            />
          ) : null}
          {tool === "line" ? (
            <NumberField
              label="T"
              value={settings.lineThickness}
              onCommit={(value) => store.setShapeSettings({ lineThickness: Math.max(1, Math.round(value)) })}
              min={1}
            />
          ) : null}
          {previewW != null && previewH != null ? (
            <span className="opt-readout">实时 {previewW} × {previewH}</span>
          ) : null}
          <span className="opt-hint">拖拽创建 · Shift 等比 · ⌥ 从中心</span>
        </>
      ) : tool === "select" || tool === "anchor" ? (
        <>
          {selected.bounds && <>
            <div className="selection-fields">
              {(["x","y"] as const).map(axis=>{
                const origin = primary ? primary[axis] : axis==="x"?selected.bounds!.xMin:selected.bounds!.yMin;
                return <NumberField key={axis} label={axis.toUpperCase()} value={Number(origin.toFixed(2))}
                  onCommit={n=>{if(n!==Number(origin.toFixed(2)))store.nudgeSelected(axis==="x"?n-origin:0,axis==="y"?n-origin:0)}} />;
              })}
            </div>
            {primary && selection.nodes.length===1 ?
              <div className="node-details">
                <b>{primary.type==="smooth"?"平滑节点":"角节点"}</b>
                <span>入柄 {Math.round(primary.inX)}, {Math.round(primary.inY)}</span>
                <span>出柄 {Math.round(primary.outX)}, {Math.round(primary.outY)}</span>
              </div> :
              <span className="opt-readout">W {Math.round(selected.bounds.xMax-selected.bounds.xMin)}　H {Math.round(selected.bounds.yMax-selected.bounds.yMin)}　{selected.nodeCount} 节点</span>}
          </>}
          {selected.corners.length ? (
            <>

              <NumberField
                label="圆角"
                value={cornerRadius}
                onCommit={(value) => store.setSelectedCornerRadius(value)}
                min={0}
                max={cornerMax}
              />
              <span className="opt-hint">圆角最大 {cornerMax}</span>
            </>
          ) : null}
          {selected.contours.length > 1 ? <span className="opt-hint">{selected.contours.length} 条路径</span> : null}
        </>
      ) : tool === "pen" ? (
        <>
          <span className="opt-label">X</span>
          <span className="opt-value">{cursor ? Math.round(cursor.x) : "—"}</span>
          <span className="opt-label">Y</span>
          <span className="opt-value">{cursor ? Math.round(cursor.y) : "—"}</span>
          <span className="opt-hint">点击加点 / 拖拽出弧线 / Shift 约束 45°</span>
        </>
      ) : tool === "mark" ? (
        <>
          <span className="opt-label">X</span>
          <span className="opt-value">{cursor ? Math.round(cursor.x) : "—"}</span>
          <span className="opt-label">Y</span>
          <span className="opt-value">{cursor ? Math.round(cursor.y) : "—"}</span>
          <span className="opt-hint">点击放置标记锚点 · Shift 多选</span>
        </>
      ) : (
        <span className="opt-hint">点击画布放置组件引用；双击组件打开被引用字形。</span>
      )}
    </div>
  );
}
