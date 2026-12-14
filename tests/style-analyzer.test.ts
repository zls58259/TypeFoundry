import test from "node:test";
import assert from "node:assert/strict";
import type { Contour } from "../src/shared/types.ts";
import {
  analyzeStyleExamples,
  metricsToStylePlan,
  type StyleExample,
} from "../src/core/styleAnalyzer.ts";

function rect(x: number, y: number, w: number, h: number): Contour {
  const node = (px: number, py: number) => ({
    x: px,
    y: py,
    inX: 0,
    inY: 0,
    outX: 0,
    outY: 0,
    type: "corner" as const,
  });
  return {
    id: "rect",
    closed: true,
    nodes: [node(x, y), node(x + w, y), node(x + w, y + h), node(x, y + h)],
  };
}

function example(overrides: Partial<StyleExample> = {}): StyleExample {
  return {
    name: "test",
    category: "Han",
    contours: [rect(20, 20, 110, 105)],
    width: 550,
    referenceContours: [rect(10, 10, 100, 100)],
    referenceWidth: 500,
    referenceSource: "noto",
    ...overrides,
  };
}

test("style analyzer measures width, height, advance and baseline ratios", () => {
  const analysis = analyzeStyleExamples([example()], 1000);
  assert.equal(analysis.metrics.count, 1);
  assert.ok(Math.abs(analysis.metrics.widthRatio - 1.1) < 0.001);
  assert.ok(Math.abs(analysis.metrics.heightRatio - 1.05) < 0.001);
  assert.ok(Math.abs(analysis.metrics.advanceRatio - 1.1) < 0.001);
  assert.ok(Math.abs(analysis.metrics.baselineDelta - 0.01) < 0.001);
  assert.equal(analysis.used.length, 1);
  assert.ok(analysis.plan.weight > 0.5 && analysis.plan.weight <= 0.6);
});

test("style analyzer uses a median across multiple examples", () => {
  const analysis = analyzeStyleExamples(
    [
      example({ name: "a", contours: [rect(0, 0, 110, 100)], width: 550 }),
      example({ name: "b", contours: [rect(0, 0, 120, 100)], width: 600 }),
      example({ name: "c", contours: [rect(0, 0, 130, 100)], width: 650 }),
    ],
    1000,
  );
  assert.equal(analysis.metrics.count, 3);
  assert.ok(Math.abs(analysis.metrics.widthRatio - 1.2) < 0.001);
  assert.equal(analysis.used.length, 3);
});

test("style analyzer skips samples without a reference and throws when none remain", () => {
  assert.throws(
    () => analyzeStyleExamples([example({ referenceContours: [] })], 1000),
    /没有可分析的已设计字形/,
  );
  const mixed = analyzeStyleExamples(
    [
      example({ referenceContours: [] }),
      example({ name: "valid" }),
    ],
    1000,
  );
  assert.equal(mixed.metrics.count, 1);
  assert.equal(mixed.skipped[0].reason, "无标准参考");
});

test("local style plan stays inside the bounded plan ranges", () => {
  const plan = metricsToStylePlan({
    count: 3,
    strokeRatio: 10,
    widthRatio: 10,
    heightRatio: 10,
    advanceRatio: 10,
    baselineDelta: 10,
    categories: ["Han"],
    sources: ["noto"],
  });
  assert.equal(plan.weight, 1);
  assert.equal(plan.width, 1.15);
  assert.equal(plan.verticalScale, 1.08);
  assert.equal(plan.baselineShift, 0.02);
  assert.equal(plan.tracking, 0.04);
  assert.equal(plan.slant, 0);
});
