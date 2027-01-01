import test from "node:test";
import assert from "node:assert/strict";
import { lifeLayer, readGas, strandCloud, strandMeter, WEB_STRANDS } from "../src/web-strands.ts";
import type { WebStrands } from "../../ui-contract/src/index.ts";

const N = 8;
const EXTENT = 80;
const SPAN = 100;
/** An even cube, 8 parcels a side, one of them crowded. */
function cube(): WebStrands {
  const place = new Uint16Array(3 * N ** 3);
  const crowding = new Uint16Array(N ** 3).fill(1 + Math.round((3 / 8) * 65534));
  for (let i = 0; i < N ** 3; i++)
    for (let k = 0; k < 3; k++) place[3 * i + k] = Math.round((((Math.floor(i / N ** k) % N) + 0.5) * (EXTENT / N) - EXTENT / 2 + SPAN / 2) * (65535 / SPAN));
  crowding[3 + 8 * 3 + 64 * 3] = 1 + Math.round((5 / 8) * 65534);
  crowding[0] = 0;
  // Ten thousand kelvin below the mean, a million at a hundred times it; mark as temperature.
  const table = (from: number, step: number, t: number[]) => ({ from, step, temperature_k: t, mark_m2: t.map((x) => x * 1e30) });
  return {
    t_gyr: 13.8, z: 0, now_gyr: 13.8, centre: [5, 5, 5], extent: EXTENT, n: N, scale_factor: 1, finest_mpc: 16, parcel_msun: 1e13, gas_share: 0.16,
    place, place_span_mpc: SPAN, crowding, crowding_log10: [-3, 8],
    thin_gas: table(-2, 1, [1e4, 1e4, 1e4, 1e5, 1e6, 1e7]), halo_gas: table(10, 1, [1e4, 1e5, 1e6, 1e7, 1e8, 1e9]), model: [],
  };
}
const sum = (a: ArrayLike<number>) => Array.from(a).reduce((x, y) => x + y, 0);

test("matter is counted once: what a halo holds comes out of the parcels", () => {
  const s = cube();
  const bare = strandCloud(s, []);
  const one = strandCloud(s, [{ position: [5, 5, 5], halo_msun: 1e15 }]);
  assert.equal(one.haloes, 1);
  // The halo sits in the middle, where all of it is drawn; the parcels give up its mass evenly.
  const loose = sum(one.dark.holds) - 1e15 * 0.84;
  assert.ok(Math.abs(loose / sum(bare.dark.holds) - (1 - 1e15 / (1e13 * N ** 3))) < 1e-3, `${loose}`);
  assert.ok(bare.parcels < N ** 3, "a parcel carried out is not drawn, nor are the cube's faces");
});

test("only warm gas marks the light, and hotter gas is paler", () => {
  const c = strandCloud(cube(), [{ position: [5, 5, 5], halo_msun: 1e14 }]);
  assert.equal(c.gas.sigma.length, 1 + WEB_STRANDS.gas_balls.length, "the crowded parcel and the halo's balls");
  const hue = (i: number) => c.gas.rgb[3 * i + 2]! / c.gas.rgb[3 * i]!;
  assert.ok(hue(1) > hue(0), "a cluster's gas is whiter than a strand's");
  assert.ok(Math.abs(readGas(cube().thin_gas, 2.5).log_k - 6.5) < 1e-9);
});

test("the meter reads the mean column, less out of the slice, and the same by samples", () => {
  const c = strandCloud(cube(), []);
  const view = { eye: [0, 0, 2000] as [number, number, number], forward: [0, 0, -1] as [number, number, number], up: [0, 1, 0] as [number, number, number], fovY: 80 / 2000, aspect: 1 };
  const all = strandMeter(c.dark, view, null) * 4 * Math.PI;
  // Everything in frame, over the frame's area at the cube.
  assert.ok(Math.abs(all / (sum(c.dark.holds) / EXTENT ** 2) - 1) < 0.05, `${all}`);
  const slab = { at: [0, 0, 0] as [number, number, number], toward: [0, 0, -1] as [number, number, number], sigma: 8 };
  assert.ok(strandMeter(c.dark, view, slab) * 4 * Math.PI < 0.5 * all);
  // What the level below has taken over is not read: half gone reads half way, and nothing is left of a fade round it all.
  const fade = (inside: number, radius = 10 * EXTENT) => strandMeter(c.dark, view, null, 1, { centre: [0, 0, 0], radius, inside }) * 4 * Math.PI;
  assert.equal(fade(0), 0);
  assert.ok(Math.abs(fade(0.5) / all - 0.5) < 1e-9);
  assert.ok(fade(0, EXTENT / 4) > 0 && fade(0, EXTENT / 4) < all);
});

test("the life mark holds each galaxy's safe stars once, and none past the faces", () => {
  const at = (x: number, stars_msun: number, safe_share: number) => ({ position: [x, 0, 0], stars_msun, safe_share });
  const l = lifeLayer([0, 0, 0], EXTENT, [at(1, 1e11, 0.5), at(2, 1e11, 0), at(EXTENT, 1e11, 1)]);
  assert.ok(Math.abs(sum(l.holds) / 5e10 - 1) < 1e-6, `${sum(l.holds)}`);
});
