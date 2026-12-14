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
  return (
    <div className="editor-shell">
      <ToolRail />
      <div className="canvas-stage">
        <div className="context-row"><ToolOptionsBar /><PathRail /></div>
        <CanvasView onPickComponent={onPickComponent} onOpenGlyph={onOpenGlyph} />
      </div>
    </div>
  );
}
