import type { Contour, Glyph, Project } from "../shared/types.ts";
import { contourSegments } from "../core/geometry.ts";
import { isDrawn } from "../core/library.ts";

function traceContour(ctx: CanvasRenderingContext2D, contour: Contour): void {
  const first = contour.nodes[0];
  if (!first) return;
  ctx.moveTo(first.x, first.y);
  for (const seg of contourSegments(contour)) {
    if (seg.line) ctx.lineTo(seg.d.x, seg.d.y);
    else ctx.bezierCurveTo(seg.c1.x, seg.c1.y, seg.c2.x, seg.c2.y, seg.d.x, seg.d.y);
  }
  if (contour.closed) ctx.closePath();
}

/**
 * Render up to six designed examples as a white-on-black PNG montage.
 * This is only created after the user explicitly opts into sending sample images.
 */
export function renderStyleMontage(project: Project, glyphs: Glyph[], masterId: string): string | null {
  const examples = glyphs
    .filter((glyph) => isDrawn(glyph, masterId) && glyph.unicodes.length && glyph.name !== ".notdef")
    .slice(0, 6);
  if (!examples.length) return null;
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.fillStyle = "#090c10";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const cols = 3;
  const rows = 2;
  const cellW = canvas.width / cols;
  const cellH = canvas.height / rows;
  const upm = project.font.unitsPerEm;
  const scale = Math.min((cellW - 28) / upm, (cellH - 38) / upm);

  examples.forEach((glyph, index) => {
    const layer = glyph.layers[masterId];
    if (!layer?.contours.length) return;
    const col = index % cols;
    const row = Math.floor(index / cols);
    const cellX = col * cellW;
    const cellY = row * cellH;
    const baseline = cellY + cellH - 22;
    const advance = layer.width > 0 ? layer.width : upm;
    const tx = cellX + (cellW - advance * scale) / 2;
    ctx.save();
    ctx.setTransform(scale, 0, 0, -scale, tx, baseline);
    ctx.beginPath();
    for (const contour of layer.contours) traceContour(ctx, contour);
    ctx.fillStyle = "#f5f9ff";
    ctx.fill("evenodd");
    ctx.restore();

    ctx.save();
    ctx.fillStyle = "#8da0b3";
    ctx.font = "16px -apple-system, BlinkMacSystemFont, sans-serif";
    ctx.textAlign = "center";
    const label = glyph.unicodes.length ? String.fromCodePoint(glyph.unicodes[0]) : glyph.name;
    ctx.fillText(label, cellX + cellW / 2, cellY + cellH - 4);
    ctx.restore();
  });
  return canvas.toDataURL("image/png");
}
