// Volcanoes at work in True (VE1): the kernel's answer to `read_eruptions` (sse-surface vents.rs, each vent run through
// the eruption chain) as what an eye or a heat camera sees of it. Nothing here decides what erupts or how: a plume's
// height, its reach, its dust's depth in each colour, how long a grain flies, and how much bare lava glows all come
// from the chain. This file says where the dust hangs and how bright a small patch of lava looks at a size on screen.
//
// The dust hangs where grains thrown up at one speed, at every angle from straight up to PLUME_CONE_DEG, are as they
// rise and fall: an umbrella, thick at the vent and along its canopy. Voyager's pictures of Prometheus are matched by
// exactly that (Strom et al. 1981, doi:10.1029/ja086ia10p08593: one speed, angles from 0 to 55 degrees).
import { planck } from "../../ui-contract/src/index.ts";
import { toSite } from "./aurora.ts";
import { engineHeat, starGrey } from "./drive-light.ts";
import { hotGlow, type Daylight } from "./hot-glow.ts";
import { THERMAL_IR_M } from "./true-look.ts";

type V3 = readonly [number, number, number];

/** The kernel's answer, as much of it as is drawn. */
export interface EruptionFacts {
  at_s: number;
  erupted_w: number;
  lava_k: number;
  crust_k: number;
  plumes: readonly { id: string; kind: string; dir: V3; height_m: number; ring_m: number; flight_s: number; veil: V3; until_s: number }[];
  floors: readonly { dir: V3; radius_m: number; glow_m2: number }[];
  resting: number;
  /** How long before and after `at_s` the same plumes stand, seconds; absent where nothing changes. */
  holds_s?: readonly [number, number];
}

/** Whether an answer still stands at a date. */
export function eruptionsHold(f: EruptionFacts, at_s: number): boolean {
  return !f.holds_s || (at_s >= f.at_s - f.holds_s[0] && at_s <= f.at_s + f.holds_s[1]);
}

/** How far from straight up the grains are thrown, degrees (Strom et al. 1981, for Prometheus). */
export const PLUME_CONE_DEG = 55;
/** How much the grains' energies differ, as a share (Glaze and Baloga 2000, doi:10.1029/1999je001235, for Prometheus's ring). */
export const PLUME_SPREAD_SHARE = 0.08;
/** The vent's own width, as a share of the plume's height: the dust's light there is held, not endless. */
export const PLUME_MOUTH = 0.01;
/** How strongly grains a fifth of a wavelength across throw light onward (Henyey-Greenstein's g; fudge register). */
export const PLUME_GRAIN_G = 0.2;
/** How much a plume's supply comes and goes, as a share, for a picture of it moving (fudge register). */
export const PLUME_PUFFS = 0.35;

const step = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * How much dust hangs at `r` across and `h` up, both in the plume's height, before it is scaled to the plume's own
 * dust. Two flights pass through every point under the canopy, one rising and one falling; each leaves 1 / (v² t² |sin|)
 * there (the same dust crossing a wider and wider sheet), so near the vent it goes as the square of the distance and it
 * piles up at the canopy. gpu-eruptions.ts holds the same sum.
 */
export function plumeDust(r: number, h: number): number {
  if (h < 0) return 0;
  const d = 4 - 4 * h - r * r;
  const w = Math.max(0.02, (8 - 4 * h) * PLUME_SPREAD_SHARE);
  const edge = step(-1.5 * w, w, d) / Math.sqrt(Math.sqrt(d * d + w * w));
  // Far over the canopy no grain ever comes: kept above nothing, or its root is no number.
  const late = Math.max(1e-3, 2 * (2 - h + Math.sqrt(Math.max(0, d))));
  const early = (4 * (r * r + h * h + PLUME_MOUTH ** 2)) / late;
  const cone = Math.cos((PLUME_CONE_DEG * Math.PI) / 180);
  let sum = 0;
  for (const t2 of [early, late]) sum += step(cone - 0.05, cone + 0.05, (h + t2 / 2) / Math.sqrt(2 * t2)) / t2;
  return (edge * sum) / Math.SQRT2;
}

/** All of `plumeDust` over the plume: what the dust's depth is shared out by. */
export const PLUME_DUST_ALL = (() => {
  // Closer together toward the vent, where most of it is.
  let all = 0;
  const n = 160;
  for (let i = 0; i < n; i++)
    for (let j = 0; j < n; j++) {
      const [u, v] = [(i + 0.5) / n, (j + 0.5) / n];
      const [r, h] = [2.3 * u * u, 1.2 * v * v];
      all += plumeDust(r, h) * 2 * Math.PI * r * ((2 * 2.3 * u) / n) * ((2 * 1.2 * v) / n);
    }
  return all;
})();

/**
 * What a sight line's sum of `plumeDust` (along it in the plume's heights) is multiplied by for its depth, in each
 * colour: the chain's depth is the mean looked straight down on the ring, πK² of it, and K is twice the height.
 */
export const plumeDepth = (veil: V3): V3 => veil.map((v) => (v * 4 * Math.PI) / PLUME_DUST_ALL) as unknown as V3;

/** One world's eruptions as they are drawn: lengths in its radius, directions in its own frame (+z north). */
export interface EruptionDraw {
  plumes: readonly { dir: V3; height: number; ring: number; flight_s: number; depth: V3 }[];
  spots: readonly { dir: V3; radius: number; glow: number }[];
  /** Bare lava's light, in a white surface's in its daylight; and what its ground, crust and lava give off in infrared, in its star's brightness. */
  lava: V3;
  heat: { ground: number; crust: number; lava: number; star_k: number } | null;
  /** The date, seconds (less whole billions, so the clock's own seconds show): where each plume's puffs have got to. */
  at_s: number;
}

export function eruptionDraw(f: EruptionFacts, o: { radius_m: number; at_s: number; star: Daylight | null; ground_k: number }): EruptionDraw {
  const R = o.radius_m;
  const glow = hotGlow(f.lava_k, o.star);
  const ir = (k: number) => (k > 0 ? planck(THERMAL_IR_M, k) / planck(THERMAL_IR_M, o.star!.t_k) : 0);
  return {
    plumes: f.plumes.map((p) => ({ dir: p.dir, height: p.height_m / R, ring: p.ring_m / R, flight_s: p.flight_s, depth: plumeDepth(p.veil) })),
    spots: f.floors.map((s) => ({ dir: s.dir, radius: s.radius_m / R, glow: s.glow_m2 / (R * R) })),
    lava: glow?.full ?? [0, 0, 0],
    heat: o.star && o.star.t_k > 0 ? { ground: ir(o.ground_k), crust: ir(f.crust_k), lava: ir(f.lava_k), star_k: o.star.t_k } : null,
    at_s: o.at_s,
  };
}

/** A plume as someone at a site sees it: how high in the sky its canopy reaches and how far round from north (to the east) its vent lies, and how far off its vent is. */
export interface PlumeSeen {
  top_deg: number;
  bearing_deg: number;
  away_m: number;
  height_m: number;
}

/**
 * The plumes that stand over the level horizon at a site, the highest in the sky first. Each is looked at along its
 * canopy from over its vent to where it comes down nearest the site: from under its edge the near side stands highest.
 */
export function plumesSeen(f: EruptionFacts, radius_m: number, site: { lat_deg: number; lon_deg: number }): PlumeSeen[] {
  const deg = 180 / Math.PI;
  return f.plumes
    .map((p) => {
      const [e, n, u] = toSite(p.dir, site.lat_deg, site.lon_deg);
      const along = Math.hypot(e, n);
      const away = Math.atan2(along, u);
      let top = -90;
      for (let i = 0; i <= 32; i++) {
        const out = (i / 32) * p.ring_m;
        const r = radius_m + p.height_m * (1 - (out / p.ring_m) ** 2);
        const a = away - out / radius_m;
        // Under the canopy itself: it is overhead.
        if (a <= 0) top = Math.max(top, 90);
        else top = Math.max(top, Math.atan2(Math.cos(a) * r - radius_m, Math.sin(a) * r) * deg);
      }
      return { top_deg: top, bearing_deg: (Math.atan2(e, n) * deg + 360) % 360, away_m: away * radius_m, height_m: p.height_m };
    })
    .filter((p) => p.top_deg > 0)
    .sort((a, b) => b.top_deg - a.top_deg);
}

const COMPASS = ["north", "north-east", "east", "south-east", "south", "south-west", "west", "north-west"];

/** One line for the ground view's note: the plumes in the sky, the highest told. */
export function plumesSeenNote(seen: readonly PlumeSeen[]): string {
  const p = seen[0];
  if (!p) return "";
  const where = p.top_deg >= 89 ? "straight overhead" : `up to ${Math.max(1, Math.round(p.top_deg))}° high in the ${COMPASS[Math.round(p.bearing_deg / 45) % 8]}`;
  const more = seen.length - 1;
  return `A volcano's plume ${Math.round(p.height_m / 1000)} km high stands ${where}, its vent ${Math.round(p.away_m / 1000)} km off${more ? `, and ${more} more ${more === 1 ? "stands" : "stand"} above the horizon` : ""}.`;
}

/** What a soft spot of half width `s` shows of a patch whose light fills `area` of it, its middle brightest: the same light in all. */
export const spotShare = (area: number, s: number) => area / ((Math.PI * s * s) / 2);

/** A lava floor's light to the eye, spread over the spot it is drawn in. */
export function spotLight(d: EruptionDraw, glow: number, s: number): V3 {
  const k = spotShare(glow, s);
  return [d.lava[0] * k, d.lava[1] * k, d.lava[2] * k];
}

/** In infrared: the colour (or grey) of a spot by all the heat in it, or null where it is no warmer than the ground round it. */
export function spotHeat(d: EruptionDraw, spot: { radius: number; glow: number }, s: number, grey: boolean): V3 | null {
  const h = d.heat;
  if (!h) return null;
  const floor = Math.min(1, spotShare(Math.PI * spot.radius ** 2, s));
  const bare = Math.min(floor, spotShare(spot.glow, s));
  const x = bare * h.lava + (floor - bare) * h.crust + (1 - floor) * h.ground;
  if (x < 1.05 * h.ground) return null;
  if (grey) return [starGrey(x), starGrey(x), starGrey(x)];
  return engineHeat(x, h.star_k) as unknown as V3;
}

const wide = (w: number) => (w >= 1e12 ? `${Math.round(w / 1e12)} trillion` : `${Math.round(w / 1e9)} billion`);

/** One line for True's note. */
export function eruptionNote(name: string, f: EruptionFacts): string {
  if (!f.floors.length) return "";
  const up = f.plumes.length;
  const km = f.plumes.map((p) => Math.round(p.height_m / 1000));
  const tall = up ? `${up} ${up === 1 ? "plume stands" : "plumes stand"} over it now, ${up === 1 ? `${km[0]} km high` : `${Math.min(...km)} to ${Math.max(...km)} km high`}` : f.resting ? "its plumes are resting now" : "none of them throws a plume";
  return `${name}: ${f.floors.length} ${f.floors.length === 1 ? "volcano pours" : "volcanoes pour"} out ${wide(f.erupted_w)} watts of heat at ${Math.round(f.lava_k)} K; ${tall}.`;
}
