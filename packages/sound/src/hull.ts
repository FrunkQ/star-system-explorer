// A structure under load (AS3; audioscope and ground weather design, sections 5, 18, 20, 22 and 23). A craft is
// hundreds of parts. Joints rub whenever the load changes, either way; metal gives only on new ground, past the most it
// has ever borne. Each event happens at one part, and what is heard is what is left after it has run through the
// structure: smeared, blurred by many routes, crisp only close by. Alex, 19 Dec 2026, of this version on the listening
// page: "That is much better". Pure samples, keyed draws, no Web Audio, so it runs in a worker and in tests.
import { keyedStream } from "../../ui-contract/src/index.ts";

export interface HullSpec {
  key: string;
  /** Half its width, m. */
  radius_m: number;
  thick_m: number;
  /** How fast a push runs along its metal, m/s, and how long that metal rings against steel. */
  metal_m_s: number;
  metal_ring: number;
  parts: number;
}

export type HullKind = "tick" | "ping" | "crack" | "creak" | "groan" | "bang";

interface Part {
  kind: string;
  f1: number;
  notes: number[];
  ring: number;
  pan: number;
  /** 0 beside the listener, 1 the other end of the craft. */
  far: number;
}

/** Share of a craft's parts, their sizes in metres (or shares of the hull's radius), the first few note ratios, how long each rings, s (fudge register, AS3-hull). */
const KINDS = [
  { name: "bracket", share: 0.42, size: [0.04, 0.3], rel: false, ratios: [1, 2.3, 3.9, 6.1], ring: 0.03 },
  { name: "hull plate", share: 0.24, size: [0.4, 2.6], rel: false, ratios: [1, 2.5, 4, 5, 6.5, 8.5], ring: 0.16 },
  { name: "stringer", share: 0.16, size: [0.8, 4], rel: false, ratios: [1, 2.76, 5.4, 8.9], ring: 0.12 },
  { name: "frame", share: 0.09, size: [0.5, 2], rel: true, ratios: [1, 2.76, 5.4, 8.9, 13.3], ring: 0.25 },
  { name: "deck plate", share: 0.05, size: [0.6, 2], rel: false, ratios: [1, 2.5, 4, 5, 6.5], ring: 0.08 },
  { name: "tank", share: 0.04, size: [0.25, 0.9], rel: true, ratios: [1, 1.59, 2.14, 2.65, 3.2], ring: 0.25 },
] as const;

type Draw = () => number;
const between = (r: Draw, a: number, b: number): number => a + r() * (b - a);

/** How long the whole structure takes to fall quiet, s; how many stages of smearing its length gives; and how low its joints sing: a bigger craft is slower, later and lower. */
const settles = (h: HullSpec): number => Math.min(1.4, 0.1 + 0.16 * h.radius_m);
const spread = (h: HullSpec): number => Math.min(130, 30 + 14 * h.radius_m);
const voice = (h: HullSpec): number => Math.min(2, Math.max(0.5, 1.7 / Math.sqrt(h.radius_m)));

const known = new Map<string, Part[]>();
export function hullParts(h: HullSpec): Part[] {
  const id = JSON.stringify(h);
  const had = known.get(id);
  if (had) return had;
  const r = keyedStream(`hull/${h.key}`);
  const parts: Part[] = [];
  const c = h.metal_m_s;
  for (let i = 0; i < Math.max(20, h.parts); i++) {
    let u = r();
    let K: (typeof KINDS)[number] = KINDS[0];
    for (const k of KINDS) {
      if (u < k.share) {
        K = k;
        break;
      }
      u -= k.share;
    }
    let size = Math.exp(between(r, Math.log(K.size[0]), Math.log(K.size[1]))) * (K.rel ? h.radius_m : 1);
    if (!K.rel) size = Math.min(size, h.radius_m * 1.5);
    const f1 =
      K.name === "bracket"
        ? (0.12 * c) / size
        : K.name === "hull plate" || K.name === "deck plate"
          ? ((0.9 * c * h.thick_m * (K.name === "deck plate" ? 0.6 : 1)) / (size * size)) * (1 + (3 * size) / h.radius_m)
          : K.name === "tank"
            ? c / (2 * Math.PI * size)
            : (0.35 * c * h.thick_m * 6) / (size * size) + c / (40 * size);
    // A real part has many notes crowded together, none in tune with the others.
    const notes = K.ratios.map((q) => f1 * q * between(r, 0.93, 1.07));
    for (let k = 0; k < 10; k++) notes.push(f1 * between(r, 1.3, 14));
    const ok = notes.filter((f) => f > 30 && f < 14000);
    if (!ok.length) ok.push(Math.max(40, Math.min(12000, f1)));
    parts.push({ kind: K.name, f1: Math.max(30, f1), notes: ok, ring: K.ring * h.metal_ring * between(r, 0.6, 1.5), pan: between(r, -1, 1), far: Math.pow(r(), 0.7) });
  }
  if (known.size > 4) known.clear();
  known.set(id, parts);
  return parts;
}

/** Below this a decaying note is nothing, and its tiny numbers are slow to work. */
const QUIET = 1e-25;
const settle = (v: number): number => (v < QUIET && v > -QUIET ? 0 : v);

function resonate(x: Float32Array, out: Float32Array, f: number, tau: number, gain: number, rate: number): void {
  const th = (2 * Math.PI * f) / rate;
  if (th >= 3 || f < 30) return;
  const q = Math.exp(-1 / (tau * rate));
  const a1 = 2 * q * Math.cos(th);
  const a2 = -q * q;
  const g = Math.sin(th) * gain;
  let y1 = 0;
  let y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const v = settle(a1 * y1 + a2 * y2 + x[i]! * g);
    y2 = y1;
    y1 = v;
    out[i]! += v;
  }
}
function snap(r: Draw, out: Float32Array, at: number, ms: number, amp: number, rate: number): void {
  const d = (rate * ms) / 1000;
  let prev = 0;
  for (let i = 0; i < d * 6 && at + i < out.length; i++) {
    const w = r() * 2 - 1;
    out[at + i]! += amp * (w - 0.6 * prev) * Math.exp(-i / d);
    prev = w;
  }
}
function norm(y: Float32Array, to: number): Float32Array {
  let peak = 1e-9;
  for (const v of y) peak = Math.max(peak, Math.abs(v));
  for (let i = 0; i < y.length; i++) y[i]! *= to / peak;
  return y;
}
function ringPart(r: Draw, p: Part, x: Float32Array, out: Float32Array, k: number, rate: number): void {
  for (const f of p.notes) resonate(x, out, f * between(r, 0.99, 1.01), Math.max(0.003, (p.ring * k * between(r, 0.4, 1.6)) / (1 + f / 700)), between(r, 0.15, 1), rate);
}
function pick(r: Draw, parts: Part[], want: "any" | "small" | "mid" | "big"): Part {
  const any = (): Part => parts[Math.floor(r() * parts.length)]!;
  for (let tries = 0; tries < 40; tries++) {
    const p = any();
    if (want === "any" || (want === "small" && p.f1 > 900) || (want === "mid" && p.f1 > 120 && p.f1 < 2500) || (want === "big" && p.f1 < 260)) return p;
  }
  return any();
}

/** Through the structure to the ear. `sharp`: a sudden break also sends a fast wave along the metal, which stays sharp. */
function through(r: Draw, y: Float32Array, h: HullSpec, far: number, rate: number, sharp: number): void {
  const n = y.length;
  const direct = Float32Array.from(y);
  const near = Math.max(Math.pow(1 - far, 1.5), sharp);
  // Bending waves spread out, high notes first: a chain of small delays whose lag grows as pitch falls.
  const a = 0.7;
  for (let s = Math.floor((0.15 + 0.85 * far) * spread(h)); s > 0; s--) {
    let x1 = 0;
    let y1 = 0;
    for (let i = 0; i < n; i++) {
      const x0 = y[i]!;
      const v = settle(-a * x0 + x1 + a * y1);
      x1 = x0;
      y1 = v;
      y[i] = v;
    }
  }
  // Hundreds of routes: a dense wash that dies away in the time this hull takes to settle.
  const wet = new Float32Array(n);
  for (const t of [0.0113, 0.0149, 0.0191, 0.0233, 0.0277, 0.0331, 0.0389, 0.0431]) {
    const d = Math.floor(((t * h.radius_m) / 2.5) * rate * between(r, 0.9, 1.1)) + 1;
    const g = Math.pow(10, (-3 * (d / rate)) / settles(h));
    const buf = new Float32Array(d);
    let k = 0;
    let lp = 0;
    for (let i = 0; i < n; i++) {
      const o = buf[k]!;
      lp += 0.45 * (o - lp);
      buf[k] = settle(y[i]! + lp * g);
      wet[i]! += o;
      if (++k >= d) k = 0;
    }
  }
  for (const t of [0.0051, 0.0017]) {
    const d = Math.floor(t * rate);
    const buf = new Float32Array(d);
    let k = 0;
    for (let i = 0; i < n; i++) {
      const o = buf[k]!;
      const v = settle(wet[i]! + 0.6 * o);
      buf[k] = v;
      wet[i] = o - 0.6 * v;
      if (++k >= d) k = 0;
    }
  }
  norm(wet, 1);
  norm(y, 1);
  norm(direct, 1);
  // Distance dulls it.
  const mix = 0.5 + 0.5 * far;
  const al = 1 - Math.exp((-2 * Math.PI * 13000 * (1 - 0.8 * far)) / rate);
  let lp = 0;
  let dl = 0;
  for (let i = 0; i < n; i++) {
    lp += al * ((1 - mix) * y[i]! + mix * wet[i]! - lp);
    dl += Math.min(1, al * 2.5) * (direct[i]! - dl);
    y[i] = lp * (1 - 0.6 * near) + dl * near * 1.3;
  }
}

/** A joint that grabs and lets go again and again: evenly it sings, raggedly it grinds, and it comes in bursts. */
function friction(r: Draw, len: number, dur: number, lo: number, hi: number, locks: number[], rate: number): Float32Array {
  const x = new Float32Array(len);
  let t = between(r, 0, 0.01);
  let f = Math.exp(between(r, Math.log(lo), Math.log(hi)));
  let slide = between(r, -4, 4);
  let sing = r() < 0.3;
  let level = 1;
  let change = between(r, 0.05, 0.3);
  let quiet = 0;
  while (t < dur) {
    if (t > change) {
      change = t + between(r, 0.06, 0.4);
      sing = r() < 0.3;
      slide = (r() < 0.5 ? -1 : 1) * between(r, 0.6, 5);
      level = between(r, 0.3, 1);
      if (r() < 0.15 && locks.length) {
        let g = locks[Math.floor(r() * locks.length)]!;
        while (g > hi) g /= 2;
        while (g < lo) g *= 2;
        f = g;
        slide = between(r, -0.4, 0.4);
        sing = true;
      }
      if (r() < 0.4) quiet = t + between(r, 0.06, 0.4);
    }
    const step = (sing ? between(r, 0.96, 1.04) : between(r, 0.5, 1.7)) / f;
    if (t > quiet) {
      const u = t / dur;
      const env = Math.min(1, u * 15) * Math.min(1, (1 - u) * 6) * level * (sing ? between(r, 0.8, 1) : between(r, 0.3, 1));
      const i = Math.floor(t * rate);
      const fr = t * rate - i;
      if (i + 1 < len) {
        x[i]! += env * (1 - fr);
        x[i + 1]! += env * fr;
      }
    }
    t += step;
    f *= Math.pow(2, slide * step);
    if (f > hi) (f = hi), (slide = -Math.abs(slide));
    if (f < lo) (f = lo), (slide = Math.abs(slide));
  }
  return x;
}

export interface HullSound {
  samples: Float32Array;
  pan: number;
  part: string;
}

/** One event, heard from inside. The same key is the same sound. */
export function hullSound(h: HullSpec, kind: HullKind, strength: number, key: string, rate: number): HullSound {
  const r = keyedStream(`${h.key}/${key}`);
  const parts = hullParts(h);
  const ringing = settles(h) * 2;
  const make = (s: number): [number, Float32Array, Float32Array] => {
    const len = Math.floor(rate * s);
    return [len, new Float32Array(len), new Float32Array(len)];
  };
  let p: Part;
  let y: Float32Array;
  if (kind === "creak" || kind === "groan") {
    const groan = kind === "groan";
    p = pick(r, parts, groan ? "big" : "mid");
    const q = pick(r, parts, groan ? "big" : "any");
    const dur = groan ? between(r, 1.5, 4) : between(r, 0.8, 3.6);
    const len = Math.floor(rate * (dur + 0.3 + ringing));
    const lo = (groan ? 35 : 140) * voice(h);
    const hi = (groan ? 220 : 1400) * voice(h);
    const x = friction(r, len, dur, lo, hi, [...p.notes, ...q.notes], rate);
    y = new Float32Array(len);
    for (const part of [p, q]) {
      const sung = part.notes.filter((f) => f > lo * 0.8).map((f) => ({ f, at: r() }));
      for (const { f } of sung.sort((a, b) => a.at - b.at).slice(0, 7)) resonate(x, y, f, between(r, 3, 10) / (Math.PI * f), between(r, 0.3, 1), rate);
    }
    norm(y, 1);
    // And the raw rasp of the joint itself.
    let lp = 0;
    for (let i = 0; i < len; i++) {
      lp += 0.35 * (x[i]! - lp);
      y[i]! += lp * 1.2;
    }
  } else if (kind === "crack") {
    p = pick(r, parts, "mid");
    let x: Float32Array;
    [, x, y] = make(0.5 + ringing);
    x[0] = 1;
    ringPart(r, p, x, y, 1, rate);
    ringPart(r, pick(r, parts, "mid"), x, y, 1, rate);
    norm(y, between(r, 0.25, 0.5));
    snap(r, y, 0, between(r, 0.5, 1.5), 1, rate);
    snap(r, y, Math.floor(rate * between(r, 0.002, 0.007)), between(r, 0.4, 1.2), between(r, 0.3, 0.6), rate);
  } else if (kind === "bang") {
    p = pick(r, parts, "mid");
    let x: Float32Array;
    let len: number;
    [len, x, y] = make(0.8 + ringing * 1.25);
    snap(r, y, 0, between(r, 0.8, 2), 1, rate);
    x[0] = 1;
    for (let k = 2 + Math.floor(between(r, 0, 5)); k > 0; k--) {
      const at = Math.floor(rate * between(r, 0.004, 0.16));
      snap(r, y, at, between(r, 0.3, 1.2), between(r, 0.15, 0.6), rate);
      x[at]! += between(r, 0.1, 0.5);
    }
    const thud = between(r, 55, 110);
    const dies = between(r, 0.04, 0.09);
    for (let i = 0; i < rate * 0.4 && i < len; i++) y[i]! += 0.9 * Math.sin((2 * Math.PI * thud * i) / rate) * Math.exp(-i / (dies * rate));
    const z = new Float32Array(len);
    ringPart(r, p, x, z, 1, rate);
    for (let k = 0; k < 6; k++) ringPart(r, pick(r, parts, "any"), x, z, between(r, 0.4, 1), rate);
    norm(z, 0.5);
    for (let i = 0; i < len; i++) y[i]! += z[i]!;
  } else {
    const ping = kind === "ping";
    p = pick(r, parts, ping ? "mid" : "small");
    let x: Float32Array;
    let len: number;
    [len, x, y] = make(0.3 + ringing);
    x[0] = 1;
    if (r() < 0.2) x[Math.floor(rate * between(r, 0.02, 0.1))] = between(r, 0.3, 0.8);
    ringPart(r, p, x, y, ping ? between(r, 0.4, 1) : between(r, 0.3, 0.8), rate);
    // What it is fixed to rattles with it.
    for (let k = 0; ping && k < 4; k++) {
      const z = new Float32Array(len);
      ringPart(r, pick(r, parts, "any"), x, z, between(r, 0.3, 0.8), rate);
      norm(z, between(r, 0.2, 0.6));
      norm(y, 1);
      for (let i = 0; i < len; i++) y[i]! += z[i]!;
    }
    norm(y, ping ? between(r, 0.3, 0.7) : between(r, 0.2, 0.5));
    snap(r, y, 0, ping ? between(r, 0.3, 1) : between(r, 0.2, 0.7), 1, rate);
  }
  through(r, y, h, p.far, rate, { crack: 0.75, bang: 0.7, tick: 0.45, ping: 0.3, creak: 0, groan: 0 }[kind]);
  return { samples: norm(y, strength / (1 + 1.2 * p.far)), pan: p.pan, part: p.kind };
}

// ── when it speaks ──
export interface HullMemory {
  load: number;
  /** The most it has borne: metal gives only on new ground. */
  most: number;
  way: number;
  turned: number;
}
export const newHull = (load: number): HullMemory => ({ load, most: Math.max(load, 0), way: 0, turned: load });

const drawn = (mean: number, r: Draw): number => {
  let k = 0;
  let p = Math.exp(-mean);
  let sum = p;
  const u = r();
  while (u > sum && k < 6) (k++, (p *= mean / k), (sum += p));
  return k;
};
const rubs = (L: number, u: number): HullKind =>
  L < 0.7 ? (u < 0.7 ? "tick" : "ping") : L < 1 ? (u < 0.4 ? "tick" : u < 0.7 ? "ping" : "creak") : u < 0.15 ? "tick" : u < 0.3 ? "ping" : u < 0.7 ? "creak" : "groan";
const gives = (L: number, u: number): HullKind =>
  L < 1 ? (u < 0.75 ? "crack" : "ping") : L < 1.3 ? (u < 0.55 ? "crack" : u < 0.8 ? "groan" : "bang") : u < 0.45 ? "crack" : u < 0.7 ? "groan" : "bang";

/** What the hull does over `dt_s` as its load, a share of its rating, goes to `load`. Changes `m`. */
export function hullSpeaks(m: HullMemory, load: number, dt_s: number, r: Draw): { kind: HullKind; strength: number; after_s: number }[] {
  const dL = load - m.load;
  if (dL !== 0) {
    const way = dL > 0 ? 1 : -1;
    if (way !== m.way) (m.way = way), (m.turned = m.load);
  }
  m.load = load;
  // After a turn-round each joint first takes up its slack, so there is a hush.
  const slack = 1 - Math.exp(-Math.abs(load - m.turned) / 0.05);
  const rub = (5 + 22 * load * load) * Math.abs(dL) * slack;
  // A hull that has been past its rating complains a little early next time; held past it, it keeps creeping.
  const worn = m.most > 1 ? Math.min(0.12, (m.most - 1) * 0.3) : 0;
  let give = load > 1 ? (load - 1) * 1.6 * dt_s : 0;
  if (load > m.most) {
    give += 60 * load ** 3 * (load - m.most);
    m.most = load;
  } else if (dL > 0 && load > m.most * (1 - worn)) give += 18 * load ** 3 * dL;
  const out: { kind: HullKind; strength: number; after_s: number }[] = [];
  for (const [mean, which, quieter] of [[rub, rubs, 0.8], [give, gives, 1]] as const) {
    for (let i = mean > 0 ? drawn(mean, r) : 0; i > 0; i--) {
      const kind = which(load, r());
      const strength = Math.min(1, (0.14 + (0.5 * load) / 1.6) * Math.exp((r() + r() - 1) * 1.1) * (kind === "bang" ? 1.8 : kind === "crack" ? 1.4 : quieter));
      out.push({ kind, strength, after_s: r() * dt_s });
    }
  }
  return out;
}
