// The cloud over a landing is the orbit view's (FE3): the same pattern at the same places, and the deck drawn from it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { coverAbove, coverDetail, coverFrequency, coverOffsets, coverShare, coverThreshold, type CloudDecks } from "../src/cloud-cover.ts";
import { layPatch, patchMean, patchUv, PATCH_REACH_M, type CloudPatch, type SiteCloud } from "../src/ground-cloud-patch.ts";
import { groundWeather, siteCloud } from "../src/ground-weather.ts";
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
function lay(d: CloudDecks, lat: number, lon: number, own: SiteCloud | null = null, n = 64): CloudPatch {
  const rows = layPatch(d, { lat, lon }, R, own, n);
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

/** The kernel's weather at a place with this much rain a day from broken cloud: the drops as it sends them for Arizona. */
const raining = (mm_day: number, cover: number) =>
  here({
    cloud_cover: cover,
    clouds: [{ kind: "stratocumulus", of: "water", cover, base_m: 900, top_m: 2100, optical_depth: 6 }],
    falling: "rain",
    falling_mm_day: mm_day,
    falls: { kind: "rain", of: "water", rate_mm_h: mm_day / 4.8, width_m: 0.0007, largest_m: 0.006, fall_m_s: 3, count_m3: 103, extinction_m: 6.3e-5, splash: 2, splash_height_m: 0.01, density_kg_m3: 1000, viscosity_pa_s: 0.001, flashes_m2_s: 0 },
  });

test("rain follows its cloud: a dry place is mostly dry with open sky, a wet one is under rain even in the pattern's gaps", () => {
  const share = (mm_day: number, cover: number) => {
    const d = decks(cover, 6);
    let [wet, sky] = [0, 0];
    for (let k = 0; k < 40; k++) {
      const p = lay(d, 60 * Math.sin(k * 1.7), k * 97, siteCloud(raining(mm_day, cover), d), 48);
      const w = groundWeather(raining(mm_day, cover), 0, p)!;
      // Where it rains the site is under cloud, and never the other way about.
      assert.equal(!!w.falls, w.deck!.cover >= 0.5, `site ${k}: rain ${!!w.falls} under ${w.deck!.cover}`);
      wet += w.falls ? 1 / 40 : 0;
      sky += w.deck!.cover / 40;
    }
    return { wet, sky };
  };
  const [dry, soaked] = [share(0.59, 0.29), share(9, 0.95)];
  assert.ok(dry.wet > 0.05 && dry.wet < 0.5 && Math.abs(dry.sky - 0.29) < 0.15, JSON.stringify(dry));
  assert.ok(soaked.wet > 0.999 && soaked.sky > 0.85, JSON.stringify(soaked));
});

test("a wet place in a gap has the cloud it rains from, with that cloud's own share and depth, and it is small", () => {
  const bare = decks(0, 20);
  // The rain's cloud alone, so the small patch is told from the site's own deck.
  const rain = (w: PlaceWeather) => siteCloud(w, bare)!.rain;
  const wet: SiteCloud = { decks: null, rain: rain(raining(16.6, 0.88)) };
  assert.deepEqual(wet.rain, { cover: 0.88, depth: 6 });
  const over = patchMean(lay(bare, 10, 20, wet, 256), 1000);
  assert.ok(Math.abs(over.cover - 0.88) < 0.05 && Math.abs(over.depth - 6) < 0.1, JSON.stringify(over));
  assert.ok(near(lay(bare, 10, 20, wet), 60000, 0).share < 1e-9);
  assert.equal(rain(raining(0.59, 0.29)), null, "a trace from little cloud fills no gap");
  assert.equal(rain(here({ cloud_cover: 1, clouds: raining(1, 1).now.clouds })), null, "no rain, no cloud added");
});

test("the sky at a site is its own weather's, and the orbit view's a picture's texel away", () => {
  const mean = (d: CloudDecks, w: PlaceWeather, within_m: number) => {
    let sum = 0;
    for (let k = 0; k < 24; k++) sum += patchMean(lay(d, 60 * Math.sin(k * 1.7), k * 97, siteCloud(w, d), 48), within_m).cover / 24;
    return sum;
  };
  // A clear cape in a cloudy sea, drawn from orbit on texels 300 km wide.
  const wide = (cover: number) => ({ ...decks(cover, 6), width: 128, height: 64, layers: [new Uint8Array(128 * 64 * 4).map((_, i) => decks(cover, 6).layers[0]![i % 4]!)] }) as CloudDecks;
  const sea = wide(0.9);
  assert.equal(mean(sea, here({}), 20000), 0, "clear by the card is clear overhead");
  assert.ok(mean(sea, here({}), PATCH_REACH_M) > 0.8, "and the sea keeps its cloud");
  // A cloudy site under a clear picture, dry.
  const cloudy = here({ cloud_cover: 0.8, clouds: raining(1, 0.8).now.clouds });
  assert.ok(Math.abs(mean(wide(0), cloudy, 20000) - 0.8) < 0.15);
  // Where the two agree, nothing moves.
  const same = wide(0.5);
  const agreed = here({ cloud_cover: 0.5, clouds: raining(1, 0.5).now.clouds });
  const [a, b] = [lay(same, 20, 30), lay(same, 20, 30, siteCloud(agreed, same))];
  assert.ok(a.data.every((v, i) => i % 2 === 1 || Math.abs(v - b.data[i]!) < 0.05));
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
