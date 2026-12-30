import { test } from "node:test";
import assert from "node:assert/strict";
import { companionDisc } from "../src/galaxy-light.ts";
import { besideHeavy, middleLight } from "../src/multi-exposure.ts";
import { DISC, discAxes, keyedSpin } from "../src/strewn.ts";

const HALF = 2;
const lay = (seed = 7, half = HALF) => {
  const c = companionDisc(seed, half, "visible", true);
  const of = (kind: number) => Array.from(c.lum, (lum, i) => ({ i, lum, x: c.at[3 * i]!, y: c.at[3 * i + 1]!, z: c.at[3 * i + 2]!, r: Math.hypot(c.at[3 * i]!, c.at[3 * i + 1]!) })).filter((x) => c.kind[x.i] === kind);
  return { c, of };
};
type Light = ReturnType<ReturnType<typeof lay>["of"]>[number];
const sum = (l: Light[], f: (x: Light) => number = () => 1) => l.reduce((a, x) => a + x.lum * f(x), 0);

test("a heavy companion is a disc: all its light, half of it inside its half-light radius, flat, with two arms", () => {
  const { of } = lay();
  // Old stars, young stars and lit gas are each told apart, and each is whole.
  for (const kind of [0, 1, 2]) assert.ok(Math.abs(sum(of(kind)) - 1) < 0.01, `kind ${kind}: ${sum(of(kind))}`);
  const old = of(0);
  const inside = sum(old.filter((x) => x.r < HALF));
  assert.ok(inside > 0.45 && inside < 0.63, String(inside));
  assert.ok(Math.sqrt(sum(old, (x) => x.z ** 2)) < 0.12 * Math.sqrt(sum(old, (x) => x.r ** 2)));
  // Two arms: its young light's second harmonic, taken along the spiral, is strong; round it is not there.
  const far = of(1).filter((x) => x.r > 0.4 * HALF && x.r < 2 * HALF);
  const wave = (wind: number) => Math.hypot(...[Math.cos, Math.sin].map((f) => sum(far, (x) => f(2 * (Math.atan2(x.y, x.x) + wind * Math.log(x.r)))) / sum(far)));
  const wind = 1 / Math.tan((DISC.pitch_deg * Math.PI) / 180);
  assert.ok(wave(wind) > 0.25, String(wave(wind)));
  assert.ok(wave(0) < 0.5 * wave(wind) && wave(-wind) < 0.5 * wave(wind), `${wave(0)} ${wave(-wind)}`);
});

test("a companion's axes are square to each other and turn about its spin", () => {
  const spin = keyedSpin(7);
  const dot = (a: readonly number[], b: readonly number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
  const [e0] = discAxes(spin);
  for (const turn of [0, 0.7]) {
    const [e, f, n] = discAxes(spin, turn);
    for (const [a, b, want] of [[e, f, 0], [e, n, 0], [f, n, 0], [e, e, 1], [f, f, 1], [n, spin, 1], [e, e0, Math.cos(turn)]] as const) assert.ok(Math.abs(dot(a, b) - want) < 1e-12);
    assert.ok(dot([e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]], n) > 0.999);
  }
});

test("a companion is its own, the same each time, and as fine for its size whatever its size", () => {
  const { c } = lay();
  assert.equal(lay().c, c, "laid once and kept");
  assert.notDeepEqual(lay(8).c.at, c.at);
  for (const half of [1, 8]) {
    const old = lay(7, half).of(0);
    const inside = sum(old.filter((x) => x.r < half));
    assert.ok(inside > 0.42 && inside < 0.66, `${half} kpc: ${inside}`);
  }
});

test("a companion that would burn out beside its host shortens the exposure half way, and nothing else does", () => {
  const cd = middleLight(1e36, 3, 1);
  assert.ok(Math.abs(cd / (1e36 / (8 * Math.PI ** 2 * 9)) - 1) < 1e-9, String(cd));
  assert.equal(besideHeavy(cd, 0.4 / cd, 1), 1, "dim enough already");
  assert.ok(Math.abs(besideHeavy(cd, 8 / cd, 1) - 1 / 4) < 1e-9, "four stops over: two given back");
  assert.equal(besideHeavy(cd, 8 / cd, 0), 1, "inside the galaxy, the galaxy is the picture");
  assert.equal(besideHeavy(0, 1, 1), 1);
});

test("a small companion's disc is a small one's thickness, and its cells stand level, so none shows as a bar", () => {
  const cells = (half: number) => {
    const c = companionDisc(12345, half, "visible", true);
    const high: number[] = [];
    // The thin disc's old light, clear of the bulge: a round cell is the thick disc's or the bulge's.
    for (let i = 0; i < c.lum.length; i++) if (c.kind[i] === 0 && Math.hypot(c.at[3 * i]!, c.at[3 * i + 1]!) > half) high.push(Math.sqrt(c.shape[6 * i + 2]!) / half);
    return high.sort((a, b) => a - b);
  };
  const [small, large] = [cells(0.8), cells(3)];
  for (const high of [small, large]) {
    const thin = high[0]!;
    assert.ok(thin < 0.08, `the thin disc stands ${thin} of its half-light radius`);
    const between = high.filter((h) => h > 1.02 * thin && h < 0.15);
    assert.equal(between.length, 0, `${between.length} cells of ${high.length} stand at other heights`);
  }
  assert.ok(Math.abs(small[0]! / large[0]! - 1) < 0.01);
});
