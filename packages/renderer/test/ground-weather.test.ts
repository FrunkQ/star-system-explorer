// The weather over the ground view (WX1): the kernel's cloud and falling drops as the shaders take them.
import test from "node:test";
import assert from "node:assert/strict";
import { airUnderDeck, deckAt, deckTable, deepest, fallsRound, rowAt, deckDrift, DECK_CELLS, cloudLetsThrough, cloudOverhead, lumpEdge, deckExposure, deckMeter, deckPattern, deckSeen, DECK_N, groundWeather, landing, pastDrops, shellsAt, SHELLS, splashLasts, underDeck, UNDER_N, wetAlbedo, wetness, type FallsHere, shellPath } from "../src/ground-weather.ts";
import { adaptedExposureView, groundAir, skyOnGround, sunLux, sunThrough, type ViewSample } from "../src/ground-air.ts";
import { patchAt, type CloudPatch } from "../src/ground-cloud-patch.ts";
import type { PlaceWeather } from "../../ui-contract/src/index.ts";

const rain: FallsHere = { kind: "rain", of: "water", rate_mm_h: 5, width_m: 0.0016, largest_m: 0.0067, fall_m_s: 5.7, count_m3: 110, extinction_m: 4.6e-4, splash: 3, splash_height_m: 0.03, density_kg_m3: 998, viscosity_pa_s: 1e-3 };
const place = (over: Partial<PlaceWeather["now"]>): PlaceWeather => ({
  lat_deg: 0,
  lon_deg: 0,
  day: 0,
  year_days: 365,
  now: { temperature_k: 298, pressure_bar: 1, wind_m_s: 4, wind_from_deg: 270, gustiness: 0, clouds: [], cloud_cover: 0, falling: "none", falling_of: "water", falling_mm_day: 0, visibility_km: 20, flashes_m2_s: 0, in_the_air: [], ...over },
});

test("a clear dry place asks nothing of the picture", () => {
  assert.equal(groundWeather(place({}), 0), null);
  assert.equal(groundWeather(null, 0), null);
  assert.equal(groundWeather(place({ falling: "rain", falling_mm_day: 0.02, falls: rain }), 0), null, "a day's trace of rain is not falling out of a clear sky");
  assert.equal(underDeck(null), 1);
  assert.equal(deckExposure(null), 1);
});

test("a lamp's glow is lost in the rain between, and in none above the cloud it falls from", () => {
  const w = { deck: { cover: 1, base_m: 1000, top_m: 3000, lift_m: 1000, optical_depth: 25 }, falls: rain };
  assert.equal(pastDrops(null, 0, 500, 500), 1);
  assert.ok(Math.abs(pastDrops(w, 2, 2, 1000) - Math.exp(-0.46)) < 1e-6, "level, all the way through drops");
  assert.ok(Math.abs(pastDrops(w, 5000, 0, 5000) - Math.exp(-0.46)) < 1e-6, "from above, only the last kilometre has drops");
});

test("cloud on cloud is one deck over the site's own ground; a thin veil above it is left out", () => {
  const w = groundWeather(place({ cloud_cover: 1, clouds: [{ kind: "cumulus", of: "water", cover: 1, base_m: 600, top_m: 2000, optical_depth: 15 }, { kind: "cumulonimbus", of: "water", cover: 0.5, base_m: 2000, top_m: 7000, optical_depth: 20 }, { kind: "cirrus", of: "ice", cover: 1, base_m: 7000, top_m: 15000, optical_depth: 0.8 }], falls: rain }), 250)!;
  assert.deepEqual(w.deck, { cover: 1, base_m: 850, top_m: 7250, lift_m: 600, optical_depth: 25 });
  // A west wind carries things east.
  assert.ok(Math.abs(w.wind[0] - 4) < 1e-9 && Math.abs(w.wind[1]) < 1e-9);
  assert.equal(w.falls, rain);
  const thin = groundWeather(place({ cloud_cover: 0.6, clouds: [{ kind: "cirrus", of: "ice", cover: 0.6, base_m: 7000, top_m: 15000, optical_depth: 0.8 }] }), 0)!;
  assert.equal(thin.deck!.optical_depth, 0.8);
});

test("the meter sees the cloud's tops from above, its underside from below, and neither the wrong way", () => {
  const w = groundWeather(place({ cloud_cover: 1, clouds: [{ kind: "nimbus", of: "water", cover: 1, base_m: 600, top_m: 9000, optical_depth: 40 }] }), 0)!;
  const air = groundAir({ beta: [37, 86, 211], scale_height: 8e3 / 6.371e6 }, 6.371e6);
  assert.equal(deckSeen(air, null, 0.5, 10, 0), null);
  const above = deckSeen(air, w, 0.5, 30000, 0)!;
  assert.ok(above([0, 0, -1]).hides > 0.99 && above([0, 0, 1]).hides === 0);
  const under = deckSeen(air, w, 0.5, 2, 0)!;
  assert.ok(under([0, 0, 1]).hides > 0.99 && under([0, 0, -1]).hides === 0);
  // With no air between, the cloud's own shape: three times as bright overhead.
  const bare = deckSeen(groundAir(null, 6.371e6), w, 0.5, 2, 0)!;
  assert.ok(Math.abs(bare([0, 0, 1]).L / bare([0, 0, 1e-9]).L - 3) < 1e-6);
});

test("a thick cloud lets through about a fifth of the light, a thin one nearly all", () => {
  assert.ok(Math.abs(cloudLetsThrough(40) - 0.18) < 0.01);
  assert.ok(cloudLetsThrough(0.3) > 0.95);
  const dim = groundWeather(place({ cloud_cover: 1, clouds: [{ kind: "nimbus", of: "water", cover: 1, base_m: 600, top_m: 9000, optical_depth: 40 }] }), 0);
  assert.ok(underDeck(dim!.deck) < 0.2 && deckExposure(dim) > 2);
  // At dusk the deck's top still has the sun: the ground under it is brighter than under an open sky, and the eye closes for it.
  assert.ok(deckExposure(dim, 1000) < 0.1);
});

test("the lumps drawn cover just the share they are given, soft edges and all", () => {
  const p = deckPattern();
  for (const c of [0, 0.05, 0.1, 0.25, 0.5, 0.75, 0.9, 0.95, 1]) {
    const { from, to } = lumpEdge(c);
    const drawn = p.reduce((n, v) => n + ((t) => t * t * (3 - 2 * t))(Math.min(1, Math.max(0, (v / 255 - from) / (to - from)))), 0) / p.length;
    assert.ok(Math.abs(drawn - c) < 0.01, `${c} drawn as ${drawn}`);
    if (c === 0 || c === 1) assert.equal(drawn, c, "no speck of cloud in a clear sky, no hole in a closed one");
  }
});

test("the share overhead is what stands over the site, not its cell's", () => {
  // Cloud everywhere but within 60 km of the site: half a cell's sky, and open sky for whoever stands there.
  const n = 64;
  const reach_m = 2e6;
  const data = new Float32Array(n * n * 2);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) data[(j * n + i) * 2] = ((((i + 0.5) / n) * 2 - 1) ** 2 + (((j + 0.5) / n) * 2 - 1) ** 2) * reach_m > 60e3 ? 1 : 0;
  const deck = { cover: 0, around: 0.5, base_m: 500, top_m: 2000, lift_m: 500, optical_depth: 10, patch: { n, reach_m, data } };
  assert.equal(cloudOverhead({ deck, falls: null, wind: [0, 0] }), 0);
  assert.equal(cloudOverhead({ deck: { ...deck, patch: { n, reach_m, data: data.map((_, k) => (k % 2 ? 0 : 1)) } }, falls: null, wind: [0, 0] }), 1);
  assert.equal(cloudOverhead({ deck: { ...deck, cover: 0.4, patch: undefined }, falls: null, wind: [0, 0] }), 0.4, "with no picture laid, the cell's own");
  assert.equal(cloudOverhead(null), 0);
});

test("the pattern covers the share of sky asked for, and stands over the site first", () => {
  const p = deckPattern();
  assert.equal(p[0], 255);
  for (const c of [0.2, 0.5, 0.8]) assert.ok(Math.abs(p.reduce((n, v) => n + (v / 255 > 1 - c ? 1 : 0), 0) / DECK_N ** 2 - c) < 0.01, `cover ${c}`);
});

test("laid each corner its own way, the pattern keeps the share of sky and never repeats", () => {
  assert.ok(deckAt(0, 0) > 0.98, "the site itself is under cloud");
  const at = Array.from({ length: 40000 }, (_, i) => [(i * 0.7548776662) % 59, (i * 0.569840291) % 53] as const);
  const v = at.map(([x, y]) => deckAt(x, y));
  for (const c of [0.1, 0.35, 0.7, 0.9]) assert.ok(Math.abs(v.filter((x) => x > 1 - c).length / v.length - c) < 0.015, `cover ${c}`);
  // One repeat of the picture on, whichever way, is another sky: no more like it than any two places are. (Laid edge to edge: 1.)
  const alike = (dx: number, dy: number) => at.slice(0, 8000).reduce((sum, [x, y], i) => sum + (v[i]! - 0.5) * (deckAt(x + dx, y + dy) - 0.5), 0) / 8000 / (1 / 12);
  assert.ok(alike(0, 0) > 0.9);
  for (const [x, y] of [[1, 0], [0, 1], [1, 1], [2, 0], [0, 3], [5, -2]] as const) assert.ok(Math.abs(alike(x, y)) < 0.1, `${x}, ${y} repeats on: ${alike(x, y)}`);
  // No flat-floored pit with a cliff round it at either end: the lowest few texels go down one by one, no two beside each
  // other further apart than elsewhere.
  const { bell } = deckTable();
  const next = (k: number) => Math.max(Math.abs(bell[k]! - bell[k - (k % DECK_N) + ((k + 1) % DECK_N)]!), Math.abs(bell[k]! - bell[(k + DECK_N) % bell.length]!));
  const steps = Array.from(bell, (v, k) => [Math.abs(v), next(k)] as const);
  const most = (list: readonly (readonly [number, number])[]) => list.reduce((m, [, s]) => Math.max(m, s), 0);
  assert.ok(most(steps.filter(([v]) => v > 2.6)) < 1.5 * most(steps.filter(([v]) => v < 2.6)), `${most(steps.filter(([v]) => v > 2.6))} at the ends`);
  assert.ok(new Set(steps.filter(([v]) => v > 2.6).map(([v]) => v)).size > 200);
  // It goes on smoothly over the grid's lines, and round again where the drift does.
  for (let i = 0; i < 2000; i++) for (const e of [-1e-7, 1e-7]) assert.ok(Math.abs(deckAt(Math.round(at[i]![0]), at[i]![1]) - deckAt(Math.round(at[i]![0]) + e, at[i]![1])) < 1e-3);
  assert.ok(Math.abs(deckAt(3.3, 60.9) - deckAt(3.3 + DECK_CELLS, 60.9 - DECK_CELLS)) < 1e-6);
  // The wind carries it whole: what stood over the site stands downwind of it later.
  const [wind, t, per] = [[7, -3] as const, 5e6, 1 / 20000];
  const [du, dv] = deckDrift(wind, t, per);
  assert.ok(deckAt(wind[0] * t * per + du, wind[1] * t * per + dv) > 0.98);
});

test("a dry place in a part-covered sky stands under cloud on as many days as its share says, and under rain always", () => {
  const cloud = { kind: "stratocumulus", of: "water", cover: 0.35, base_m: 470, top_m: 2000, optical_depth: 12 };
  const on = (day: number, over: Partial<PlaceWeather["now"]> = {}, lat_deg = 28.6084) => groundWeather({ ...place({ clouds: [cloud], ...over }), lat_deg, lon_deg: -80.6043, day }, 0)!;
  const days = Array.from({ length: 600 }, (_, d) => cloudOverhead(on(d)));
  assert.ok(Math.abs(days.reduce((a, b) => a + b, 0) / days.length - 0.35) < 0.04, "the share of the sky, day by day");
  assert.ok(days.filter((c) => c < 0.1).length > 50 && days.filter((c) => c > 0.8).length > 20, "some days clear over it, some covered");
  assert.deepEqual(on(12.2), on(12.9), "one sky all day");
  assert.deepEqual(on(12), on(12, {}, 28.61), "and the same a street away");
  const wet = on(12, { falls: rain });
  assert.equal(wet.from, undefined, "rain falls from the cloud over it");
  // The same where the orbit view's picture gives the share round the site.
  const patch: CloudPatch = { n: 4, reach_m: 2e6, data: Float32Array.from({ length: 32 }, (_, k) => (k % 2 ? 12 : 0.35)) };
  const laid = Array.from({ length: 600 }, (_, day) => cloudOverhead(groundWeather({ ...place({ clouds: [cloud] }), lat_deg: 28.6, lon_deg: -80.6, day }, 0, patch)));
  assert.ok(Math.abs(laid.reduce((a, b) => a + b, 0) / laid.length - 0.35) < 0.04 && laid.filter((c) => c < 0.1).length > 50, "under a picture too");
  // The light on the ground is read where the cloud is drawn.
  const [per, w] = [1 / (14 * 1530), on(12)];
  const [du, dv] = deckDrift(w.wind, 0, per, w.from);
  assert.ok(Math.abs(du - w.from![0]) < 1e-9 && Math.abs(dv - w.from![1]) < 1e-9);
});

test("the drops fall and drift at their own speed, wrapping in their box", () => {
  const wind: [number, number] = [3, 0];
  const step = 0.01;
  const a = shellsAt(rain, wind, [0, 0, 0], 100, 9000);
  const b = shellsAt(rain, wind, [0, 0, 0], 100 + step, 9000);
  const moved = (i: number, k: number) => ((((b[i]!.offset[k]! - a[i]!.offset[k]!) * 1 + 1.5) % 1) - 0.5) * a[i]!.box_m;
  for (let i = 0; i < SHELLS; i++) {
    assert.ok(Math.abs(moved(i, 2) + rain.fall_m_s * step) < 1e-6);
    assert.ok(Math.abs(moved(i, 0) - wind[0] * step) < 1e-6);
  }
  // A walker's step leaves each drop where it was over the ground.
  const c = shellsAt(rain, wind, [0.5, 0, 0], 100, 9000);
  assert.ok(Math.abs(((((c[0]!.offset[0]! - a[0]!.offset[0]!) + 1.5) % 1) - 0.5) * a[0]!.box_m + 0.5) < 1e-6);
  // Far boxes hold more drops than are drawn, and each streak stands for them.
  assert.ok(a[2]!.stands_for > a[0]!.stands_for);
});

test("rain wets the ground and snow does not; a wet surface is darker the higher its liquid's index", () => {
  assert.ok(wetness(rain) > 0.95);
  assert.equal(wetness({ ...rain, kind: "snow" }), 0);
  assert.ok(wetAlbedo(0.2, 1.33) < 0.13 && wetAlbedo(0.2, 1.33) > 0.11);
  assert.ok(wetAlbedo(0.2, 1.27) > wetAlbedo(0.2, 1.33));
  assert.equal(wetAlbedo(0.2, 1), 0.2);
});

test("a splash hangs longer where gravity is weak", () => {
  assert.ok(Math.abs(splashLasts(0.03, 9.81) - 0.156) < 0.002);
  assert.ok(splashLasts(0.03, 1.35) > 2.5 * splashLasts(0.03, 9.81));
  assert.ok(Math.abs(landing(rain) - 627) < 1);
});

/** The share of light coming down out of a cloud's underside that lands below a slab, by following photons: even scattering, none lost, the cloud sending back `back` of what comes up. */
function photons(depth: number, back: number, n = 40000): number {
  let seed = 7;
  const rnd = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  let down = 0;
  for (let i = 0; i < n; i++) {
    let t = 0;
    let mu = Math.sqrt(1 - rnd()); // depth below the cloud, and the cosine down
    for (;;) {
      t += -Math.log(1 - rnd()) * mu;
      if (t >= depth) {
        down++;
        break;
      }
      if (t < 0) {
        if (rnd() >= back) break;
        t = 0;
        mu = Math.sqrt(1 - rnd());
      } else mu = 2 * rnd() - 1;
    }
  }
  return down / n;
}

test("HZ2: light under a deck falls through the air below it as a photon count says, however deep", () => {
  const R = 6.05e6;
  const deck = { cover: 1, base_m: 44e3, top_m: 60e3, lift_m: 44e3, optical_depth: 30 };
  const soaks = cloudLetsThrough(30);
  const H = 15.9e3;
  for (const depth of [0.2, 2, 8]) {
    const beta = depth / ((H / R) * (1 - Math.exp(-44e3 / H)));
    const u = airUnderDeck(groundAir({ beta: [beta, beta, beta], scale_height: H / R }, R), deck, 0);
    const counted = soaks * photons(depth, 1 - soaks);
    assert.ok(Math.abs(u.ground[1] / counted - 1) < 0.08, `${depth}: ${u.ground[1]} against ${counted}`);
    // The sky seen from the ground, summed over the hemisphere, is the light that lands on it.
    let sum = 0;
    for (let i = 0; i < 400; i++) {
      const mu = (i + 0.5) / 400;
      const x = Math.sqrt(mu) * (UNDER_N - 1);
      const j = Math.min(UNDER_N - 2, Math.floor(x));
      const read = (t: Float32Array) => t[j * 3 + 1]! * (1 - x + j) + t[j * 3 + 4]! * (x - j);
      sum += (2 * Math.PI * mu * (read(u.glow) + (read(u.through) * u.base[1] * 3 * (2 * mu + 1)) / (7 * Math.PI))) / 400;
    }
    assert.ok(Math.abs(sum / u.ground[1] - 1) < 0.12, `${depth}: sky ${sum}, ground ${u.ground[1]}`);
  }
});

test("cloud goes round its world: from high up it ends at its own horizon, and from the ground it comes down to the ground's", () => {
  const R = 6e6;
  // Straight up from the ground, and straight down from above: the layer's own thickness.
  assert.ok(Math.abs(shellPath(0, 1, 1000, 5000, R).from - 1000) < 1 && Math.abs(shellPath(0, 1, 1000, 5000, R).len - 4000) < 1);
  assert.ok(Math.abs(shellPath(9e4, -1, 1000, 5000, R).from - 85000) < 1 && Math.abs(shellPath(9e4, -1, 1000, 5000, R).len - 4000) < 1);
  // From 90 km the top's horizon lies about 9.6 degrees down: a look above it meets no cloud, one below it does.
  const dip = Math.acos((R + 5000) / (R + 9e4));
  assert.equal(shellPath(9e4, -Math.sin(dip * 0.98), 1000, 5000, R).len, 0);
  assert.ok(shellPath(9e4, -Math.sin(dip * 1.02), 1000, 5000, R).len > 1e4);
  assert.equal(shellPath(9e4, 0.2, 1000, 5000, R).len, 0, "nothing overhead");
  // A level look from the ground meets the base where the ground has fallen that far away.
  assert.ok(Math.abs(shellPath(2, 0, 1000, 5000, R).from / Math.sqrt(2 * R * 998) - 1) < 1e-3);
  // From inside the layer, up and down to its two faces.
  assert.ok(Math.abs(shellPath(3000, 1, 1000, 5000, R).len - 2000) < 1 && Math.abs(shellPath(3000, -1, 1000, 5000, R).len - 2000) < 1);
  // The ground in front of the cloud hides it.
  assert.equal(shellPath(2, -0.5, 1000, 5000, R, 4).len, 0);
});

test("HZ2: Venus's sky from the ground is her air's colour and not her clouds'; under Earth's rain cloud little moves", () => {
  const venus = groundAir({ beta: [2635, 6240, 15570], scale_height: 15.9e3 / 6.05e6, haze: { tau: 0.3, albedo: [0.9993, 0.9972, 0.9375], g: 0.7 } }, 6.05e6);
  const v = airUnderDeck(venus, { cover: 1, base_m: 43.8e3, top_m: 59.75e3, lift_m: 43.8e3, optical_depth: 30 }, 2);
  const up = (UNDER_N - 1) * 3;
  assert.ok(v.through[up + 1]! < 1e-3, "the cloud itself is hidden");
  assert.ok(v.glow[up]! > 1.5 * v.glow[up + 1]! && v.glow[up + 1]! > 1.5 * v.glow[up + 2]!, `orange: ${[...v.glow.slice(up)]}`);
  assert.ok(v.ground[0] > 1.5 * v.ground[1], `${v.ground}`);
  const earth = groundAir({ beta: [37, 86, 211], scale_height: 8e3 / 6.371e6 }, 6.371e6);
  const e = airUnderDeck(earth, { cover: 1, base_m: 1000, top_m: 5000, lift_m: 1000, optical_depth: 20 }, 2);
  for (const c of [0, 1, 2]) assert.ok(Math.abs(e.ground[c]! / cloudLetsThrough(20) - 1) < 0.03, `${e.ground}`);
  assert.ok(e.through[up + 2]! > 0.95);
});

test("OB2: a deck seen from high above hides nothing between its own horizon and the eye's level", () => {
  const w = groundWeather(place({ cloud_cover: 1, clouds: [{ kind: "nimbus", of: "water", cover: 1, base_m: 600, top_m: 9000, optical_depth: 40 }] }), 0)!;
  // From 66 km the top of the deck ends 7.6 degrees down.
  const seen = deckSeen(groundAir(null, 6.371e6), w, 0.5, 66e3, 0)!;
  assert.equal(seen([0.998, 0, -0.06]).hides, 0);
  assert.ok(seen([0.98, 0, -0.2]).hides > 0.99);
});

test("OB4: the meter reads the shade a cloud lays on the ground, so ground under one at noon is not drawn nearly black", () => {
  const air = groundAir({ beta: [31, 73, 183], scale_height: 8.4e3 / 6.371e6 }, 6.371e6);
  const sun = [0, -0.6322, 0.7748];
  const [T, E] = [[0, 0, 0], [0, 0, 0]];
  sunThrough(air, 0, sun[2]!, T);
  skyOnGround(air, sun[2]!, 0, E);
  const looks: ViewSample[] = [-0.35, -0.25, -0.15, -0.08].map((z) => ({ d: [0, Math.sqrt(1 - z * z), z], hit: { dist_m: 2 / -z, z_m: 0, n: [0, 0, 1], albedo: 0.18 }, w: 1 }));
  /** How bright grey ground at the eye's feet is drawn, and the share of the clear sky's light on it: `off` metres north of the site. */
  const drawn = (cover: number, depth: number, off: number, reads = true) => {
    const w = groundWeather(place({ cloud_cover: cover, clouds: cover ? [{ kind: "cumulus", of: "water", cover, base_m: 900, top_m: 2300, optical_depth: depth }] : [] }), 0);
    // A day it stands under the pattern's thickest lump.
    if (w) w.from = [0, 0];
    const m = deckMeter(air, w, sun, 2, 0);
    const opened = deckExposure(w);
    const share = w ? 1 - cover * (1 - airUnderDeck(air, w.deck!, 0).ground[1]) : 1;
    const shade = m ? { sun: (l: ViewSample) => m.ground.sun(l.d[0]! * l.hit!.dist_m, off + l.d[1]! * l.hit!.dist_m, 0), sky: m.ground.sky } : undefined;
    const k = opened * adaptedExposureView(air, 6, sun, 2, looks, sunLux(1, 1.496e11, 5772), undefined, 0, [], undefined, undefined, m?.seen, 0, reads ? shade : undefined);
    const light = m ? (sun[2]! * T[1]! * m.ground.sun(0, off, 0) + m.ground.sky(E[1]!, 0)) * share : sun[2]! * T[1]! + E[1]!;
    return { L: (k * 0.18 * light) / Math.PI, light: light / (sun[2]! * T[1]! + E[1]!) };
  };
  const clear = drawn(0, 0, 0);
  // Under a lump: none of the sun, and the sky's light.
  const shadow = 0.6322 / 0.7748 * 900; // where the shadow of the lump over the site falls, north of it
  const under = drawn(0.4, 6, shadow);
  assert.ok(under.light < 0.5, `in the shade: ${under.light} of the clear light`);
  assert.ok(under.L > 0.6 * clear.L && under.L <= 1.35 * clear.L, `shaded ${under.L}, sunlit ${clear.L}`);
  assert.ok(under.L > 0.09, `and plainly lit: ${under.L}`);
  assert.ok(drawn(0.4, 6, shadow, false).L < 0.5 * clear.L, "taken for sunlit it was drawn at under half of that");
  // Under a whole cover the shade is the same everywhere, and what the picture was opened by already allows for it.
  const all = drawn(1, 20, 0);
  const was = drawn(1, 20, 0, false);
  assert.ok(Math.abs(all.L / was.L - 1) < 0.2, `overcast: ${all.L} against ${was.L}`);
});

test("OB4: the cloud's table is read between its texels at the place asked for", () => {
  const n = 8;
  const data = new Float32Array(n * n * 2);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) data.set([(i + 0.5) / n, (j + 0.5) / n], (j * n + i) * 2);
  const p: CloudPatch = { n, reach_m: 2e6, data };
  assert.deepEqual(patchAt(p, 0, 0).map((x) => Math.round(x * 1e6) / 1e6), [0.5, 0.5]);
  const [u, v] = patchAt(p, 2e5, 0);
  assert.ok(Math.abs(u - (0.5 + 0.5 * Math.sqrt(0.1))) < 1e-6 && Math.abs(v - 0.5) < 1e-6);
});

test("virga: what dries up lands on nobody, hangs in its shafts over a part-covered sky, and is read row by row", () => {
  const row = (height_m: number, width_m: number, fall_m_s: number, extinction_m: number, flake: number, left: number) => ({ height_m, width_m, fall_m_s, extinction_m, flake, left });
  const way = { base_m: 2600, melts_m: 2000, dries_m: 600, rows: [row(2600, 3e-3, 1, 2e-3, 1, 1), row(2000, 1e-3, 4, 2e-4, 0, 0.9), row(600, 1e-4, 0.3, 0, 0, 0)] };
  const falls: FallsHere = { ...rain, kind: "virga", width_m: 3e-3, fall_m_s: 1, count_m3: 300, splash: 0, splash_height_m: 0, share: 1, way };
  const sky = place({ cloud_cover: 1, clouds: [{ kind: "cumulus", of: "water", cover: 1, base_m: 2600, top_m: 3600, optical_depth: 12 }], falling: "virga", falling_mm_day: 1, falls });
  const w = groundWeather(sky, 100)!;
  assert.equal(w.falls, null, "none of it on the ground");
  assert.equal(fallsRound(w, [0, 0, 102], 0), null, "nor round an eye there");
  assert.equal(fallsRound(w, [0, 0, 5000], 0), null, "nor over the cloud");
  const up = fallsRound(w, [0, 0, 2699], 0)!;
  assert.ok(up.flake > 0.99 && up.fall_m_s < 1.01, "flakes just under the cloud");
  const melted = fallsRound(w, [0, 0, 2100], 0)!;
  assert.ok(melted.flake === 0 && Math.abs(melted.fall_m_s - 4) < 1e-9);
  assert.ok(Math.abs(melted.count_m3 / up.count_m3 - up.fall_m_s / 4) < 1e-9, "falling faster, they stand further apart");
  assert.equal(rowAt(way, 2300).width_m, 2e-3, "halfway between two rows");
  assert.equal(rowAt(way, 9000), way.rows[0]);
  assert.equal(rowAt(way, 0), way.rows[2]);
  // Of a cloud half the sky over, the quarter that rains leaves gaps between its shafts.
  const some = groundWeather({ ...sky, now: { ...sky.now, clouds: [{ ...sky.now.clouds[0]!, cover: 0.5 }], falls: { ...falls, share: 0.25 } } }, 0)!;
  const in_it = Array.from({ length: 400 }, (_, i) => fallsRound(some, [700 * (i % 20), 700 * Math.floor(i / 20), 2300], 0)).filter(Boolean).length / 400;
  assert.ok(in_it > 0.08 && in_it < 0.5, `${in_it}`);
  assert.ok(deepest(1) === 1 && deepest(0.1) > 3);
});

test("the air under a deck is worked out once while nothing about it changes, and again when something does", () => {
  const ga = groundAir({ beta: [1e-2, 2e-2, 5e-2], scale_height: 8000 / 6.371e6 }, 6.371e6);
  const deck = { cover: 0.6, base_m: 1000, top_m: 3000, lift_m: 1000, optical_depth: 9 };
  const first = airUnderDeck(ga, deck, 2);
  airUnderDeck(ga, deck, 0);
  assert.equal(airUnderDeck(ga, { ...deck, cover: 0.2 }, 2), first, "how much sky it covers is not in it");
  for (const other of [airUnderDeck(ga, deck, 500), airUnderDeck(ga, { ...deck, optical_depth: 10 }, 2), airUnderDeck(ga, { ...deck, base_m: 1200 }, 2)]) assert.notDeepEqual(other, first);
});
