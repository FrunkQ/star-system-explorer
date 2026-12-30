// Dots and lines keep their size in points of the page whatever the picture is drawn at (screen-dots.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import { dotAngle, dotPx, ribbon, roundDots } from "../src/screen-dots.ts";

const wide = (g: ReturnType<typeof ribbon>, i: number) => {
  const p = g.getAttribute("position").array;
  return Math.hypot(p[6 * i]! - p[6 * i + 3]!, p[6 * i + 1]! - p[6 * i + 4]!, p[6 * i + 2]! - p[6 * i + 5]!);
};

test("a dot is one point of the page across, never under one drawn pixel", () => {
  assert.equal(dotPx(1), 1);
  assert.equal(dotPx(2), 2);
  assert.equal(dotPx(1, 0.5), 1);
});

test("a star spans the same sky, so is as bright, at any number of pixels a point", () => {
  const view = 0.8; // the view's height, radians, 1,000 points of the page tall
  const plain = dotAngle(view / 1000, 1);
  assert.equal(plain, view / 1000);
  assert.ok(Math.abs(dotAngle(view / 2000, 2) / plain - 1) < 1e-12);
  assert.ok(Math.abs(dotAngle(view / 2000, 2, 0.5) / plain - 1) < 1e-12);
  assert.ok(Math.abs(dotAngle(view / 1000, 1, 0.5) / plain - 2) < 1e-12, "drawn smaller than the view, a dot is a whole drawn pixel");
});

test("a ribbon is as wide at each end as the eye's angle asks, square to the line and the look", () => {
  const g = ribbon([[-1, 0, -10], [1, 0, -20]], 0.01);
  assert.ok(Math.abs(wide(g, 0) / Math.hypot(1, 10) - 0.01) < 1e-6);
  assert.ok(Math.abs(wide(g, g.getAttribute("position").count / 2 - 1) / Math.hypot(1, 20) - 0.01) < 1e-6);
  const flat = ribbon([[-1, 0, -10], [1, 0, -20]], 0.5, [0, 0, -1]);
  assert.ok(Math.abs(wide(flat, 0) - 0.5) < 1e-6 && Math.abs(wide(flat, 1) - 0.5) < 1e-6);
});

test("a line that passes close to the eye stays thin there", () => {
  const g = ribbon([[-100, 1, 0], [100, 1, 0]], 0.01);
  const p = g.getAttribute("position").array;
  let near = Infinity;
  for (let i = 0; i < p.length / 6; i++) if (Math.abs(p[6 * i]!) < 1) near = Math.min(near, wide(g, i));
  assert.ok(near < 0.03, `${near} across at one unit from the eye`);
});

test("one point, or none, draws nothing and breaks nothing", () => {
  assert.equal(ribbon([], 1).getIndex()!.count, 0);
  assert.equal(ribbon([[0, 0, -1]], 1).getIndex()!.count, 0);
});

test("a star past two pixels is drawn round in a wider square, and as it was below that", () => {
  const m = { size: 1 };
  const dots = roundDots(m as unknown as Parameters<typeof roundDots>[0]);
  for (const [px, size] of [[1, 1], [2, 2], [4, 12]] as const) {
    dots.size(px);
    assert.equal(m.size, size);
  }
});
