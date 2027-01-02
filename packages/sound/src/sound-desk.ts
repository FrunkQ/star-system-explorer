// The desk (FS2): everything that sounds goes through it, sample by sample. It fills noise to the score it is given
// (flight-synth.ts), plays the made sounds (thunder, rain, the hull) at their moments, puts a wall between them and a
// listener indoors, and keeps the whole within what a speaker can do. It runs in the browser's sound thread
// (sound-worklet.ts) and in Node for films, so the two cannot differ.
import { FlightSynth, HOP, SILENCE, type FlightScore } from "./flight-synth.ts";
import { PITCHES } from "./pitches.ts";

/** One made sound: when it starts on the desk's own clock, how loud, and from which side (-1 left to 1 right). */
export interface Cue {
  id: number;
  samples: Float32Array;
  at_s: number;
  gain: number;
  pan: number;
  /** Outside the listener's walls, when there are any. */
  outside: boolean;
  /** Heard only aboard, or only from outside: it stops with the cut to the other (Alex, 30 Dec 2026). */
  only?: "aboard" | "outside";
  loop?: boolean;
}
export interface Wall {
  share: number;
  hz: number;
}
export type DeskWord =
  | { op: "score"; score: FlightScore; /** The walls round the listener: the share of a sound they let by, and the pitch over which they take more, Hz. */ wall: Wall | null; open: boolean }
  | { op: "cue"; cue: Cue }
  /** A loop's loudness from here on. */
  | { op: "level"; id: number; gain: number }
  /** Everything made stops; the noise follows its score. */
  | { op: "hush" };

/** The lowest note a phone's speaker gives, and the lowest any speaker does. */
const [SMALL_HZ, LOW_HZ] = [180, 32];
/** Everything is played this much lower than its level says, so a crack stands clear over the roar instead of being pressed
 * into it (MIX: Alex, 31 Dec 2026). */
export const ROOM = 0.6;
/** Over this a peak is rounded off, not clipped. */
const KNEE = 0.8;
/** Going quiet as time speeds up takes this long; coming back is quick, s. */
const [CLOSES_S, OPENS_S] = [0.7, 0.12];

interface Playing {
  cue: Cue;
  /** Its next sample; under zero, how many until it starts. */
  at: number;
  gain: number;
}

/** A second-order low or high pass, for two ears. */
class Pass {
  private readonly s = new Float64Array(4);
  private readonly b0: number;
  private readonly b1: number;
  private readonly a1: number;
  private readonly a2: number;
  constructor(high: boolean, hz: number, q: number, rate: number) {
    const w = (2 * Math.PI * Math.min(hz, rate * 0.45)) / rate;
    const [c, al] = [Math.cos(w), Math.sin(w) / (2 * q)];
    const b = high ? (1 + c) / 2 : (1 - c) / 2;
    this.b0 = b / (1 + al);
    this.b1 = (high ? -2 * b : 2 * b) / (1 + al);
    this.a1 = (-2 * c) / (1 + al);
    this.a2 = (1 - al) / (1 + al);
  }
  run(ear: 0 | 1, y: Float32Array): void {
    const { s, b0, b1, a1, a2 } = this;
    let [p, q] = [s[ear * 2]!, s[ear * 2 + 1]!];
    for (let i = 0; i < y.length; i++) {
      const x = y[i]!;
      const v = b0 * x + p;
      p = b1 * x - a1 * v + q;
      q = b0 * x - a2 * v;
      y[i] = v;
    }
    // Numbers too small to hear slow the sums down.
    s[ear * 2] = Math.abs(p) < 1e-20 ? 0 : p;
    s[ear * 2 + 1] = Math.abs(q) < 1e-20 ? 0 : q;
  }
}
type Pair = [Float32Array, Float32Array];
const pair = (): Pair => [new Float32Array(HOP), new Float32Array(HOP)];

export class SoundDesk {
  private readonly synth: FlightSynth;
  private readonly rate: number;
  private readonly floor: Pass[];
  private wall: Pass | null = null;
  private walls: Wall = { share: 1, hz: 0 };
  private readonly playing: Playing[] = [];
  private readonly mix = pair();
  private readonly out = pair();
  private readonly far = pair();
  private readonly held = pair();
  private used = HOP;
  private done = 0;
  private indoors = 0;
  private inside = false;
  private open = false;
  private gate = 0;

  constructor(rate: number, small = false, seed = 1) {
    this.rate = rate;
    this.synth = new FlightSynth(rate, PITCHES, seed);
    const hz = small ? SMALL_HZ : LOW_HZ;
    this.floor = [new Pass(true, hz, 0.541, rate), new Pass(true, hz, 1.307, rate)];
  }
  /** Seconds played so far. */
  get time_s(): number {
    return this.done / this.rate;
  }
  tell(w: DeskWord): void {
    if (w.op === "score") (this.synth.set(w.score), (this.inside = !!w.wall), w.wall && w.wall.hz !== this.walls.hz && (this.wall = new Pass(false, w.wall.hz, 0.707, this.rate)), (this.walls = w.wall ?? this.walls), (this.open = w.open));
    else if (w.op === "cue") this.playing.push({ cue: w.cue, at: Math.min(0, this.done - Math.round(w.cue.at_s * this.rate)), gain: w.cue.loop ? 0 : w.cue.gain });
    else if (w.op === "level") for (const p of this.playing) void (p.cue.id === w.id && (p.cue.gain = w.gain));
    else (this.playing.length = 0), this.synth.set(SILENCE);
  }
  /** The next samples of each ear, written over what the arrays hold. */
  fill(left: Float32Array, right: Float32Array): void {
    for (let i = 0; i < left.length; ) {
      if (this.used >= HOP) this.hop();
      const n = Math.min(left.length - i, HOP - this.used);
      left.set(this.mix[0].subarray(this.used, this.used + n), i);
      right.set(this.mix[1].subarray(this.used, this.used + n), i);
      this.used += n;
      i += n;
    }
  }

  private hop(): void {
    const { mix, out, far, rate } = this;
    this.used = 0;
    this.synth.fill(mix[0], mix[1]);
    let loud = false;
    for (const b of [out, far]) for (const e of [0, 1] as const) b[e].fill(0);
    const from = this.indoors;
    this.indoors += Math.max(-0.4, Math.min(0.4, (this.inside ? 1 : 0) - from));
    for (let k = this.playing.length - 1; k >= 0; k--) {
      const p = this.playing[k]!;
      loud = true;
      const { only, outside } = p.cue;
      const to = outside ? out : mix;
      if (!only) {
        if (!this.lay(p, to)) this.playing.splice(k, 1);
        continue;
      }
      for (const e of [0, 1] as const) this.held[e].fill(0);
      if (!this.lay(p, this.held)) this.playing.splice(k, 1);
      for (const e of [0, 1] as const)
        for (let i = 0; i < HOP; i++) {
          const u = from + ((this.indoors - from) * i) / HOP;
          to[e][i]! += this.held[e][i]! * (only === "aboard" ? u : 1 - u);
        }
    }
    // The walls: what is outside loses its height, and its high notes most.
    if (loud || this.indoors > 0)
      for (const e of [0, 1] as const) {
        far[e].set(out[e]);
        this.wall?.run(e, far[e]);
        for (let i = 0; i < HOP; i++) {
          const u = from + ((this.indoors - from) * i) / HOP;
          mix[e][i]! += out[e][i]! * (1 - u) + far[e][i]! * u * this.walls.share;
        }
      }
    const [g0, step] = [this.gate, HOP / rate];
    this.gate = this.open ? Math.min(1, g0 + step / OPENS_S) : Math.max(0, g0 - step / CLOSES_S);
    for (const e of [0, 1] as const) {
      for (const f of this.floor) f.run(e, mix[e]);
      for (let i = 0; i < HOP; i++) {
        const v = ROOM * mix[e][i]! * (g0 + ((this.gate - g0) * i) / HOP) ** 1.6;
        const a = Math.abs(v);
        mix[e][i] = a > KNEE ? Math.sign(v) * (KNEE + (1 - KNEE) * Math.tanh((a - KNEE) / (1 - KNEE))) : v;
      }
    }
    this.done += HOP;
  }
  /** Lay the next of one made sound; false once it is over. */
  private lay(p: Playing, to: Pair): boolean {
    const { samples, pan, loop } = p.cue;
    const n = samples.length;
    const x = Math.max(-1, Math.min(1, pan * 0.8));
    // The same power whichever side it is on.
    const [l, r] = [Math.cos(((x + 1) * Math.PI) / 4) * Math.SQRT2, Math.sin(((x + 1) * Math.PI) / 4) * Math.SQRT2];
    for (let i = 0; i < HOP; i++, p.at++) {
      if (p.at < 0) continue;
      if (p.at >= n) {
        if (!loop) return false;
        p.at = 0;
      }
      if (loop) p.gain += (p.cue.gain - p.gain) * (1.7 / this.rate);
      const v = samples[p.at]! * p.gain;
      to[0][i]! += v * l;
      to[1][i]! += v * r;
    }
    return true;
  }
}
