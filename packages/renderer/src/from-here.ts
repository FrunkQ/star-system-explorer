// The view from inside a giant ("From here" FH8 and FH9, first cut): what the eye sees at a station anywhere in the
// air, drawn from the kernel's column (the weather op's `want: "from_here"`, kernel `from_here.rs`). Nothing here is
// painted or named for a world: the kernel gives each level's light coming down, going up and straight from the
// star, the gas's light taken out per metre and its share scattered, and each deck's height, cover and particles;
// this file walks a line of sight through that column.
//
// The air is flat layers (horizontally even, the kernel's own assumption), so what a line of sight meets depends
// only on how steeply it climbs or falls and its angle from the star. That is worked out once per station into a
// table (`skyTable`): for each direction, the light the gas between the eye and the nearest deck adds, how much
// gets through to the deck, and what lies beyond the deck where it is cloud and where it is a gap. The billows
// inside a deck are drawn detail (detail ladder grade 2): a noise pattern whose mean cover is the kernel's cover and
// whose size is the deck's thickness. Light units are the kernel's: a share of sunlight at the top of Earth's air.
//
// Exposure (FH design 5): "As lit" is fixed (the screen's white is a white card under Earth's noon); "Long exposure"
// lifts faint light as a camera left open would, to the station's own light. The Eye stop waits on the eye blocks
// (FH5). The sun's height dims the scattered light by its sine and slants the beam (fudge register).

import { sayNumber } from "../../ui-contract/src/index.ts";

export type Rgb = [number, number, number];

export interface FromHereLevel {
  p_bar: number;
  t_k: number;
  z_m: number;
  density_kg_m3: number;
  sun_rgb: Rgb;
  sky_rgb: Rgb;
  below_rgb: Rgb;
  glow_down_rgb: Rgb;
  glow_up_rgb: Rgb;
  gas_per_m: Rgb;
  gas_albedo: Rgb;
  black_rgb: Rgb;
  eye_lux: number;
}

export interface FromHereDeck {
  condensate: string;
  base_bar: number;
  top_bar: number;
  base_z_m: number;
  top_z_m: number;
  cover: number;
  optical_depth: number;
  per_m: Rgb;
  albedo: Rgb;
  asymmetry: number;
  haze: boolean;
}

export interface FromHereNamed {
  id: string;
  label: string;
  p_bar: number;
  z_m: number;
  why: string;
}

export interface FromHere {
  lat_deg: number;
  lon_deg: number;
  day: number;
  star_rgb: Rgb;
  star_t_k: number;
  levels: FromHereLevel[];
  decks: FromHereDeck[];
  named: FromHereNamed[];
  ends_bar: number;
  ends_why: string;
  stretched_bar: number | null;
  stretched_why: string[];
  said: string[];
}

const RGB_KEYS = ["sun_rgb", "sky_rgb", "below_rgb", "glow_down_rgb", "glow_up_rgb", "gas_per_m", "gas_albedo", "black_rgb"] as const;
const isRgb = (v: unknown): v is Rgb => Array.isArray(v) && v.length === 3 && v.every((x) => typeof x === "number" && Number.isFinite(x));

/** The kernel's answer, kept only when well formed (levels top down, every number finite). Null otherwise. */
export function readFromHere(data: unknown): FromHere | null {
  const d = data as Partial<FromHere> | null;
  if (!d || !Array.isArray(d.levels) || d.levels.length < 2 || !Array.isArray(d.decks) || !Array.isArray(d.named) || !isRgb(d.star_rgb)) return null;
  for (const l of d.levels) {
    if (!(l.p_bar > 0) || !Number.isFinite(l.z_m) || !Number.isFinite(l.t_k)) return null;
    if (!RGB_KEYS.every((k) => isRgb(l[k]))) return null;
  }
  for (let i = 1; i < d.levels.length; i++) if (!(d.levels[i]!.p_bar > d.levels[i - 1]!.p_bar)) return null;
  return d as FromHere;
}

const lerp = (a: number, b: number, f: number) => a + (b - a) * f;
const lerp3 = (a: Rgb, b: Rgb, f: number): Rgb => [lerp(a[0], b[0], f), lerp(a[1], b[1], f), lerp(a[2], b[2], f)];

/** Index i and share f so that `p` lies between levels i and i + 1, in log pressure. */
function bracket(levels: FromHereLevel[], p: number): [number, number] {
  const n = levels.length;
  if (p <= levels[0]!.p_bar) return [0, 0];
  if (p >= levels[n - 1]!.p_bar) return [n - 2, 1];
  let lo = 0;
  let hi = n - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (levels[mid]!.p_bar <= p) lo = mid;
    else hi = mid;
  }
  const a = levels[lo]!.p_bar;
  const b = levels[lo + 1]!.p_bar;
  return [lo, Math.log(p / a) / Math.log(b / a)];
}

/** Everything at a pressure, read between the kernel's levels in log pressure. */
export function levelAt(fh: FromHere, p_bar: number): FromHereLevel {
  const [i, f] = bracket(fh.levels, p_bar);
  const a = fh.levels[i]!;
  const b = fh.levels[i + 1] ?? a;
  const out = { ...a, p_bar: Math.min(Math.max(p_bar, fh.levels[0]!.p_bar), fh.levels[fh.levels.length - 1]!.p_bar) } as FromHereLevel;
  for (const k of ["t_k", "z_m", "density_kg_m3", "eye_lux"] as const) out[k] = lerp(a[k], b[k], f);
  for (const k of RGB_KEYS) out[k] = lerp3(a[k], b[k], f);
  return out;
}

/** The pressure at a height (m above the 1 bar level). */
export function pressureAt(fh: FromHere, z_m: number): number {
  const L = fh.levels;
  if (z_m >= L[0]!.z_m) return L[0]!.p_bar;
  for (let i = 0; i + 1 < L.length; i++) {
    const a = L[i]!;
    const b = L[i + 1]!;
    if (z_m <= a.z_m && z_m >= b.z_m) {
      const f = (a.z_m - z_m) / Math.max(1e-9, a.z_m - b.z_m);
      return a.p_bar * Math.exp(f * Math.log(b.p_bar / a.p_bar));
    }
  }
  return L[L.length - 1]!.p_bar;
}

/** The deck the station is inside, if any. */
export function deckAround(fh: FromHere, p_bar: number): FromHereDeck | null {
  return fh.decks.find((d) => !d.haze && p_bar >= d.top_bar && p_bar <= d.base_bar) ?? null;
}

/** The star's light on a surface square to it at a level, for the star `mu0` from straight up: the overhead beam slanted. */
export function beamAt(fh: FromHere, l: FromHereLevel, mu0: number): Rgb {
  if (!(mu0 > 0)) return [0, 0, 0];
  return [0, 1, 2].map((k) => {
    const s = fh.star_rgb[k]!;
    const t = s > 0 ? Math.max(0, l.sun_rgb[k]!) / s : 0;
    return s * Math.pow(t, 1 / mu0);
  }) as Rgb;
}

/** Light on the eye at a station, as a share of Earth's noon (the brighter of the light from above and below). */
export function lightHere(fh: FromHere, p_bar: number, mu0: number): number {
  const l = levelAt(fh, p_bar);
  const y = (c: Rgb) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  const day = Math.max(0, mu0);
  const glowDown = y(l.glow_down_rgb);
  const glowUp = y(l.glow_up_rgb);
  const down = (y(l.sky_rgb) - glowDown) * day + glowDown + y(beamAt(fh, l, mu0)) * day;
  const up = (y(l.below_rgb) - glowUp) * day + glowUp;
  return Math.max(down, up);
}

/** "About 1/40 of Earth's noon": the light meter's line, in words. */
export function lightWords(share: number): string {
  if (!(share > 0)) return "Darker than anything an eye can see";
  if (share >= 2) return `About ${sayNumber(share, 2)} times Earth's noon`;
  if (share >= 0.5) return "About as bright as Earth's noon";
  const inv = 1 / share;
  return `About 1/${inv < 20 ? String(Math.round(inv)) : sayNumber(inv, 2)} of Earth's noon`;
}

// ── The table of lines of sight ───────────────────────────────────────────────────────────────

/** Directions the table holds: steps of the sine of elevation (fine near the horizon) and of the angle from the star. */
export const TABLE_E = 96;
export const TABLE_A = 24;
/** Lines of sight nearer the horizon than this climb at least this steeply (a level line never leaves its layer). */
const LEAST_SINE = 0.012;

export interface SkyTable {
  readonly p_bar: number;
  readonly mu0: number;
  /** Per direction (e × TABLE_A + a), three channels each: */
  /** light the air adds before the nearest deck's face (or all the way, with no deck that way) */
  readonly before: Float32Array;
  /** share that gets through to it */
  readonly through: Float32Array;
  /** what comes from the deck and beyond where the deck is cloud */
  readonly cloud: Float32Array;
  /** and where it is a gap */
  readonly gap: Float32Array;
  /** Distance to the deck's face, m (0: no deck that way), and the deck's index. */
  readonly reach: Float32Array;
  readonly deck: Int16Array;
}

/** The sine of elevation at table row e, −1 to 1, rows bunched toward the horizon. */
export function rowSine(e: number): number {
  const u = (e / (TABLE_E - 1)) * 2 - 1;
  return Math.sign(u) * u * u;
}
/** Table row (fractional) for a sine of elevation. */
export function sineRow(s: number): number {
  const u = Math.sign(s) * Math.sqrt(Math.abs(s));
  return ((u + 1) / 2) * (TABLE_E - 1);
}

const rayleigh = (c: number) => (3 / (16 * Math.PI)) * (1 + c * c);
const henyey = (c: number, g: number) => (1 - g * g) / (4 * Math.PI * Math.pow(Math.max(1e-6, 1 + g * g - 2 * g * c), 1.5));

/** The medium between two heights: the gas, and each deck at its mean cover unless `forced` says cloud (1) or gap (0). */
interface Slice {
  z_top: number;
  z_bot: number;
  l: FromHereLevel;
  decks: { d: FromHereDeck; i: number }[];
}

function slices(fh: FromHere): Slice[] {
  // Cut at every level and at every deck face, so a deck fills whole slices however coarse the levels are.
  const zs = fh.levels.map((l) => l.z_m);
  for (const d of fh.decks) zs.push(d.top_z_m, d.base_z_m);
  const top = fh.levels[0]!.z_m;
  const bottom = fh.levels[fh.levels.length - 1]!.z_m;
  const cuts = [...new Set(zs.filter((z) => z <= top && z >= bottom))].sort((a, b) => b - a);
  const out: Slice[] = [];
  for (let i = 0; i + 1 < cuts.length; i++) {
    const a = cuts[i]!;
    const b = cuts[i + 1]!;
    const pm = Math.sqrt(pressureAt(fh, a) * pressureAt(fh, b));
    const mid = levelAt(fh, pm);
    const decks = fh.decks.map((d, j) => ({ d, i: j })).filter(({ d }) => pm > d.top_bar && pm < d.base_bar);
    out.push({ z_top: a, z_bot: b, l: mid, decks });
  }
  return out;
}

/**
 * Walk one line of sight from height z0, climbing at sine s, through the slices. `deckRule(i)` gives each deck's
 * cover along this line (its mean, or 1 for cloud, 0 for a gap). Stops at `stopAt` (a height) when given.
 */
function walk(fh: FromHere, sl: Slice[], z0: number, s: number, cosSun: number, mu0: number, deckRule: (i: number) => number, stopAt?: number): { light: Rgb; through: Rgb } {
  const light: Rgb = [0, 0, 0];
  const through: Rgb = [1, 1, 1];
  const up = s > 0;
  const day = Math.max(0, mu0);
  const order = up ? [...sl].reverse() : sl;
  for (const x of order) {
    let lo = Math.max(x.z_bot, up ? z0 : -Infinity);
    let hi = Math.min(x.z_top, up ? Infinity : z0);
    if (stopAt !== undefined) {
      if (up) hi = Math.min(hi, stopAt);
      else lo = Math.max(lo, stopAt);
    }
    if (hi <= lo) continue;
    const path = (hi - lo) / Math.abs(s);
    const l = x.l;
    const beam = beamAt(fh, l, mu0);
    for (let k = 0; k < 3; k++) {
      // Light about: the diffuse field's mean (half from above, half from below), the star's beam, and the glow.
      const glowD = l.glow_down_rgb[k]!;
      const glowU = l.glow_up_rgb[k]!;
      const mean = ((l.sky_rgb[k]! - glowD) * day + glowD + (l.below_rgb[k]! - glowU) * day + glowU) / (2 * Math.PI);
      const bg = Math.max(0, l.gas_per_m[k]!);
      const wg = l.gas_albedo[k]!;
      let ext = bg;
      let src = bg * wg * (mean + beam[k]! * day * rayleigh(cosSun)) + bg * (1 - wg) * (l.black_rgb[k]! / Math.PI);
      for (const { d, i } of x.decks) {
        const c = deckRule(i);
        if (!(c > 0)) continue;
        const bd = Math.max(0, d.per_m[k]!) * c;
        const wd = d.albedo[k]!;
        ext += bd;
        src += bd * wd * (mean + beam[k]! * day * henyey(cosSun, d.asymmetry)) + bd * (1 - wd) * (l.black_rgb[k]! / Math.PI);
      }
      if (ext <= 0) continue;
      const tau = ext * path;
      const t = Math.exp(-tau);
      light[k] = light[k]! + through[k]! * (src / ext) * (1 - t);
      through[k] = through[k]! * t;
    }
    if (through[0] < 1e-7 && through[1] < 1e-7 && through[2] < 1e-7) break;
  }
  // Looking down past the bottom of the column: the light coming up there.
  if (!up && stopAt === undefined) {
    const b = fh.levels[fh.levels.length - 1]!;
    for (let k = 0; k < 3; k++) {
      const g = b.glow_up_rgb[k]!;
      light[k] = light[k]! + through[k]! * (((b.below_rgb[k]! - g) * day + g) / Math.PI);
    }
  }
  return { light, through };
}

/** The nearest deck face a line of sight meets from height z0 (or the deck it starts inside), with the face's height. */
function nearestDeck(fh: FromHere, z0: number, s: number): { i: number; z: number; inside: boolean } | null {
  let best: { i: number; z: number; inside: boolean } | null = null;
  fh.decks.forEach((d, i) => {
    if (d.haze || !(d.cover > 0)) return;
    if (z0 <= d.top_z_m && z0 >= d.base_z_m) {
      best = { i, z: z0, inside: true };
      return;
    }
    const face = s > 0 ? d.base_z_m : d.top_z_m;
    if ((s > 0 && face > z0) || (s < 0 && face < z0)) {
      const b = best as { i: number; z: number; inside: boolean } | null;
      if (!b || (!b.inside && Math.abs(face - z0) < Math.abs(b.z - z0))) best = { i, z: face, inside: false };
    }
  });
  return best;
}

/** The table of lines of sight at a station, for the star `mu0` from straight up (0 or less: night). */
export function skyTable(fh: FromHere, p_bar: number, mu0: number): SkyTable {
  const sl = slices(fh);
  const z0 = levelAt(fh, p_bar).z_m;
  const n = TABLE_E * TABLE_A;
  const before = new Float32Array(n * 3);
  const through = new Float32Array(n * 3);
  const cloud = new Float32Array(n * 3);
  const gap = new Float32Array(n * 3);
  const reach = new Float32Array(n);
  const deck = new Int16Array(n).fill(-1);
  const mean = (i: number) => fh.decks[i]!.cover;
  for (let e = 0; e < TABLE_E; e++) {
    let s = rowSine(e);
    if (Math.abs(s) < LEAST_SINE) s = s < 0 ? -LEAST_SINE : LEAST_SINE;
    const near = nearestDeck(fh, z0, s);
    for (let a = 0; a < TABLE_A; a++) {
      const cosSun = Math.cos((a / (TABLE_A - 1)) * Math.PI);
      const j = e * TABLE_A + a;
      if (!near) {
        const w = walk(fh, sl, z0, s, cosSun, mu0, mean);
        before.set(w.light, j * 3);
        through.set([0, 0, 0], j * 3);
        continue;
      }
      const d = fh.decks[near.i]!;
      // Up to the deck's face, every other deck at its mean.
      const toFace = near.inside ? { light: [0, 0, 0] as Rgb, through: [1, 1, 1] as Rgb } : walk(fh, sl, z0, s, cosSun, mu0, (i) => (i === near.i ? 0 : mean(i)), near.z);
      // From the face on: this deck as cloud, or as a gap.
      const fromZ = near.inside ? z0 : near.z;
      const asCloud = walk(fh, sl, fromZ, s, cosSun, mu0, (i) => (i === near.i ? 1 : mean(i)));
      const asGap = walk(fh, sl, fromZ, s, cosSun, mu0, (i) => (i === near.i ? 0 : mean(i)));
      before.set(toFace.light, j * 3);
      through.set(toFace.through, j * 3);
      cloud.set(asCloud.light, j * 3);
      gap.set(asGap.light, j * 3);
      deck[j] = near.i;
      // Inside a deck the billows are drawn about one optical depth away.
      reach[j] = near.inside ? 1 / Math.max(1e-6, d.per_m[1]) : Math.abs(near.z - z0) / Math.abs(s);
    }
  }
  return { p_bar, mu0, before, through, cloud, gap, reach, deck };
}

// ── The picture ───────────────────────────────────────────────────────────────────────────────

/** A repeatable hash of two integers to 0..1 (no Math.random: the same station draws the same billows). */
function hash2(x: number, y: number): number {
  let h = (Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function noise(x: number, y: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const fx = x - xi;
  const fy = y - yi;
  const u = fx * fx * (3 - 2 * fx);
  const v = fy * fy * (3 - 2 * fy);
  const a = hash2(xi, yi);
  const b = hash2(xi + 1, yi);
  const c = hash2(xi, yi + 1);
  const d = hash2(xi + 1, yi + 1);
  return lerp(lerp(a, b, u), lerp(c, d, u), v);
}
/** Billows: four octaves, roughly even between 0 and 1. */
export function billow(x: number, y: number): number {
  let s = 0;
  let amp = 0.5;
  let f = 1;
  let norm = 0;
  for (let o = 0; o < 4; o++) {
    s += amp * noise(x * f + o * 17.3, y * f - o * 9.1);
    norm += amp;
    amp *= 0.5;
    f *= 2.03;
  }
  // Stretch toward an even spread so a threshold at 1 − cover leaves about `cover` of the sky clouded.
  const v = s / norm;
  return Math.min(1, Math.max(0, (v - 0.5) * 2.2 + 0.5));
}

export interface InsideView {
  /** Facing, radians east of north, and looking up (positive) or down. */
  yaw: number;
  pitch: number;
  /** Vertical field of view, radians. */
  fov: number;
  /** Toward the star in the station's frame (x east, y north, z up), unit. */
  sun: [number, number, number];
  /** Angular radius of the star's disc, radians. */
  sun_radius: number;
  exposure: "as-lit" | "long";
  /** How far east and north the eye has gone from where the billows are laid out from, m (HL1's ride down a line). */
  at?: readonly [number, number];
}

/** How far a deck thins between its billows as seen from inside it (drawn detail, fudge register FH9). */
const THINS = 0.45;

/** What "Long exposure" multiplies by: the station's own light brought to mid-grey; where it is brighter than Earth's noon (the clouds of a world nearer its star), stopped down so the cloud keeps its shape. */
export function longExposure(fh: FromHere, p_bar: number, mu0: number): number {
  const share = lightHere(fh, p_bar, mu0);
  const s = Math.max(share, 1e-12);
  return Math.max(0.5 / s, Math.min(1, 1 / s));
}

/** A screen value, 0 to 255, for linear light under an exposure: a gentle shoulder, so 1 stays near 0.8 and very bright
 * light rolls to white. */
export function shown(v: number, exposure: number): number {
  const x = v * exposure * Math.PI;
  const t = x / (1 + x / 4);
  return t <= 0 ? 0 : t >= 1 ? 255 : 255 * (t <= 0.0031308 ? 12.92 * t : 1.055 * Math.pow(t, 1 / 2.4) - 0.055);
}

/** The view's own directions, x east, y north, z up: forward, right and up. */
export function facing(view: Pick<InsideView, "yaw" | "pitch">): [Rgb, Rgb, Rgb] {
  const [cy, sy, cp, sp] = [Math.cos(view.yaw), Math.sin(view.yaw), Math.cos(view.pitch), Math.sin(view.pitch)];
  return [[sy * cp, cy * cp, sp], [cy, -sy, 0], [-sy * sp, -cy * sp, cp]];
}

/**
 * Draw the view into RGBA bytes (w × h). Linear light × π is a white card's brightness under that light, so As lit
 * shows Earth's noon on a card as white; a gentle shoulder keeps the brightest light from clipping hard.
 */
export function drawInside(fh: FromHere, table: SkyTable, view: InsideView, w: number, h: number, out: Uint8ClampedArray): void {
  const exposure = view.exposure === "as-lit" ? 1 : longExposure(fh, table.p_bar, table.mu0);
  const l = levelAt(fh, table.p_bar);
  const beam = beamAt(fh, l, table.mu0);
  const sunR = Math.max(view.sun_radius, 0.002);
  const discLight = beam.map((b) => b / (Math.PI * sunR * sunR)) as Rgb;
  const [fwd, right, upv] = facing(view);
  const tanY = Math.tan(view.fov / 2);
  const tanX = (tanY * w) / h;
  const sun = view.sun;
  const sunCos = Math.cos(sunR);
  const z0 = l.z_m;
  const nearUp = nearestDeck(fh, z0, 1);
  const nearDown = nearestDeck(fh, z0, -1);
  const [ox, oy] = view.at ?? [0, 0];
  const enc = (v: number) => shown(v, exposure);
  const sample = (arr: Float32Array, e: number, a: number, k: number) => {
    const e0 = Math.max(0, Math.min(TABLE_E - 1, Math.floor(e)));
    const e1 = Math.min(TABLE_E - 1, e0 + 1);
    const a0 = Math.max(0, Math.min(TABLE_A - 1, Math.floor(a)));
    const a1 = Math.min(TABLE_A - 1, a0 + 1);
    const fe = Math.max(0, Math.min(1, e - e0));
    const fa = Math.max(0, Math.min(1, a - a0));
    const v = (ee: number, aa: number) => arr[(ee * TABLE_A + aa) * 3 + k]!;
    return lerp(lerp(v(e0, a0), v(e0, a1), fa), lerp(v(e1, a0), v(e1, a1), fa), fe);
  };
  for (let py = 0; py < h; py++) {
    const vy = (1 - (2 * (py + 0.5)) / h) * tanY;
    for (let px = 0; px < w; px++) {
      const vx = ((2 * (px + 0.5)) / w - 1) * tanX;
      let dx = fwd[0]! + right[0]! * vx + upv[0]! * vy;
      let dy = fwd[1]! + right[1]! * vx + upv[1]! * vy;
      let dz = fwd[2]! + right[2]! * vx + upv[2]! * vy;
      const len = Math.hypot(dx, dy, dz);
      dx /= len;
      dy /= len;
      dz /= len;
      const cs = dx * sun[0] + dy * sun[1] + dz * sun[2];
      const e = sineRow(dz);
      const a = (Math.acos(Math.max(-1, Math.min(1, cs))) / Math.PI) * (TABLE_A - 1);
      // The nearest deck depends only on whether the line climbs or falls (the layers are flat).
      const near = dz >= 0 ? nearUp : nearDown;
      const di = near ? near.i : -1;
      let c = 0;
      if (near) {
        const d = fh.decks[di]!;
        if (near.inside) {
          // Inside a deck: its mean cover all round, thinner here and there where what lies beyond it shows through.
          c = d.cover * (1 - THINS * billow(dx * 4 + dz * 3.1 + di * 31.7 + ox / (d.top_z_m - d.base_z_m + 1), dy * 4 - dz * 2.7 - di * 11.3 + oy / (d.top_z_m - d.base_z_m + 1)));
        } else {
          // Billows the size of the deck's own thickness, where the line of sight meets its face.
          const reach = Math.abs(near.z - z0) / Math.max(Math.abs(dz), LEAST_SINE);
          const size = Math.max(200, (d.top_z_m - d.base_z_m) * 1.5);
          const b = billow((dx * reach + ox) / size + di * 31.7, (dy * reach + oy) / size - di * 11.3);
          const edge = 0.12;
          c = Math.min(1, Math.max(0, (b - (1 - d.cover) + edge) / (2 * edge)));
        }
      }
      const o = (py * w + px) * 4;
      for (let k = 0; k < 3; k++) {
        let v = sample(table.before, e, a, k);
        if (di >= 0) v += sample(table.through, e, a, k) * (c * sample(table.cloud, e, a, k) + (1 - c) * sample(table.gap, e, a, k));
        // The star's disc, dimmed by the air above as the kernel's beam is, hidden behind cloud.
        if (cs > sunCos && table.mu0 > 0) v += discLight[k]! * (di >= 0 && dz > 0 ? 1 - c : 1);
        out[o + k] = enc(v);
      }
      out[o + 3] = 255;
    }
  }
}
