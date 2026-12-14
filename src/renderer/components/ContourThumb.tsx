import React, { useEffect, useRef, useState } from "react";
import type { Contour } from "../../shared/types.ts";
import { contourBounds, contourSegments, unionBounds } from "../../core/geometry.ts";

export const ContourThumb = React.memo(function ContourThumb({
  contours,
  size = 34,
  color = "#dfe9f2",
  dim = false,
}: {
  contours: readonly Contour[];
  size?: number;
  color?: string;
  dim?: boolean;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    if (typeof IntersectionObserver === "undefined") {
      setVisible(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: "160px" },
    );
    observer.observe(canvas);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || !visible) return;
    const dpr = Math.min(2.5, window.devicePixelRatio || 1);
    canvas.width = Math.round(size * dpr);
    canvas.height = Math.round(size * dpr);
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, size, size);
    let bounds = { xMin: Infinity, yMin: Infinity, xMax: -Infinity, yMax: -Infinity, empty: true };
    for (const contour of contours) bounds = unionBounds(bounds, contourBounds(contour));
    if (bounds.empty) return;
    const pad = Math.max(2, size * 0.14);
    const bw = Math.max(1, bounds.xMax - bounds.xMin);
    const bh = Math.max(1, bounds.yMax - bounds.yMin);
    const scale = Math.min((size - pad * 2) / bw, (size - pad * 2) / bh);
    const ox = (size - bw * scale) / 2 - bounds.xMin * scale;
    const oy = (size + bh * scale) / 2 + bounds.yMin * scale;
    ctx.beginPath();
    for (const contour of contours) {
      const segments = contourSegments(contour);
      if (!segments.length) continue;
      const start = { x: ox + contour.nodes[0].x * scale, y: oy - contour.nodes[0].y * scale };
      ctx.moveTo(start.x, start.y);
      for (const seg of segments) {
        const d = { x: ox + seg.d.x * scale, y: oy - seg.d.y * scale };
        if (seg.line) ctx.lineTo(d.x, d.y);
        else {
          const c1 = { x: ox + seg.c1.x * scale, y: oy - seg.c1.y * scale };
          const c2 = { x: ox + seg.c2.x * scale, y: oy - seg.c2.y * scale };
          ctx.bezierCurveTo(c1.x, c1.y, c2.x, c2.y, d.x, d.y);
        }
      }
      if (contour.closed) ctx.closePath();
    }
    ctx.globalAlpha = dim ? 0.45 : 1;
    ctx.fillStyle = color;
    ctx.fill("nonzero");
    ctx.strokeStyle = color;
    ctx.globalAlpha = dim ? 0.3 : 0.9;
    ctx.lineWidth = 0.7;
    ctx.stroke();
  }, [visible, contours, size, color, dim]);
  return <canvas ref={ref} className="glyph-thumb-canvas" style={{ width: size, height: size }} />;
});
