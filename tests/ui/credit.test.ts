// US1: where the small credit goes on a saved picture, and in which ink.
import { test } from "node:test";
import assert from "node:assert/strict";
import { boxAt, contrasts, placeCredit, READABLE, type Corner } from "../../packages/shell/src/credit/corner.ts";

const flat = (v: number, n = 64) => Uint8ClampedArray.from({ length: n * 4 }, (_, i) => (i % 4 === 3 ? 255 : v));
const only = (at: Partial<Record<Corner, number>>, rest: number) => (c: Corner) => flat(at[c] ?? rest);

test("on black it is light, bottom right", () => {
  const p = placeCredit(only({}, 0));
  assert.deepEqual([p.corner, p.ink], ["br", "light"]);
  assert.ok(Math.abs(p.contrast - 21) < 0.01, `white on black is 21 to 1: ${p.contrast}`);
});

test("on a pale picture it stays bottom right and turns dark", () => {
  const p = placeCredit(only({}, 235));
  assert.deepEqual([p.corner, p.ink], ["br", "dark"]);
  assert.ok(p.contrast >= READABLE);
});

test("a corner half bright and half dark is passed over for a calm one", () => {
  const mixed = Uint8ClampedArray.from([...flat(0, 32), ...flat(255, 32)]);
  const p = placeCredit((c) => (c === "br" || c === "bl" ? mixed : flat(0)));
  assert.deepEqual([p.corner, p.ink], ["tr", "light"]);
});

test("a few stars do not move it", () => {
  const stars = Uint8ClampedArray.from([...flat(2, 95), ...flat(255, 5)]);
  assert.equal(placeCredit((c) => (c === "br" ? stars : flat(0))).corner, "br");
});

test("when no corner reads easily the best one is taken", () => {
  const mixed = (hi: number) => Uint8ClampedArray.from([...flat(20, 32), ...flat(hi, 32)]);
  assert.equal(placeCredit((c) => mixed(c === "tl" ? 150 : 255)).corner, "tl");
});

test("each ink is judged against the pixels that hurt it most", () => {
  const c = contrasts(Uint8ClampedArray.from([...flat(0, 32), ...flat(255, 32)]));
  assert.ok(c.light < 1.1 && c.dark < 1.1, JSON.stringify(c));
});

test("the box sits inside the picture in every corner", () => {
  for (const c of ["br", "bl", "tr", "tl"] as const) {
    const b = boxAt(c, 1024, 768, { w: 200, h: 40 }, 20);
    assert.ok(b.x >= 20 && b.y >= 20 && b.x + b.w <= 1004 && b.y + b.h <= 748, c);
  }
});
