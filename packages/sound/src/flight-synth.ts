// A craft's sound made sample by sample (FS2). It knows no physics: `flight-mix.ts` says how loud each pitch is this
// moment (flight-laws.ts), and this fills it with noise, piles the roar's waves into the shocks that crackle, and turns
// the pumps. The same code runs in the browser's sound thread (flight-worklet.ts) and in Node, so a film and the app
// cannot differ. Keyed noise: the same start and the same figures make the same samples.
import { fft } from "./fft.ts";

/** What sounds this moment. A table is the height (not the power) of each pitch of flight-laws.ts `PITCHES`, a root hertz. */
export interface FlightScore {
  /** The roar outside, and how far its waves have steepened, seconds for a wave of height 1. */
  jet: Float32Array | null;
  steep_s: number;
  /** The same again off the ground, this much later and this strong. */
  echo_s: number;
  echo: number;
  /** All that is plain noise: air, walls, frame, fans. */
  body: Float32Array | null;
  /** Leaves, for each ear. */
  leaves: readonly [Float32Array, Float32Array] | null;
  pumps: readonly { hz: number; level: number; pan: number }[];
}
export const SILENCE: FlightScore = { jet: null, steep_s: 0, echo_s: 0, echo: 0, body: null, leaves: null, pumps: [] };

const N = 2048;
export const HOP = 512;
const WINDOW = Float64Array.from({ length: N }, (_, i) => Math.sin((Math.PI * (i + 0.5)) / N));
/** Four windows lie over each sample. */
const OVER = 2 / (N / HOP);
/** Below this a table is silence. */
const NOTHING = 1e-9;

function draws(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Noise for two ears whose loudness by pitch follows a table. */
class Shaped {
  private readonly past: [Float32Array, Float32Array] = [new Float32Array(N), new Float32Array(N)];
  private readonly tail: [Float64Array, Float64Array] = [new Float64Array(N), new Float64Array(N)];
  private readonly now: [Float64Array, Float64Array];
  private readonly re = new Float64Array(N);
  private readonly im = new Float64Array(N);
  private readonly at: Uint8Array;
  private readonly part: Float64Array;
  private readonly unit: number;
  private readonly own: number;
  private readonly alike: number;
  private left = 0;
  private readonly r: () => number;
  readonly out: [Float32Array, Float32Array] = [new Float32Array(HOP), new Float32Array(HOP)];

  constructor(rate: number, r: () => number, pitches: readonly number[], stereo: number) {
    this.r = r;
    const n = pitches.length;
    this.now = [new Float64Array(n), new Float64Array(n)];
    this.at = new Uint8Array(N / 2 + 1);
    this.part = new Float64Array(N / 2 + 1);
    const [lo, hi] = [pitches[0]!, pitches[n - 1]!];
    const step = Math.log(hi / lo) / (n - 1);
    for (let k = 1; k <= N / 2; k++) {
      const x = Math.min(n - 1.001, Math.max(0, Math.log((k * rate) / N / lo) / step));
      this.at[k] = Math.floor(x);
      this.part[k] = x - Math.floor(x);
    }
    this.unit = Math.sqrt(rate / 2) * Math.sqrt(6);
    this.own = Math.sqrt(stereo);
    this.alike = Math.sqrt(1 - stereo);
  }
  /** The next HOP samples into `out`; false when there is nothing to hear. */
  next(to: readonly [Float32Array | null, Float32Array | null]): boolean {
    let most = 0;
    for (const e of [0, 1] as const) {
      const g = this.now[e];
      const t = to[e];
      for (let b = 0; b < g.length; b++) {
        g[b]! += ((t ? t[b]! : 0) - g[b]!) * 0.5;
        if (g[b]! < NOTHING) g[b] = 0;
        most = Math.max(most, g[b]!);
      }
    }
    if (most > 0) this.left = N / HOP;
    if (this.left <= 0) return false;
    this.left--;
    const { r, re, im } = this;
    const [a, b] = this.past;
    a.copyWithin(0, HOP);
    b.copyWithin(0, HOP);
    for (let i = N - HOP; i < N; i++) {
      const both = (r() + r() - 1) * this.alike;
      a[i] = both + (r() + r() - 1) * this.own;
      b[i] = both + (r() + r() - 1) * this.own;
    }
    // Both ears in one transform: one is its real part, the other its imaginary part.
    for (let i = 0; i < N; i++) {
      re[i] = a[i]! * WINDOW[i]!;
      im[i] = b[i]! * WINDOW[i]!;
    }
    fft(re, im);
    const [ga, gb] = this.now;
    re[0] = im[0] = 0;
    for (let k = 1; k <= N / 2; k++) {
      const q = N - k;
      const i = this.at[k]!;
      const f = this.part[k]!;
      const u = (ga[i]! + f * (ga[i + 1]! - ga[i]!)) * this.unit * 0.5;
      const v = (gb[i]! + f * (gb[i + 1]! - gb[i]!)) * this.unit * 0.5;
      const [r1, i1, r2, i2] = [re[k]!, im[k]!, re[q]!, im[q]!];
      const [lr, li, rr, ri] = [(r1 + r2) * u, (i1 - i2) * u, (i1 + i2) * v, (r2 - r1) * v];
      re[k] = lr - ri;
      im[k] = li + rr;
      re[q] = lr + ri;
      im[q] = rr - li;
    }
    fft(re, im, true);
    const [ta, tb] = this.tail;
    for (let i = 0; i < N; i++) {
      ta[i]! += re[i]! * WINDOW[i]! * OVER;
      tb[i]! += im[i]! * WINDOW[i]! * OVER;
    }
    for (let i = 0; i < HOP; i++) {
      this.out[0][i] = ta[i]!;
      this.out[1][i] = tb[i]!;
    }
    ta.copyWithin(0, HOP);
    tb.copyWithin(0, HOP);
    ta.fill(0, N - HOP);
    tb.fill(0, N - HOP);
    return true;
  }
}

/** How far either way a wave may have moved, samples: also how late the roar comes out. */
export const REACH = 1024;
const SPAN = HOP + 2 * REACH;
/**
 * Loud parts of a wave outrun quiet ones and pile up into shocks (inviscid Burgers, the greatest-potential solution).
 * `x` holds SPAN samples; HOP of them come out, from the middle. `a`: samples a wave of height 1 has gained.
 */
class Steepen {
  private readonly phi = new Float64Array(SPAN + 1);
  private readonly who = new Int32Array(SPAN + 1);
  private readonly from = new Float64Array(SPAN + 2);
  run(x: Float32Array, a: number, y: Float32Array): void {
    if (!(a > 0.01)) return void y.set(x.subarray(REACH, REACH + HOP));
    const { phi, who, from } = this;
    for (let i = 0; i < SPAN; i++) phi[i + 1] = phi[i]! + x[i]!;
    // Of all that could have arrived now, the greatest potential did: an upper envelope of equal parabolas, swept once.
    const k = 1 / (2 * a);
    let top = 0;
    who[0] = 0;
    from[0] = -Infinity;
    from[1] = Infinity;
    for (let j = 1; j <= SPAN; j++) {
      let s = 0;
      for (;;) {
        const w = who[top]!;
        s = (phi[w]! - phi[j]! + k * (j * j - w * w)) / (2 * k * (j - w));
        if (s > from[top]!) break;
        top--;
      }
      who[++top] = j;
      from[top] = s;
      from[top + 1] = Infinity;
    }
    let at = 0;
    for (let n = 0; n < HOP; n++) {
      const i = n + REACH;
      while (from[at + 1]! < i) at++;
      const j = who[at]!;
      let f = 0;
      if (j > 0 && j < SPAN) {
        const q = (m: number): number => phi[m]! - (m - i) ** 2 * k;
        const [l, c, h] = [q(j - 1), q(j), q(j + 1)];
        const d = l - 2 * c + h;
        if (d < 0) f = Math.max(-0.5, Math.min(0.5, (0.5 * (l - h)) / d));
      }
      y[n] = (j + f - i) / a;
    }
  }
}

/** How much sharper a roar's pushes are than its pulls as it leaves the engine (E; a wave skewness over 0.4 is heard as
 * crackle, Ffowcs Williams 1975), and that curve's own middle and spread for noise of height 1. */
const LOPSIDED = { k: 0.36 };
const MEAN = Math.exp(LOPSIDED.k ** 2 / 2);
const DEV = MEAN * Math.sqrt(Math.exp(LOPSIDED.k ** 2) - 1);
/** Which shocks are cracks: over `from` times the usual sharpness, whole at `full`; how long each opens the gate, how far
 * it is lifted, how much of the roar steps back, and the most it stands over the roar's own height (MIX). */
const CRACK = { hz: 900, from: 10, full: 15, lasts_s: 0.012, lift: 3, under: 0.4, most: 4 };
interface Crack {
  a: number;
  b: number;
  usual: number;
  now: number;
  heard: number;
  readonly k: number;
  readonly fades: number;
}

/** One craft's sound, from start to end. */
export class FlightSynth {
  private readonly jet: Shaped;
  private readonly body: Shaped;
  private readonly leaves: Shaped;
  private readonly r: () => number;
  private readonly pace: number;
  private readonly rate: number;
  private score: FlightScore = SILENCE;
  private readonly mix: [Float32Array, Float32Array] = [new Float32Array(HOP), new Float32Array(HOP)];
  private used = HOP;
  // The roar: its own loudness followed, its waves' groups, and what waits to be steepened.
  private readonly wave: [Float32Array, Float32Array] = [new Float32Array(SPAN), new Float32Array(SPAN)];
  private readonly loud: [Float32Array, Float32Array] = [new Float32Array(SPAN), new Float32Array(SPAN)];
  private readonly follow = [0, 0];
  private group = 1;
  private groupTo = 1;
  private groupIn = 0;
  private ring = 0;
  private steep = 0;
  private echo = 0;
  private late = 0;
  private readonly said: [Float32Array, Float32Array] = [new Float32Array(8192), new Float32Array(8192)];
  private saidAt = 0;
  private readonly steepen = new Steepen();
  private readonly crack: readonly [Crack, Crack];
  private readonly y = new Float32Array(HOP);
  private readonly grain = [1, 1];
  private readonly grainTo = [1, 1];
  private readonly turning: { hz: number; level: number; pan: number; ph: number; wob: number; a: number; b: number }[] = [];

  constructor(rate: number, pitches: readonly number[], seed = 1) {
    this.rate = rate;
    const s = (k: number) => draws(Math.imul(seed + k, 0x9e3779b1));
    this.jet = new Shaped(rate, s(1), pitches, 0.3);
    this.body = new Shaped(rate, s(2), pitches, 0.6);
    this.leaves = new Shaped(rate, s(3), pitches, 0.8);
    this.r = s(4);
    // The smoothing below was set at 44,100 samples a second.
    this.pace = 44100 / rate;
    const crack = (): Crack => ({ a: 0, b: 0, usual: 0, now: 0, heard: 0, k: 1 - Math.exp((-2 * Math.PI * CRACK.hz) / rate), fades: Math.exp(-1 / (CRACK.lasts_s * rate)) });
    this.crack = [crack(), crack()];
  }
  /** What sounds from here on; it glides there in about a fiftieth of a second. */
  set(s: FlightScore): void {
    this.score = s;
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
    this.used = 0;
    const s = this.score;
    const mix = this.mix;
    mix[0].fill(0);
    mix[1].fill(0);
    if (this.body.next([s.body, s.body])) for (const e of [0, 1] as const) for (let i = 0; i < HOP; i++) mix[e][i]! += this.body.out[e][i]!;
    if (this.leaves.next(s.leaves ?? [null, null])) this.rustle();
    if (this.jet.next([s.jet, s.jet])) this.ring = 2 + Math.ceil((SPAN + 8192) / HOP);
    else (this.jet.out[0].fill(0), this.jet.out[1].fill(0));
    if (this.ring > 0) (this.ring--, this.roar(s));
    this.pump(s);
  }

  /** Leaves knock together one by one, so the noise is grainy (E). */
  private rustle(): void {
    const { r } = this;
    for (const e of [0, 1] as const)
      for (let i = 0; i < HOP; i++) {
        if (r() < 0.0035 * this.pace) this.grainTo[e] = 0.45 + 2.09 * r() * r();
        this.grain[e]! += (this.grainTo[e]! - this.grain[e]!) * 0.012 * this.pace;
        this.mix[e][i]! += this.leaves.out[e][i]! * this.grain[e]!;
      }
  }

  private roar(s: FlightScore): void {
    const { r, y } = this;
    const at = SPAN - HOP;
    for (const e of [0, 1] as const) {
      this.wave[e].copyWithin(0, HOP);
      this.loud[e].copyWithin(0, HOP);
    }
    const quick = 0.00015 * this.pace;
    for (let i = 0; i < HOP; i++) {
      // Waves come in groups: some seconds of a roar tear louder than others.
      if (--this.groupIn <= 0) (this.groupIn = Math.round(this.rate * 0.075)), (this.groupTo = Math.exp(r() + r() - 1));
      this.group += (this.groupTo - this.group) * 0.0008 * this.pace;
      for (const e of [0, 1] as const) {
        const x = this.jet.out[e][i]!;
        this.follow[e]! += (x * x - this.follow[e]!) * quick;
        const loud = Math.sqrt(this.follow[e]!) + 1e-7;
        const n = Math.max(-3.5, Math.min(3.5, (x / loud) * this.group));
        // Lopsided at birth: its pushes are sharper than its pulls.
        this.wave[e][at + i] = (Math.exp(LOPSIDED.k * n) - MEAN) / DEV;
        this.loud[e][at + i] = loud;
      }
    }
    this.steep += (s.steep_s - this.steep) * 0.2;
    this.echo += (s.echo - this.echo) * 0.2;
    const lateTo = Math.min(8000, Math.max(0, s.echo_s * this.rate));
    const late0 = this.late;
    this.late += Math.max(-24, Math.min(24, lateTo - late0));
    const a = Math.min(REACH / 4, this.steep * this.rate);
    for (const e of [0, 1] as const) {
      this.steepen.run(this.wave[e], a, y);
      const said = this.said[e];
      const c = this.crack[e];
      for (let i = 0; i < HOP; i++) {
        const plain = y[i]! * this.loud[e][REACH + i]!;
        // The crack: a few of its shocks stand far over the rest. Those are lifted out by their sharp part alone, and the
        // roar gives way under them, so an ear takes each for a crack and not for more hiss (MIX: Alex, 31 Dec 2026, "not
        // sharp enough to sound like that crack"). Noise that has not piled up into shocks never reaches the gate.
        c.a += c.k * (plain - c.a);
        c.b += c.k * (plain - c.a - c.b);
        const sharp = plain - c.a - c.b;
        c.usual += (sharp * sharp - c.usual) * Math.max(0.00004 * this.pace, 1 / ++c.heard);
        c.now = Math.max(Math.abs(sharp), c.now * c.fades);
        const over = Math.min(1, Math.max(0, (c.now / (Math.sqrt(c.usual) + 1e-9) - CRACK.from) / (CRACK.full - CRACK.from)));
        const most = CRACK.most * this.loud[e][REACH + i]! + 1e-9;
        const v = plain * (1 - CRACK.under * over) + most * Math.tanh((CRACK.lift * over * sharp) / most);
        const w = this.saidAt + i;
        said[w & 8191] = v;
        // The ground's own echo comes later by the longer way: its notches sweep as she moves.
        const back = w - (late0 + ((this.late - late0) * i) / HOP);
        const q = Math.floor(back);
        const f = back - q;
        this.mix[e][i]! += v + this.echo * (said[q & 8191]! * (1 - f) + said[(q + 1) & 8191]! * f) * (this.late > 1 ? 1 : 0);
      }
    }
    this.saidAt += HOP;
  }

  /** Pumps whine, roughly: a turn, its double and its blades, each wandering a little. */
  private pump(s: FlightScore): void {
    const { r, turning } = this;
    while (turning.length < s.pumps.length) turning.push({ hz: 0, level: 0, pan: 0, ph: 0, wob: 0, a: 0, b: 0 });
    for (const [k, p] of turning.entries()) {
      const to = s.pumps[k];
      if (!to && p.level < 1e-6) continue;
      const [l0, h0] = [p.level, p.hz || (to?.hz ?? 0)];
      p.level += ((to?.level ?? 0) - p.level) * 0.3;
      p.hz = h0 + ((to?.hz ?? h0) - h0) * 0.3;
      p.pan = to?.pan ?? p.pan;
      const [gl, gr] = [1 - 0.6 * p.pan, 1 + 0.6 * p.pan];
      for (let i = 0; i < HOP; i++) {
        const u = i / HOP;
        p.wob += (r() - 0.5) * 0.03 - p.wob * 0.0006;
        p.ph += (2 * Math.PI * (h0 + (p.hz - h0) * u) * (1 + 0.012 * p.wob)) / this.rate;
        if (p.ph > 2000 * Math.PI) p.ph -= 2000 * Math.PI;
        p.a += (r() - 0.5) * 0.05 - p.a * 0.004;
        const v = (l0 + (p.level - l0) * u) * ((0.6 + 0.9 * p.a) * Math.sin(p.ph + 1.2 * p.a) + 0.55 * (0.6 + p.a) * Math.sin(2 * p.ph) + 0.35 * Math.sin(6 * p.ph + 2 * p.a) * (0.5 + p.a));
        this.mix[0][i]! += v * gl;
        this.mix[1][i]! += v * gr;
      }
    }
  }
}
