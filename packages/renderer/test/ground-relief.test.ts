// The ground finer than its mesh (NG1): one picture of rough ground, as steep as the levels it carries on from; bare
// rock and mantle in their own colours whose mean is the ground's; the land round the site that shades it; the sky's
// light on a slope; and rocks with flat faces that hide the bump they stand on.
import { test } from "node:test";
import assert from "node:assert/strict";
import { coverContrast, GRIT_M, gritSlope, NO_SLOPE, relief, RELIEF_SIZE, slopeAt, slopeAtMetre, SLOPE_RANGE, STEEPEST } from "../src/ground-relief.ts";
import { MATT, reflectanceTable } from "../src/ground-materials.ts";
import { GroundClipmap, type ClipmapSetup } from "../src/ground-clipmap.ts";
import { createFarLand, FAR_LAND_N, farLandTable, landShadow } from "../src/gpu-far-land.ts";
import { skyLean } from "../src/ground-sky.ts";
import { ROCK_FOOT, rockShapes } from "../src/gpu-rocks.ts";
import { ROCK_SHAPES } from "../src/ground-rocks.ts";
import { bareAt, curveDrop, groundColours, patchPoint, readPatch, siteFrame } from "../src/surface-patch.ts";
import { stainTiles, type StainHue } from "../src/stain-look.ts";
import { seedOf } from "../src/place-noise.ts";
import { faceOf, type SurfaceTile } from "../../ui-contract/src/index.ts";

test("the picture's ranks are even, its slopes have a root mean square of 1, and it repeats without a seam", () => {
  const p = relief();
  const n = RELIEF_SIZE * RELIEF_SIZE;
  const bins = new Array<number>(8).fill(0);
  let sq = 0;
  for (let q = 0; q < n; q++) {
    bins[p[q * 4]! >> 5]!++;
    for (const c of [1, 2]) sq += (((p[q * 4 + c]! - 127.5) / 127.5) * SLOPE_RANGE) ** 2;
  }
  for (const b of bins) assert.ok(Math.abs(b / n - 1 / 8) < 0.01, `an even eighth in each band: ${b / n}`);
  assert.ok(Math.abs(Math.sqrt(sq / (2 * n)) - 1) < 0.03);
  // Across the repeat a rank changes by no more than it does between neighbours inside.
  const step = (x0: number, x1: number) => {
    let s = 0;
    for (let y = 0; y < RELIEF_SIZE; y++) s += Math.abs(p[(y * RELIEF_SIZE + x0) * 4]! - p[(y * RELIEF_SIZE + x1) * 4]!);
    return s / RELIEF_SIZE;
  };
  assert.ok(step(RELIEF_SIZE - 1, 0) < 1.5 * step(100, 101));
});

const R = 3_389_500;
const S = 64;
const LEVEL = 10;
const SPACING = ((Math.PI / 2) * R) / (2 ** LEVEL * S);
const SITE = { lat: 10.3, lon: 20.7 };

function tiles(over: Partial<SurfaceTile> = {}): SurfaceTile[] {
  const { face, u, v } = faceOf(siteFrame(SITE.lat, SITE.lon).up);
  const N0 = 2 ** LEVEL * S;
  const [cx, cy] = [((u + 1) / 2) * N0, ((v + 1) / 2) * N0];
  const N = S * S;
  const out: SurfaceTile[] = [];
  for (let y = Math.floor((cy - 80) / S); y <= Math.floor((cy + 80) / S); y++)
    for (let x = Math.floor((cx - 80) / S); x <= Math.floor((cx + 80) / S); x++)
      out.push({ address: "b", key: { face, level: LEVEL, x, y }, samples: S, spacing_m: SPACING, epoch_myr: 0, elevation_dm: new Array(N).fill(0), material: new Array(N).fill(2), cover: new Array(N).fill(0), albedo: new Array(N).fill(160), slope_ddeg: new Array(N).fill(0), surface_age_myr: new Array(N).fill(3000), pending: [], hash: `${x}/${y}`, ...over });
  return out;
}
const clipOf = (over: Partial<ClipmapSetup>, t = tiles()) => {
  const c = new GroundClipmap({ seed: seedOf("sol/mars"), tiles: t, level: LEVEL, samples: S, spacing_m: SPACING, radius_m: R, site: SITE, n: 31, levels: 8, beyond: () => ({ z: 0, cover: 0, material: 2, albedo: 0.16 }), detail: { roughness_m: 0 }, ...over });
  c.update(0, 0, 0);
  return c;
};

test("the grain carries on at the slope the baked levels have, by the same law, on any level", () => {
  const c = clipOf({ detail: { roughness_m: 2 } });
  const g = c.meanGrain();
  assert.ok(c.first[0]! > 0);
  for (const k of [1, 3, 5, 7]) {
    const baked = c.amplitudeAt(k, 0) / c.spacing(k);
    const drawn = slopeAt(g.log2_slope, g.hurst, c.spacing(k));
    if (baked < STEEPEST) assert.ok(Math.abs(drawn / baked - 1) < 0.02, `level ${k}: ${drawn} for ${baked}`);
    else assert.equal(drawn, STEEPEST);
  }
  // No roughness known: none drawn.
  assert.equal(slopeAtMetre(0, SPACING, 0.8), NO_SLOPE);
  assert.equal(clipOf({}).meanGrain().log2_slope, NO_SLOPE);
});

test("stones and clods come to the structure's roughness angle at their own width and fade under the hills above", () => {
  const tan20 = Math.tan((20 * Math.PI) / 180);
  assert.equal(gritSlope(tan20, GRIT_M), tan20);
  assert.equal(gritSlope(tan20, GRIT_M / 10), tan20, "no steeper finer than that");
  assert.ok(gritSlope(tan20, 1) < tan20 / 4 && gritSlope(tan20, 100) < 0.02);
  const c = clipOf({ detail: { roughness_m: 2 } });
  assert.ok(c.meanGrain().grit > 0.05, "the structures' own angle reaches the ground");
});

test("rock and mantle, each over its share, average to the ground's own colour", () => {
  const mean = [0.24, 0.16, 0.12];
  const rock = [0.18, 0.165, 0.14];
  for (const s of [0.05, 0.35, 0.8]) {
    const C = coverContrast(mean, rock, s);
    for (let b = 0; b < 3; b++) {
      const r = mean[b]! + C[b]!;
      const m = mean[b]! - (C[b]! * (1 - s)) / s;
      assert.ok(m > 0 && m <= 1.0001, `a mantle colour that can be: ${m}`);
      assert.ok(Math.abs((1 - s) * r + s * m - mean[b]!) < 1e-12);
    }
  }
  assert.deepEqual(coverContrast(mean, rock, 0), [0, 0, 0], "no mantle: the ground is the rock");
});

test("the near ground wears the colour the globe draws there, not its material's typed colour", () => {
  const rust: StainHue = { kind: "ferric-oxide", material_id: "r", share: 1, bare: 0, hue: [2, 0.8, 0.3], reflectance: [0.34, 0.15, 0.08], from: "powder" };
  const t = stainTiles(tiles({ dust: new Array(S * S).fill(128) } as Partial<SurfaceTile>), [rust]);
  const own = bareAt(t[0]!, 0)!;
  assert.ok(own.bare[0] / own.bare[2] > own.rock[0] / own.rock[2] + 0.5, "swept rock is less rusty than the ground as a whole");
  const p = readPatch(t, SITE.lat, SITE.lon, R, 1500, 21);
  const seen = groundColours(patchPoint(p, 0, 0)).albedo;
  for (let b = 0; b < 3; b++) assert.ok(Math.abs(seen[b]! - own.bare[b]!) < 1e-6);
  const c = clipOf({ air: true }, t);
  for (let b = 0; b < 3; b++) assert.ok(Math.abs(c.look[b]! - own.bare[b]!) < 1e-6);
  assert.ok(c.meanGrain().contrast[0] < -0.05, "bare rock drawn less red between the mantle");
});

test("the land round the site keeps its heights, the world's curve taken off, and says nothing past what is known", () => {
  const t = farLandTable((x, y) => (Math.abs(x) > 100e3 ? NaN : 500 + x / 100), [120e3, 30e3, 6e3], R);
  const at = (l: number, i: number, j: number) => t.z[(l * FAR_LAND_N + j) * FAR_LAND_N + i]!;
  const x = ((2 * 100) / (FAR_LAND_N - 1) - 1) * 6e3 * 0.9999;
  const y = ((2 * 20) / (FAR_LAND_N - 1) - 1) * 6e3 * 0.9999;
  assert.ok(Math.abs(at(2, 100, 20) - (500 + x / 100 - curveDrop(Math.hypot(x, y), R))) < 1e-2);
  assert.ok(at(0, 0, 64) < -10000, "nothing stands where the ground is not known");
});

test("the land's shadow reaches as far as a ray walked toward the sun says, whichever square it is asked in", () => {
  // A rim 8 km across and 3 km high, 60 km off, over gently rolling ground; the sun low, off the table's axes.
  const u: [number, number] = [Math.cos(0.4), Math.sin(0.4)];
  const land = (x: number, y: number) => 60 * Math.sin(x / 9e3) * Math.cos(y / 7e3) + 3000 * Math.exp(-(((x * u[0] + y * u[1] - 60e3) / 5e3) ** 2));
  const t = farLandTable(land, [120e3, 30e3, 6e3], R);
  const tan = 0.02;
  const s = landShadow(t, u, tan);
  for (let l = 0; l < 3; l++) {
    const cell = (2 * t.halves[l]! * 0.9999) / (FAR_LAND_N - 1);
    for (const [i, j] of [[0.39, 0.55], [0.5, 0.5], [0.23, 0.7], [0.63, 0.31]].map((p) => p.map((q) => Math.round(q * FAR_LAND_N)) as [number, number])) {
      const [x, y] = [-t.halves[l]! * 0.9999 + i * cell, -t.halves[l]! * 0.9999 + j * cell];
      let best = -Infinity;
      let far = 0;
      for (let d = 0; d < 110e3; d += 50) {
        const [px, py] = [x + u[0] * d, y + u[1] * d];
        const h = land(px, py) - curveDrop(Math.hypot(px, py), R) - d * tan;
        if (h > best) (best = h), (far = d);
      }
      const k = (l * FAR_LAND_N + j) * FAR_LAND_N + i;
      assert.ok(best > t.z[k]! + 200, "the rim shades this place");
      assert.ok(Math.abs(s.top[k]! - best) < 0.1 * (best - t.z[k]!), `square ${l}, ${i} ${j}: shaded to ${s.top[k]!.toFixed(0)} m, the ray says ${best.toFixed(0)} m`);
      assert.ok(Math.abs(s.off[k]! - far) < 4e3, `and by land ${s.off[k]!.toFixed(0)} m off, the ray says ${far} m`);
    }
  }
  const noon = landShadow(t, u, 5);
  assert.deepEqual(noon.top, t.z, "a high sun leaves every place its own ground");
});

test("the land's shadow by night says nothing on the console: a line for every sample held the page for seconds", (t) => {
  const said = t.mock.method(console, "warn", () => {});
  const land = createFarLand();
  land.set(farLandTable((x) => 500 + x / 100, [120e3, 30e3, 6e3], R));
  for (const down of [0.5, 0.9, 0.9999, 1]) land.sun(Math.sqrt(1 - down * down), 0, -down), land.set(farLandTable(() => 0, [120e3, 30e3, 6e3], R));
  land.dispose();
  assert.equal(said.mock.callCount(), 0);
});

test("the sky lights a slope that faces its bright side more, to first order exactly; an even sky, all alike", () => {
  for (const v of skyLean((_d, _s, o) => o.fill(1), 0.2)) assert.ok(Math.abs(v) < 1e-9);
  // A sky brighter toward the sun: the light on a gently tilted ground, summed directly.
  const sky = (d: readonly number[], sun: readonly number[]) => 1 + 2 * Math.max(0, d[0]! * sun[0]! + d[1]! * sun[1]! + d[2]! * sun[2]!) ** 4;
  const lean = skyLean((d, sun, o) => o.fill(sky(d, sun)), 0.1)[0]!;
  const sun = [Math.sqrt(0.99), 0, 0.1];
  const lit = (tilt: number) => {
    const n = [Math.sin(tilt), 0, Math.cos(tilt)];
    let E = 0;
    for (let i = 0; i < 200; i++)
      for (let k = 0; k < 200; k++) {
        const z = (i + 0.5) / 200;
        const s = Math.sqrt(1 - z * z);
        const a = ((k + 0.5) / 200) * 2 * Math.PI;
        const d = [s * Math.cos(a), s * Math.sin(a), z];
        E += sky(d, sun) * Math.max(0, d[0]! * n[0]! + d[2]! * n[2]!);
      }
    return E;
  };
  const by = (tilt: number) => ((1 + Math.cos(tilt)) / 2) * (1 + lean * Math.sin(tilt));
  assert.ok(lean > 0.2, `leans ${lean}`);
  for (const deg of [-15, 15]) {
    const t = (deg * Math.PI) / 180;
    assert.ok(Math.abs(lit(t) / lit(0) - by(t)) < 0.03, `${deg}: ${lit(t) / lit(0)} for ${by(t)}`);
  }
});

test("a rock hides its own bump in the ground, and its broken faces are flat however many triangles draw them", () => {
  const shapes = rockShapes();
  assert.equal(shapes.length, ROCK_SHAPES);
  shapes.forEach(({ positions: p, normals: m }, s) => {
    const pow = [6, 4, 2][Math.floor(s / 4)]!;
    let sharp = 0;
    let faces = 0;
    for (let v = 0; v < p.length; v += 3) {
      const [x, y, z] = [p[v]!, p[v + 1]!, p[v + 2]!];
      assert.ok(Math.abs(Math.hypot(m[v]!, m[v + 1]!, m[v + 2]!) - 1) < 1e-6);
      assert.ok(z >= -ROCK_FOOT - 1e-6 && Math.hypot(x, y, z) < 2.3);
      if (z < -1e-3) assert.ok(Math.abs(m[v + 2]!) < 1e-6 || Math.hypot(x, y) < 1e-6, `shape ${s}: a side under the ground's level stands upright: ${m[v + 2]}`);
      if (z <= 0.05) continue;
      // Outside the stamp (or as near as the worn edges bring it).
      const q = Math.abs(x) ** pow + Math.abs(y) ** pow;
      const top = q < 1 ? Math.sqrt(1 - q) : 0;
      assert.ok(z >= top * 0.86, `shape ${s}: ${z} under its bump's ${top}`);
    }
    // Triangles whose three normals agree lie on one face.
    for (let t = 0; t < p.length; t += 9) {
      if (p[t + 2]! < 0.05) continue;
      faces++;
      const dot = (a: number, b: number) => m[a]! * m[b]! + m[a + 1]! * m[b + 1]! + m[a + 2]! * m[b + 2]!;
      if (Math.min(dot(t, t + 3), dot(t, t + 6)) > 0.97) sharp++;
    }
    if (s < 8) assert.ok(sharp / faces > 0.3, `shape ${s}: ${sharp} of ${faces} triangles on flat faces`);
  });
});

test("the coarser ground round the baked square gives back the sun as the square does", () => {
  // Dry ground in one structure: the mean is that structure's own two rows, or the square's edge shows (30 Dec 2026).
  const c = clipOf({});
  const g = c.meanGrain();
  const [own, second, wb, w] = [0, 1, 2, 3].map((i) => c.recipe0[i]!) as [number, number, number, number];
  const top = c.recipe1[0]!;
  const t = reflectanceTable();
  for (let r = 0; r < 8; r++) {
    const here = (t[own * 12 + r]! * (1 - wb / 510) + t[second * 12 + r]! * (wb / 510)) * (1 - w / 255) + t[top * 12 + r]! * (w / 255);
    assert.ok(Math.abs(g.numbers[r]! - here) < 0.35 * Math.max(0.1, Math.abs(here)), `row ${r}: ${g.numbers[r]} for ${here}`);
  }
  assert.ok(g.numbers[2]! > 0.1, "some of it scatters as dust does");
  // Matt, for ground not baked yet: no more and no less than its reflectance.
  assert.deepEqual([MATT[0], MATT[2], MATT[3], MATT[4], MATT[6]], [0, 0, 0, 1, 1]);
});
