// Eruptions in True (VE1 lava; VE3 hidden seas and sunlit ice): the kernel's answer to `read_eruptions` (sse-surface vents.rs, each vent run through
// the eruption chain) as what an eye or a heat camera sees of it. Nothing here decides what erupts or how: a plume's
// height, its reach, its dust's depth in each colour, how long a grain flies, and how much bare lava glows all come
// from the chain. This file says where the dust hangs and how bright a small patch of lava looks at a size on screen.
//
// The dust hangs where grains thrown up at one speed, at every angle from straight up to PLUME_CONE_DEG, are as they
// rise and fall: an umbrella, thick at the vent and along its canopy. Voyager's pictures of Prometheus are matched by
// exactly that (Strom et al. 1981, doi:10.1029/ja086ia10p08593: one speed, angles from 0 to 55 degrees).
//
// Two more shapes, each told by the chain's own facts and not by what erupts: grains that leave at every speed up to
// their own (`slow`, a jet through a crack) thin out upward along a narrow cone, and a column the air holds up
// (`drift_m_s`) climbs to its height and then trails away with the wind, as Triton's did for Voyager (Soderblom et al.
// 1990, doi:10.1126/science.250.4979.410).
import { planck, sayNumber } from "../../ui-contract/src/index.ts";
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
  plumes: readonly { id: string; kind: string; dir: V3; ground_m?: number; height_m: number; ring_m: number; flight_s: number; gas_kg_s?: number; veil: V3; cone_deg: number; onward: number; whiteness: number; slow: boolean; drift_m_s?: readonly [number, number]; since_s: number; until_s: number }[];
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
/** A jet's grains thin out upward by e in this much of its height: a grain's share of its flight spent near its own top (fudge register). */
export const JET_FADE = 2 / 3;
/** A column's width at the ground, as a share of its width at its top (fudge register). */
export const COLUMN_FOOT = 0.25;
/** How a trailing cloud spreads to each side with the distance it has gone, and how thick it starts and grows, all in the column's height (Triton's stayed narrow for 100 km: Soderblom et al. 1990; fudge register). */
export const TRAIL = { side: 0.05, thick: 0.06, grow: 0.004, most: 20 } as const;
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

/** The three ways dust hangs. */
export type PlumeShape = "umbrella" | "jet" | "column";
export const plumeShape = (p: Pick<EruptionFacts["plumes"][number], "slow" | "drift_m_s">): PlumeShape => (p.drift_m_s ? "column" : p.slow ? "jet" : "umbrella");

/** The dust across a jet or a column at `h` up it falls off as exp(-(r/this)²): both in the plume's height. `wide`: a jet's spread (the tangent of its cone), a column's width at its top. */
export const dustWidth = (shape: "jet" | "column", h: number, wide: number) =>
  shape === "jet" ? PLUME_MOUTH + (Math.max(0, h) * wide) / Math.SQRT2 : ((COLUMN_FOOT + (1 - COLUMN_FOOT) * Math.max(0, Math.min(1, h))) * wide) / Math.SQRT2;

/** The dust in all of each shape, before it is scaled to the plume's own: a jet's and a column's are one to each height of its foot. */
const DUST_ALL: Record<PlumeShape, number> = { umbrella: PLUME_DUST_ALL, jet: JET_FADE, column: 1 };

/**
 * What a sight line's sum of the dust (along it in the plume's heights) is multiplied by for its depth, in each
 * colour: the chain's depth is the mean looked straight down on the ring, πK² of it. An umbrella is drawn as if K
 * were twice its height and then stretched to it.
 */
export const plumeDepth = (veil: V3, shape: PlumeShape = "umbrella", ring = 2): V3 => veil.map((v) => (v * Math.PI * (shape === "umbrella" ? 2 : ring) ** 2) / DUST_ALL[shape]) as unknown as V3;

/** One plume: `wide` as `dustWidth` takes it (an umbrella's ring in twice its height). */
export interface PlumeDraw {
  shape: PlumeShape;
  dir: V3;
  /** How far the vent's ground stands over the world's level, in its radius: only a view from the ground shows it. */
  ground: number;
  height: number;
  ring: number;
  wide: number;
  flight_s: number;
  depth: V3;
  onward: number;
  whiteness: number;
  /** The cloud its wind carries off: which way at the vent, how far it is followed and how much dust lies in each of the plume's heights along it (a column holds one), both in the plume's height. */
  trail?: { way: V3; length: number; dust: number };
}

/** One world's eruptions as they are drawn: lengths in its radius, directions in its own frame (+z north). */
export interface EruptionDraw {
  plumes: readonly PlumeDraw[];
  spots: readonly { dir: V3; radius: number; glow: number }[];
  /** Bare lava's light, in a white surface's in its daylight; and what its ground, crust and lava give off in infrared, in its star's brightness. */
  lava: V3;
  heat: { ground: number; crust: number; lava: number; star_k: number } | null;
  /** The date, seconds (less whole billions, so the clock's own seconds show): where each plume's puffs have got to. */
  at_s: number;
}

/** The cloud a column's wind carries off: dust goes into it as fast as it comes up, so the slower the wind the thicker. */
export function trailOf(p: EruptionFacts["plumes"][number]): PlumeDraw["trail"] | undefined {
  if (!p.drift_m_s) return undefined;
  const [e, n] = p.drift_m_s;
  const speed = Math.hypot(e, n);
  if (!(speed > 0)) return undefined;
  const l = Math.hypot(p.dir[0], p.dir[1]) || 1;
  const east: V3 = [-p.dir[1] / l, p.dir[0] / l, 0];
  const north: V3 = [-p.dir[2] * east[1], p.dir[2] * east[0], p.dir[0] * east[1] - p.dir[1] * east[0]];
  const way = [0, 1, 2].map((i) => (e * east[i]! + n * north[i]!) / speed) as unknown as V3;
  // No farther than it has had time to go, or than is followed.
  return { way, length: Math.min(TRAIL.most, (speed * p.since_s) / p.height_m), dust: p.height_m / (speed * p.flight_s) };
}

export function eruptionDraw(f: EruptionFacts, o: { radius_m: number; at_s: number; star: Daylight | null; ground_k: number }): EruptionDraw {
  const R = o.radius_m;
  const glow = hotGlow(f.lava_k, o.star);
  const ir = (k: number) => (k > 0 ? planck(THERMAL_IR_M, k) / planck(THERMAL_IR_M, o.star!.t_k) : 0);
  return {
    plumes: f.plumes.map((p) => {
      const shape = plumeShape(p);
      const ring = p.ring_m / p.height_m;
      const wide = shape === "umbrella" ? ring / 2 : shape === "jet" ? Math.tan((p.cone_deg * Math.PI) / 180) : ring;
      const t = trailOf(p);
      return { shape, dir: p.dir, ground: (p.ground_m ?? 0) / R, height: p.height_m / R, ring: p.ring_m / R, wide, flight_s: p.flight_s, depth: plumeDepth(p.veil, shape, ring), onward: p.onward, whiteness: p.whiteness, ...(t ? { trail: t } : {}) };
    }),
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
  kind: string;
}

/**
 * The plumes that stand over the level horizon at a site, the highest in the sky first. Each is looked at along its
 * canopy from over its vent to where it comes down nearest the site: from under its edge the near side stands highest. A
 * jet or a column is looked at straight over its vent.
 */
export function plumesSeen(f: EruptionFacts, radius_m: number, site: { lat_deg: number; lon_deg: number }): PlumeSeen[] {
  const deg = 180 / Math.PI;
  return f.plumes
    .map((p) => {
      const [e, n, u] = toSite(p.dir, site.lat_deg, site.lon_deg);
      const along = Math.hypot(e, n);
      const away = Math.atan2(along, u);
      const umbrella = plumeShape(p) === "umbrella";
      let top = -90;
      for (let i = 0; i <= 32; i++) {
        const out = (i / 32) * p.ring_m;
        const r = radius_m + p.height_m * (1 - (out / p.ring_m) ** 2);
        if (i && !umbrella) break;
        const a = away - out / radius_m;
        // Under the canopy itself: it is overhead.
        if (a <= 0) top = Math.max(top, 90);
        else top = Math.max(top, Math.atan2(Math.cos(a) * r - radius_m, Math.sin(a) * r) * deg);
      }
      return { top_deg: top, bearing_deg: (Math.atan2(e, n) * deg + 360) % 360, away_m: away * radius_m, height_m: p.height_m, kind: p.kind };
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
  const what = p.kind === "ocean" ? "A jet of ice and vapour" : p.kind === "sunlit" ? "A geyser" : "A volcano's plume";
  return `${what} ${Math.round(p.height_m / 1000)} km high stands ${where}, its vent ${Math.round(p.away_m / 1000)} km off${more ? `, and ${more} more ${more === 1 ? "stands" : "stand"} above the horizon` : ""}.`;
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
  const up = f.plumes.length;
  const km = f.plumes.map((p) => Math.round(p.height_m / 1000));
  const tall = up ? (Math.min(...km) === Math.max(...km) ? `${km[0]} km high` : `${Math.min(...km)} to ${Math.max(...km)} km high`) : "";
  const gas = `${sayNumber(f.plumes.reduce((a, p) => a + (p.gas_kg_s ?? 0), 0), 12, { decimals: 0 })} kg of gas a second`;
  const said: string[] = [];
  if (f.floors.length) {
    const stands = up ? `${up} ${up === 1 ? "plume stands" : "plumes stand"} over it now, ${tall}` : f.resting ? "its plumes are resting now" : "none of them throws a plume";
    said.push(`${f.floors.length} ${f.floors.length === 1 ? "volcano pours" : "volcanoes pour"} out ${wide(f.erupted_w)} watts of heat at ${Math.round(f.lava_k)} K; ${stands}`);
  } else if (f.plumes[0]?.kind === "ocean") said.push(`${up} ${up === 1 ? "jet" : "jets"} of ice and vapour from the sea under its ice, ${tall}, ${gas} (best seen with the star behind them)`);
  else if (up) said.push(`${up} ${up === 1 ? "geyser" : "geysers"} driven by sunlight in its ice now, ${tall}, ${gas}`);
  return said.length ? `${name}: ${said.join("; ")}.` : "";
}
