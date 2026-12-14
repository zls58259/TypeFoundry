import React, { useEffect, useRef, useState } from "react";
import { store } from "../store.ts";

export function KerningValueInput({
  left,
  right,
  masterId,
  value,
  className = "",
  ariaLabel,
  onValueChange,
}: {
  left: string;
  right: string;
  masterId: string;
  value: number;
  className?: string;
  ariaLabel?: string;
  onValueChange?: (value: number) => void;
}) {
  const [draft, setDraft] = useState(String(value));
  const [focused, setFocused] = useState(false);
  const editing = useRef(false);
  const cancelNextBlur = useRef(false);

  useEffect(() => {
    if (!focused) setDraft(String(value));
  }, [value, focused]);

  useEffect(
    () => () => {
      if (editing.current) {
        editing.current = false;
        store.commitTransaction();
      }
    },
    [],
  );

  const start = () => {
    if (editing.current) return;
    editing.current = true;
    setFocused(true);
    store.beginTransaction("调整字偶间距");
  };

  const finish = (nextDraft: string, commit = true) => {
    if (commit) {
      const next = Number(nextDraft);
      if (nextDraft.trim() !== "" && Number.isFinite(next)) {
        store.setKerning(left, right, masterId, next, { history: false });
        onValueChange?.(Math.round(next));
      }
    }
    if (editing.current) {
      editing.current = false;
      store.commitTransaction();
    }
    setFocused(false);
    setDraft(String(value));
  };

  return (
    <input
      className={`kern-input mono ${className}`}
      type="text"
      inputMode="numeric"
      value={draft}
      aria-label={ariaLabel ?? `字偶间距 ${left} ${right}`}
      onFocus={start}
      onChange={(event) => {
        const next = event.target.value;
        if (!/^-?\d*$/.test(next)) return;
        setDraft(next);
        const parsed = Number(next);
        if (next.trim() !== "" && next !== "-" && Number.isFinite(parsed)) {
          store.setKerning(left, right, masterId, parsed, { history: false });
          onValueChange?.(Math.round(parsed));
        }
      }}
      onBlur={(event) => {
        if (cancelNextBlur.current) {
          cancelNextBlur.current = false;
          setFocused(false);
          return;
        }
        finish(event.target.value);
      }}
      onKeyDown={(event) => {
        if (event.key === "Enter") {
          event.currentTarget.blur();
        } else if (event.key === "Escape") {
          event.preventDefault();
          const current = value;
          if (editing.current) {
            editing.current = false;
            store.cancelTransaction();
          }
          setDraft(String(current));
          cancelNextBlur.current = true;
          event.currentTarget.blur();
        } else if (event.key === "ArrowUp" || event.key === "ArrowDown") {
          event.preventDefault();
          const direction = event.key === "ArrowUp" ? 1 : -1;
          const step = event.shiftKey ? 10 : 1;
          const next = Math.round((Number(draft) || 0) + direction * step);
          setDraft(String(next));
          if (editing.current) store.setKerning(left, right, masterId, next, { history: false });
          onValueChange?.(next);
        }
        event.stopPropagation();
      }}
    />
  );
}
