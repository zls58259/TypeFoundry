import {useStore} from "../hooks.ts";
import React from "react";
import type { Vec2 } from "../../shared/types.ts";
import { CanvasView } from "./CanvasView.tsx";
import { PathRail } from "./PathRail.tsx";
import { ToolOptionsBar } from "./ToolOptionsBar.tsx";
import { ToolRail } from "./ToolRail.tsx";

export function EditorWorkspace({
  onPickComponent,
  onOpenGlyph,
}: {
  onPickComponent: (world: Vec2) => void;
  onOpenGlyph: (name: string) => void;
}) {
  const floating = useStore(s=>s.ui.focusMode || !s.ui.layout.inspector);
  return (
    <div className="editor-shell">
      <ToolRail />
      <div className="canvas-stage">
        {floating && <ContextTools/>}
        <CanvasView onPickComponent={onPickComponent} onOpenGlyph={onOpenGlyph} />
      </div>
    </div>
  );
}

export function ContextTools() {
  const visible=useStore(({ui:{tool,selection:s,view}})=>view==="editor" &&
    (tool!=="select" || !!(s.nodes.length || s.contourIds.length || s.anchors.length || s.handles.length)));
  return <div className="context-row" hidden={!visible}><ToolOptionsBar/><PathRail/></div>;
}
