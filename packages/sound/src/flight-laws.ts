// The laws a craft's sound is made from (FS2), for any craft in any air: its engines' roar, the air on its hull, what
// comes through its walls and its frame, and the wind in what grows. SI units; loudness by pitch is Pa² a hertz. Nothing
// here knows a craft's name or a world's: they come in as figures. M: measured or published. E: an estimate, in the
// fudge register under FS2.
import type { PlantKind, SoundAir } from "../../ui-contract/src/index.ts";
import type { HullSpec } from "./hull.ts";
import { BANDS, PITCHES, WIDTHS } from "./pitches.ts";
import { soundSpeed } from "./thunder.ts";

/** Engines that burn together and are alike. */
export interface EngineGroup {
  /** All of them at full, N. */
  thrust_n: number;
  /** How fast the exhaust leaves, m/s (specific impulse times standard gravity). */
  exhaust_m_s: number;
  /** One mouth's width, m, and how many mouths. */
  mouth_m: number;
  mouths: number;
}
export interface CraftSound {
  key: string;
  mass_kg: number;
  across_m: number;
  long_m: number;
  engines: readonly EngineGroup[];
  hull: HullSpec;
  /** People live in it: its fans run. */
  cabin: boolean;
}

/** Loudness by pitch: Pa² a hertz at `f` hertz. */
export type Law = (f: number) => number;

/** Power of torn flow in 1 Hz, its whole = 1 (M: Robertson 1971, NASA CR-119947, eq. 10). */
export function tornShape(f: number, speed_m_s: number, depth_m: number): number {
  const f0 = (0.17 * speed_m_s) / depth_m;
  return 0.28 / f0 / Math.pow(1 + Math.pow(f / f0, 0.83), 2.15);
}
/** Shaking of the air on a hull as a share of the push of the air (M: the same): smooth flow, and torn flow behind. It
 * falls as the craft outruns sound, so an entry is quiet aboard while it is hottest. */
export const smoothShake = (mach: number): number => 0.006 / (1 + 0.14 * mach * mach);
export const tornShake = (mach: number): number => 0.045 / (1 + mach * mach);

/** Half a per cent of a jet's own power leaves it as sound (M: NASA SP-8072). */
export const jetPower_w = (thrust_n: number, exhaust_m_s: number): number => (0.005 * thrust_n * exhaust_m_s) / 2;
/** Its loudest pitches: Strouhal 0.02 (M: NASA SP-8072) over the width of all the mouths as one, and over one mouth. Close
 * in, a cluster roars as its separate jets; further down they are one, so it is half of each (E). */
export function jetPeaks_hz(e: EngineGroup): readonly [number, number] {
  const one = (0.02 * e.exhaust_m_s) / Math.max(0.01, e.mouth_m);
  return [one / Math.sqrt(Math.max(1, e.mouths)), one];
}
/** The hump about a pitch, its whole = 1: rises as f² (E) and falls as 1/f² (about what SP-8072's curves do). */
const hump = (f: number, peak_hz: number): number => {
  const x = f / peak_hz;
  return (((x * x) / (1 + x * x) ** 2) * (4 / Math.PI)) / peak_hz;
};
export function jetShape(e: EngineGroup): Law {
  const [all, one] = jetPeaks_hz(e);
  return (f) => 0.5 * (hump(f, all) + hump(f, one));
}
/** A mouth nobody drew, m: the width that carries this push out at 0.7 of an atmosphere's worth of flow (E). */
export const mouthFor_m = (thrust_n: number, mouths: number): number => Math.sqrt((4 * thrust_n) / (Math.max(1, mouths) * Math.PI * 1.05e6));

/** What a wall stops, dB (textbook mass law): 6 dB for each doubling of pitch or of weight. */
export const wallLoss_db = (f: number, kg_m2: number): number => Math.max(3, 20 * Math.log10(Math.max(1, f * kg_m2)) - 47);
/** A hull's wall and lining (E): plates, tiles and their glue; and the cabin's own lining. */
const WALL_KG_M2 = 40;
const LINING_DB = 8;
const throughWall: Law = (f) => 10 ** (-(wallLoss_db(f, WALL_KG_M2) + LINING_DB) / 10);

/** The ear's own weighting (A), as a power ratio. */
export function earWeight(f: number): number {
  const q = f * f;
  const r = (12194 ** 2 * q * q) / ((q + 20.6 ** 2) * Math.sqrt((q + 107.7 ** 2) * (q + 737.9 ** 2)) * (q + 12194 ** 2));
  return r * r * 1.585;
}


/** How loud a law's bands are to an ear, dB(A). */
export function level_dbA(bands: ArrayLike<number>): number {
  let s = 0;
  for (let i = 0; i < BANDS; i++) s += bands[i]! * earWeight(PITCHES[i]!) * WIDTHS[i]!;
  return 10 * Math.log10(Math.max(1e-30, s) / 4e-10);
}

/** What the air takes from a wave's power at this pitch over `d` metres, at `share` of the ground's density. */
export function airTakes(air: SoundAir, f: number, d: number): number {
  const b = air.bands;
  if (!b.length) return 0;
  const i = b.findIndex((x) => x.hz >= f);
  const last = b[b.length - 1]!;
  const loss = i < 0 ? last.loss_per_m * (f / last.hz) ** 2 : b[i]!.loss_per_m;
  return Math.exp(-2 * loss * d);
}

// ── outside ──
/** The roar `d` metres off: spread over a ball, less what the air takes. */
export function jetOutside(e: EngineGroup, burn: number, d: number, air: SoundAir, density_kg_m3: number): Law {
  const c = soundSpeed(air);
  // Thin air is stirred to less sound, carries it less high, and takes more of it on the way (its loss goes as one over
  // its density): so an engine a stage's parting up is not heard from outside.
  const thin = Math.min(1, density_kg_m3 / Math.max(1e-12, air.density_kg_m3));
  const p2 = (jetPower_w(e.thrust_n * burn, e.exhaust_m_s) * thin * density_kg_m3 * c) / (4 * Math.PI * d * d);
  const shape = jetShape(e);
  return (f) => p2 * shape(f) * airTakes(air, f, d / Math.max(1e-9, thin));
}
/** How far a wave of ordinary height has steepened on its way, seconds gained by one of height 1 (weak shock theory, for
 * the notes about 70 Hz that are heard; some is there from birth, and at most 3.2 of the distance its first shocks take:
 * E). This is what crackles. None where the exhaust does not outrun the air's own sound by half as much again. */
export function steepens_s(e: EngineGroup, burn: number, d: number, air: SoundAir, density_kg_m3: number): number {
  const c = soundSpeed(air);
  const fast = Math.min(1, Math.max(0, e.exhaust_m_s / Math.max(1, c) - 1.5));
  if (!(burn > 0.003) || !(density_kg_m3 > 0) || !(fast > 0)) return 0;
  const k = 2 * Math.PI * 70;
  const start = 8 * Math.max(0.1, e.mouth_m * Math.sqrt(e.mouths));
  const p = 0.35 * Math.sqrt((jetPower_w(e.thrust_n * burn, e.exhaust_m_s) * density_kg_m3 * c) / (4 * Math.PI * start * start));
  const shocks_m = (density_kg_m3 * c ** 3) / (1.2 * Math.max(1, p) * k);
  return (fast * Math.min(3.2, 0.8 * Math.min(1, 2 * burn) + (start / shocks_m) * Math.log(Math.max(1, d / start)))) / k;
}
/** Small speakers have little under 100 Hz, where most of a big engine lies: the notes above are lifted 2 dB an octave to 1.6 kHz (MIX). */
export const lifted = (law: Law): Law => (f) => law(f) * (Math.min(1600, Math.max(90, f)) / 90) ** (2 / 3.01);
/** The air a craft tears, heard outside it `d` metres off (E: a share of its drag's power that grows with the cube of its
 * speed; sized on a 20 t craft at 55 m/s giving about 73 dB at 120 m). */
export function rushOutside(c: CraftSound, speed_m_s: number, d: number, air: SoundAir, density_kg_m3: number): Law {
  const a = soundSpeed(air);
  const mach = speed_m_s / a;
  if (speed_m_s < 5) return () => 0;
  const w = 2.5e-3 * Math.min(0.02, mach ** 3 * 0.1) * 0.5 * density_kg_m3 * speed_m_s ** 3 * 1.27 * c.across_m * Math.min(c.long_m, 2 * c.across_m);
  const p2 = (w * density_kg_m3 * a) / (4 * Math.PI * d * d);
  const thin = Math.min(1, density_kg_m3 / Math.max(1e-12, air.density_kg_m3));
  return (f) => p2 * tornShape(f, speed_m_s, 0.25) * airTakes(air, f, d / Math.max(1e-9, thin));
}

// ── aboard ──
/** The cabin's fans: 64 dB(A), as measured on the Shuttle's flight deck (M). */
const fansRaw: Law = (f) =>
  ((1.6 / f) * (f / 40) ** -0.7) / (1 + (28 / f) ** 6) + Math.exp(-(Math.log(f / 260) ** 2) / 1.6) / f + 0.02 * Math.exp(-(((f - 393) / 14) ** 2)) + 0.012 * Math.exp(-(((f - 790) / 20) ** 2));
const fansAt = 10 ** ((64 - level_dbA(PITCHES.map(fansRaw))) / 10);
export const fans: Law = (f) => fansAt * fansRaw(f);

/** A frame's own low notes, Hz, for a craft 17 m long, and how strongly each answers (E): a longer craft's sit lower. */
const FRAME: readonly (readonly [number, number])[] = [[36, 1], [51, 0.9], [74, 0.7], [103, 0.45], [148, 0.25]];
/** The air on the hull, through its plates and its bending frame. `rough` is how torn it is just now, 1 as usual. */
export function airAboard(c: CraftSound, speed_m_s: number, air: SoundAir, density_kg_m3: number, rough: number): Law {
  const mach = speed_m_s / soundSpeed(air);
  if (!(speed_m_s > 1) || !(density_kg_m3 > 1e-9)) return () => 0;
  const q = 0.5 * density_kg_m3 * speed_m_s ** 2;
  // Slower behind the bow wave (E).
  const flow = speed_m_s / (1 + 0.35 * mach);
  const wide = Math.max(0.05, 0.105 * c.across_m);
  const low = Math.min(2, Math.max(0.5, Math.sqrt(17 / Math.max(1, c.long_m))));
  const [torn, smooth] = [(q * tornShake(mach)) ** 2, (2 * q * smoothShake(mach)) ** 2];
  return (f) => {
    let bend = 0;
    for (const [hz, g] of FRAME) {
      const m = hz * low;
      bend += g / (1 + ((f / m - m / f) * 5) ** 2);
    }
    return (torn * tornShape(f, flow, wide) + smooth * tornShape(f, flow, 0.04)) * (throughWall(f) * 4 + bend * 0.05) * rough;
  };
}
/** The engines aboard: through the frame they push on, in vacuum too (E: Pa for each m/s² they give her), and through
 * the plates where there is air to carry their roar round to them. */
export function jetAboard(c: CraftSound, e: EngineGroup, burn: number, mass_kg: number, air: SoundAir, density_kg_m3: number): Law {
  const push = (e.thrust_n * burn) / Math.max(1, mass_kg);
  const away = Math.max(2, 0.6 * c.long_m);
  const outside = (jetPower_w(e.thrust_n * burn, e.exhaust_m_s) * density_kg_m3 * soundSpeed(air)) / (4 * Math.PI * away * away);
  const [frame, shudder] = [(0.83 * push) ** 2 * 0.02, (1.04 * push) ** 2];
  const shape = jetShape(e);
  return (f) => (outside * throughWall(f) * 0.3 + frame) * shape(f) + shudder * tornShape(f, 60, 0.25) * (f < 220 ? 1 : (220 / f) ** 3);
}
/** A pump's turns a second at full push (E: through the F-1's 92 for 6.8 MN and about 560 for 82 kN; bigger pumps turn slower). */
export const pump_hz = (thrust_each_n: number): number => Math.min(900, Math.max(60, 92 * (6.77e6 / Math.max(1, thrust_each_n)) ** 0.41));

/** How lately burning metal ticks as it cools: three a second, slowing by the law the picture's glow fades by. */
export const ticksPer_s = (since_s: number): number => 3 * (1 + 0.078 * Math.max(0, since_s)) ** (-4 / 3);

// ── what grows ──
export interface Growing {
  /** Share of the sky its crowns close, and how high they stand, m. */
  closure: number;
  canopy_m: number;
  kinds: readonly PlantKind[];
}
/** Shape of Heutschi et al. 2014 (sound of vegetation in wind); its equation rebuilt from its named terms (E), its Table I
 * for the numbers. */
const LEAF = { c: 1.8e-6, s: 1.5, chi: 1.5, hz: 3000, leaf_m: 0.1 };
const TWIG = { c: 6e-5, s: 0.25, chi: 1.5 };
/** Leaves on leaves, and the air past twigs. `wind_m_s` is the open wind; `gust` how it blows just now; the listener stands `near_m` from the edge. */
export function leavesLaw(g: Growing, wind_m_s: number, gust: number, air: SoundAir, near_m = 45): Law {
  const kinds = g.kinds.filter((k) => k.part === "tall" || k.part === "bush");
  const all = kinds.reduce((a, k) => a + k.share * k.height_m, 0);
  const c = soundSpeed(air);
  if (!(all > 0) || !(g.closure > 0) || !(c > 0)) return () => 0;
  // Among the crowns the wind is about 0.42 of the open one (E).
  const u = 0.42 * wind_m_s * gust;
  const volume = 60 * g.canopy_m ** 2 * g.closure;
  let spread = 0;
  for (let i = 0; i < 8; i++) spread += 1 / (4 * Math.PI * (near_m ** 2 + (30 * (i - 3.5)) ** 2));
  const whole = volume * spread * air.density_kg_m3 ** 2 * u ** 3 * c;
  return (f) => {
    let s = 0;
    for (const k of kinds) {
      const part = (k.share * k.height_m) / all;
      const hz = LEAF.hz * (LEAF.leaf_m / Math.max(1e-3, k.leaf_m)) ** 0.5;
      const x = f / hz;
      s += (part * LEAF.c * LEAF.s * (u / c) ** LEAF.chi * (x ** 0.9 / (1 + x ** 2.6))) / hz / 1.05;
      const d = 0.005 + 0.02 * k.leaf_m;
      for (const e of [1, 2.2, 5]) {
        const n = (0.2 * u) / (d * e);
        const z = f / n;
        s += (part * TWIG.c * TWIG.s * (u / c) ** TWIG.chi * 0.04 * (z / (1 + z ** 3.2))) / n;
      }
    }
    return s * whole * 10 ** (-(0.012 * (f / 1000) ** 1.6 * near_m) / 10);
  };
}
