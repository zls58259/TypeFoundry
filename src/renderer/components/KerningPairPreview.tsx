import {ink} from "../theme.ts";
import React, { useEffect, useRef } from "react";
import type { Project } from "../../shared/types.ts";
import { contourBounds, contourSegments, unionBounds } from "../../core/geometry.ts";
import { resolvedContours } from "../canvas/render.ts";
import { kerningPreviewLayout } from "../kerningLayout.ts";


const H = 240;

function trace(ctx: CanvasRenderingContext2D, contours: ReturnType<typeof resolvedContours>["own"]): void {
  for (const contour of contours) {
    if (!contour.nodes.length) continue;
    const first = contour.nodes[0];
    ctx.moveTo(first.x, first.y);
    for (const segment of contourSegments(contour)) {
      if (segment.line) ctx.lineTo(segment.d.x, segment.d.y);
      else ctx.bezierCurveTo(segment.c1.x, segment.c1.y, segment.c2.x, segment.c2.y, segment.d.x, segment.d.y);
    }
    if (contour.closed) ctx.closePath();
  }
}

export function KerningPairPreview({
  project,
  masterId,
  left,
  right,
  value,
  theme,
}: {
  project: Project;
  masterId: string;
  left: string;
  right: string;
  value: number;
  theme: "dark" | "light";
}) {
  const ref = useRef<HTMLCanvasElement>(null);

  const [W,setWidth]=React.useState(620);
  useEffect(()=>{
    const observer=new ResizeObserver(([entry])=>setWidth(Math.max(1,Math.round(entry.contentRect.width))));
    observer.observe(ref.current!);
    return ()=>observer.disconnect();
  },[]);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);

    const foreground = theme === "light" ? "#1c2a36" : "#e7eef6";
    const guide = theme === "light" ? "#c3d2df" : "#344352";
    const soft = theme === "light" ? "#566370" : "#8194a6";
    const accent = ink[theme].accent;
    const warn = theme === "light" ? "#b45309" : "#f5b455";
    const leftGlyph = project.glyphs[left];
    const rightGlyph = project.glyphs[right];
    const upm = project.font.unitsPerEm;
    const leftResolved = leftGlyph ? resolvedContours(project, leftGlyph, masterId) : { own: [], components: [] };
    const rightResolved = rightGlyph ? resolvedContours(project, rightGlyph, masterId) : { own: [], components: [] };
    const leftContours = [...leftResolved.own, ...leftResolved.components.map((item) => item.contour)];
    const rightContours = [...rightResolved.own, ...rightResolved.components.map((item) => item.contour)];
    let leftBounds = { xMin: Infinity, yMin: Infinity, xMax: -Infinity, yMax: -Infinity, empty: true };
    for (const contour of leftContours) leftBounds = unionBounds(leftBounds, contourBounds(contour));
    let rightBounds = { xMin: Infinity, yMin: Infinity, xMax: -Infinity, yMax: -Infinity, empty: true };
    for (const contour of rightContours) rightBounds = unionBounds(rightBounds, contourBounds(contour));
    const leftWidth = leftGlyph?.layers[masterId]?.width || (leftBounds.empty ? upm * 0.5 : leftBounds.xMax - leftBounds.xMin);
    const rightWidth = rightGlyph?.layers[masterId]?.width || (rightBounds.empty ? upm * 0.5 : rightBounds.xMax - rightBounds.xMin);
    const layout = kerningPreviewLayout(leftWidth, rightWidth, value, upm, W, H, 26);

    ctx.strokeStyle = guide;
    ctx.lineWidth = 1;
    for (const y of [0, project.font.xHeight, project.font.capHeight, project.font.ascender]) {
      const sy = layout.baseline - y * layout.scale;
      ctx.globalAlpha = y === 0 ? 0.8 : 0.25;
      ctx.beginPath();
      ctx.moveTo(20, sy);
      ctx.lineTo(W - 20, sy);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    ctx.fillStyle = foreground;
    // Match the editor: overlapping strokes add ink, reversed counters subtract it.
    // Keep glyphs separate so negative kerning cannot cancel one glyph against the other.
    for (const [origin, contours] of [[layout.leftX, leftContours], [layout.rightX, rightContours]] as const) {
      ctx.save();
      ctx.translate(origin, layout.baseline);
      ctx.scale(layout.scale, -layout.scale);
      ctx.beginPath();
      trace(ctx, contours);
      ctx.fill("nonzero");
      ctx.restore();
    }

    // advance / origin guides and kerning interval
    const leftAdvanceX = layout.leftX + leftWidth * layout.scale;
    const rightEndX = layout.rightX + rightWidth * layout.scale;
    ctx.strokeStyle = guide;
    ctx.setLineDash([3, 4]);
    for (const x of [layout.leftX, leftAdvanceX, layout.rightX, rightEndX]) {
      ctx.beginPath();
      ctx.moveTo(x, 22);
      ctx.lineTo(x, H - 18);
      ctx.stroke();
    }
    ctx.setLineDash([]);
    ctx.strokeStyle = value < 0 ? warn : accent;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(leftAdvanceX, H - 28);
    ctx.lineTo(layout.rightX, H - 28);
    ctx.stroke();

    ctx.font = "10px 'SF Mono', Menlo, monospace";
    ctx.fillStyle = soft;
    ctx.textBaseline = "top";
    ctx.fillText(`${leftGlyph ? left : "?"}  advance ${Math.round(leftWidth)}`, 22, 10);
    ctx.fillStyle = value < 0 ? warn : accent;
    ctx.textAlign = "center";
    ctx.fillText(`kern ${value >= 0 ? "+" : ""}${Math.round(value)}`, (leftAdvanceX + layout.rightX) / 2, H - 16);
    ctx.textAlign = "right";
    ctx.fillStyle = soft;
    ctx.fillText(`${rightGlyph ? right : "?"}  ${Math.round(rightWidth)}`, W - 22, 10);
  }, [project, masterId, left, right, value, theme, W]);

  return (
    <canvas
      ref={ref}
      className="kern-pair-canvas"
      style={{ width: "100%", height: H, display: "block" }}
      role="img"
      aria-label={`字偶预览 ${left} ${right}，间距 ${value} 单位`}
    />
  );
}
