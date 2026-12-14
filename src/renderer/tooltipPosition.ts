export type TooltipAnchor = {
  left: number;
  top: number;
  width: number;
  height: number;
  right: number;
  bottom: number;
};

export type TooltipPosition = {
  top: number;
  left: number;
  placement: "top" | "bottom";
};

/** Clamp a tooltip under an anchor, flipping above if the viewport is tight. */
export function clampTooltipPosition(
  anchor: TooltipAnchor,
  tip: { width: number; height: number },
  viewport: { width: number; height: number },
  gap = 8,
): TooltipPosition {
  let placement: "top" | "bottom" = "bottom";
  let top = anchor.bottom + gap;
  if (top + tip.height > viewport.height - gap && anchor.top - gap - tip.height >= gap) {
    placement = "top";
    top = anchor.top - gap - tip.height;
  }
  top = Math.min(Math.max(gap, top), Math.max(gap, viewport.height - tip.height - gap));
  let left = anchor.left + anchor.width / 2 - tip.width / 2;
  left = Math.min(Math.max(gap, left), Math.max(gap, viewport.width - tip.width - gap));
  return { top, left, placement };
}
