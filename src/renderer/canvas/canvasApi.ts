import { CanvasController } from "./controller.ts";

let current: CanvasController | null = null;

export const canvasApi = {
  register(controller: CanvasController | null): void {
    current = controller;
  },
  fit(): void {
    current?.fit();
  },
  zoomIn(): void {
    current?.zoomBy(1.2);
  },
  zoomOut(): void {
    current?.zoomBy(1 / 1.2);
  },
  actualSize(): void {
    current?.actualSize();
  },
  finishPen(): void {
    current?.finishPen();
  },
  deleteLastPenNode(): boolean {
    return current?.deleteLastPenNode() ?? false;
  },
  setReference(reference: import("../referenceFont.ts").ReferenceGlyph | null): void {
    current?.setReference(reference);
  },
  setSpaceDown(down: boolean): void {
    current?.setSpaceDown(down);
  },
  cancelDrag(): boolean {
    return current?.cancelDrag() ?? false;
  },
};
