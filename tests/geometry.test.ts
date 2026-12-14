import test from "node:test";
import assert from "node:assert/strict";
import {
  add,
  contourBounds,
  contourSegments,
  cubicAt,
  distance,
  flattenContour,
  nearestOnSegment,
  quadraticAt,
  reverseContour,
  splitCubic,
  splitContourSegment,
  transformContour,
} from "../src/core/geometry.ts";
import { cubicToQuadratics } from "../src/core/ttf/glyf.ts";
import type { Contour, Node, Vec2 } from "../src/shared/types.ts";

function node(x: number, y: number, out: Vec2 = { x: 0, y: 0 }, inH: Vec2 = { x: 0, y: 0 }): Node {
  return { x, y, inX: inH.x, inY: inH.y, outX: out.x, outY: out.y, type: "corner" };
}

function contour(nodes: Node[], closed = true): Contour {
  return { id: "c1", closed, nodes };
}

test("splitCubic preserves both halves", () => {
  const p0 = { x: 0, y: 0 };
  const p1 = { x: 120, y: 330 };
  const p2 = { x: 420, y: -110 };
  const p3 = { x: 600, y: 200 };
  const { left, right } = splitCubic(p0, p1, p2, p3, 0.37);
  for (const t of [0, 0.1, 0.25, 0.5, 0.75, 0.9, 1]) {
    const original = cubicAt(p0, p1, p2, p3, t * 0.37);
    const split = cubicAt(left[0], left[1], left[2], left[3], t);
    assert.ok(distance(original, split) < 1e-9);
    const original2 = cubicAt(p0, p1, p2, p3, 0.37 + t * 0.63);
    const split2 = cubicAt(right[0], right[1], right[2], right[3], t);
    assert.ok(distance(original2, split2) < 1e-9);
  }
});

test("contour bounds contain sampled curve points", () => {
  const c = contour([
    node(0, 0, { x: 100, y: 200 }),
    node(500, 0, { x: 0, y: 0 }, { x: -100, y: 160 }),
    node(500, 400),
  ], false);
  const b = contourBounds(c);
  for (let i = 0; i <= 100; i++) {
    const pts = flattenContour(c, 200);
    const p = pts[Math.min(pts.length - 1, Math.floor((i / 100) * (pts.length - 1)))];
    assert.ok(p.x >= b.xMin - 1e-6 && p.x <= b.xMax + 1e-6);
    assert.ok(p.y >= b.yMin - 1e-6 && p.y <= b.yMax + 1e-6);
  }
});

test("reverseContour flips the signed area", () => {
  const c = contour([
    node(0, 0),
    node(200, 0),
    node(200, 200),
    node(0, 200),
  ]);
  const area = (cc: Contour) => {
    const poly = flattenContour(cc, 20);
    let a = 0;
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i];
      const q = poly[(i + 1) % poly.length];
      a += p.x * q.y - q.x * p.y;
    }
    return a / 2;
  };
  assert.ok(area(c) > 0);
  assert.ok(area(reverseContour(c)) < 0);
});

test("nearestOnSegment finds the closest t on a line", () => {
  const seg = contourSegments(contour([node(0, 0), node(100, 0)], false))[0];
  const hit = nearestOnSegment(seg, { x: 30, y: 40 });
  assert.ok(Math.abs(hit.point.x - 30) < 1e-9);
  assert.ok(Math.abs(hit.distance - 40) < 1e-9);
});

test("splitContourSegment adds a node and preserves shape", () => {
  const c = contour([
    node(0, 0, { x: 100, y: 0 }),
    node(300, 0, { x: 0, y: 0 }, { x: -100, y: 0 }),
    node(300, 300),
  ], false);
  const next = splitContourSegment(c, 1, 0.5);
  assert.equal(next.nodes.length, 4);
  const p = next.nodes[2];
  assert.ok(Math.abs(p.x - 300) < 1e-6 && Math.abs(p.y - 150) < 1e-6);
  // The inserted node is split on the line segment between node 1 and node 2.
  const pts = flattenContour(next, 40);
  assert.ok(pts.some((q) => Math.abs(q.x - 300) < 1e-6 && Math.abs(q.y - 150) < 1e-6));
});

test("cubic to quadratic conversion stays within tolerance", () => {
  const a = { x: 0, y: 0 };
  const c1 = { x: 0, y: 500 };
  const c2 = { x: 600, y: 500 };
  const d = { x: 600, y: 0 };
  const quads = cubicToQuadratics(a, c1, c2, d, 0.35);
  assert.ok(quads.length > 0);
  for (let i = 1; i < 100; i++) {
    const t = i / 100;
    const original = cubicAt(a, c1, c2, d, t);
    // find nearest point on each quadratic, use endpoints/control sampling for distance check
    let best = Infinity;
    for (const q of quads) {
      for (let k = 0; k <= 80; k++) {
        const p = quadraticAt(q.p0, q.q, q.p2, k / 80);
        best = Math.min(best, distance(original, p));
      }
    }
    assert.ok(best < 1.2, `distance ${best} at t=${t}`);
  }
});

test("transformContour transforms points and handles", () => {
  const c = contour([node(10, 20, { x: 5, y: 0 })]);
  const out = transformContour(c, { a: 2, b: 0, c: 0, d: 2, e: 100, f: 50 });
  assert.equal(out.nodes[0].x, 120);
  assert.equal(out.nodes[0].y, 90);
  assert.equal(out.nodes[0].outX, 10);
});

test("point on cubic bounds", () => {
  const b = contourBounds(contour([
    node(0, 0, { x: 200, y: 300 }),
    node(400, 0, { x: 0, y: 0 }, { x: -200, y: 300 }),
  ], false));
  assert.ok(b.yMax > 100);
  assert.ok(b.xMin <= 0);
});
