// The weather over the ground view as the shader takes it (WX1; audioscope and ground weather design, sections 6 and
// 18): the kernel says what cloud stands over the site and what falls from it, of whatever liquid the world rains
// (`weather { want: "place" }`, falling.rs); this file turns that into the few numbers the shaders in gpu-weather.ts
// run on. No drop is simulated: how fast, how thick, how slanted and how high it splashes is the kernel's, where each
// streak is drawn is the shader's.
import type { FlashAsk, PlaceWeather } from "../../ui-contract/src/index.ts";
import { skyOnGround, sunThrough, type GroundAir } from "./ground-air.ts";
import { patchMean, type CloudPatch } from "./ground-cloud-patch.ts";

/** The cloud over the site as one deck: heights in the site's frame, metres. */
export interface CloudDeck {
  /** Share of the sky it covers, 0 to 1. */
  cover: number;
  base_m: number;
  top_m: number;
  /** Its base above the site's ground, m. */
  lift_m: number;
  optical_depth: number;
  /** FE3: the orbit view's own cloud round the site; `cover` is then the share overhead, and `around` its weather cell's. */
  patch?: CloudPatch;
  around?: number;
}

/** What falls, as the kernel's `falls` sends it (metres, seconds). */
export type FallsHere = NonNullable<PlaceWeather["now"]["falls"]>;

export interface GroundWeather {
  deck: CloudDeck | null;
  falls: FallsHere | null;
  /** Where the wind carries things, m/s east and north. */
  wind: [number, number];
}

/** Forward-scattering asymmetry of cloud drops in visible light (Lacis and Hansen 1974, doi:10.1175/1520-0469(1974)031<0118:APFTAO>2.0.CO;2 (unverified)). */
const CLOUD_G = 0.85;
/** What a kernel answer with no optical depth is taken as: thick enough to hide the sun (fudge register, WX1-deck). */
const DEPTH_UNKNOWN = 10;
/** A layer this deep hides the sun's disc: it is part of the deck drawn; a thinner one over it is left out (fudge register, WX1-deck). */
const DECK_DEPTH = 2;
/** FE3: cloud within this of the site, or twice its base's height, is the sky overhead; cloud within the second is seen from a high eye. */
const OVERHEAD_M = 5000;
const FAR_CLOUD_M = 1e6;

/** How fast a cloud's light falls with its depth, in the sum below (gpu-weather.ts does the same sum). */
export const SOAK_PER_DEPTH = 0.75 * (1 - CLOUD_G);
/** The share of the light on a cloud's top that comes out below it: the two-stream answer for a cloud that absorbs nothing. */
export const cloudLetsThrough = (optical_depth: number): number => 1 / (1 + SOAK_PER_DEPTH * Math.max(0, optical_depth));

/** The light on the ground under the deck over the same with a clear sky, on average. */
export const underDeck = (d: CloudDeck | null): number => (d ? 1 - d.cover * (1 - cloudLetsThrough(d.optical_depth)) : 1);

/** The site's weather for the picture; `site_z` is the ground's height at the site in the drawing's frame. Null: nothing to draw. */
export function groundWeather(p: PlaceWeather | null, site_z: number, patch: CloudPatch | null = null): GroundWeather | null {
  if (!p) return null;
  const n = p.now;
  // Cloud on cloud is one deck: the layers thick enough to hide the sun, from the lowest base to the highest top, with
  // the light each takes out over the sky it covers. Where all of it is thin, the layer that hides the most.
  const layers = n.clouds.filter((c) => c.top_m > c.base_m && c.cover > 0).map((c) => ({ ...c, tau: c.optical_depth ?? DEPTH_UNKNOWN }));
  const hides = (c: (typeof layers)[number]) => c.cover * (1 - cloudLetsThrough(c.tau));
  const thick = layers.filter((c) => c.tau >= DECK_DEPTH);
  const used = thick.length ? thick : layers.sort((a, b) => hides(b) - hides(a)).slice(0, 1);
  let deck: CloudDeck | null = null;
  if (used.length) {
    const cover = Math.min(1, Math.max(...used.map((c) => c.cover)));
    const lift_m = Math.min(...used.map((c) => c.base_m));
    deck = {
      cover,
      base_m: site_z + lift_m,
      top_m: site_z + Math.max(...used.map((c) => c.top_m)),
      lift_m,
      optical_depth: used.reduce((sum, c) => sum + c.cover * c.tau, 0) / cover,
    };
  }
  // What falls comes out of a cloud: a day's trace of rain under a sky that is clear now is not falling now, and with no
  // cloud's base to start from it was drawn as rain all the way up.
  const falls = deck && n.falls && n.falls.fall_m_s > 0 && n.falls.width_m > 0 ? n.falls : null;
  if (patch) {
    // A clear site under a sky with cloud elsewhere in it: that cloud at the world's usual heights.
    if (!deck && patch.heights) {
      const far = patchMean(patch, FAR_CLOUD_M);
      if (far.cover > 0.01) deck = { cover: far.cover, base_m: site_z + patch.heights.base_m, top_m: site_z + patch.heights.top_m, lift_m: patch.heights.base_m, optical_depth: far.depth };
    }
    // The light and the camera's meter go by the cloud that stands over the site, not by its cell's share.
    if (deck) deck = { ...deck, around: deck.cover, cover: patchMean(patch, Math.max(OVERHEAD_M, 2 * deck.lift_m)).cover, patch };
  }
  if (!deck) return null;
  // The bearing is where the wind comes from, clockwise from north.
  const to = ((n.wind_from_deg + 180) * Math.PI) / 180;
  return { deck, falls, wind: [n.wind_m_s * Math.sin(to), n.wind_m_s * Math.cos(to)] };
}

/**
 * What the lightning here is drawn and heard from (WX2): the flashes the kernel gives this ground now, in the cloud
 * drawn. Null where there are none, or no cloud to come from.
 */
export function lightningAsk(p: PlaceWeather | null, w: GroundWeather | null, site_z: number, key: string): FlashAsk | null {
  const rate = p ? (p.now.falls?.flashes_m2_s ?? p.now.flashes_m2_s) : 0;
  if (!p || !w?.deck || !(rate > 0)) return null;
  const here = p.coming?.filter((s) => s.here).reduce((most, s) => Math.max(most, 2000 * s.reach_km), 0) ?? 0;
  return {
    key: `${key}|${p.lat_deg}|${p.lon_deg}|${p.day}`,
    rate_m2_s: rate,
    reach_m: FLASH_REACH_M,
    // Long channels run through the lower middle of the cloud, where its charge lies (fudge register, WX2-flash).
    cloud_m: Math.max(500, w.deck.base_m - site_z + 0.3 * (w.deck.top_m - w.deck.base_m)),
    widest_m: here || STORM_M,
  };
}
/** How far off a flash is looked for, and how wide a storm is where the kernel names none over the place, m. */
const FLASH_REACH_M = 3e4;
const STORM_M = 3e4;

/** The light on level ground, over the star's own above the air, red green blue: at the height given. */
export function lightAt(ga: GroundAir, sun_z: number, z_m: number): [number, number, number] {
  const T = [0, 0, 0];
  const E = [0, 0, 0];
  sunThrough(ga, z_m, sun_z, T);
  skyOnGround(ga, sun_z, z_m, E);
  const level = Math.max(0, sun_z);
  return [T[0]! * level + E[0]!, T[1]! * level + E[1]!, T[2]! * level + E[2]!];
}

/** The light that reaches the deck's top over what the ground would have under an open sky, in green, `stars` on both. */
export function topOverClear(ga: GroundAir, w: GroundWeather | null, sun_z: number, eye_z: number, stars: number): number {
  if (!w?.deck) return 1;
  const clear = lightAt(ga, sun_z, Math.max(0, eye_z))[1] + stars;
  return clear > 0 ? (lightAt(ga, sun_z, Math.max(0, eye_z, w.deck.top_m))[1] + stars) / clear : 1;
}

/** The light that ground glowing by its own heat adds over it, over what a clear sky gives the ground, in green. */
export function glowOver(ga: GroundAir, glow: number, sun_z: number, eye_z: number, stars: number): number {
  const clear = glow > 0 ? lightAt(ga, sun_z, Math.max(0, eye_z))[1] + stars : 0;
  return clear > 0 ? (Math.PI * glow) / clear : 0;
}

/** Cloud is white: metered as grey it comes out grey, so it is given the stop a photographer gives snow (fudge register, WX1-deck). */
const WHITE_GIVEN = 2;

/**
 * The deck as the meter sees it: how much of a look it hides, and its brightness as gpu-weather.ts draws it, in green.
 * From above, its tops. From under it, its underside over the share of light that comes through, since `deckExposure`
 * opens the whole picture by that share afterwards. Ground hot enough to glow (`glow`, its light in green) lights the
 * underside too. Null where there is no deck.
 */
export function deckSeen(ga: GroundAir, w: GroundWeather | null, sun_z: number, eye_z: number, stars: number, glow = 0): ((d: readonly number[]) => { hides: number; L: number }) | null {
  const deck = w?.deck;
  if (!deck) return null;
  const risen = Math.min(1, Math.max(0, (eye_z - deck.base_m) / Math.max(1, deck.top_m - deck.base_m)));
  const day = lightAt(ga, sun_z, Math.max(0, eye_z, deck.top_m))[1] + stars;
  const soaks = cloudLetsThrough(deck.optical_depth);
  const share = 1 - deck.cover + deck.cover * soaks * topOverClear(ga, w, sun_z, eye_z, stars) + glowOver(ga, glow, sun_z, eye_z, stars);
  const top = (day * (1 - soaks)) / Math.PI;
  const hides = (through: number, dz: number) => deck.cover * (1 - Math.exp((-deck.optical_depth * through) / Math.max(0.02, Math.abs(dz))));
  return (d) => {
    const dz = d[2]!;
    if (dz < 0) return { hides: hides(risen, dz), L: top / WHITE_GIVEN };
    // Three times as bright overhead as at the horizon (Moon and Spencer 1942).
    return { hides: hides(1 - risen, dz), L: ((day * soaks * 9 * (2 * dz + 1)) / (21 * Math.PI) + glow * (1 - soaks)) / (share * WHITE_GIVEN) };
  };
}

/** How much longer (or, at dusk, shorter) the picture is exposed under the deck, so a dull day reads as a dull day and not as night (fudge register, WX1-deck). */
export function deckExposure(w: GroundWeather | null, top_over_clear = 1, glow_over_clear = 0): number {
  const d = w?.deck;
  if (!d) return 1;
  // Under the deck comes what its own top gathers, over what the open sky would give the ground: far more, at dusk.
  const share = 1 - d.cover + d.cover * cloudLetsThrough(d.optical_depth) * top_over_clear + glow_over_clear;
  return share > 1 ? 1 / share : Math.max(1, DULL / share);
}
const DULL = 0.75;

/**
 * How wet the ground is, 0 to 1, from how hard it falls: a millimetre an hour keeps most of it wet. Snow wets nothing.
 * (Fudge register, WX1-falling: the kernel does not yet say how long the ground takes to dry.)
 */
export const wetness = (f: FallsHere | null): number => (f && f.kind !== "snow" ? 1 - Math.exp(-f.rate_mm_h / WET_RATE_MM_H) : 0);
const WET_RATE_MM_H = 0.5;

// ------------------------------------------------------------------------------------------------ the streaks

/** The boxes of drops round the eye, near to far: each drawn beyond the one before it. */
export const SHELLS = 3;
/** The nearest box's side, metres, and how much wider each next one is. */
const BOX_M = 5;
const BOX_GROWS = 2.6;
/** How long the eye or the shutter runs a falling drop into a line, seconds (fudge register, WX1-streaks). */
export const STREAK_S = 1 / 50;

export interface ShellDraw {
  box_m: number;
  /** The drop pattern's offset in the box, 0 to 1 on each axis: carried by the fall and the wind, fixed to the ground. */
  offset: [number, number, number];
  /** Real drops each drawn streak stands for. */
  stands_for: number;
}

const wrap01 = (x: number) => x - Math.floor(x);

/** The boxes for this frame. Worked out here in doubles: the shader only adds a fraction to each drop's own place. */
export function shellsAt(f: FallsHere, wind: readonly [number, number], eye: readonly number[], time_s: number, streaks: number): ShellDraw[] {
  const each = Math.max(1, Math.floor(streaks / SHELLS));
  return Array.from({ length: SHELLS }, (_, i) => {
    const b = BOX_M * BOX_GROWS ** i;
    return {
      box_m: b,
      offset: [wrap01((wind[0] * time_s - eye[0]!) / b), wrap01((wind[1] * time_s - eye[1]!) / b), wrap01((-f.fall_m_s * time_s - eye[2]!) / b)],
      stands_for: Math.max(1, (f.count_m3 * b ** 3) / each),
    };
  });
}

/** How long a splash's drops are in the air: up to its height and back under this world's gravity, seconds. */
export const splashLasts = (height_m: number, gravity_m_s2: number): number => 2 * Math.sqrt((2 * Math.max(0, height_m)) / Math.max(1e-6, gravity_m_s2));

/** Drops landing on a square metre each second. */
export const landing = (f: FallsHere): number => f.count_m3 * f.fall_m_s;

// ------------------------------------------------------------------------------------------------ the deck's pattern

/** The cloud pattern's texels a side; it repeats. */
export const DECK_N = 256;

/** A 32-bit whole-number hash of a lattice point, as 0 to 1. */
function lattice(x: number, y: number, k: number): number {
  let h = Math.imul(x + 1, 374761393) ^ Math.imul(y + 1, 668265263) ^ Math.imul(k + 1, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  h = Math.imul(h ^ (h >>> 16), 1540483477);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}

/**
 * Lumps on lumps that repeat, spread so that every level is as common as any other: the share of it above `1 − c` is
 * then `c`, so the picture covers just the share of sky the kernel says. The first texel is its highest, so the site
 * itself is under cloud whenever there is any.
 */
export function deckPattern(n = DECK_N): Uint8Array {
  const v = new Float32Array(n * n);
  for (let o = 0, cells = 4, amp = 1; o < 5; o++, cells *= 2, amp *= 0.55) {
    for (let y = 0; y < n; y++) {
      const fy = (y / n) * cells;
      const y0 = Math.floor(fy);
      const ty = (fy - y0) * (fy - y0) * (3 - 2 * (fy - y0));
      for (let x = 0; x < n; x++) {
        const fx = (x / n) * cells;
        const x0 = Math.floor(fx);
        const tx = (fx - x0) * (fx - x0) * (3 - 2 * (fx - x0));
        const x1 = (x0 + 1) % cells;
        const y1 = (y0 + 1) % cells;
        const a = lattice(x0, y0, o) * (1 - tx) + lattice(x1, y0, o) * tx;
        const b = lattice(x0, y1, o) * (1 - tx) + lattice(x1, y1, o) * tx;
        v[y * n + x]! += amp * (a * (1 - ty) + b * ty);
      }
    }
  }
  const order = Uint32Array.from(v, (_, i) => i).sort((a, b) => v[a]! - v[b]!);
  const top = order[order.length - 1]!;
  const [tx, ty] = [top % n, Math.floor(top / n)];
  const out = new Uint8Array(n * n);
  order.forEach((i, rank) => {
    const x = ((i % n) - tx + n) % n;
    const y = (Math.floor(i / n) - ty + n) % n;
    out[y * n + x] = Math.round((rank / (order.length - 1)) * 255);
  });
  return out;
}

/** Ångström 1925 (doi:10.2307/519399 (unverified)): a wet surface's reflectance from its dry one, for a film of index n. */
export const wetAlbedo = (dry: number, n: number): number => dry / (n * n * (1 - dry) + dry);

/** A liquid whose own index is not on the sheet makes no mirror and darkens nothing (fudge register, WX1-falling). */
export const FILM_INDEX_UNKNOWN = 1;
