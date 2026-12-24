// The way through the air, applied to samples (AS2). `airPath` (ui-contract)
// says what a world's air does; this bends a clip by it: the voice's colour and
// note, what each pitch loses on the way, and how late each arrives. Samples in,
// samples out, with no Web Audio, so it runs in a worker, in Node and in tests.
import { bandAt, NEAR_M, type AirPath } from "../../ui-contract/src/index.ts";

/** The turns of a transform of each length, worked out once. */
const TURNS = new Map<number, { cos: Float64Array; sin: Float64Array }>();
function turns(n: number): { cos: Float64Array; sin: Float64Array } {
  let t = TURNS.get(n);
  if (!t) {
    const half = n >> 1;
    t = { cos: new Float64Array(half), sin: new Float64Array(half) };
    for (let k = 0; k < half; k++) {
      t.cos[k] = Math.cos((2 * Math.PI * k) / n);
      t.sin[k] = Math.sin((2 * Math.PI * k) / n);
    }
    TURNS.set(n, t);
  }
  return t;
}

/** In-place radix-2 FFT; length a power of two. `back` undoes it, scaled. */
export function fft(re: Float64Array, im: Float64Array, back = false): void {
  const n = re.length;
  const { cos, sin } = turns(n);
  const way = back ? 1 : -1;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j]!, re[i]!];
      [im[i], im[j]] = [im[j]!, im[i]!];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const half = len >> 1;
    const every = n / len;
    for (let i = 0; i < n; i += len) {
      for (let k = 0; k < half; k++) {
        const a = i + k;
        const b = a + half;
        const c = cos[k * every]!;
        const s = way * sin[k * every]!;
        const xr = re[b]! * c - im[b]! * s;
        const xi = re[b]! * s + im[b]! * c;
        re[b] = re[a]! - xr;
        im[b] = im[a]! - xi;
        re[a] = re[a]! + xr;
        im[a] = im[a]! + xi;
      }
    }
  }
  if (back) {
    for (let i = 0; i < n; i++) {
      re[i] = re[i]! / n;
      im[i] = im[i]! / n;
    }
  }
}

const powerOfTwo = (n: number) => 2 ** Math.ceil(Math.log2(Math.max(2, n)));

/** Loss and lateness of every pitch over the way. The result is longer by the smear. */
export function carry(x: Float32Array, rate: number, path: AirPath): Float32Array {
  const longer = Math.ceil(path.smear_s * rate);
  // Room past the end, so nothing that arrives late wraps round to the start.
  const n = powerOfTwo(x.length + longer + Math.ceil(rate * 0.05));
  const re = new Float64Array(n);
  const im = new Float64Array(n);
  re.set(x);
  fft(re, im);
  for (let k = 0; k <= n / 2; k++) {
    const b = bandAt(path.bands, (k * rate) / n, NEAR_M / path.distance_m);
    const turn = (-2 * Math.PI * k * b.late_s * rate) / n;
    // The top bin has no partner to turn against.
    const c = b.left * Math.cos(turn);
    const s = k === n / 2 ? 0 : b.left * Math.sin(turn);
    const r = re[k]!;
    const i = im[k]!;
    re[k] = r * c - i * s;
    im[k] = r * s + i * c;
    if (k > 0 && k < n / 2) {
      re[n - k] = re[k]!;
      im[n - k] = -im[k]!;
    }
  }
  fft(re, im, true);
  return Float32Array.from(re.subarray(0, x.length + longer));
}

/** Move a voice's resonances by `ratio` and keep its note: each moment's smooth outline of loudness by pitch is stretched, its fine lines stay. */
export function recolour(x: Float32Array, rate: number, ratio: number): Float32Array {
  if (Math.abs(ratio - 1) < 1e-6) return x.slice();
  const n = powerOfTwo(rate * 0.04);
  const hop = n / 4;
  const win = Float64Array.from({ length: n }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n));
  // The outline is what changes more slowly than a voice's note does: the first 3.5 ms of the cepstrum.
  const keep = Math.max(8, Math.round(rate * 0.0035));
  const out = new Float64Array(x.length + 2 * n);
  const weight = new Float64Array(out.length);
  const re = new Float64Array(n);
  const im = new Float64Array(n);
  const cr = new Float64Array(n);
  const ci = new Float64Array(n);
  const lines = new Float64Array(n);
  for (let at = -n + hop; at < x.length; at += hop) {
    let peak = 0;
    for (let i = 0; i < n; i++) {
      re[i] = (x[at + i] ?? 0) * win[i]!;
      im[i] = 0;
    }
    fft(re, im);
    for (let k = 0; k < n; k++) peak = Math.max(peak, Math.hypot(re[k]!, im[k]!));
    if (peak > 0) {
      for (let k = 0; k < n; k++) lines[k] = Math.log(Math.max(Math.hypot(re[k]!, im[k]!), peak * 1e-5));
      // The outline rests on the tops of the lines: smooth, lift to whichever is higher, smooth again.
      cr.set(lines);
      for (let pass = 0; pass < 6; pass++) {
        if (pass > 0) for (let k = 0; k < n; k++) cr[k] = Math.max(cr[k]!, lines[k]!);
        ci.fill(0);
        fft(cr, ci, true);
        for (let k = 0; k < n; k++) {
          const q = Math.min(k, n - k) / keep;
          cr[k] = q >= 1 ? 0 : cr[k]! * (0.5 + 0.5 * Math.cos(Math.PI * Math.max(0, 2 * q - 1)));
        }
        ci.fill(0);
        fft(cr, ci);
      }
      const outline = (k: number) => {
        const j = Math.min(k, n / 2 - 1);
        const i = Math.floor(j);
        return cr[i]! + (j - i) * (cr[i + 1]! - cr[i]!);
      };
      const g = new Float64Array(n / 2 + 1);
      for (let k = 0; k <= n / 2; k++) {
        // At most 40 dB either way: past that it would only raise hiss.
        g[k] = Math.exp(Math.min(4.6, Math.max(-4.6, outline(k / ratio) - outline(k))));
      }
      for (let k = 0; k < n; k++) {
        const v = g[Math.min(k, n - k)]!;
        re[k] = re[k]! * v;
        im[k] = im[k]! * v;
      }
    }
    fft(re, im, true);
    for (let i = 0; i < n; i++) {
      const o = at + i + n;
      out[o] = out[o]! + re[i]! * win[i]!;
      weight[o] = weight[o]! + win[i]! * win[i]!;
    }
  }
  return Float32Array.from({ length: x.length }, (_, i) => (weight[i + n]! > 1e-6 ? out[i + n]! / weight[i + n]! : 0));
}

/** Make `x` `stretch` times as long at the same pitch: overlapping pieces, each slid to where it fits best. */
function lengthen(x: Float32Array, rate: number, stretch: number): Float32Array {
  const n = 2 * Math.round(rate * 0.015);
  const hop = n / 2;
  const slide = Math.round(rate * 0.006);
  const total = Math.round(x.length * stretch);
  const out = new Float32Array(total + n);
  const at = (i: number) => x[i] ?? 0;
  let last = 0;
  for (let o = 0; o < total; o += hop) {
    const want = Math.round(o / stretch);
    let best = want;
    if (o > 0) {
      let top = -Infinity;
      for (let s = -slide; s <= slide; s++) {
        let fit = 0;
        for (let i = 0; i < hop; i += 2) fit += at(last + hop + i) * at(want + s + i);
        if (fit > top) {
          top = fit;
          best = want + s;
        }
      }
    }
    for (let i = 0; i < n; i++) {
      const w = o === 0 && i < hop ? 1 : 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n);
      out[o + i] = out[o + i]! + w * at(best + i);
    }
    last = best;
  }
  return out.subarray(0, total);
}

/** Every pitch times `ratio`, in the same time. Moves the resonances too. */
export function repitch(x: Float32Array, rate: number, ratio: number): Float32Array {
  if (Math.abs(ratio - 1) < 1e-3) return x.slice();
  const y = lengthen(x, rate, ratio);
  return Float32Array.from({ length: x.length }, (_, i) => {
    const p = i * ratio;
    const k = Math.floor(p);
    const a = y[k] ?? 0;
    return a + (p - k) * ((y[k + 1] ?? 0) - a);
  });
}

/** A clip as it would be heard: made in the path's air and carried across it. Its level is true to the clip's. */
export function throughAir(x: Float32Array, rate: number, path: AirPath): Float32Array {
  const voiced = recolour(repitch(x, rate, path.note), rate, path.colour / path.note);
  const y = carry(voiced, rate, path);
  for (let i = 0; i < y.length; i++) y[i] = y[i]! * path.push;
  return y;
}

/** Raised (or lowered) to the loudness of `like`, and by how many decibels, so the listener can be told. */
export function levelled(x: Float32Array, like: Float32Array): { samples: Float32Array; raised_db: number } {
  const loud = (a: Float32Array) => Math.sqrt(a.reduce((s, v) => s + v * v, 0) / Math.max(1, a.length));
  const [have, want] = [loud(x), loud(like)];
  if (!(have > 0) || !(want > 0)) return { samples: x.slice(), raised_db: 0 };
  let g = want / have;
  const peak = x.reduce((p, v) => Math.max(p, Math.abs(v)), 0) * g;
  if (peak > 0.98) g *= 0.98 / peak;
  return { samples: x.map((v) => v * g), raised_db: 20 * Math.log10(g) };
}
