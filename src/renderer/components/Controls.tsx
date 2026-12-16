import React, { useEffect, useRef, useState } from "react";

export function Icon({ name, size = 16 }: { name: string; size?: number }) {
  const paths: Record<string, React.ReactNode> = {
    northEast: <path d="M3 15 15 3M4 3h11v11"/>,
    settings: <><path d="M2 5h4m4 0h6M2 13h7m4 0h3"/><circle cx="8" cy="5" r="2"/><circle cx="11" cy="13" r="2"/></>,
    help: <><circle cx="9" cy="9" r="7.5"/><path d="M6.6 6.7a2.4 2.4 0 1 1 3.4 2.2q-1 .4-1 1.6M9 13v.1"/></>,
    sidebar: <><rect x="1.5" y="2.5" width="15" height="13" rx="2.5"/><path d="M6.5 3v12"/></>,
    inspector: <><rect x="1.5" y="2.5" width="15" height="13" rx="2.5"/><path d="M11.5 3v12"/></>,
    focus: <path d="M2 7V3h4M12 3h4v4M16 11v4h-4M6 15H2v-4"/>,
    more: <>{[3,9,15].map(x=><circle key={x} cx={x} cy="9" r="1" fill="currentColor"/>)}</>,
    select: <path d="M3 1.75 15.75 9l-6 1.4L7 16Z" fill="currentColor"/>,
    pen: <><path d="M2 2 12 4.5l2 6.25L10.75 14 4.5 12ZM2 2l4.5 4.5m2.75 9L15.5 9.25"/><circle cx="7.6" cy="7.6" r="1.5"/></>,
    anchor: (
      <>
        <circle cx="9" cy="3.6" r="1.8" />
        <path d="M9 5.4V15M4.2 10.5c.6 2.8 2.4 4.5 4.8 4.5s4.2-1.7 4.8-4.5" />
      </>
    ),
    nodes: <><path d="M2 15C2 8 8 3 15 3M2 3h11"/><rect x="6.5" y="4.25" width="4" height="4" rx=".5" fill="var(--panel)"/><circle cx="15" cy="3" r="1.5"/></>,
    frame: (
      <>
        <path d="M3 6V3h3M12 3h3v3M15 12v3h-3M6 15H3v-3" />
        <rect x="6" y="6" width="6" height="6" rx="0.5" strokeDasharray="1.5 2" />
      </>
    ),
    ghost: (
      <>
        <path d="M3 15V6.5a3 3 0 0 1 3-3h6a3 3 0 0 1 3 3V15l-2-1.2-2 1.2-2-1.2-2 1.2-2-1.2z" />
        <path d="M6 7h6M6 10h4" opacity="0.55" />
      </>
    ),
    sparkles: (
      <>
        <path d="m9 2 1.1 3.4L13.5 6.5l-3.4 1.1L9 11 7.9 7.6 4.5 6.5l3.4-1.1z" />
        <path d="m14 10 .7 2.3 2.3.7-2.3.7L14 16l-.7-2.3-2.3-.7 2.3-.7z" />
      </>
    ),
    component: (
      <>
        <rect x="2.5" y="2.5" width="7" height="7" rx="1" />
        <rect x="8.5" y="8.5" width="7" height="7" rx="1" />
      </>
    ),
    grid: (
      <>
        <rect x="2.5" y="2.5" width="13" height="13" rx="1.5" />
        <path d="M6.8 2.5v13M11.2 2.5v13M2.5 6.8h13M2.5 11.2h13" />
      </>
    ),
    eye: (
      <>
        <path d="M1.5 9S4.3 4 9 4s7.5 5 7.5 5-2.8 5-7.5 5-7.5-5-7.5-5z" />
        <circle cx="9" cy="9" r="2.2" />
      </>
    ),
    eyeOff: (
      <>
        <path d="M1.5 9S4.3 4 9 4c1.5 0 2.8.5 4 1.2M16.5 9s-2.8 5-7.5 5c-1.3 0-2.5-.3-3.5-.9" />
        <path d="m3 3 12 12" />
      </>
    ),
    search: (
      <>
        <circle cx="7.8" cy="7.8" r="4.8" />
        <path d="m11.5 11.5 3.8 3.8" />
      </>
    ),
    export: (
      <>
        <path d="M9 11.5V2.2M5.7 5.4 9 2.1l3.3 3.3" />
        <path d="M2.8 10.8v3.4c0 .8.6 1.5 1.4 1.5h9.6c.8 0 1.4-.7 1.4-1.5v-3.4" />
      </>
    ),
    import: (
      <>
        <path d="M9 2.2v9.3M5.7 8.2 9 11.5l3.3-3.3" />
        <path d="M2.8 10.8v3.4c0 .8.6 1.5 1.4 1.5h9.6c.8 0 1.4-.7 1.4-1.5v-3.4" />
      </>
    ),
    fit: <path d="M3 6.5V3h3.5M12 3h3v3.5M15 11.5V15h-3.5M6.5 15H3v-3.5" />,
    plus: <path d="M9 3v12M3 9h12" />,
    minus: <path d="M3 9h12" />,
    chevron: <path d="m7 4 5 5-5 5" />,
    close: <path d="m4.5 4.5 9 9M13.5 4.5l-9 9" />,
    master: (
      <>
        <circle cx="9" cy="9" r="6.5" />
        <path d="M9 2.5v13M2.5 9h13" />
      </>
    ),
    list: <path d="M3 4.5h12M3 9h12M3 13.5h12" />,
    kerning: (
      <>
        <path d="M3 13.5 7.5 4l4.5 9.5M4.5 10.5h6M12.5 4v9.5" />
      </>
    ),
    spark: <path d="m9 2 1.7 4.6L15.5 8l-4.8 1.4L9 14l-1.7-4.6L2.5 8l4.8-1.4z" />,
    command: (
      <>
        <path d="M6.5 3.5A2.5 2.5 0 1 0 4 6h10a2.5 2.5 0 1 0-2.5-2.5v9A2.5 2.5 0 1 0 14 15H4a2.5 2.5 0 1 0 2.5-2.5z" />
      </>
    ),
    dot: <circle cx="9" cy="9" r="2" fill="currentColor" stroke="none" />,
    save: (
      <>
        <path d="M3 3h9.5L15 5.5V15H3z" />
        <path d="M6 3v4h6V3M6 15v-4.5h6.5V15" />
      </>
    ),
    folder: <path d="M2.5 4.5h5l1.5 2h6.5v7.5h-13z" />,
    info: (
      <>
        <circle cx="9" cy="9" r="6.5" />
        <path d="M9 8v4M9 5.7v.1" />
      </>
    ),
    sun: (
      <>
        <circle cx="9" cy="9" r="3.2" />
        <path d="M9 1.5v2M9 14.5v2M1.5 9h2M14.5 9h2M3.7 3.7l1.4 1.4M12.9 12.9l1.4 1.4M14.3 3.7l-1.4 1.4M5.1 12.9l-1.4 1.4" />
      </>
    ),
    moon: <path d="M14.5 11.3A6 6 0 0 1 6.7 3.5a6 6 0 1 0 7.8 7.8z" />,
    trash: (
      <>
        <path d="M3 5h12M7 5V3.5h4V5M4.5 5l.7 10h7.6l.7-10M7.5 8v4M10.5 8v4" />
      </>
    ),
    copy: (
      <>
        <rect x="6" y="6" width="8" height="9" rx="1" />
        <path d="M4 12V4h8" />
      </>
    ),
    rectangle: <rect x="2.5" y="4" width="13" height="10" rx="0.8" />,
    ellipse: <ellipse cx="9" cy="9" rx="6.5" ry="4.6" />,
    polygon: <path d="m9 2 6 4.4-2.3 7.1H5.3L3 6.4z" />,
    line: (
      <>
        <path d="m3 14 12-10" />
        <circle cx="3" cy="14" r="1.3" />
        <circle cx="15" cy="4" r="1.3" />
      </>
    ),
    "boolean-union": (
      <>
        <rect x="2.5" y="5.5" width="8" height="8" rx="1" />
        <rect x="7.5" y="2.5" width="8" height="8" rx="1" />
      </>
    ),
    "boolean-subtract": (
      <>
        <rect x="2.5" y="4.5" width="10" height="9" rx="1" />
        <path d="M8 4.5h4.5V9" />
        <path d="M8 9h4.5v4.5" opacity="0.55" />
      </>
    ),
    "boolean-intersect": (
      <>
        <rect x="2.5" y="4.5" width="8" height="8" rx="1" />
        <rect x="7.5" y="5.5" width="8" height="8" rx="1" opacity="0.55" />
      </>
    ),
    "boolean-exclude": (
      <>
        <rect x="2.5" y="4.5" width="8" height="8" rx="1" />
        <rect x="7.5" y="5.5" width="8" height="8" rx="1" strokeDasharray="2 2" />
      </>
    ),
    "node-smooth": (
      <>
        <path d="M3 12c2-6 10 0 12-6" />
        <circle cx="3" cy="12" r="1.4" />
        <circle cx="15" cy="6" r="1.4" />
      </>
    ),
    "node-corner": (
      <>
        <path d="M3 13 9 5l6 8" />
        <rect x="2" y="12" width="2.5" height="2.5" />
        <rect x="7.8" y="4" width="2.5" height="2.5" />
        <rect x="13.5" y="12" width="2.5" height="2.5" />
      </>
    ),
    "node-line": <path d="M3 14 15 4M3 14h.1M15 4h.1" />,
    "path-reverse": <path d="M14 4H5l3-3M4 14h9l-3 3" />,
    "path-open": (
      <>
        <path d="M3 12c2-6 10 0 12-6" />
        <path d="m13 4 2 2M3 12l-1 2" />
      </>
    ),
    "path-break": (
      <>
        <path d="M3 14 9 8M11 6l4-2" />
        <path d="m7 5 3 3M12 10l3 3" />
      </>
    ),
    "align-left": <path d="M3 3v12M6 6h8M6 12h5" />,
    distribute: <path d="M3 3v12M9 5v8M15 2v14" />,
  };
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 18 18"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.35"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {paths[name] ?? paths.info}
    </svg>
  );
}

export function IconButton({
  icon,
  title,
  nativeTitle = true,
  active,
  disabled,
  onClick,
  size = 16,
}: {
  icon: string;
  title: string;
  nativeTitle?: boolean;
  active?: boolean;
  disabled?: boolean;
  onClick?: () => void;
  size?: number;
}) {
  return (
    <button
      className={`icon-btn ${active ? "active" : ""}`}
      title={nativeTitle ? title : undefined}
      aria-label={title}
      aria-pressed={active}
      disabled={disabled}
      onClick={onClick}
      type="button"
    >
      <Icon name={icon} size={size} />
    </button>
  );
}

function useDraft<T extends string | number>(value: T, commit: (value: T) => void, step=1, min=-Infinity, max=Infinity) {
  const cancelled=useRef(false);
  const [draft, setDraft] = useState(String(value));
  const [focused, setFocused] = useState(false);
  useEffect(() => {
    if (!focused) setDraft(String(value));
  }, [value, focused]);
  return {
    value: draft,
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => setDraft(e.target.value),
    onFocus: () => setFocused(true),
    onBlur: () => {
      setFocused(false);
      if(cancelled.current){ cancelled.current=false; return; }
      if (typeof value === "number") {
        const n = Number(draft);
        if (Number.isFinite(n)) commit(n as T);
      } else commit(draft as T);
    },
    onKeyDown: (e: React.KeyboardEvent<HTMLInputElement>) => {
      if (e.nativeEvent.isComposing) return;
      if (typeof value==="number" && (e.key==="ArrowUp" || e.key==="ArrowDown")) {
        e.preventDefault();
        const n=Number(draft);
        const next=Math.max(min,Math.min(max,(Number.isFinite(n)?n:value)+(e.key==="ArrowUp"?step:-step)));
        setDraft(String(Number(next.toFixed(8))));
      } else if (e.key === "Enter") {
        (e.target as HTMLInputElement).blur();
      } else if (e.key === "Escape") {
        cancelled.current=true;
        setDraft(String(value));
        (e.target as HTMLInputElement).blur();
      }
      e.stopPropagation();
    },
  };
}

export function TextField({
  label,
  value,
  onCommit,
  placeholder,
  mono,
  wide,
  disabled,
}: {
  label: string;
  value: string;
  onCommit: (value: string) => void;
  placeholder?: string;
  mono?: boolean;
  wide?: boolean;
  disabled?: boolean;
}) {
  const props = useDraft(value, onCommit);
  return (
    <label className={`field ${wide ? "wide" : ""}`}>
      <span>{label}</span>
      <input
        {...props}
        placeholder={placeholder}
        disabled={disabled}
        spellCheck={false}
        className={mono ? "mono" : ""}
      />
    </label>
  );
}

export function NumberField({
  label,
  value,
  onCommit,
  min,
  max,
  step = 1,
  mono = true,
  disabled,
}: {
  label: string;
  value: number;
  onCommit: (value: number) => void;
  min?: number;
  max?: number;
  step?: number;
  mono?: boolean;
  disabled?: boolean;
}) {
  const props = useDraft(value, (next: number) => onCommit(Math.max(min ?? -Infinity, Math.min(max ?? Infinity, next))),step,min,max);
  return (
    <label className="field">
      <span>{label}</span>
      <input
        {...props}
        type="text"
        inputMode="decimal"
        disabled={disabled}
        className={mono ? "mono" : ""}
        data-step={step}
      />
    </label>
  );
}

export function SelectField({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (value: string) => void;
}) {
  return (
    <label className="field">
      <span>{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}

export function Toggle({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <button role="switch" aria-checked={checked} className={`toggle ${checked ? "on" : ""}`} onClick={() => onChange(!checked)} type="button">
      <span className="toggle-track">
        <span className="toggle-thumb" />
      </span>
      <span>{label}</span>
    </button>
  );
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
}) {
  return (
    <div className="segmented">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          className={o.value === value ? "active" : ""}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Modal({
  title,
  subtitle,
  children,
  footer,
  onClose,
  wide,
}: {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  onClose: () => void;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(()=>{
    const previous = document.activeElement;
    const panel=ref.current!;
    const frame=requestAnimationFrame(()=>{
      if (!panel.contains(document.activeElement)) (panel.querySelector<HTMLElement>(".modal-body input:not(:disabled), .modal-body button:not(:disabled)") ?? panel).focus({preventScroll:true});
    });
    return ()=>{
      cancelAnimationFrame(frame);
      if(previous instanceof HTMLElement && previous.isConnected) previous.focus({preventScroll:true});
    };
  },[]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const panel=ref.current;
      if(!panel || panel!==Array.from(document.querySelectorAll(".modal")).at(-1)) return;
      if(e.key==="Tab"){
        const items=Array.from(panel.querySelectorAll<HTMLElement>("button:not(:disabled),input:not(:disabled),textarea:not(:disabled),select:not(:disabled),a[href],[tabindex='0']")).filter(el=>el.getClientRects().length);
        const first=items[0],last=items.at(-1);
        if(!first || !last){e.preventDefault();return;}
        if(!panel.contains(document.activeElement) || document.activeElement===panel || (e.shiftKey?document.activeElement===first:document.activeElement===last)){
          e.preventDefault(); (e.shiftKey?last:first).focus();
        }
      }
      if (e.key === "Escape" && !e.isComposing) {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose]);
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`modal ${wide ? "wide" : ""}`} ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title}>
        <div className="modal-head">
          <div>
            <h2>{title}</h2>
            {subtitle ? <p>{subtitle}</p> : null}
          </div>
          <IconButton icon="close" title="关闭" onClick={onClose} />
        </div>
        <div className="modal-body">{children}</div>
        {footer ? <div className="modal-foot">{footer}</div> : null}
      </div>
    </div>
  );
}
