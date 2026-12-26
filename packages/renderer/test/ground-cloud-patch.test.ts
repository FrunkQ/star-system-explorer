// The cloud over a landing is the orbit view's (FE3): the same pattern at the same places, and the deck drawn from it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { coverAbove, coverDetail, coverFrequency, coverOffsets, coverShare, coverThreshold, type CloudDecks } from "../src/cloud-cover.ts";
import { layPatch, patchMean, patchUv, PATCH_REACH_M, type CloudPatch } from "../src/ground-cloud-patch.ts";
import { groundWeather } from "../src/ground-weather.ts";
import { NUM, type V3 } from "../src/ladder-noise.ts";
import { CLOUD_G, slabReflectance } from "../src/weather.ts";
import type { PlaceWeather } from "../../ui-contract/src/index.ts";

const R = 6.371e6;
const freq = coverFrequency(Math.sqrt((4 * Math.PI) / (6 * 48 * 48)));
/** One deck of the same cover and depth all round the world. */
function decks(cover: number, tau: number): CloudDecks {
  const layer = new Uint8Array(8 * 4 * 4);
  for (let i = 0; i < 32; i++) layer.set([...Array<number>(3).fill(Math.round(slabReflectance(tau, CLOUD_G) * 255)), Math.round(coverThreshold(cover) * 255)], i * 4);
  return { width: 8, height: 4, layers: [layer], freq, offsets: coverOffsets("sys|world"), heights: [{ base_m: 1500, top_m: 5000 }] } as unknown as CloudDecks;
}
function lay(d: CloudDecks, lat: number, lon: number, rain = false, n = 64): CloudPatch {
  const rows = layPatch(d, { lat, lon }, R, rain, n);
  for (;;) {
    const r = rows.next();
    if (r.done) return r.value;
  }
}
/** The table read at a point round the site, from the nearest texel, and where that texel stands. */
function near(p: CloudPatch, x: number, y: number): { share: number; x: number; y: number } {
  const [u, v] = patchUv(x, y, p.reach_m);
  const [i, j] = [Math.floor(u * p.n), Math.floor(v * p.n)];
  const [a, b] = [((i + 0.5) / p.n) * 2 - 1, ((j + 0.5) / p.n) * 2 - 1];
  const rho = Math.hypot(a, b);
  return { share: p.data[(j * p.n + i) * 2]!, x: a * rho * p.reach_m, y: b * rho * p.reach_m };
}
const here = (over: Partial<PlaceWeather["now"]>): PlaceWeather => ({ lat_deg: 0, lon_deg: 0, day: 0, year_days: 365, now: { temperature_k: 298, pressure_bar: 1, wind_m_s: 4, wind_from_deg: 270, gustiness: 0, clouds: [], cloud_cover: 0, falling: "none", falling_of: "water", falling_mm_day: 0, visibility_km: 20, flashes_m2_s: 0, in_the_air: [], ...over } });

test("the cloud laid round a site is the cloud drawn from orbit at the same place on the world", () => {
  const d = decks(0.5, 20);
  const p = lay(d, 0, 0);
  let [cloud, clear] = [0, 0];
  for (let k = 0; k < 60; k++) {
    // On the equator at longitude 0 east is +y and north is +z: the place on the sphere without the table's own sums.
    const at = near(p, 9e5 * Math.cos(k * 2.4) * Math.sqrt((k + 1) / 60), 9e5 * Math.sin(k * 2.4) * Math.sqrt((k + 1) / 60));
    const m = Math.hypot(at.x, at.y);
    const s = Math.sin(m / R);
    const dir: V3<number> = [Math.cos(m / R), (s * at.x) / m, (s * at.y) / m];
    const q = dir.map((v, i) => v * freq + d.offsets[0]![i]!) as V3<number>;
    // Drawn from orbit by a pixel as wide as the texel there.
    const g = coverDetail(NUM, q, R / freq / ((4 * Math.sqrt(m / PATCH_REACH_M) * PATCH_REACH_M) / p.n));
    const seen = coverShare(NUM, g.value, g.spread, Math.round(coverThreshold(0.5) * 255) / 255, 0.02, coverAbove);
    assert.ok(Math.abs(at.share - seen) < 0.03, `${at.x.toFixed(0)}, ${at.y.toFixed(0)}: ${at.share} against ${seen}`);
    if (seen > 0.9) cloud++;
    if (seen < 0.1) clear++;
  }
  assert.ok(cloud > 5 && clear > 5, `cloud ${cloud} and clear ${clear} both met`);
});

test("the table keeps the cover and the depth it was given", () => {
  let mean = 0;
  for (let k = 0; k < 6; k++) mean += patchMean(lay(decks(0.4, 20), [-60, -30, 0, 20, 45, 70][k]!, k * 57), PATCH_REACH_M).cover / 6;
  assert.ok(Math.abs(mean - 0.4) < 0.06, `cover ${mean}`);
  const full = patchMean(lay(decks(1, 20), 10, 20), PATCH_REACH_M);
  assert.ok(full.cover > 0.99 && Math.abs(full.depth - 20) < 5, `depth ${full.depth}`);
  assert.equal(patchMean(lay(decks(0, 20), 10, 20), PATCH_REACH_M).cover, 0);
});

test("rain at the site has its cloud overhead, and a dry clear site has none", () => {
  const d = decks(0, 20);
  assert.ok(patchMean(lay(d, 10, 20, true, 256), 1000).cover > 0.9);
  assert.ok(near(lay(d, 10, 20, true), 60000, 0).share < 1e-9, "a shower is small");
});

test("a site under a gap has open sky over it; a clear site sees the cloud away from it", () => {
  const n = 64;
  const gap: CloudPatch = { n, reach_m: PATCH_REACH_M, data: new Float32Array(n * n * 2), heights: { base_m: 1500, top_m: 5000 } };
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) if (Math.hypot(i - n / 2 + 0.5, j - n / 2 + 0.5) > 10) gap.data.set([1, 12], (j * n + i) * 2);
  const half = groundWeather(here({ cloud_cover: 0.6, clouds: [{ kind: "cumulus", of: "water", cover: 0.6, base_m: 600, top_m: 2000, optical_depth: 15 }] }), 0, gap)!.deck!;
  assert.deepEqual([half.cover, half.around, half.base_m], [0, 0.6, 600]);
  const clear = groundWeather(here({}), 100, gap)!.deck!;
  assert.deepEqual([clear.cover, clear.base_m, clear.lift_m, Math.round(clear.optical_depth)], [0, 1600, 1500, 12]);
  assert.ok(clear.around! > 0.9);
  // No cloud anywhere near: nothing drawn.
  assert.equal(groundWeather(here({}), 0, { ...gap, data: new Float32Array(n * n * 2) }), null);
});
