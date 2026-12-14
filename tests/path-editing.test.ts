import test from "node:test";
import assert from "node:assert/strict";
import {
  breakContourAtNode,
  bendContourSegment,
  contourSegments,
} from "../src/core/geometry.ts";
import type { Contour, Node } from "../src/shared/types.ts";
import { createEmptyProject } from "../src/core/model.ts";
import { Store } from "../src/renderer/store.ts";

function node(x: number, y: number, outX = 0, outY = 0, type: Node["type"] = "corner"): Node {
  return { x, y, inX: 0, inY: 0, outX, outY, type };
}

function contour(nodes: Node[], closed = true): Contour {
  return { id: "ct_test", closed, nodes };
}

test("bending a line segment creates a curve and mirrors smooth handles", () => {
  const line = contour([node(0, 0), node(100, 0)], false);
  const bent = bendContourSegment(line, 0, 0, 20);
  assert.equal(bent.nodes[0].outY, 20);
  assert.equal(bent.nodes[1].inY, 20);
  assert.equal(contourSegments(bent)[0].line, false);

  const smooth = contour([
    { x: 0, y: 0, inX: -10, inY: 0, outX: 10, outY: 0, type: "smooth" },
    { x: 100, y: 0, inX: 0, inY: 0, outX: 0, outY: 0, type: "corner" },
  ], false);
  const curved = bendContourSegment(smooth, 0, 0, 10);
  const start = curved.nodes[0];
  assert.equal(start.type, "smooth");
  assert.ok(Math.abs(start.inX * start.outY - start.inY * start.outX) < 1e-6);
  assert.ok(Math.abs(Math.hypot(start.inX, start.inY) - 10) < 1e-6);
});

test("closed path tail segment bends without leaving the contour", () => {
  const closed = contour([node(0, 0), node(100, 0), node(100, 100)]);
  const bent = bendContourSegment(closed, 2, 0, 15);
  assert.equal(bent.id, closed.id);
  assert.equal(bent.closed, true);
  assert.equal(bent.nodes[2].outY, 15);
  assert.equal(bent.nodes[0].inY, 15);
});

test("breaking paths opens closed contours and splits open paths", () => {
  const closed = contour([node(0, 0), node(100, 0), node(100, 100)]);
  const opened = breakContourAtNode(closed, 1);
  assert.equal(opened.length, 1);
  assert.equal(opened[0].closed, false);
  assert.deepEqual(opened[0].nodes[0], closed.nodes[1]);

  const open = contour([node(0, 0), node(50, 50), node(100, 0), node(150, 50)], false);
  const parts = breakContourAtNode(open, 1);
  assert.equal(parts.length, 2);
  assert.equal(parts[0].nodes.length, 2);
  assert.equal(parts[1].nodes.length, 3);
  assert.notEqual(parts[0].id, parts[1].id);
  assert.equal(parts[0].nodes[1].outX, 0);
  assert.equal(parts[1].nodes[0].inX, 0);

  const endpoint = breakContourAtNode(open, 0);
  assert.equal(endpoint.length, 1);
  assert.equal(endpoint[0], open);
});

test("path selection deletes/moves whole paths without deleting nodes", () => {
  const store = new Store(createEmptyProject("Path"));
  store.updateCurrentLayer((layer) => {
    layer.contours = [
      { id: "ct_a", closed: true, nodes: [node(0, 0), node(100, 0), node(100, 100)] },
      { id: "ct_b", closed: false, nodes: [node(200, 0), node(300, 0)] },
    ];
  });
  store.setSelection({ nodes: [], handles: [], anchors: [], components: [], contourIds: ["ct_a"] });
  store.nudgeSelected(10, -5);
  let layer = store.currentLayer()!;
  assert.deepEqual(layer.contours[0].nodes[0], { x: 10, y: -5, inX: 0, inY: 0, outX: 0, outY: 0, type: "corner" });
  assert.deepEqual(layer.contours[1].nodes[0], { x: 200, y: 0, inX: 0, inY: 0, outX: 0, outY: 0, type: "corner" });
  store.deleteSelectedContours();
  layer = store.currentLayer()!;
  assert.equal(layer.contours.length, 1);
  assert.equal(layer.contours[0].id, "ct_b");
  store.undo();
  assert.equal(store.currentLayer()!.contours.length, 2);
});

test("breakSelectedPath opens a closed path and can be undone", () => {
  const store = new Store(createEmptyProject("Path"));
  store.updateCurrentLayer((layer) => {
    layer.contours = [{ id: "ct_a", closed: true, nodes: [node(0, 0), node(100, 0), node(100, 100)] }];
  });
  store.setSelection({ nodes: [], handles: [], anchors: [], components: [], contourIds: ["ct_a"] });
  assert.equal(store.breakSelectedPath(), true);
  assert.equal(store.currentLayer()!.contours.length, 1);
  assert.equal(store.currentLayer()!.contours[0].closed, false);
  assert.equal(store.currentLayer()!.contours[0].nodes[0].x, 0);
  store.undo();
  assert.equal(store.currentLayer()!.contours[0].closed, true);
});

test("delete selection prefers nodes when both nodes and paths are selected", () => {
  const store = new Store(createEmptyProject("Path"));
  store.updateCurrentLayer((layer) => {
    layer.contours = [{ id: "ct_a", closed: true, nodes: [node(0, 0), node(100, 0), node(100, 100)] }];
  });
  store.setSelection({
    nodes: [{ contourId: "ct_a", index: 1 }],
    handles: [],
    anchors: [],
    components: [],
    contourIds: ["ct_a"],
  });
  store.deleteSelection();
  assert.equal(store.currentLayer()!.contours[0].nodes.length, 2);
  assert.equal(store.currentLayer()!.contours.length, 1);
});

test("reverse only changes selected paths and is a no-op without selection", () => {
  const store = new Store(createEmptyProject("Path"));
  store.updateCurrentLayer((layer) => {
    layer.contours = [
      { id: "ct_a", closed: true, nodes: [node(0, 0), node(10, 0), node(10, 10)] },
      { id: "ct_b", closed: true, nodes: [node(20, 0), node(30, 0), node(30, 10)] },
    ];
  });
  store.reverseSelectedContours();
  assert.equal(store.currentLayer()!.contours[0].nodes[0].x, 0);
  store.setSelection({ nodes: [], handles: [], anchors: [], components: [], contourIds: ["ct_a"] });
  store.reverseSelectedContours();
  assert.equal(store.currentLayer()!.contours[0].nodes[0].x, 10);
  assert.equal(store.currentLayer()!.contours[1].nodes[0].x, 20);
});

test("node type toggle creates smooth tangent handles from neighbors", () => {
  const store = new Store(createEmptyProject("Path"));
  store.updateCurrentLayer((layer) => {
    layer.contours = [{ id: "ct_a", closed: true, nodes: [node(0, 0), node(50, 50), node(100, 0)] }];
  });
  store.setSelection({
    nodes: [{ contourId: "ct_a", index: 1 }],
    handles: [],
    anchors: [],
    components: [],
    contourIds: ["ct_a"],
  });
  store.toggleSelectedNodeType();
  const middle = store.currentLayer()!.contours[0].nodes[1];
  assert.equal(middle.type, "smooth");
  assert.ok(Math.abs(middle.outX) + Math.abs(middle.outY) > 0);
  assert.ok(Math.abs(middle.inX + middle.outX) < 1e-6);
  assert.ok(Math.abs(middle.inY + middle.outY) < 1e-6);
  store.toggleSelectedNodeType();
  assert.equal(store.currentLayer()!.contours[0].nodes[1].type, "corner");
});
