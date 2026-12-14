export type KerningPreviewLayout = {
  scale: number;
  leftX: number;
  rightX: number;
  baseline: number;
  extent: number;
};

/**
 * Fit a two-glyph kerning pair into a canvas while keeping font units consistent.
 * Negative kerning overlaps the glyphs rather than shrinking the visual extent.
 */
export function kerningPreviewLayout(
  leftWidth: number,
  rightWidth: number,
  value: number,
  upm: number,
  width: number,
  height: number,
  padding = 22,
): KerningPreviewLayout {
  const rightOrigin = leftWidth + value;
  const minX = Math.min(0, rightOrigin);
  const maxX = Math.max(leftWidth, rightOrigin + rightWidth);
  const extent = Math.max(1, maxX - minX);
  const scale = Math.min(
    Math.max(1, width - padding * 2) / extent,
    Math.max(1, height - padding * 2) / Math.max(1, upm),
  );
  const offset = (width - extent * scale) / 2;
  const leftX = offset + (0 - minX) * scale;
  const rightX = offset + (rightOrigin - minX) * scale;
  const usedHeight = Math.max(1, upm) * scale;
  const baseline = padding + (Math.max(0, height - padding * 2 - usedHeight) / 2) + usedHeight;
  return { scale, leftX, rightX, baseline, extent };
}
