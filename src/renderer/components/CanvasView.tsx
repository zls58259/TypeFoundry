import React, { useEffect, useRef } from "react";
import type { Vec2 } from "../../shared/types.ts";
import { displayGlyphName } from "../../core/model.ts";
import { useStore } from "../hooks.ts";
import { store } from "../store.ts";
import { CanvasController } from "../canvas/controller.ts";
import { canvasApi } from "../canvas/canvasApi.ts";
import { getReferenceGlyph } from "../referenceFont.ts";
import { Icon } from "./Controls.tsx";

export function CanvasView({
  onPickComponent,
  onOpenGlyph,
}: {
  onPickComponent: (world: Vec2) => void;
  onOpenGlyph: (name: string) => void;
}) {
  const holder = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const glyphName = useStore((s) => s.ui.currentGlyph);
  const glyph = useStore((s) => s.project.glyphs[s.ui.currentGlyph]);
  const master = useStore((s) =>
    s.project.masters.find((m) => m.id === s.ui.currentMasterId) ?? s.project.masters[0],
  );
  const upm = useStore((s) => s.project.font.unitsPerEm);
  const zoom = useStore((s) => s.ui.viewport.scale);
  const tool = useStore((s) => s.ui.tool);
  const project = useStore((s) => s.project);
  const showReference = useStore((s) => s.ui.showReference);
  const referenceSource = useStore((s) => s.ui.referenceSource);

  useEffect(() => {
    if (!canvas.current) return;
    const controller = new CanvasController(canvas.current, store, {
      onPickComponent,
      onOpenGlyph,
    });
    canvasApi.register(controller);
    return () => {
      canvasApi.register(null);
      controller.dispose();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const referenceKey = glyph
    ? `${glyph.name}:${glyph.unicodes.join(",")}:${glyph.category}:${upm}:${referenceSource}:${showReference}`
    : `none:${upm}:${referenceSource}:${showReference}`;

  useEffect(() => {
    let cancelled = false;
    if (!showReference) {
      canvasApi.setReference(null);
      store.setUI({ referenceStatus: "idle" });
      return () => {
        cancelled = true;
      };
    }
    const current = project.glyphs[store.getState().ui.currentGlyph];
    if (!current || !current.unicodes.length || current.name === ".notdef") {
      canvasApi.setReference(null);
      store.setUI({ referenceStatus: "missing" });
      return () => {
        cancelled = true;
      };
    }
    canvasApi.setReference(null);
    store.setUI({ referenceStatus: "loading" });
    void getReferenceGlyph(project, current, referenceSource)
      .then((reference) => {
        if (cancelled) return;
        canvasApi.setReference(reference);
        store.setUI({ referenceStatus: reference ? "ready" : "missing" });
      })
      .catch(() => {
        if (cancelled) return;
        canvasApi.setReference(null);
        store.setUI({ referenceStatus: "error" });
      });
    return () => {
      cancelled = true;
    };
    // project changes are intentionally excluded: reference only depends on glyph identity/metrics/source.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [referenceKey]);

  return (
    <div className="canvas-wrap" ref={holder}>
      <div className="canvas-hud">
        <span className="hud-chip">UPM {upm}</span>
        <span className="hud-chip">{master ? `${master.name} ${master.weight}` : ""}</span>
        <span className="hud-chip accent">{glyph ? displayGlyphName(glyph) : glyphName}</span>
        <span className="hud-chip">{glyph?.category ?? ""}</span>
      </div>
      <canvas ref={canvas} className="glyph-canvas" />
      <div className="canvas-tools">
        <span className="canvas-hint">
          {tool === "pen"
            ? "钢笔：点击加点 / 拖拽出弧线 / 点开放轮廓末端继续 / 点起点闭合 / Shift 约束 45° / Delete 删上一点"
            : tool === "anchor"
              ? "锚点：单击路径选中 / 拖线段弯曲 / 拖内部移动路径 / 双击线段加点 / 双击锚点切换平滑直角 / Shift 多选 / Esc 退出"
              : tool === "mark"
                ? "标记：点击添加/拖动标记锚点；拖动中 Shift 约束轴向；Shift 点击多选"
                : tool === "component"
                  ? "组件：点击画布放置引用字形"
                  : "选择：点路径选中并拖动 / 双击路径进入锚点编辑 / 空格拖拽平移"}
        </span>
        <button className="icon-btn" aria-label="缩小" onClick={()=>canvasApi.zoomOut()}><Icon name="minus" size={14}/></button>
        <span className="zoom-label">{Math.round(zoom * 100)}%</span>
        <button className="icon-btn" aria-label="放大" onClick={()=>canvasApi.zoomIn()}><Icon name="plus" size={14}/></button>
        <button className="floating-btn" onClick={() => canvasApi.fit()}>
          <Icon name="fit" size={13} /> 适配
        </button>
      </div>
    </div>
  );
}
