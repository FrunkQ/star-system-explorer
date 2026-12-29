import assert from "node:assert/strict";
import { test } from "node:test";
import { HEAT_AT_M, HEAT_STOPS, heatHex, heatKeyAt, heatCounts, heatRgb, looksAt, paint, planck, lensRecipe, viewLensById, type LightDescription } from "../src/index.ts";

const [R, G, B] = [0, 1, 2] as const;
const near = (a: number, b: number, share: number) => assert.ok(Math.abs(a / b - 1) < share, `${a} against ${b}`);

test("cold is blue, room warmth green, hot metal red, a star white, nothing black", () => {
  for (const t of [20, 77, 110]) assert.ok(heatRgb(t)[B] > 2 * Math.max(heatRgb(t)[R], heatRgb(t)[G]), `${t} K is blue`);
  const room = heatRgb(290);
  assert.ok(room[G] > 2 * room[R] && room[G] > 2 * room[B]);
  const bell = heatRgb(1200);
  assert.ok(bell[R] > 3 * bell[G] && bell[R] > 3 * bell[B]);
  assert.deepEqual(heatRgb(5800).map((v) => Math.round(v * 1000)), [1000, 1000, 1000]);
  assert.deepEqual(heatRgb(30000), heatRgb(5800));
  assert.deepEqual(heatRgb(0), [0, 0, 0]);
});

test("each stop is its own colour, in order, and the ramp has no jump", () => {
  for (const [i, [t, c]] of HEAT_STOPS.entries()) {
    assert.equal(heatHex(t), c);
    if (i) assert.ok(t > HEAT_STOPS[i - 1]![0]);
  }
  for (let t = 3; t < 6000; t *= 1.01) {
    const [a, b] = [heatRgb(t), heatRgb(t * 1.01)];
    assert.ok(Math.max(...a.map((v, k) => Math.abs(v - b[k]!))) < 0.06, `near ${t} K`);
  }
});

test("the heat a brightness looks like is the inverse of Planck's law, beside any star", () => {
  for (const star of [2600, 5772, 12000]) for (const t of [40, 288, 1250, 3000]) near(looksAt(planck(HEAT_AT_M, t) / planck(HEAT_AT_M, star), star), t, 1e-6);
  assert.equal(looksAt(0, 5772), 0);
});

test("the key runs cold to hot, end to end", () => {
  assert.equal(heatKeyAt(20), 0);
  assert.equal(heatKeyAt(5800), 1);
  assert.ok(heatKeyAt(300) > 0.4 && heatKeyAt(300) < 0.6);
});

test("the Thermal infrared lens paints a chart's marks on the same ramp, whatever else is in view", () => {
  const lens = viewLensById("mid-ir")!;
  const body = (address: string, t_k: number): LightDescription => ({ address, continuum: [{ kind: "thermal", t_k, weight: 1 }], lines: [], stubbed: false, why: "" });
  const with_star = paint(lensRecipe(lens)!, [body("star", 5772), body("world", 288)]);
  assert.equal(with_star.get("world"), heatHex(288));
  assert.equal(paint(lensRecipe(lens)!, [body("world", 288)]).get("world"), heatHex(288));
});

test("an engine is drawn many times over its colour and a hull once, so averages of them come out the same in any order", () => {
  for (const t of [3, 170, 300, 430]) assert.equal(heatCounts(t), 1, `${t} K is drawn once`);
  for (const t of [650, 3300, 5800]) assert.equal(heatCounts(t), 60, `${t} K is drawn sixty times over`);
  for (let t = 430; t < 650; t += 5) assert.ok(heatCounts(t + 5) > heatCounts(t), "no step between");
  // An engine on a thirtieth of a pixel of cold hull still reads as the engine: red leads, and full.
  const [hot, cold] = [heatRgb(1300).map((v) => v * heatCounts(1300)), heatRgb(200)];
  const mean = hot.map((v, i) => v / 30 + (cold[i]! * 29) / 30);
  const full = mean.map((v) => v / Math.max(1, ...mean));
  assert.equal(full[0], 1);
  assert.ok(full[2]! < 0.3, `not greyed by the hull: ${full}`);
});
