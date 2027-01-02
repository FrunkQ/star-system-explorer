// A giant's mixed face (track JB, package JB3; design handover/design/SSE4-jet-barriers-design.md 5.4): the picture of
// its old cloud, stirred finer than a pixel. Each row is the face's mean round that latitude, spread north and south
// by the kernel's own spreading rate and renewed at the deck's rate, so each band takes its own mean colour
// (with what its eddies lift or clear over it) and a sharp edge at every jet that holds and a soft one where a jet leaks. The rates come from the weather op's
// `want: "mixing"` (crates/sse-weather/src/mixing.rs); nothing here is a number of its own. Inside a storm's shield the
// old cloud is the storm's own, so the face is kept there.
//
// It is the first picture of a stirred giant on every device, and the old cloud's share of every stirred picture.

import { constant } from "../../ui-contract/src/index.ts";
import type { TrueTexture } from "./true-look.ts";

const DEG = 180 / Math.PI;
const DAY_S = constant("day");

/** The weather op's `want: "mixing"` (kernel `MixingProfile`). */
export interface MixingProfile {
  /** The giant's radius, m. */
  radius_m: number;
  /** The rows' edges, south to north, degrees. */
  lat_edges_deg: number[];
  /** The spreading rate on each edge, m²/s. */
  k_m2_s: number[];
  free_k_m2_s: number[];
  renewal_days: number;
  stir_horizon_days: number;
  doubling_days: number;
  read_ages_days: number[];
  read_weights: number[];
  old_weight: number;
}

/** A storm whose face is kept: its centre, size and length along the wind over its width. */
export interface KeptStorm {
  lat_deg: number;
  lon_deg: number;
  size_km: number;
  aspect?: number;
}

/** Solve `-lo[j] x[j-1] + di[j] x[j] - up[j] x[j+1] = r[j]` (kernel `mixing::thomas`). */
function thomas(lo: number[], di: number[], up: number[], r: number[]): number[] {
  const n = di.length;
  const c = new Array<number>(n).fill(0);
  const d = new Array<number>(n).fill(0);
  c[0] = -up[0]! / di[0]!;
  d[0] = r[0]! / di[0]!;
  for (let j = 1; j < n; j++) {
    const den = di[j]! + lo[j]! * c[j - 1]!;
    c[j] = -up[j]! / den;
    d[j] = (r[j]! + lo[j]! * d[j - 1]!) / den;
  }
  const x = new Array<number>(n).fill(0);
  x[n - 1] = d[n - 1]!;
  for (let j = n - 2; j >= 0; j--) x[j] = d[j]! - c[j]! * x[j + 1]!;
  return x;
}

/**
 * Old cloud's mean on each row from the face's mean `src` on each row (south to north, one per gap between the
 * profile's edges): P − τ (1/cos φ) d/dy(cos φ K dP/dy) = S̄ (kernel `mixing::mixed_rows`).
 */
export function mixedRows(p: MixingProfile, a_m: number, src: number[]): number[] {
  const n = src.length;
  if (n === 0 || p.k_m2_s.length !== n + 1) return src.slice();
  const tau = p.renewal_days * DAY_S;
  const dy = (Math.PI * a_m) / n;
  const ce = (i: number) => Math.max(Math.cos(p.lat_edges_deg[i]! / DEG), 0);
  const lo = new Array<number>(n).fill(0);
  const di = new Array<number>(n).fill(0);
  const up = new Array<number>(n).fill(0);
  for (let i = 0; i < n; i++) {
    const cc = Math.max(Math.cos((0.5 * (p.lat_edges_deg[i]! + p.lat_edges_deg[i + 1]!)) / DEG), 1e-9);
    const s = (ce(i) * p.k_m2_s[i]! * tau) / (cc * dy * dy);
    const nn = (ce(i + 1) * p.k_m2_s[i + 1]! * tau) / (cc * dy * dy);
    lo[i] = s;
    up[i] = nn;
    di[i] = 1 + s + nn;
  }
  return thomas(lo, di, up, src);
}

const toLinear = (v: number) => {
  const c = v / 255;
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
};
const toSrgb = (l: number) => {
  const c = l <= 0.0031308 ? l * 12.92 : 1.055 * Math.pow(Math.max(l, 0), 1 / 2.4) - 0.055;
  return Math.round(Math.min(Math.max(c, 0), 1) * 255);
};
const smooth = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));

/** How much of the face a storm keeps at a place: 1 inside its outline, falling to 0 by half as far again. */
function stormKeep(storms: KeptStorm[], a_m: number, lat: number, lon: number): number {
  let keep = 0;
  for (const s of storms) {
    const r = ((s.size_km * 1000) / 2) || 0;
    if (r <= 0) continue;
    let dl = lon - s.lon_deg;
    dl -= 360 * Math.round(dl / 360);
    const dx = (dl / DEG) * Math.cos(lat / DEG) * a_m;
    const dy = ((lat - s.lat_deg) / DEG) * a_m;
    const asp = Math.max(s.aspect ?? 1, 1);
    const x = Math.hypot(dx / (r * asp), dy / r);
    keep = Math.max(keep, 1 - smooth((x - 1) / 0.5));
  }
  return keep;
}

/** Linear interpolation of row values `v` (at row centres, south to north) at latitude `lat`. */
function atLat(v: number[], lat: number): number {
  const n = v.length;
  const x = ((lat + 90) / 180) * n - 0.5;
  const k = Math.max(0, Math.min(n - 2, Math.floor(x)));
  const f = Math.max(0, Math.min(1, x - k));
  return v[k]! + (v[k + 1]! - v[k]!) * f;
}

/**
 * A giant's mixed face: the face's mean round each latitude (in linear light, storms left out) spread by the kernel's
 * mixing profile, every pixel of a row its row's colour, and the face kept inside each storm's shield.
 */
export function mixedFace(face: TrueTexture, p: MixingProfile, radius_m: number, storms: KeptStorm[] = []): TrueTexture {
  const { width: w, height: h, data } = face;
  const n = p.k_m2_s.length - 1;
  const keep = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const lat = -90 + (180 * (y + 0.5)) / h;
    for (let x = 0; x < w; x++) keep[y * w + x] = storms.length ? stormKeep(storms, radius_m, lat, -180 + (360 * (x + 0.5)) / w) : 0;
  }
  // Each face row's mean, channel by channel, outside the storms.
  const rows: number[][] = [[], [], [], []];
  for (let y = 0; y < h; y++) {
    const sum = [0, 0, 0, 0];
    let wt = 0;
    for (let x = 0; x < w; x++) {
      const k = 1 - keep[y * w + x]!;
      const o = (y * w + x) * 4;
      for (let ch = 0; ch < 3; ch++) sum[ch]! += k * toLinear(data[o + ch]!);
      sum[3]! += k * data[o + 3]!;
      wt += k;
    }
    for (let ch = 0; ch < 4; ch++) rows[ch]!.push(wt > 0 ? sum[ch]! / wt : rows[ch]![y - 1] ?? 0);
  }
  // On the profile's rows, spread, and back to the face's rows.
  const solved = rows.map((r) => {
    const src = Array.from({ length: n }, (_, i) => atLat(r, -90 + (180 * (i + 0.5)) / n));
    const mixed = mixedRows(p, radius_m, src);
    return Array.from({ length: h }, (_, y) => atLat(mixed, -90 + (180 * (y + 0.5)) / h));
  });
  const out = new Uint8Array(data.length);
  const mean: [number, number, number] = [0, 0, 0];
  let mw = 0;
  for (let y = 0; y < h; y++) {
    const cw = Math.cos((-90 + (180 * (y + 0.5)) / h) / DEG);
    for (let x = 0; x < w; x++) {
      const k = keep[y * w + x]!;
      const o = (y * w + x) * 4;
      for (let ch = 0; ch < 3; ch++) {
        // A place's departure from its row is its eddies' own doing (kernel `eddies::lifts`, already the share that
        // lasts against the deck's renewal), held up as they turn, so it stays; only the rows themselves spread.
        const here = toLinear(data[o + ch]!);
        const v = k * here + (1 - k) * (solved[ch]![y]! + here - rows[ch]![y]!);
        out[o + ch] = toSrgb(v);
        mean[ch]! += cw * out[o + ch]!;
      }
      out[o + 3] = Math.round(k * data[o + 3]! + (1 - k) * solved[3]![y]!);
      mw += cw;
    }
  }
  return { width: w, height: h, data: out, mean: [mean[0] / mw, mean[1] / mw, mean[2] / mw] };
}
