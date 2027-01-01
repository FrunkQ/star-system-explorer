// What a craft sounds like at a moment, from where the listener is (FS2): aboard her, flying alongside, or standing on
// the ground. It turns the figures a view already holds into how loud each pitch is (flight-laws.ts), late by the way
// the sound has to come, and into the knocks and creaks of her hull. No Web Audio, so films and tests run the same.
//
// The levels are the ones Alex approved by ear for the landing film (30 Dec 2026), kept in one place below: true
// loudness runs over 100 dB, a speaker plays about 30.
import { keyedStream, type SoundAir } from "../../ui-contract/src/index.ts";
import { airAboard, fans, jetAboard, jetOutside, leavesLaw, level_dbA, lifted, pump_hz, rushOutside, steepens_s, ticksPer_s, tornShake, tornShape, type CraftSound, type Growing, type Law } from "./flight-laws.ts";
import type { FlightScore } from "./flight-synth.ts";
import { hullSpeaks, newHull, type HullKind, type HullMemory } from "./hull.ts";
import { BANDS, PITCHES, WIDTHS } from "./pitches.ts";
import { soundSpeed } from "./thunder.ts";

type V3 = readonly [number, number, number];
/** The craft and the listener at a moment. Places are metres in one frame, whichever the view has, up last. */
export interface FlightNow {
  /** Which of a craft's parts that fly by themselves this is (a stage on its way home); missing: all of her. */
  who?: string;
  /** The flight's own clock, s: what left her earlier is looked up by it. */
  t_s: number;
  at: V3;
  ear: V3;
  /** Aboard: heard through her frame and walls. Alongside: outside, moving as she does. Ground: standing still. */
  heard: "aboard" | "alongside" | "ground";
  /** What each engine group gives, 0 to 1. */
  burn: readonly number[];
  mass_kg: number;
  speed_m_s: number;
  /** The air's density where she is, and where the listener is, over the ground's. */
  thinner: number;
  ear_thinner: number;
  /** Her push on what is aboard, g. */
  g: number;
  /** The hull's load, a share of what it is built to bear. */
  load: number;
  jolt_g?: number;
  rock_deg?: number;
  swing_s?: number;
  /** Counts up each time something lets go or lands: a stage parting, an engine out, feet on the ground. */
  knocks?: number;
}
export interface HullEvent {
  kind: HullKind;
  strength: number;
  after_s: number;
  gain: number;
  pan?: number;
}

/** The levels, dB under full scale. */
export const LEVELS = {
  /** Aboard: 104 dB(A) plays here, and every difference is halved, so fans and a roar both fit a speaker. */
  aboard: { true_db: 104, play_db: -23.5 },
  /** Engines from outside, as in the Saturn V's film (Alex, 31 Dec 2026: "the engines sound perfect"): half their range up
   * to here, and hardly more above. Opened past its rated push an engine stands out by `blast` dB for each tenfold: a last
   * hard blast is the loudest thing of a landing (Alex, 30 Dec 2026). */
  engines: { true_db: 143, play_db: -13.5, above: 0.12, blast: 16 },
  /** The air she tears, from alongside, and never over the last figure. */
  rush: { true_db: 100, play_db: -21, most_db: -26 },
  /** Leaves: a storm in a rain forest, and never so loud that they hide the engines. */
  leaves: { true_db: 66, play_db: -25, most_db: -22 },
  /** Alongside something faster than sound its noise is left behind: this much quieter by three times that speed. */
  outrun_db: 32,
  hull: 1.7,
  /** Hot bells ticking as they cool, heard from outside within 15 m: plain over rain and leaves (Alex, 30 Dec 2026: "cooling tink-tink"). */
  tink: 1.9,
  /** No layer's whole height passes these, however deep its notes: the full roar aboard, and the last hard blast outside. */
  most_db: { aboard: -13, outside: -8 },
} as const;

const EASES_DB = 6;
/** Under 32 Hz a speaker only rattles (Alex's mix): what is kept of each pitch's power. */
const FELT = PITCHES.map((f) => 1 / (1 + (32 / f) ** 8));
/** What is left of a table's power once its whole height is held under `most_db`. */
function eased(p: Float64Array, g: number, most_db: number): number {
  let whole = 1e-30;
  for (let i = 0; i < BANDS; i++) whole += p[i]! * FELT[i]! * g * WIDTHS[i]!;
  const over = 10 * Math.log10(whole) - (most_db - EASES_DB);
  return over <= 0 ? 1 : 10 ** ((EASES_DB * (1 - Math.exp(-over / EASES_DB)) - over) / 10);
}
const TABLE = (): Float64Array => new Float64Array(BANDS);
/** A law, played: `level` says how loud, dB under full scale, for how loud it truly is, dB(A). Added into `to` as power.
 * An ear makes little of the deepest notes, but a speaker still has to move for them: nearing `most_db` it eases off. */
function lay(to: Float64Array, law: Law, level: (true_db: number) => number, most_db: number): number {
  const p = TABLE();
  for (let i = 0; i < BANDS; i++) p[i] = law(PITCHES[i]!);
  const L = level_dbA(p);
  if (!(L > 5)) return L;
  const g = (10 ** ((level(L) - L) / 10) / 4e-10) * eased(p, 10 ** ((level(L) - L) / 10) / 4e-10, most_db);
  for (let i = 0; i < BANDS; i++) to[i]! += p[i]! * g;
  return L;
}
const heights = (p: Float64Array): Float32Array | null => {
  let any = false;
  const y = new Float32Array(BANDS);
  for (let i = 0; i < BANDS; i++) if (p[i]! > 1e-18) (y[i] = Math.sqrt(p[i]! * FELT[i]!)), (any = true);
  return any ? y : null;
};
const halved = (r: { true_db: number; play_db: number }) => (L: number): number => r.play_db + 0.5 * (L - r.true_db);
export function enginesPlay(L: number): number {
  const { true_db, play_db, above } = LEVELS.engines;
  return play_db + (L > true_db ? above : 0.5) * (L - true_db);
}

/** Three slow swings that never line up. */
const uneven = (x: number, ph: number): number => Math.sqrt(2 / 3) * (Math.sin(x + ph) + Math.sin(0.618 * x + 2.4 * ph) + Math.sin(1.414 * x + 4.1 * ph));
const distance = (a: V3, b: V3): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

interface Was {
  t: number;
  at: V3;
  burn: number[];
  speed: number;
  thinner: number;
}
/** The way is remembered this long: thirty kilometres in Earth's air. */
const REMEMBERS_S = 90;

export class FlightMix {
  private craft: CraftSound | null;
  private air: SoundAir;
  private t = 0;
  private readonly past: Was[] = [];
  private readonly r: () => number;
  private readonly lag: number[] = [];
  private memory: HullMemory | null = null;
  private rough = 0;
  private shove = 0;
  private burned = -1;
  private leaned = 0;
  private gWas: number | null = null;
  private knocks: number | null = null;
  private who: string | undefined;
  private tickIn = 0;
  private readonly blow = { all: 0, own: [0, 0], quick: [0, 0], gust: [1, 1] as [number, number] };
  /** What an ear at the listener would measure of her now, dB(A). */
  loud_db = 0;

  constructor(craft: CraftSound | null, air: SoundAir, key = craft?.key ?? "") {
    this.craft = craft;
    this.air = air;
    this.r = keyedStream(`flight/${key}`);
  }

  /** The same craft, better known. */
  become(craft: CraftSound | null, air: SoundAir): void {
    this.craft = craft;
    this.air = air;
  }

  /** Go on by `dt` seconds. `f` null: no craft just now. `grows` and the open wind: what rustles where the listener stands. */
  step(dt: number, f: FlightNow | null, grows: { what: Growing; wind_m_s: number } | null = null): { score: FlightScore; events: HullEvent[] } {
    this.t += dt;
    const events: HullEvent[] = [];
    const [jet, body] = [TABLE(), TABLE()];
    const score: FlightScore = { jet: null, steep_s: 0, echo_s: 0, echo: 0, body: null, leaves: grows ? this.rustles(dt, grows.what, grows.wind_m_s) : null, pumps: [] };
    this.loud_db = 0;
    const c = this.craft;
    if (!f || !c) return { score, events };
    const c0 = soundSpeed(this.air);
    const burn = this.corrected(dt, f, c);
    // Put back, or on by a leap: what she did before is no longer behind her.
    const last = this.past[this.past.length - 1];
    if (f.who !== this.who) {
      // Another is watched: nothing that one did is on its way from this one, and its engines did not just open.
      this.who = f.who;
      this.past.length = 0;
      this.shoveFrom = 1;
    } else if (last && (f.t_s < last.t || f.t_s > last.t + REMEMBERS_S)) this.past.length = 0;
    this.past.push({ t: f.t_s, at: [...f.at], burn, speed: f.speed_m_s, thinner: f.thinner });
    while (this.past[0]!.t < f.t_s - REMEMBERS_S) this.past.shift();
    const pumps: { hz: number; level: number; pan: number }[] = [];
    if (f.heard === "aboard") this.aboard(dt, f, c, burn, body, pumps);
    else if (c0 > 0) this.outside(dt, f, c, burn, jet, body, score);
    this.speaks(dt, f, c, burn, c0, events);
    score.jet = heights(jet);
    score.body = heights(body);
    return { score: { ...score, pumps }, events };
  }

  /** What each group really gives as it fights the air: a swing is turned back and a jolt met by a push more or less, a little late. */
  private corrected(dt: number, f: FlightNow, c: CraftSound): number[] {
    const push = c.engines.reduce((a, e, i) => a + e.thrust_n * (f.burn[i] ?? 0), 0);
    const swing = f.swing_s && f.swing_s > 0.2 ? (2 * Math.PI) / f.swing_s : 0;
    const turn = (f.mass_kg * c.long_m ** 2 * swing ** 2 * ((f.rock_deg ?? 0) * Math.PI)) / 180 / 12 / Math.max(1, 0.6 * c.across_m);
    const jolt = (f.jolt_g ?? 0) * 9.8 * f.mass_kg;
    const most = push > 0 ? Math.min(0.35, (Math.abs(turn) + jolt) / push) : 0;
    return c.engines.map((_, i) => {
      const b = f.burn[i] ?? 0;
      const want = b > 0.003 ? Math.max(0, b * (1 - most * 0.6 * uneven(2 * Math.PI * 1.3 * this.t, 1.9 + i))) : 0;
      const had = this.lag[i] ?? 0;
      return (this.lag[i] = had + (want - had) * (1 - Math.exp(-dt / 0.12)));
    });
  }

  private aboard(dt: number, f: FlightNow, c: CraftSound, burn: readonly number[], body: Float64Array, pumps: { hz: number; level: number; pan: number }[]): void {
    const play = halved(LEVELS.aboard);
    if (c.cabin) lay(body, fans, play, LEVELS.most_db.aboard);
    const rho = this.air.density_kg_m3 * f.thinner;
    const k = dt / 0.05;
    this.rough += ((this.r() * 2 - 1) * 0.55 * Math.sqrt(k)) - this.rough * Math.min(1, 0.12 * k);
    this.loud_db = lay(body, airAboard(c, f.speed_m_s, this.air, rho, Math.exp(this.rough * Math.min(0.5, 6 * (f.jolt_g ?? 0)))), play, LEVELS.most_db.aboard);
    c.engines.forEach((e, i) => {
      if (!(burn[i]! > 0.003)) return;
      this.loud_db = Math.max(this.loud_db, lay(body, jetAboard(c, e, burn[i]!, f.mass_kg, this.air, rho), play, LEVELS.most_db.aboard));
      // Each pump follows its own engine, so they drift against one another. Four are enough to hear that.
      const n = Math.min(4, Math.max(1, e.mouths));
      for (let j = 0; j < n && pumps.length < 8; j++) {
        const own = burn[i]! * (1 + 0.03 * uneven(2 * Math.PI * 0.4 * this.t, 1.1 * j));
        pumps.push({ hz: pump_hz(e.thrust_n / e.mouths) * (0.97 + 0.02 * j) * Math.max(0.01, own) ** 0.55, level: (0.04 / n) * own ** 0.8, pan: n === 1 ? 0 : j % 2 ? 0.6 : -0.6 });
      }
    });
  }

  private outside(dt: number, f: FlightNow, c: CraftSound, burn: readonly number[], jet: Float64Array, body: Float64Array, score: FlightScore): void {
    const c0 = soundSpeed(this.air);
    const along = f.heard === "alongside";
    const was = along ? this.past[this.past.length - 1]! : this.heardFrom(f.ear, c0);
    const d = Math.max(2, distance(was.at, f.ear));
    // The way between them is through air of a density between the two.
    const rho = this.air.density_kg_m3 * Math.sqrt(Math.max(0, was.thinner) * Math.max(0, f.ear_thinner));
    if (!(rho > 1e-9)) return;
    const mach = was.speed / c0;
    const left = along ? LEVELS.outrun_db * Math.min(1, Math.max(0, (mach - 1) / 2)) : 0;
    let all = 0;
    let loudest = -1;
    c.engines.forEach((e, i) => {
      const b = was.burn[i] ?? 0;
      if (!(b > 0.003)) return;
      all += b / c.engines.length;
      // Never nearer than the flame's own width: it is as long as it is loud.
      const away = Math.max(d, 4 * e.mouth_m * Math.sqrt(e.mouths), 14);
      const blast = LEVELS.engines.blast * Math.log10(Math.max(1, b));
      const L = lay(jet, lifted(jetOutside(e, b, away, this.air, rho)), (x) => enginesPlay(x) + blast - left + this.wavers(dt, away), LEVELS.most_db.outside + blast);
      if (L > loudest) (loudest = L), (score.steep_s = steepens_s(e, b, away, this.air, rho));
    });
    this.loud_db = Math.max(0, loudest);
    // Engines opened hard push a gulp of air at the listener: a short low shove, as strong as the burn's rise (E).
    const before = this.shoveFrom;
    this.shoveFrom = all;
    this.shove += Math.max(0, (all - before) / dt - 1) * dt * 6 - (this.shove * dt) / 0.3;
    this.shove = Math.min(2, Math.max(0, this.shove));
    if (this.shove > 0.05 && loudest > 60) {
      const top = 0.3 * Math.min(1, this.shove / 2) * 10 ** ((enginesPlay(loudest) - left + 17) / 20);
      for (let i = 0; i < BANDS; i++) body[i]! += (Math.min(0.5, top) ** 2 * Math.exp(-((Math.log(PITCHES[i]! / 48) / 0.45) ** 2))) / 45;
    }
    if (along) {
      const flow = was.speed / (1 + 0.35 * mach);
      const near = (c.across_m / Math.max(c.across_m, d)) * 0.5 * Math.min(1, mach);
      const p2 = (0.5 * rho * was.speed ** 2 * tornShake(mach) * near) ** 2;
      if (was.speed > 1) lay(body, (x) => p2 * (0.7 * tornShape(x, flow, 0.21 * c.across_m) + 0.3 * tornShape(x, flow, 0.021 * c.across_m)), (L) => Math.min(LEVELS.rush.most_db, halved(LEVELS.rush)(L)) - left, LEVELS.most_db.outside);
    } else {
      lay(body, rushOutside(c, was.speed, d, this.air, rho), (L) => Math.min(LEVELS.rush.most_db, halved(LEVELS.rush)(L)), LEVELS.most_db.outside);
      // The ground under the listener sends it on once more, later by twice the ear's height on a steep way in.
      const up = Math.max(0, was.at[2] - f.ear[2]) + 1.7;
      score.echo = 0.6;
      score.echo_s = (2 * 1.7 * Math.min(1, up / d)) / c0;
    }
  }
  private shoveFrom = 0;
  /** Far off, the air between bends the sound about, and the roar comes and goes (E: up to about 7 dB from 3 km). */
  private wavers(dt: number, d: number): number {
    const far = Math.min(1, Math.max(0, (d - 200) / 3800));
    const share = far * far * (3 - 2 * far);
    if (this.t !== this.wave.t)
      for (const [i, hz] of [2.2, 7].entries()) {
        if (this.r() < hz * dt) this.wave.to[i] = this.r() + this.r() + this.r() - 1.5;
        this.wave.at[i]! += (this.wave.to[i]! - this.wave.at[i]!) * Math.min(1, 2 * hz * dt);
      }
    this.wave.t = this.t;
    return share * (6 * this.wave.at[0]! + 3.5 * this.wave.at[1]!);
  }
  private readonly wave = { t: -1, at: [0, 0], to: [0, 0] };

  /** She as she was when what arrives now left her; as she first was, for what came before anyone watched. */
  private heardFrom(ear: V3, c0: number): Was {
    const p = this.past;
    let w = p[p.length - 1]!;
    const now = w.t;
    let e = now;
    for (let k = 0; k < 10; k++) {
      e = now - distance(w.at, ear) / c0;
      let [lo, hi] = [0, p.length - 1];
      while (hi - lo > 1) {
        const m = (lo + hi) >> 1;
        if (p[m]!.t <= e) lo = m;
        else hi = m;
      }
      w = p[hi]!.t <= e ? p[hi]! : p[lo]!;
    }
    return w;
  }

  /** Her hull: its load, the push on it changing, what lets go, and hot metal as it cools. */
  private speaks(dt: number, f: FlightNow, c: CraftSound, burn: readonly number[], c0: number, out: HullEvent[]): void {
    const { r } = this;
    const aboard = f.heard === "aboard";
    const d = Math.max(1, distance(f.at, f.ear));
    // Outside, only what the air can carry, from close by.
    const share = aboard ? LEVELS.hull : c0 > 0 ? Math.min(1, 15 / d) * Math.sqrt(Math.min(1, Math.max(0, f.ear_thinner))) : 0;
    const late = aboard ? 0 : d / Math.max(1, c0);
    this.memory ??= newHull(f.load);
    for (const e of hullSpeaks(this.memory, f.load, dt, r)) if (aboard) out.push({ ...e, gain: share });
    // The frame leans as the push on it changes: a joint creaks for each third of a g (E).
    this.leaned += Math.abs(f.g - (this.gWas ?? f.g)) * 3;
    this.gWas = f.g;
    if (this.leaned > 0.5 + r()) {
      this.leaned = 0;
      if (aboard) out.push({ kind: r() < 0.78 ? "creak" : "groan", strength: Math.min(0.32, 0.1 + 0.1 * Math.abs(f.g)) * (0.6 + 0.8 * r()), after_s: 0.1 * r(), gain: share });
    }
    const n = f.knocks ?? 0;
    if (this.knocks !== null && n > this.knocks && share > 0.01) {
      out.push({ kind: "bang", strength: aboard ? 0.55 : 0.8, after_s: late, gain: aboard ? share : 0.45 * share, pan: 0 });
      out.push({ kind: "groan", strength: aboard ? 0.3 : 0.6, after_s: late + 0.1, gain: aboard ? share : 0.4 * share, pan: 0 });
      if (aboard) out.push({ kind: "creak", strength: 0.25, after_s: 0.7, gain: share });
    }
    this.knocks = n;
    // Tink-tink: her bells shed their heat once the engines are out.
    if (burn.some((b) => b > 0.02)) return void (this.burned = this.t);
    if (this.burned < 0 || this.t - this.burned < 0.7 || share < 0.05) return;
    this.tickIn -= dt;
    if (this.tickIn > 0) return;
    this.tickIn = (0.5 + r()) * (1.5 / ticksPer_s(this.t - this.burned));
    const g = 0.45 + 0.55 * r();
    const loud = aboard ? 0.25 : LEVELS.tink * g * share;
    const kind = r() < 0.8 ? "tick" : "ping";
    const pan = r() * 0.8 - 0.4;
    out.push({ kind, strength: 0.5, after_s: late, gain: loud, pan });
    if (r() < 0.5) out.push({ kind, strength: 0.35, after_s: late + 0.09 + 0.09 * r(), gain: loud, pan });
  }

  /** Wind among the crowns: gusts over seconds with quicker eddies on top; leaves are quick to stir and slow to settle. */
  private rustles(dt: number, what: Growing, wind_m_s: number): readonly [Float32Array, Float32Array] | null {
    const { r, blow } = this;
    const walk = (v: number, s: number, tau: number): number => v - v * (dt / tau) + Math.sqrt((2 * dt) / tau) * s * (r() + r() + r() - 1.5) * 2;
    blow.all = walk(blow.all, 0.2, 5);
    const ear = (e: 0 | 1): Float32Array | null => {
      blow.own[e] = walk(blow.own[e]!, 0.13, 1.6);
      blow.quick[e] = walk(blow.quick[e]!, 0.08, 0.35);
      const to = Math.max(0.25, 1 + blow.all + blow.own[e]! + blow.quick[e]!);
      blow.gust[e] += ((to - blow.gust[e]) * dt) / (to > blow.gust[e] ? 0.2 : 1);
      const p = TABLE();
      lay(p, leavesLaw(what, wind_m_s, blow.gust[e], this.air), halved(LEVELS.leaves), LEVELS.leaves.most_db);
      return heights(p);
    };
    const [a, b] = [ear(0), ear(1)];
    return a && b ? [a, b] : null;
  }
}
