import React, { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { clampTooltipPosition, type TooltipPosition } from "../tooltipPosition.ts";

export function Tooltip({
  label,
  shortcut,
  description,
  children,
  gap = 8,
}: {
  label: string;
  shortcut?: string;
  description?: string;
  children: React.ReactElement;
  gap?: number;
}) {
  const id = useId();
  const anchorRef = useRef<HTMLSpanElement>(null);
  const tipRef = useRef<HTMLDivElement>(null);
  const showTimer = useRef<number | null>(null);
  const closeTimer = useRef<number | null>(null);
  const [open, setOpen] = useState(false);
  const [ready, setReady] = useState(false);
  const [position, setPosition] = useState<TooltipPosition>({ top: 0, left: 0, placement: "bottom" });

  const clearTimers = useCallback(() => {
    if (showTimer.current != null) window.clearTimeout(showTimer.current);
    if (closeTimer.current != null) window.clearTimeout(closeTimer.current);
    showTimer.current = null;
    closeTimer.current = null;
  }, []);

  const hide = useCallback(() => {
    clearTimers();
    setOpen(false);
    setReady(false);
  }, [clearTimers]);

  const scheduleShow = useCallback(() => {
    clearTimers();
    showTimer.current = window.setTimeout(() => {
      showTimer.current = null;
      setOpen(true);
    }, 180);
  }, [clearTimers]);

  const scheduleHide = useCallback(() => {
    clearTimers();
    closeTimer.current = window.setTimeout(() => {
      closeTimer.current = null;
      hide();
    }, 40);
  }, [clearTimers, hide]);

  useLayoutEffect(() => {
    if (!open) return;
    const anchor = anchorRef.current;
    const tip = tipRef.current;
    if (!anchor || !tip) return;
    const rect = anchor.getBoundingClientRect();
    const next = clampTooltipPosition(
      { left: rect.left, top: rect.top, width: rect.width, height: rect.height, right: rect.right, bottom: rect.bottom },
      { width: tip.offsetWidth, height: tip.offsetHeight },
      { width: window.innerWidth, height: window.innerHeight },
      gap,
    );
    setPosition(next);
    setReady(true);
  }, [open, gap]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      hide();
    };
    const onViewport = () => hide();
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("scroll", onViewport, true);
    window.addEventListener("resize", onViewport);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("scroll", onViewport, true);
      window.removeEventListener("resize", onViewport);
    };
  }, [open, hide]);

  useEffect(() => () => clearTimers(), [clearTimers]);

  const child = React.cloneElement(children, {
    "aria-describedby": open ? id : undefined,
  } as Record<string, unknown>);

  return (
    <>
      <span
        ref={anchorRef}
        className="app-tooltip-anchor"
        onPointerEnter={scheduleShow}
        onPointerLeave={scheduleHide}
        onFocus={scheduleShow}
        onBlur={scheduleHide}
        onPointerDown={hide}
      >
        {child}
      </span>
      {open
        ? createPortal(
            <div
              ref={tipRef}
              id={id}
              role="tooltip"
              className={`app-tooltip app-tooltip-${position.placement} ${ready ? "ready" : ""}`}
              style={{ top: position.top, left: position.left }}
            >
              <div className="app-tooltip-head">
                <strong>{label}</strong>
                {shortcut ? <kbd>{shortcut}</kbd> : null}
              </div>
              {description ? <div className="app-tooltip-desc">{description}</div> : null}
              <span className="app-tooltip-arrow" aria-hidden="true" />
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
