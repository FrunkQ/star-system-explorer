// What water mirrors by night: one glint law for every light, and the stars' light kept whole in the sea's picture of the sky.
import { test } from "node:test";
import assert from "node:assert/strict";
import { ballLight, discSlopes, fresnel, glintBrdf, ripplesLeft, roughMirror, seaGlint } from "../src/index.ts";
import { SEA_SKY, starsInSeaSky } from "../src/gpu-sea-sky.ts";

const at = (el_deg: number, az_deg = 0): [number, number, number] => {
  const [e, a] = [(el_deg * Math.PI) / 180, (az_deg * Math.PI) / 180];
  return [Math.cos(e) * Math.cos(a), Math.cos(e) * Math.sin(a), Math.sin(e)];
};
const up = [0, 0, 1];
const s2 = 0.0388;

test("from high over the sea the glint is the one the globe draws", () => {
  const [l, v] = [at(60), at(70, 180)];
  const here = seaGlint(up, l, v, s2, 1.333);
  const globe = glintBrdf(up, l, v, s2) * l[2];
  assert.ok(Math.abs(here / globe - 1) < 0.03, `${here} against ${globe}`);
});

test("the sea never mirrors more than all the light that reaches it, however low the eye or the light", () => {
  // What goes out everywhere, over what came in, for a perfect mirror: the sum with Fresnel's share taken out.
  for (const el of [5, 20, 45, 80]) {
    const l = at(el);
    let out = 0;
    const [n, m] = [180, 360];
    for (let i = 0; i < n; i++)
      for (let j = 0; j < m; j++) {
        const z = (i + 0.5) / n;
        const v = at((Math.asin(z) * 180) / Math.PI, ((j + 0.5) * 360) / m);
        const h = Math.hypot(l[0] + v[0], l[1] + v[1], l[2] + v[2]);
        const c = (l[0] * v[0] + l[1] * v[1] + l[2] * v[2] + 1) / h;
        out += (seaGlint(up, l, v, s2, 1.333) / fresnel(1.333, c)) * z * ((2 * Math.PI) / (n * m));
      }
    const share = out / l[2];
    assert.ok(share < 1.03 && share > 0.6, `${el} degrees up: ${share}`);
  }
});

test("a low moon lays a path toward the eye: long along the water, narrow across it", () => {
  // From a shore, 2 degrees down; the moon 10 degrees up, due east.
  const moon = at(10);
  const seen = (down: number, aside: number) => seaGlint(up, moon, at(down, 180 + aside), s2, 1.333);
  assert.ok(seen(2, 0) > 0.2, "bright on the line to it");
  assert.ok(seen(2, 0) > 20 * seen(2, 40), "gone well to the side");
  assert.ok(seen(20, 0) > 0.05 * seen(2, 0), "and still there close in");
  assert.equal(seaGlint(up, at(-1), at(10, 180), s2, 1.333), 0, "nothing from under the horizon");
});

test("far water with waves on it mirrors less than a flat sea, and the sky from higher up, so its horizon shows", () => {
  const sin = (deg: number) => Math.sin((deg * Math.PI) / 180);
  // From a deck, half a degree down: some 200 m out.
  const far = roughMirror(1.333, sin(0.5), 0.03);
  assert.ok(fresnel(1.333, sin(0.5)) > 0.9 && far.share < 0.6, `a flat sea is a mirror there, this one throws back ${far.share}`);
  assert.ok(far.up > sin(10), `and its light comes from ${far.up}`);
  // Few looks say what many do, near and far, calm and rough.
  for (const down of [0.5, 3, 20, 70]) for (const s2 of [0.003, 0.03, 0.06]) {
    const [few, many] = [roughMirror(1.333, sin(down), s2), roughMirror(1.333, sin(down), s2, 400)];
    assert.ok(Math.abs(few.share - many.share) < 0.05 && Math.abs(few.up - many.up) < 0.05, `${down} down, ${s2}: ${JSON.stringify([few, many])}`);
  }
  const flat = roughMirror(1.333, sin(5), 1e-12);
  assert.ok(Math.abs(flat.share - fresnel(1.333, sin(5))) < 1e-3 && Math.abs(flat.up - sin(5)) < 1e-4, "flat water is a flat mirror");
});

test("the ripples under the trains keep the sea's whole slope, and never less than half of it", () => {
  const train = (a: number, k: number) => ({ a, k, w: 1, dir: 0, phase: 0 });
  assert.ok(Math.abs(ripplesLeft(0.04, [train(0.1, 1)]) - 0.035) < 1e-12);
  assert.equal(ripplesLeft(0.04, [train(1, 1)]), 0.02);
  assert.ok(discSlopes(0.0045) < 1e-5 && discSlopes(0.2) > 4e-3, "a moon adds nothing, a giant filling the sky widens its path");
});

test("the sea's picture of the sky holds all the stars' light, and leaves out what is a light of its own", () => {
  const dirs = [...at(50, 10), ...at(3, 359.9), ...at(89, 200), ...at(-10, 90)];
  const light = [1, 2, 3, 4, 5, 6, 7, 8, 9, 100, 100, 100];
  const [W, H] = SEA_SKY;
  const sum = (skip: number[][] = []) => {
    const { data, peak } = starsInSeaSky({ dirs, light }, skip);
    const out = [0, 0, 0];
    for (let k = 0; k < W * H; k++) for (let c = 0; c < 3; c++) out[c]! += data[k * 4 + c]! * peak * ((2 * (Math.floor(k / W) + 0.5)) / (H * H)) * ((2 * Math.PI) / W);
    return out.map((x) => Math.round(x * 100) / 100);
  };
  assert.deepEqual(sum(), [12, 15, 18], "every star over the horizon, none under it");
  assert.deepEqual(sum([at(50, 10)]), [11, 13, 15]);
});

test("a full moon sends two thirds of what lands on it, a new one nothing", () => {
  assert.ok(Math.abs(ballLight(0, 0.01, 1).ball - (2 / 3) * Math.sin(0.01) ** 2) < 1e-12);
  assert.ok(ballLight(Math.PI, 0.01, 1).ball < 1e-12 && ballLight(Math.PI, 0.01, 1).lit < 1e-12);
});
