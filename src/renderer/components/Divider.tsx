import React, {useEffect, useRef} from "react";
import {store} from "../store.ts";
import {useStore} from "../hooks.ts";
import {constrain, defaults, limits, type Dimension} from "../layout.ts";

export function Divider({edge}: {edge: Dimension}) {
  const value = useStore(s=>s.ui.layout[edge]);
  const drag = useRef<{origin:number;value:number} | null>(null);
  const raf = useRef(0);
  const horizontal = edge === "bottom";
  const sign = edge === "left" ? 1 : -1;
  const position = (e:React.PointerEvent)=> horizontal ? e.clientY : e.clientX;
  const update = (v:number) => store.setLayout({[edge]:constrain(edge,v)});
  const reset = () => update(defaults[edge]);
  useEffect(()=>()=>cancelAnimationFrame(raf.current),[]);
  return <div className={"divider divider-"+edge} role="separator" tabIndex={0}
    aria-label={{left:"字形栏宽度",right:"属性栏宽度",bottom:"预览高度"}[edge]}
    aria-orientation={horizontal?"horizontal":"vertical"} aria-valuenow={value}
    aria-valuemin={limits[edge][0]} aria-valuemax={limits[edge][1]}
    title="拖动调整大小，双击恢复默认" onDoubleClick={reset}
    onKeyDown={e=>{
      const d = horizontal ? ["ArrowUp","ArrowDown"] : ["ArrowLeft","ArrowRight"];
      if (d.includes(e.key)) { e.preventDefault(); e.stopPropagation(); update(value+(e.key===d[0]?-8:8)*sign); }
      if (e.key==="Home") reset();
    }}
    onPointerDown={e=>{
      if(e.button!==0) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      drag.current={origin:position(e),value};
    }}
    onPointerMove={e=>{
      const start=drag.current;
      if(!start) return;
      const next=start.value+(position(e)-start.origin)*sign;
      cancelAnimationFrame(raf.current);
      raf.current=requestAnimationFrame(()=>update(next));
    }}
    onLostPointerCapture={()=>{drag.current=null;}} />;
}
