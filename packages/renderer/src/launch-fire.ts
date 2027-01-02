// What comes out of a rocket as it leaves (LP3): its flame, and the cloud it raises where the flame meets the pad. All
// a closed function of the climb's second, so the film can be stopped, run back or watched on another screen and shows
// the same picture. The flame's width comes from the kernel (`jet_m`, `jet_deg`: a jet held to its nozzle's width in
// thick air and wide open with none); how bright it is comes from what burns; its length, and how the cloud rolls, are
// picture values (fudge register, LP3-fire). Pure: launch-scene-gpu.ts draws it.
import { constant, keyedShare, stayed, type AscentPlan, type AscentSample, type RocketBurn } from "../../ui-contract/src/index.ts";
import { hotGlow, type Daylight } from "./hot-glow.ts";
import { FLAMES, type Exhaust } from "./landing-film.ts";
import type { RocketJet } from "./rocket-stages.ts";

type V3 = [number, number, number];
const G0 = constant("g0");
/** The first stage of a Saturn V burns this much a second: what the cloud's sizes below were set against, kg/s. */
const BIG_FLOW = 13000;

const best = (b: RocketBurn): number => Math.max(...b.engines.map((e) => e.vacuum_isp_s ?? e.isp_s ?? 0));
/** An exhaust quicker than about 3.9 km/s is hydrogen's: next to no soot in it to glow. */
export const exhaustOf = (b: RocketBurn): Exhaust => (best(b) > 395 ? "hydrogen" : "sooty");
/** What a stage burns with every engine lit, kg/s. */
export const flowOf = (b: RocketBurn): number => b.engines.reduce((a, e) => a + (e.count * (e.thrust_n ?? e.vacuum_thrust_n ?? 0)) / (G0 * Math.max(1, (e.thrust_n !== undefined ? e.isp_s : e.vacuum_isp_s) ?? 300)), 0);
/** The stages that burn together at a moment: the one burning and those beside it still there. */
export function burningAt(p: AscentPlan, s: AscentSample): number[] {
  const out = [s.stage];
  for (let k = s.stage; p.rocket.stages[k]?.beside; k++) out.push(k + 1);
  return out.filter((k) => p.rocket.stages[k]);
}

/** What a big engine's soot glows at, K, once the air has burnt on in it. A lander's small flame is seen through and
 * cooler; this one hides what is behind it, so it shines as a solid thing that hot would (how thick it is, `thick` says). */
export const BIG_FLAME_K = 1950;
/** A flame's bright middle, linear radiance in the drawing's units, white: its colour runs from the middle to the edge. */
export function flameBright(exhaust: Exhaust, thrust: number, star: Daylight | null): number {
  const [k, share] = exhaust === "sooty" ? [BIG_FLAME_K, 1] : [FLAMES.hydrogen.k, FLAMES.hydrogen.share];
  const g = hotGlow(k, star);
  if (!g || !(thrust > 0)) return 0;
  const y = 0.2126 * g.rgb[0] + 0.7152 * g.rgb[1] + 0.0722 * g.rgb[2];
  return (share * thrust * (Number.isFinite(g.ratio) ? g.ratio : y)) / Math.PI;
}

/** How long a flame takes to die before its stage is let go, seconds. */
const DIES_S = 0.8;

/** One flame: where each jet leaves, across its middle, and how it runs. Lengths in metres, from the nozzles' mouths. */
export interface RocketFlame {
  /** Each jet's middle, [east, north] of the build's axis (its y and z), and its mouth's radius. */
  jets: [number, number, number][];
  exhaust: Exhaust;
  /** How fast its edge goes out along it at the start, and the radius it comes to. */
  open: number;
  wide_m: number;
  /** How far down it glows. */
  length_m: number;
  /** Its light through one mouth's width as a share of a flame no eye sees through. */
  thick: number;
  /** Its push, 0 to 1. */
  thrust: number;
}
/** At most this many jets are followed one by one; more are gathered into rings of as many. */
export const MOST_JETS = 19;

/** The flame at a moment, or null when nothing burns. A stage on its way home (`climbs` false) is long let go. */
export function flameAt(p: AscentPlan, jets: readonly RocketJet[], s: AscentSample, climbs = true): RocketFlame | null {
  // The figures between two samples run on past an engine's stop: it is out by the time its stage is let go.
  const goes = !climbs ? Infinity : p.ascent.dropped.find((d) => d.stage === s.stage)?.t_s ?? Infinity;
  const thrust = s.thrust * Math.min(1, Math.max(0, (goes - s.t_s) / DIES_S));
  if (!(s.engines > 0) || !(thrust > 0)) return null;
  const on = burningAt(p, s);
  const mine = jets.filter((j) => on.includes(j.stage));
  if (!mine.length) return null;
  const by = [...mine].sort((a, b) => Math.atan2(a.at[2], a.at[1]) - Math.atan2(b.at[2], b.at[1]) || a.r_m - b.r_m);
  // Engines shut on the way (a centre engine early) go from the middle out.
  // One ring's engines are as far out as each other to a millimetre, so they keep their order round it.
  const out = (j: RocketJet) => Math.round(1000 * Math.hypot(j.at[1], j.at[2]));
  const lit = [...by].sort((a, b) => out(b) - out(a)).slice(0, Math.max(1, Math.min(by.length, s.engines)));
  const every = lit.length > MOST_JETS ? lit.length / MOST_JETS : 1;
  const kept = Array.from({ length: Math.min(MOST_JETS, lit.length) }, (_, i) => lit[Math.floor((i + 0.5) * every)]!);
  const r = lit[0]!.r_m;
  const reach = Math.max(...lit.map((j) => Math.hypot(j.at[1], j.at[2]) + j.r_m));
  const exhaust = exhaustOf(p.rocket.stages[on[0]!]!);
  // In thick air it mixes from its edge inward and burns out some way down; as the air goes it is let go.
  const air = Math.min(1, s.air_pa / constant("atm"));
  const wide = Math.max(r, Math.min(60 * r, s.jet_m / 2));
  const length = exhaust === "sooty" ? reach * (8 + 20 * air ** 0.3) + 3.2 * wide : reach * 6 + 2 * wide;
  return {
    jets: kept.map((j) => [j.at[1], j.at[2], j.r_m * Math.sqrt(every)]),
    exhaust,
    open: Math.max(0.05, Math.min(2.5, Math.tan((Math.min(68, s.jet_deg) * Math.PI) / 180))),
    wide_m: wide + reach * 0.35,
    length_m: length,
    // Less burnt is less soot: as it dies it thins to nothing, or it stands there dark once it no longer glows.
    thick: (exhaust === "sooty" ? 2.6 : 0.8) * Math.min(1, thrust),
    thrust,
  };
}

/** One soft ball of the cloud, site frame. */
export interface Puff {
  at: V3;
  r_m: number;
  /** How much of what is behind it it hides, 0 to 1. */
  hides: number;
  /** 0: smoke, 1: steam. */
  white: number;
  seed: number;
}
export interface PadFire {
  /** The ground at the pad, and the nozzles standing, site frame; how far out the flame leaves the mount, and which ways. */
  ground_z: number;
  foot_z: number;
  mouth_m: number;
  /** How wide the rocket is at its foot. */
  foot_m: number;
  ways: readonly (readonly [number, number])[];
  length_m: number;
  /** The wind there, east and north, m/s. */
  wind: readonly [number, number];
  /** It leaves a liquid: what is thrown up is that, as spray and vapour, with no smoke in it. */
  liquid?: boolean;
}
/** How many balls the cloud is made of. */
export const PUFFS = 190;
/** Of them, those thrown up round the engines as they light, before the draught down the pad takes the fire with it. */
const THROWN = 20;

/** The share of its flame still striking the pad with its nozzles this far over where they stood. */
export const strikes = (over_m: number, length_m: number): number => Math.max(0, Math.min(1, 1.35 - over_m / (1.5 * length_m)));

/** The cloud of a climb, as a function of its second: what was thrown out and when is settled once. */
export function padCloud(p: AscentPlan, f: PadFire, key: string): (t_s: number) => Puff[] {
  const tel = p.ascent.telemetry;
  const lit = p.ascent.events.find((e) => e.kind === "ignition")?.t_s;
  // With no air there is nothing to billow in: what strikes the ground flies off and is gone.
  const air = Math.min(1, Math.sqrt(p.air_at_pad.pressure_pa / 30000));
  if (lit === undefined || air < 0.05) return () => [];
  const flow = burningAt(p, tel[0]!).reduce((a, k) => a + flowOf(p.rocket.stages[k]!), 0);
  const big = Math.sqrt(flow / BIG_FLOW);
  const gone = tel.find((s) => s.t_s > 0 && strikes(s.altitude_m, f.length_m) <= 0)?.t_s ?? (stayed(p) ? 0 : 20);
  const over = (t: number) => {
    let i = tel.findIndex((s) => s.t_s >= t);
    if (i < 0) i = tel.length - 1;
    return Math.max(0, tel[i]!.altitude_m);
  };
  const thrown = Array.from({ length: THROWN }, (_, i) => {
    const u = (n: string) => keyedShare(`${key}/thrown-${i}/${n}`);
    const w = 2 * Math.PI * ((i + u("w")) / THROWN);
    return { born: lit + 0.15 + 2.6 * u("t"), way: [Math.sin(w), Math.cos(w)] as const, up: 0.5 + u("up"), size: 0.7 + 0.6 * u("s"), white: f.liquid ? 1 : 0.2 + 0.6 * u("c"), seed: u("seed") };
  });
  const made = Array.from({ length: PUFFS - THROWN }, (_, i) => {
    const u = (n: string) => keyedShare(`${key}/puff-${i}/${n}`);
    const born = lit + 0.3 + ((i + u("t")) / (PUFFS - THROWN)) * (gone - lit);
    // Out of the trench's ends; or all round, where nothing leads it or the flame strikes the deck from above.
    const led = f.ways.length > 0 && u("led") < 1 - 0.45 * Math.min(1, over(born) / (0.4 * f.length_m));
    const w = led ? f.ways[i % f.ways.length]! : ([Math.sin(2 * Math.PI * u("w")), Math.cos(2 * Math.PI * u("w"))] as const);
    const turn = led ? (u("turn") - 0.5) * 1.15 : 0;
    const way: [number, number] = [w[0] * Math.cos(turn) - w[1] * Math.sin(turn), w[0] * Math.sin(turn) + w[1] * Math.cos(turn)];
    const hit = strikes(over(born), f.length_m);
    return { born, way, led, quick: (0.45 + 0.75 * u("v")) * (0.4 + 0.6 * hit), size: 0.7 + 0.7 * u("s"), up: u("up"), lasts: 26 + 40 * u("l"), hit, white: f.liquid ? 1 : Math.min(1, 0.45 + 0.8 * u("c")), seed: u("seed") };
  });
  return (t_s) => {
    const out: Puff[] = [];
    for (const m of thrown) {
      const a = t_s - m.born;
      if (a <= 0 || a > 5) continue;
      const slow = 1 - Math.exp(-a / 0.9);
      const go = f.foot_m * (0.45 + 0.9 * slow);
      const r_m = f.foot_m * m.size * (0.1 + 0.42 * slow);
      out.push({ at: [m.way[0] * go + f.wind[0] * a, m.way[1] * go + f.wind[1] * a, f.foot_z + f.foot_m * (0.75 * m.up * slow - 0.1)], r_m, hides: air * 0.8 * Math.min(1, a / 0.25) * (1 - a / 5) ** 1.5, white: m.white, seed: m.seed });
    }
    for (const m of made) {
      const a = t_s - m.born;
      if (a <= 0) continue;
      const slow = 1 - Math.exp(-a / 2.6);
      const go = (m.led ? f.mouth_m : 0.35 * f.mouth_m) + 118 * big * m.quick * slow;
      const r_m = big * m.size * (6 + 24 * (1 - Math.exp(-a / 3.2)) + 0.45 * Math.min(a, 40));
      const rise = big * m.up * (9 * slow * slow * 2 + 1.7 * a);
      const drift = a * (1 - Math.exp(-a / 6)) * 0.7;
      const hides = air * m.hit * Math.min(1, a / 0.5) * Math.exp(-Math.max(0, a - 4) / m.lasts) * 0.86;
      if (hides < 0.01) continue;
      out.push({ at: [m.way[0] * go + f.wind[0] * drift, m.way[1] * go + f.wind[1] * drift, f.ground_z + 0.62 * r_m + rise], r_m, hides, white: m.white, seed: m.seed });
    }
    return out;
  };
}
