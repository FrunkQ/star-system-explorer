// The cloud over a landing is the cloud the world was drawn with from orbit (FE3; Alex 26 Dec 2026: "as you approach
// would you actually see those clouds in close up and pass through"). The two views read one weather, but each had a
// pattern of its own, so a gap aimed for from orbit was not there on the way down. Here the orbit view's own pattern
// (cloud-cover.ts, the same decks, seed and thresholds, as gpu-cloud-decks.ts draws them) is laid out once round the
// site as a small table, share of cloud and optical depth, which the ground view's deck reads (gpu-weather.ts). Lumps
// finer than the pattern's smallest octave (about 12 km on an Earth) stay the ground view's own. Presentation only.
import { cloudBody, coverAbove, coverDetail, coverShare, coverThreshold, type CloudDecks } from "./cloud-cover.ts";
import { NUM, type V3 } from "./ladder-noise.ts";
import { CLOUD_G } from "./weather.ts";

/** Texels a side. */
export const PATCH_N = 256;
/** The table's edge is this far from the site along each axis, metres: past what an eye at the top of a descent looks down on. */
export const PATCH_REACH_M = 2e6;
/** A layer this deep hides the sun's disc and is part of the deck drawn (ground-weather.ts `DECK_DEPTH`). */
const THICK = 2;
/** The raining cloud laid over a site in a gap reaches this far, metres: smaller than the orbit view can show (fudge register, FE3-shower). */
const SHOWER_M = 6000;

/** The cloud it rains from over a site: the share of sky and the depth its own weather gives (ground-weather.ts `siteCloud`). */
export interface Shower {
  cover: number;
  depth: number;
}

/** What the site's own weather says of the cloud there, which the orbit view's picture is too coarse to know: a cape in a cloudy sea is land. */
export interface SiteCloud {
  /** The site's share and depth for each deck, lowest first; null where the decks have no heights to tell them by. */
  decks: Shower[] | null;
  /** The cloud it rains from; null for none. */
  rain: Shower | null;
}

export interface CloudPatch {
  n: number;
  reach_m: number;
  /** Share of cloud and its optical depth, two numbers a texel; row 0 at the south, column 0 at the west (`patchUv`). */
  data: Float32Array;
  /** The deck of the world's own mean heights, metres, for a site whose own cell is clear; absent where none is known. */
  heights?: { base_m: number; top_m: number };
}

/**
 * Where a point east `x` and north `y` of the site (metres along the ground) is read, 0 to 1 each way. Distance goes as
 * the square, so the table is fine at the site and coarse at its edge, as an eye coming down sees it. gpu-weather.ts
 * holds the same sum.
 */
export function patchUv(x: number, y: number, reach_m = PATCH_REACH_M): [number, number] {
  const k = 0.5 / Math.sqrt(Math.max(1, Math.hypot(x, y)) * reach_m);
  return [0.5 + x * k, 0.5 + y * k];
}

/** A deck picture read at a direction: its brightest colour's in-cloud reflectance, and its cover threshold, 0..1. */
function deckAt(layer: Uint8Array, w: number, h: number, d: V3<number>): [number, number] {
  // gpu-cloud-decks.ts: column u looks along (-cos 2πu, -sin 2πu), row 0 at the south; wrapped round, held at the poles.
  const u = Math.atan2(-d[1], -d[0]) / (2 * Math.PI);
  const fx = (u - Math.floor(u)) * w - 0.5;
  const fy = Math.min(h - 1, Math.max(0, (1 - Math.acos(Math.min(1, Math.max(-1, d[2]))) / Math.PI) * h - 0.5));
  const [x0, y0] = [Math.floor(fx), Math.min(h - 2, Math.floor(fy))];
  const [tx, ty] = [fx - x0, fy - y0];
  const at = (i: number, j: number, c: number) => layer[((y0 + j) * w + ((x0 + i + w) % w)) * 4 + c]!;
  const read = (c: number) => ((at(0, 0, c) * (1 - tx) + at(1, 0, c) * tx) * (1 - ty) + (at(0, 1, c) * (1 - tx) + at(1, 1, c) * tx) * ty) / 255;
  return [Math.max(read(0), read(1), read(2)), read(3)];
}

/** Optical depth from a slab's reflectance (weather.ts `slabReflectance` turned round). */
const depthOf = (r: number) => (2 * r) / (Math.max(0.02, 1 - r) * (1 - CLOUD_G));

/** A slab's reflectance from its optical depth: `depthOf` turned round. */
const reflOf = (depth: number) => ((x) => x / (2 + x))(depth * (1 - CLOUD_G));

/** One row of the table at a time, so the caller can let the page breathe between them. */
export function* layPatch(decks: CloudDecks, site: { lat: number; lon: number }, radius_m: number, own: SiteCloud | null = null, n = PATCH_N, reach_m = PATCH_REACH_M): Generator<undefined, CloudPatch> {
  const rad = Math.PI / 180;
  const [sa, ca, so, co] = [Math.sin(site.lat * rad), Math.cos(site.lat * rad), Math.sin(site.lon * rad), Math.cos(site.lon * rad)];
  const up: V3<number> = [ca * co, ca * so, sa];
  const east: V3<number> = [-so, co, 0];
  const north: V3<number> = [-sa * co, -sa * so, ca];
  const cell_m = radius_m / decks.freq;
  // coverAbove as the GPU reads it, from a table: this is asked several times a texel.
  const above = Float32Array.from({ length: 1025 }, (_, i) => coverAbove(i / 1024));
  const aboveAt = (x: number) => above[Math.round(Math.min(1, Math.max(0, x)) * 1024)]!;
  // Each deck's cover and depth at the site is the site's own, giving way to the orbit picture's over the width of one of
  // its texels, the least it can tell apart. The pattern is the same one, so where the two agree nothing moves
  // (thresholds in the picture's own 255 steps).
  const blur_m = (2 * Math.PI * radius_m) / decks.width;
  const site_decks = own?.decks?.map((c) => [reflOf(c.depth), Math.round(coverThreshold(c.cover) * 255) / 255] as const);
  const read = (k: number, d: V3<number>, r_m: number): [number, number] => {
    const [refl, t] = deckAt(decks.layers[k]!, decks.width, decks.height, d);
    const s = site_decks?.[k];
    const w = s ? Math.exp(-((r_m / blur_m) ** 2)) : 0;
    if (!s || w < 1e-3) return [refl, t];
    // No cloud has no depth of its own to mix in.
    const r = !(s[1] < 1) ? refl : t >= 1 || !(refl > 0) ? s[0] : refl + (s[0] - refl) * w;
    return [r, t + (s[1] - t) * w];
  };
  // Where the site has no cloud thick enough to hide the sun, its thin cloud is the deck (ground-weather.ts).
  const here = decks.layers.map((_, k) => read(k, up, 0));
  const thin = !here.some(([r, t]) => depthOf(r) >= THICK && t < 1);
  const data = new Float32Array(n * n * 2);
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const [u, v] = [((i + 0.5) / n) * 2 - 1, ((j + 0.5) / n) * 2 - 1];
      const rho = Math.hypot(u, v);
      const r_m = rho * rho * reach_m;
      const a = Math.min(Math.PI, r_m / radius_m);
      const [s, c] = [Math.sin(a) / rho, Math.cos(a)];
      const d = [0, 1, 2].map((k) => up[k]! * c + (east[k]! * u + north[k]! * v) * s) as V3<number>;
      // The orbit pattern no finer than a texel, as it is drawn no finer than a pixel.
      const texel_m = Math.max(1, (4 * rho * reach_m) / n);
      let clear = 1;
      let depth = 0;
      decks.layers.forEach((_, k) => {
        const [refl, t] = read(k, d, r_m);
        if (t >= 1 || !(refl > 0) || (!thin && depthOf(refl) < THICK)) return;
        const off = decks.offsets[k]!;
        const q = d.map((x, ax) => x * decks.freq + off[ax]!) as V3<number>;
        const p = coverDetail(NUM, q, cell_m / texel_m);
        const share = coverShare(NUM, p.value, p.spread, t, 0.02, aboveAt);
        if (share < 0.004) return;
        clear *= 1 - share;
        depth += share * depthOf(Math.min(0.97, refl * cloudBody(NUM, refl, p.value, p.spread, t, aboveAt)));
      });
      let share = 1 - clear;
      depth = share > 0 ? depth / share : 0;
      const shower = own?.rain;
      if (shower) {
        const near = shower.cover * Math.exp(-((r_m / SHOWER_M) ** 2));
        if (near > share) [share, depth] = [near, Math.max(depth, shower.depth)];
      }
      data[(j * n + i) * 2] = share;
      data[(j * n + i) * 2 + 1] = depth;
    }
    yield;
  }
  // The lowest deck that holds cloud, for a site whose own cell has none.
  const hs = decks.heights?.filter((h) => h.top_m > h.base_m) ?? [];
  return { n, reach_m, data, ...(hs[0] ? { heights: hs[0] } : {}) };
}

/** The whole table, a few milliseconds of work at a time. */
export async function readCloudPatch(decks: CloudDecks, site: { lat: number; lon: number }, radius_m: number, own: SiteCloud | null): Promise<CloudPatch> {
  const rows = layPatch(decks, site, radius_m, own);
  for (;;) {
    const until = performance.now() + 6;
    while (performance.now() < until) {
      const r = rows.next();
      if (r.done) return r.value;
    }
    await new Promise((go) => setTimeout(go, 0));
  }
}

/** The share of cloud and its depth at a point east and north of the site, read between texels as gpu-weather.ts reads it. */
export function patchAt(p: CloudPatch, x: number, y: number): [number, number] {
  const [u, v] = patchUv(x, y, p.reach_m).map((c) => Math.min(p.n - 1, Math.max(0, c * p.n - 0.5))) as [number, number];
  const [x0, y0] = [Math.min(p.n - 2, Math.floor(u)), Math.min(p.n - 2, Math.floor(v))];
  const [tx, ty] = [u - x0, v - y0];
  const at = (c: number, i: number, j: number) => p.data[((y0 + j) * p.n + x0 + i) * 2 + c]!;
  const read = (c: number) => (at(c, 0, 0) * (1 - tx) + at(c, 1, 0) * tx) * (1 - ty) + (at(c, 0, 1) * (1 - tx) + at(c, 1, 1) * tx) * ty;
  return [read(0), read(1)];
}

/** The mean share of cloud, and that cloud's mean depth, within `within_m` of the site. */
export function patchMean(p: CloudPatch, within_m: number): { cover: number; depth: number } {
  let [area, share, depth] = [0, 0, 0];
  for (let j = 0; j < p.n; j++)
    for (let i = 0; i < p.n; i++) {
      const rho2 = (((i + 0.5) / p.n) * 2 - 1) ** 2 + (((j + 0.5) / p.n) * 2 - 1) ** 2;
      if (rho2 * p.reach_m > within_m) continue;
      // A texel's ground goes as the square of its distance out in the table (2 rho^2).
      const s = p.data[(j * p.n + i) * 2]!;
      area += rho2;
      share += rho2 * s;
      depth += rho2 * s * p.data[(j * p.n + i) * 2 + 1]!;
    }
  return { cover: area > 0 ? share / area : 0, depth: share > 0 ? depth / share : 0 };
}
