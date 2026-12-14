import test from "node:test";
import assert from "node:assert/strict";
import { Store } from "../src/renderer/store.ts";
import { createEmptyProject } from "../src/core/model.ts";

function selection(anchors: string[]) {
  return { nodes: [], handles: [], anchors, components: [], contourIds: [] };
}

test("anchors can be nudged, aligned and distributed as a group", () => {
  const store = new Store(createEmptyProject("Anchors"));
  const layer = store.currentLayer();
  assert.ok(layer);
  const a = store.addAnchor("top", 100, 500);
  const b = store.addAnchor("center", 300, 300);
  const c = store.addAnchor("bottom", 500, 100);

  store.setSelection(selection([a, b, c]));
  store.nudgeSelected(10, -5);
  let anchors = store.currentLayer()!.anchors;
  assert.deepEqual(
    anchors.map((anchor) => [anchor.x, anchor.y]),
    [
      [110, 495],
      [310, 295],
      [510, 95],
    ],
  );

  store.alignSelectedAnchors("x", "center");
  anchors = store.currentLayer()!.anchors;
  const expectedX = (110 + 310 + 510) / 3;
  for (const anchor of anchors) assert.equal(anchor.x, expectedX);

  store.alignSelectedAnchors("y", "min");
  anchors = store.currentLayer()!.anchors;
  for (const anchor of anchors) assert.equal(anchor.y, 95);

  store.updateCurrentLayer((layer) => {
    layer.anchors.find((anchor) => anchor.id === a)!.x = 0;
    layer.anchors.find((anchor) => anchor.id === b)!.x = 40;
    layer.anchors.find((anchor) => anchor.id === c)!.x = 200;
  });
  store.setSelection(selection([a, b, c]));
  store.distributeSelectedAnchors("x");
  anchors = store.currentLayer()!.anchors;
  assert.equal(anchors.find((anchor) => anchor.id === a)!.x, 0);
  assert.equal(anchors.find((anchor) => anchor.id === b)!.x, 100);
  assert.equal(anchors.find((anchor) => anchor.id === c)!.x, 200);
});

test("select all includes anchors and delete removes selected anchors", () => {
  const store = new Store(createEmptyProject("Anchors"));
  const a = store.addAnchor("top", 10, 20);
  const b = store.addAnchor("bottom", 30, 40);
  store.updateCurrentLayer((layer) => {
    layer.contours.push({
      id: "test-contour",
      closed: false,
      nodes: [{ x: 0, y: 0, inX: 0, inY: 0, outX: 0, outY: 0, type: "corner" }],
    });
  });
  store.selectAllNodes();
  const selected = store.getState().ui.selection;
  assert.ok(selected.nodes.length > 0);
  assert.deepEqual(selected.anchors.sort(), [a, b].sort());

  store.setSelection(selection([a]));
  store.deleteSelectedNodes();
  assert.equal(store.currentLayer()!.anchors.length, 1);
  assert.equal(store.currentLayer()!.anchors[0].id, b);
  assert.equal(store.getState().ui.selection.anchors.length, 0);
});

test("deleteAnchor clears it from selection", () => {
  const store = new Store(createEmptyProject("Anchors"));
  const a = store.addAnchor("top", 10, 20);
  store.setSelection(selection([a]));
  store.deleteAnchor(a);
  assert.equal(store.currentLayer()!.anchors.length, 0);
  assert.equal(store.getState().ui.selection.anchors.length, 0);
});
