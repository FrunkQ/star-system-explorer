// The weather over the ground view as the shader takes it (WX1; audioscope and ground weather design, sections 6 and
// 18): the kernel says what cloud stands over the site and what falls from it, of whatever liquid the world rains
// (`weather { want: "place" }`, falling.rs); this file turns that into the few numbers the shaders in gpu-weather.ts
// run on. No drop is simulated: how fast, how thick, how slanted and how high it splashes is the kernel's, where each
// streak is drawn is the shader's.
import type { FallsRow, FlashAsk, PlaceWeather, WayDown } from "../../ui-contract/src/index.ts";
import { meanG, scatterAlong, skyOnGround, sunThrough, type GroundAir } from "./ground-air.ts";
import type { CloudDecks } from "./cloud-cover.ts";
import { patchAt, patchMean, type CloudPatch, type Shower, type SiteCloud } from "./ground-cloud-patch.ts";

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

/**
 * What falls in the air round the site, on its way down: what its murk, and its shafts seen from outside them, are
 * drawn from. Heights in the site's frame, metres.
 */
export interface FallingAir {
  falls: FallsHere;
  /** The light it takes out each metre: as it leaves the cloud, at `mid_m`, and at `foot_m` and all the way under it. */
  per_m: [number, number, number];
  /** Where its snow has melted, else half way down. */
  mid_m: number;
  /** The ground, or where the last of it dries up. */
  foot_m: number;
  /** The share of the cloud round here it falls from, in shafts under its thickest; null where the site stands in it and it falls all round. */
  shafts: number | null;
}

export interface GroundWeather {
  deck: CloudDeck | null;
  /** What comes down on the site. */
  falls: FallsHere | null;
  air?: FallingAir;
  /** Where the wind carries things, m/s east and north. */
  wind: [number, number];
  /** Where in the deck's pattern this place stands on this day, in repeats (`standsAt`); absent, under its thickest lump. */
  from?: [number, number];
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
/** Rain reaches a place that is more under cloud than under open sky (fudge register, WX1-falling). */
const UNDER_CLOUD = 0.5;

/** How fast a cloud's light falls with its depth, in the sum below (gpu-weather.ts does the same sum). */
export const SOAK_PER_DEPTH = 0.75 * (1 - CLOUD_G);
/** The share of the light on a cloud's top that comes out below it: the two-stream answer for a cloud that absorbs nothing. */
export const cloudLetsThrough = (optical_depth: number): number => 1 / (1 + SOAK_PER_DEPTH * Math.max(0, optical_depth));

/**
 * How many times deeper than the whole of a cloud its deepest `share` is, which is what rains: with the depths of a
 * cloud's parts spread as they are seen to be, most of them thin (an exponential spread; fudge register, WX7-shafts).
 */
export const deepest = (share: number): number => 1 - Math.log(Math.min(1, Math.max(1e-3, share)));

/** The light on the ground under the deck over the same with a clear sky, on average. */
export const underDeck = (d: CloudDeck | null): number => (d ? 1 - d.cover * (1 - cloudLetsThrough(d.optical_depth)) : 1);

/**
 * The cloud over a site where it rains, for the orbit view's table (FE3): that pattern is drawn apart from the rain, so
 * a wet place can stand in one of its gaps. Only where most of the cell is under cloud, and with that cloud's own share
 * and depth: a dry place's trace of rain comes from little cloud and fills no gap.
 */
function showerOver(p: PlaceWeather | null): Shower | null {
  const w = groundWeather(p, 0);
  return w?.falls && w.deck && w.deck.cover >= UNDER_CLOUD ? { cover: w.deck.cover, depth: w.deck.optical_depth } : null;
}

/** The site's own cloud for the orbit view's table: its share and depth in each deck, told apart by their tops, and what it rains from. */
export function siteCloud(p: PlaceWeather | null, decks: Pick<CloudDecks, "heights">): SiteCloud | null {
  if (!p) return null;
  const tops = decks.heights?.map((h) => h.top_m) ?? [];
  const own: Shower[] = tops.map(() => ({ cover: 0, depth: 0 }));
  for (const c of p.now.clouds) {
    const k = tops.reduce((best, top, i) => (Math.abs(top - c.top_m) < Math.abs(tops[best]! - c.top_m) ? i : best), 0);
    if (own[k] && c.cover > own[k].cover) own[k] = { cover: c.cover, depth: c.optical_depth ?? DEPTH_UNKNOWN };
  }
  return { decks: tops.some((t) => t > 0) ? own : null, rain: showerOver(p) };
}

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
  const drops = deck && n.falls && n.falls.fall_m_s > 0 && n.falls.width_m > 0 ? n.falls : null;
  const from_share = Math.min(1, (drops?.share ?? 1) / Math.max(deck?.cover ?? 1, 1e-6));
  // And what dries up on its way comes down on nothing.
  let falls = drops?.kind === "virga" ? null : drops;
  if (patch) {
    // A clear site under a sky with cloud elsewhere in it: that cloud at the world's usual heights.
    if (!deck && patch.heights) {
      const far = patchMean(patch, FAR_CLOUD_M);
      if (far.cover > 0.01) deck = { cover: far.cover, base_m: site_z + patch.heights.base_m, top_m: site_z + patch.heights.top_m, lift_m: patch.heights.base_m, optical_depth: far.depth };
    }
    // The light and the camera's meter go by the cloud that stands over the site, not by its cell's share.
    if (deck) deck = { ...deck, around: deck.cover, cover: patchMean(patch, Math.max(OVERHEAD_M, 2 * deck.lift_m)).cover, patch };
    // So does the rain. The day's fall is the whole cell's and comes in part of the day: a dry place's little cloud
    // seldom stands over the site, a wet one's nearly always does, and in a gap it is not raining now.
    if (!deck || deck.cover < UNDER_CLOUD) falls = null;
  }
  if (!deck) return null;
  // The bearing is where the wind comes from, clockwise from north.
  const to = ((n.wind_from_deg + 180) * Math.PI) / 180;
  return { deck, falls, wind: [n.wind_m_s * Math.sin(to), n.wind_m_s * Math.cos(to)], ...(falls ? {} : { from: standsAt(p) }), ...(drops ? { air: fallingAir(drops, deck, falls ? null : from_share) } : {}) };
}

function fallingAir(falls: FallsHere, deck: CloudDeck, shafts: number | null): FallingAir {
  const ground = deck.base_m - deck.lift_m;
  const way = falls.way;
  if (!way?.rows.length) return { falls, shafts, per_m: [falls.extinction_m, falls.extinction_m, falls.extinction_m], mid_m: (deck.base_m + ground) / 2, foot_m: ground };
  const foot = way.dries_m ?? 0;
  const mid = way.melts_m !== undefined && way.melts_m < way.base_m && way.melts_m > foot ? way.melts_m : (way.base_m + foot) / 2;
  return { falls, shafts, per_m: [rowAt(way, way.base_m).extinction_m, rowAt(way, mid).extinction_m, way.dries_m === undefined ? way.rows.at(-1)!.extinction_m : 0], mid_m: ground + mid, foot_m: ground + foot };
}

/** What falls at a height over the ground: between the kernel's rows, and as at the ends of them beyond. */
export function rowAt(way: WayDown, height_m: number): FallsRow {
  const rows = way.rows;
  const i = rows.findIndex((r) => r.height_m <= height_m);
  if (i <= 0) return i === 0 ? rows[0]! : rows.at(-1)!;
  const [a, b] = [rows[i - 1]!, rows[i]!];
  const f = (a.height_m - height_m) / Math.max(1e-9, a.height_m - b.height_m);
  const mix = (k: keyof FallsRow) => a[k] + (b[k] - a[k]) * f;
  return { height_m, width_m: mix("width_m"), fall_m_s: mix("fall_m_s"), extinction_m: mix("extinction_m"), flake: mix("flake"), left: mix("left") };
}

/** The drops or flakes round an eye at a place and height of the site's frame, and how much of them is ice; null where none fall there. */
export function fallsRound(w: GroundWeather | null, eye: readonly number[], time_s: number): (FallsHere & { flake: number }) | null {
  const [deck, air] = [w?.deck, w?.air];
  if (!deck || !air || eye[2]! >= deck.base_m) return null;
  const f = air.falls;
  let thick = 1;
  if (air.shafts !== null) {
    if (eye[2]! <= air.foot_m && !(air.per_m[2] > 0)) return null;
    const per = deckRepeats(deck);
    const [du, dv] = deckDrift(w!.wind, time_s, per, w!.from);
    const { from, to } = lumpEdge((deck.patch ? patchAt(deck.patch, eye[0]!, eye[1]!)[0] : deck.cover) * air.shafts);
    thick = smooth(from, to, deckAt(eye[0]! * per + du, eye[1]! * per + dv));
    if (!(thick > 0.01)) return null;
  }
  if (!f.way?.rows.length) return { ...f, count_m3: f.count_m3 * thick, extinction_m: f.extinction_m * thick, flake: f.kind === "snow" ? 1 : 0 };
  const r = rowAt(f.way, eye[2]! - (deck.base_m - deck.lift_m));
  if (!(r.left > 0) || !(r.fall_m_s > 0)) return null;
  // As many pass each level as left the cloud, so where they fall slower they stand closer.
  return { ...f, width_m: r.width_m, fall_m_s: r.fall_m_s, count_m3: (thick * f.count_m3 * f.fall_m_s) / r.fall_m_s, extinction_m: r.extinction_m * thick, flake: r.flake };
}
/**
 * A place in a half-covered sky stands under a bank on one day and under a gap on another, as often as the share says.
 * The pattern starts at a lump, so every site stood under cloud on every day with any at all, and a rocket leaving on
 * a dry day climbed into white (30 Dec 2026). So the day and the place, to a tenth of a degree, say where in it the
 * place stands. Where rain falls it stays under the lump the rain comes from.
 */
function standsAt(p: PlaceWeather): [number, number] {
  const [a, b, d] = [Math.round(p.lat_deg * 10), Math.round(p.lon_deg * 10), Math.floor(p.day)];
  return [lattice(a, b, d) * DECK_CELLS, lattice(b, d, a) * DECK_CELLS];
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

/** Looks a table of the sky under a deck holds, from level to straight up. */
export const UNDER_N = 64;

/**
 * The air between the ground and the deck (HZ2). A deck was drawn as if nothing lay in front of it and the ground were
 * lit straight from its underside, so Venus's was plain white through forty kilometres of her air. Everything per unit
 * light on level ground at the deck's top, red green blue.
 */
export interface UnderDeck {
  /** Light coming down out of the deck's underside: what soaks through, and what the air under it sends up and gets back. */
  base: [number, number, number];
  /** Light on level ground below. */
  ground: [number, number, number];
  /** What the air at the eye glows with, for a look that meets the ground: times what that air hides. */
  here: [number, number, number];
  /** For looks up from the eye, the entry at sqrt(d.z) (0 to UNDER_N - 1): what the air lets through of the deck, and its own glow. */
  through: Float32Array;
  glow: Float32Array;
}

/**
 * Two streams (Eddington) through that air in closed form, as air-luts.ts `deepLight` solves the open sky: the gas and
 * haze of `ga` thin with one scale height, so one share of scattering holds all the way down. The deck above lets
 * `cloudLetsThrough` in and sends the rest of what comes up back down; the ground sends nothing back, as there.
 */
export function airUnderDeck(ga: GroundAir, deck: CloudDeck, eye_z: number): UnderDeck {
  const ground_z = Math.max(0, deck.base_m - deck.lift_m);
  const base_z = Math.max(ground_z, deck.base_m);
  const eye = Math.min(base_z, Math.max(ground_z, eye_z));
  let kept = underKept.get(ga);
  if (!kept) underKept.set(ga, (kept = []));
  const at = kept.findIndex((k) => k.ground_z === ground_z && k.base_z === base_z && k.optical_depth === deck.optical_depth && k.eye === eye);
  const one = at >= 0 ? kept.splice(at, 1)[0]! : { ground_z, base_z, optical_depth: deck.optical_depth, eye, air: underDeckAt(ga, deck.optical_depth, ground_z, base_z, eye) };
  kept.push(one);
  if (kept.length > UNDER_KEPT) kept.shift();
  return one.air;
}

/** The last few asked for of each air, the newest last. A frame asks five times or so, of the eye and of the ground, and the
 * answer is the same until the eye rises or the cloud changes: worked out each time it took 10 ms of every frame under
 * Earth's cloud (RTX 4070's PC, 2 Jan 2027). Shared by all who ask: never write in one. */
const underKept = new WeakMap<GroundAir, { ground_z: number; base_z: number; optical_depth: number; eye: number; air: UnderDeck }[]>();
const UNDER_KEPT = 4;

function underDeckAt(ga: GroundAir, optical_depth: number, ground_z: number, base_z: number, eye: number): UnderDeck {
  const { beta, absorb, haze, scale_height } = ga.shape;
  const H = scale_height * ga.radius_m;
  const gas = (lo: number, hi: number) => scale_height * (Math.exp(-lo / H) - Math.exp(-hi / H));
  const soaks = cloudLetsThrough(optical_depth);
  // A level look leaves a curved air after sqrt(pi R H / 2), not never.
  const level = (2 * H) / (Math.PI * ga.radius_m);
  const out: UnderDeck = { base: [0, 0, 0], ground: [0, 0, 0], here: [0, 0, 0], through: new Float32Array(UNDER_N * 3), glow: new Float32Array(UNDER_N * 3) };
  const steps = 24;
  for (let c = 0; c < 3; c++) {
    // The haze's forward share counted as not scattered at all, as in air-luts.ts.
    const hz = haze && haze.tau > 0 ? haze.tau / scale_height : 0;
    const g = haze?.phase ? meanG(haze.phase, c) : (haze?.g ?? 0);
    const w = haze?.albedo[c] ?? 1;
    const scat = beta[c]! + hz * w * (1 - g);
    // Wavelength by wavelength where the gas absorbs in bands, for a deep air lets light through between them.
    const bands = ga.shape.absorb_bands?.[c] ?? [absorb?.[c] ?? 0];
    for (const band of bands) {
      const n = 1 / bands.length;
      const ext = beta[c]! + band + hz * (1 - w * g);
      const all = ext * gas(ground_z, base_z);
      const share = ext > 0 ? scat / ext : 1;
      const k = Math.sqrt(3 * Math.max(0, 1 - share));
      // The mean light J and its rise, at a depth t up from the ground, over e^(k all) so a deep air stays in range.
      const at = (t: number): [number, number] => {
        if (k < 1e-6) return [1 + 1.5 * t, 1.5];
        const [p, m] = [Math.exp(k * (t - all)) / 2, Math.exp(-k * (t + all)) / 2];
        return [p + m + (1.5 * (p - m)) / k, k * (p - m) + 1.5 * (p + m)];
      };
      const flow = (t: number, down: 1 | -1) => ((j) => Math.PI * j[0] + (down * 2 * Math.PI * j[1]) / 3)(at(t));
      const J0 = soaks / (flow(all, 1) - (1 - soaks) * flow(all, -1));
      out.base[c]! += n * J0 * flow(all, 1);
      out.ground[c]! += n * J0 * flow(0, 1);
      const from = ext * gas(ground_z, eye);
      out.here[c]! += n * share * J0 * at(from)[0];
      for (let i = 0; i < UNDER_N; i++) {
        const mu = Math.hypot((i / (UNDER_N - 1)) ** 2, Math.sqrt(level));
        let through = 1;
        let glow = 0;
        for (let s = 0; s < steps; s++) {
          // Steps crowd toward the eye, where a deep air's light comes from.
          const a = (s / steps) ** 2 * (all - from);
          const b = ((s + 1) / steps) ** 2 * (all - from);
          const past = Math.exp(-(b - a) / mu);
          glow += through * (1 - past) * share * J0 * at(from + (a + b) / 2)[0];
          through *= past;
        }
        out.through[i * 3 + c]! += n * through;
        out.glow[i * 3 + c]! += n * glow;
      }
    }
  }
  return out;
}

/** The light on the ground under the deck over what the cloud alone would let onto it from its top, in green. */
const airTakes = (ga: GroundAir, d: CloudDeck): number => airUnderDeck(ga, d, 0).ground[1] / cloudLetsThrough(d.optical_depth);

/** The light that reaches the deck's top, less what the air under the deck takes of it, over what the ground would have under an open sky, in green, `stars` on both. */
export function topOverClear(ga: GroundAir, w: GroundWeather | null, sun_z: number, eye_z: number, stars: number): number {
  if (!w?.deck) return 1;
  const clear = lightAt(ga, sun_z, Math.max(0, eye_z))[1] + stars;
  return clear > 0 ? ((lightAt(ga, sun_z, Math.max(0, eye_z, w.deck.top_m))[1] + stars) * airTakes(ga, w.deck)) / clear : 1;
}

/** The light that ground glowing by its own heat adds over it, over what a clear sky gives the ground, in green. */
export function glowOver(ga: GroundAir, glow: number, sun_z: number, eye_z: number, stars: number): number {
  const clear = glow > 0 ? lightAt(ga, sun_z, Math.max(0, eye_z))[1] + stars : 0;
  return clear > 0 ? (Math.PI * glow) / clear : 0;
}

/** Cloud is white: metered as grey it comes out grey, so it is given the stop a photographer gives snow (fudge register, WX1-deck). */
const WHITE_GIVEN = 2;

/** A rocket high in the sun, as whoever films it meters it (fudge register, LP3-film): white paint in full daylight, given
 * the stop white is given, and half the reading once it is over the thick air, where sky and ground say little of it. */
export function hullSeen(ga: GroundAir, sun_z: number, eye_z: number): { L: number; share: number } | null {
  const t = Math.min(1, Math.max(0, (eye_z - 2000) / 10000));
  const share = 0.5 * t * t * (3 - 2 * t);
  return share > 0 ? { L: (0.8 * lightAt(ga, sun_z, eye_z)[1]) / Math.PI / WHITE_GIVEN, share } : null;
}

/**
 * The deck as the meter sees it: how much of a look it hides, and its brightness as gpu-weather.ts draws it, in green.
 * From above, its tops. From under it, its underside over the share of light that comes through, since `deckExposure`
 * opens the whole picture by that share afterwards. Ground hot enough to glow (`glow`, its light in green) lights the
 * underside too. Null where there is no deck.
 */
export function deckSeen(ga: GroundAir, w: GroundWeather | null, sun_z: number, eye_z: number, stars: number, glow = 0): DeckMeter["seen"] | null {
  return deckMeter(ga, w, [Math.sqrt(Math.max(0, 1 - sun_z * sun_z)), 0, sun_z], eye_z, stars, glow)?.seen ?? null;
}

/** What the meter reads under or over a deck: the cloud along a look (`deckSeen`), and the light on the ground a look meets. */
export interface DeckMeter {
  seen(d: readonly number[]): { hides: number; L: number };
  /**
   * The share of direct sunlight that reaches a point of the site's frame, and the sky's light there for a clear sky's
   * (green), as gpu-weather.ts `sunShare` and `skyUnder` draw them, both over what `deckExposure` opens the picture by
   * afterwards. The meter took all ground for sunlit, so where a cloud's shadow lay over the whole view (and the site
   * itself stands under a lump whenever there is one) the picture was exposed for sun that was not there and the ground
   * came out nearly black at noon.
   */
  ground: { sun(x: number, y: number, z: number): number; sky(clear: number, z: number): number };
}

export function deckMeter(ga: GroundAir, w: GroundWeather | null, sun: readonly number[], eye_z: number, stars: number, glow = 0, time_s = 0): DeckMeter | null {
  const deck = w?.deck;
  if (!deck) return null;
  const sun_z = sun[2]!;
  const risen = Math.min(1, Math.max(0, (eye_z - deck.base_m) / Math.max(1, deck.top_m - deck.base_m)));
  const day = lightAt(ga, sun_z, Math.max(0, eye_z, deck.top_m))[1] + stars;
  const soaks = cloudLetsThrough(deck.optical_depth);
  const share = 1 - deck.cover + deck.cover * soaks * topOverClear(ga, w, sun_z, eye_z, stars) + glowOver(ga, glow, sun_z, eye_z, stars);
  // Along a slant the cloud sends back what the longer way through it does (gpu-weather.ts `deckOn`).
  const top = (long: number) => {
    const slant = (1 / soaks - 1) * Math.max(1, long);
    return (day * slant) / (1 + slant) / Math.PI;
  };
  const hides = (through: number, dz: number) => deck.cover * (1 - Math.exp((-deck.optical_depth * through) / Math.max(0.02, Math.abs(dz))));
  const air = airUnderDeck(ga, deck, eye_z);
  const seen: DeckMeter["seen"] = (d) => {
    const dz = d[2]!;
    // From above it, only as high as the deck's own horizon: over that is clear sky.
    if (dz < 0) {
      const { from, len } = shellPath(eye_z, dz, deck.base_m, deck.top_m, ga.radius_m);
      const [haze, lets] = [[0, 0, 0], [1, 1, 1]];
      // And the air between: at the horizon it is most of what is seen.
      if (eye_z > deck.top_m) scatterAlong(ga, eye_z, d, sun, from, haze, 8, lets);
      return { hides: eye_z <= deck.top_m || len > 0 ? hides(risen, dz) : 0, L: (top(len / Math.max(1, deck.top_m - deck.base_m)) / WHITE_GIVEN) * lets[1]! + haze[1]! };
    }
    // Three times as bright overhead as at the horizon (Moon and Spencer 1942).
    const i = Math.round(Math.sqrt(Math.min(1, dz)) * (UNDER_N - 1)) * 3 + 1;
    const under = (air.base[1] * air.through[i]! * 9 * (2 * dz + 1)) / (21 * Math.PI) + air.glow[i]!;
    return { hides: hides(1 - risen, dz), L: (day * under + glow * (1 - soaks) * air.through[i]!) / (share * WHITE_GIVEN) };
  };
  // The picture is opened by the share only as the eye goes down through the deck (Surface.svelte `deckExposed`).
  const opened = Math.max(share, 1e-12) ** (1 - risen);
  const under = (z: number) => 1 - smooth(deck.base_m, deck.top_m, z);
  const per = deckRepeats(deck);
  const [du, dv] = deckDrift(w!.wind, time_s, per, w!.from);
  const up = Math.max(sun_z, 0.05);
  const ground: DeckMeter["ground"] = {
    sun(x, y, z) {
      const reach = Math.max(0, deck.base_m - z) / up;
      const [cx, cy] = [x + sun[0]! * reach, y + sun[1]! * reach];
      const [cover, depth] = deck.patch ? patchAt(deck.patch, cx, cy) : [deck.cover, deck.optical_depth];
      const { from, to } = lumpEdge(cover);
      const cloud = smooth(from, to, deckAt(cx * per + du, cy * per + dv));
      return (1 - cloud * under(z) * (1 - Math.exp(-depth / up))) / opened;
    },
    sky: (clear, z) => (clear + (day * air.ground[1] - clear) * deck.cover * under(z)) / opened,
  };
  return { seen, ground };
}

const smooth = (a: number, b: number, x: number): number => ((t) => t * t * (3 - 2 * t))(Math.min(1, Math.max(0, (x - a) / Math.max(1e-9, b - a))));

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
export const wetness = (f: FallsHere | null): number => (f && f.kind !== "snow" && f.kind !== "virga" ? 1 - Math.exp(-f.rate_mm_h / WET_RATE_MM_H) : 0);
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
/** The pattern repeats over this many deck thicknesses (fudge register, WX1-deck). */
const DECK_REPEATS = 14;
/** How soft a cloud's edge is, as a share of the pattern's range. */
export const DECK_EDGE = 0.14;
/**
 * Between which two levels of the pattern a lump's edge runs, for a share of cloud: every level is as common as any
 * other, so an edge centred on `1 - share` and no wider than there is room for covers just that share. (A fixed width
 * drew 10% as 2% and 90% as 98%.) The hair over keeps no cloud and whole cover exact. gpu-weather.ts does the same sum.
 */
export function lumpEdge(share: number): { from: number; to: number } {
  const half = Math.max(LUMP_HAIR, Math.min(DECK_EDGE, share, 1 - share));
  const middle = 1 - share + 2 * LUMP_HAIR * (0.5 - share);
  return { from: middle - half, to: middle + half };
}
export const LUMP_HAIR = 0.002;

/** Lower than this (sine of the height above level) the sky is haze and far cloud, not what stands over a person. */
const OVERHEAD_FROM = 0.17;
/**
 * The share of the sky over the site that the deck drawn covers, 0 to 1: looks spread evenly over the dome, each read
 * where it meets the deck's base. The kernel's share is the mean of a weather cell far wider than the sky one place
 * sees, so a place in a half-covered cell mostly stands under a bank or under a gap.
 */
export function cloudOverhead(w: GroundWeather | null): number {
  const d = w?.deck;
  if (!d) return 0;
  if (!d.patch && !w!.from) return d.cover;
  const per = deckRepeats(d);
  const at = (x: number, y: number) => {
    const share = d.patch ? patchAt(d.patch, x, y)[0] : d.cover;
    if (!w!.from) return share;
    const { from, to } = lumpEdge(share);
    return smooth(from, to, deckAt(x * per + w!.from[0], y * per + w!.from[1]));
  };
  const [rings, looks] = [12, 16];
  let sum = 0;
  for (let i = 0; i < rings; i++) {
    const up = OVERHEAD_FROM + ((i + 0.5) / rings) * (1 - OVERHEAD_FROM);
    const out = (Math.max(1, d.lift_m) * Math.sqrt(1 - up * up)) / up;
    for (let j = 0; j < looks; j++) sum += at(out * Math.cos((2 * Math.PI * (j + 0.5)) / looks), out * Math.sin((2 * Math.PI * (j + 0.5)) / looks));
  }
  return sum / (rings * looks);
}
/** Pattern repeats a metre for a deck. */
export const deckRepeats = (d: Pick<CloudDeck, "base_m" | "top_m">): number => 1 / (DECK_REPEATS * Math.max(200, d.top_m - d.base_m));
/**
 * The pattern is one small picture that repeats, and laid edge to edge it showed as a woven cloth from high up (30 Dec
 * 2026). So each corner of a grid of repeats lays it its own way, slid and turned by its number (`laidAt`), and between
 * three corners they are mixed as heights off a bell curve (Heitz and Neyret 2018, doi 10.1145/3233304), which keeps
 * them as evenly spread as one alone: the cover holds, and nothing repeats short of DECK_CELLS repeats.
 */
export const DECK_CELLS = 61;
/** How far one corner's pattern gives way to the next's: higher, sooner. */
export const DECK_MIX = 1.5;
/** How a corner lays the pattern: slid by so many repeats each way, and turned (rad). The first as it is, so the site is under cloud first. */
export function laidAt(i: number, j: number): [number, number, number] {
  const P = DECK_CELLS;
  const m = (v: number) => v - P * Math.floor(v / P);
  const [a, b] = [m(i), m(j)];
  const [s, r] = [m(a * a * 23 + b * 47), m(b * b * 29 + a * 53)];
  const [x, y] = [m(s * s * 7 + b * b * b * 3 + a * 13) / P, m(r * r * 11 + a * a * a * 5 + b * 31) / P];
  return [x, y, 2 * Math.PI * (x * 7 + y * 3)];
}
/** The far ends of the spread stand for half a texel of the pattern, as far down the bell curve as its lowest one lies. */
const BELL_END = 0.5 / (DECK_N * DECK_N);
/** An even spread from 0 to 1 as heights off a bell curve, near enough, and back again (gpu-weather.ts has the way back). */
export const toBell = (u: number): number => 4.91 * (Math.max(u, BELL_END) ** 0.14 - Math.max(1 - u, BELL_END) ** 0.14);
/** The highest the curve goes, either way. */
export const BELL_TOP = toBell(1);
export const fromBell = (g: number): number => 1 / (1 + Math.exp(-g * (0.07056 * g * g + 1.5976)));
/** How far the wind has carried a pattern of `per` repeats a metre by a time, in repeats, 0 to DECK_CELLS each way. */
export const deckDrift = (wind: readonly [number, number], time_s: number, per: number, from: readonly [number, number] = [0, 0]): [number, number] =>
  [wrap01((from[0] - wind[0] * time_s * per) / DECK_CELLS) * DECK_CELLS, wrap01((from[1] - wind[1] * time_s * per) / DECK_CELLS) * DECK_CELLS];

/**
 * The share of a lamp's own light that reaches an eye straight, past the drops under the deck: what they scatter is
 * spread over the whole sky, and no longer shows where the lamp is. (The deck between hides it in gpu-weather.ts `lampsClear`,
 * which knows where its gaps are.)
 */
export function pastDrops(w: Pick<GroundWeather, "deck" | "falls"> | null, eye_z: number, at_z: number, dist_m: number): number {
  const [lo, hi, base] = [Math.min(eye_z, at_z), Math.max(eye_z, at_z), w?.deck?.base_m ?? Infinity];
  // Level with the lamp the whole way lies at one height.
  const under = hi - lo > 1e-3 ? Math.max(0, Math.min(hi, base) - lo) / (hi - lo) : lo < base ? 1 : 0;
  return Math.exp(-(w?.falls?.extinction_m ?? 0) * under * dist_m);
}

let laid: { levels: Uint8Array; bell: Float32Array } | null = null;
/**
 * The pattern, worked out once: its levels, and the same as heights off the bell curve. Those come from each texel's own
 * place in the order and not from its level: read off 256 levels, the lowest few texels stood as one square-edged pit
 * (30 Dec 2026, holes in the cloud from straight above).
 */
export const deckTable = (): { levels: Uint8Array; bell: Float32Array } => {
  if (!laid) {
    const even = evenPattern(DECK_N);
    laid = { levels: Uint8Array.from(even, (v) => Math.round(v * 255)), bell: Float32Array.from(even, toBell) };
  }
  return laid;
};
/** The shadow reads the pattern at its third size (gpu-weather.ts `sunShare`): four texels a side made one. */
const SHADE_N = DECK_N / 4;
let shade: Float32Array | null = null;
/** The pattern at a place, in repeats, laid so that no repeat shows (gpu-weather.ts `scattered`, the same sum). */
export function deckAt(x: number, y: number): number {
  const [i, j] = [Math.floor(x), Math.floor(y)];
  const [fx, fy] = [x - i, y - j];
  const low = fx + fy < 1;
  const corners = [low ? [0, 0, 1 - fx - fy] : [1, 1, fx + fy - 1], [1, 0, low ? fx : 1 - fy], [0, 1, low ? fy : 1 - fx]] as [number, number, number][];
  let [sum, squares] = [0, 0];
  for (const [a, b, near] of corners) {
    const w = near ** DECK_MIX;
    const [u, v, turn] = laidAt(i + a, j + b);
    const [c, s] = [Math.cos(turn), Math.sin(turn)];
    sum += w * bellAt((fx - a) * c - (fy - b) * s + u, (fx - a) * s + (fy - b) * c + v);
    squares += w * w;
  }
  return fromBell(sum / Math.sqrt(squares));
}
function bellAt(u: number, v: number): number {
  if (!shade) {
    const t = deckTable().bell;
    shade = new Float32Array(SHADE_N * SHADE_N);
    for (let y = 0; y < DECK_N; y++) for (let x = 0; x < DECK_N; x++) shade[(y >> 2) * SHADE_N + (x >> 2)]! += t[y * DECK_N + x]! / 16;
  }
  const [fx, fy] = [wrap01(u) * SHADE_N - 0.5, wrap01(v) * SHADE_N - 0.5];
  const [x0, y0] = [Math.floor(fx), Math.floor(fy)];
  const [tx, ty] = [fx - x0, fy - y0];
  const at = (i: number, j: number) => shade![((y0 + j + SHADE_N) % SHADE_N) * SHADE_N + ((x0 + i + SHADE_N) % SHADE_N)]!;
  return (at(0, 0) * (1 - tx) + at(1, 0) * tx) * (1 - ty) + (at(0, 1) * (1 - tx) + at(1, 1) * tx) * ty;
}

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
export const deckPattern = (n = DECK_N): Uint8Array => Uint8Array.from(evenPattern(n), (v) => Math.round(v * 255));
function evenPattern(n: number): Float32Array {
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
  const out = new Float32Array(n * n);
  order.forEach((i, rank) => {
    const x = ((i % n) - tx + n) % n;
    const y = (Math.floor(i / n) - ty + n) % n;
    out[y * n + x] = rank / (order.length - 1);
  });
  return out;
}

/** Ångström 1925 (Geografiska Annaler 7, 323, doi:10.1080/20014422.1925.11881121): a wet surface's reflectance from its dry one, for a film of index n. */
export const wetAlbedo = (dry: number, n: number): number => dry / (n * n * (1 - dry) + dry);

/** A liquid whose own index is not on the sheet makes no mirror and darkens nothing (fudge register, WX1-falling). */
export const FILM_INDEX_UNKNOWN = 1;

/**
 * The stretch of a look from the eye that lies between two heights above round ground, m along it: where it enters and
 * how long it is inside (0 where it never is), out to `dist`. `up` is the look's rise (1 straight up, -1 straight down).
 * Cloud goes round its world, so seen from above it ends at its own horizon. gpu-weather.ts does the same sums.
 */
export function shellPath(eye_z: number, up: number, lo: number, hi: number, radius_m: number, dist = Infinity): { from: number; len: number } {
  const cross = (h: number) => {
    const b = (radius_m + eye_z) * up;
    const c = (eye_z - h) * (2 * radius_m + eye_z + h);
    const disc = b * b - c;
    const root = Math.sqrt(Math.max(0, disc));
    const q = b > 0 ? -(b + root) : root - b + 1e-3;
    return { near: Math.min(q, c / q), far: Math.max(q, c / q), meets: disc > 0 };
  };
  const top = cross(hi);
  const low = cross(lo);
  const from = eye_z < lo ? low.far : Math.max(top.near, 0);
  const to = eye_z >= lo && low.meets && low.near > 0 ? low.near : top.far;
  return { from, len: top.meets ? Math.max(Math.min(to, dist) - from, 0) : 0 };
}
