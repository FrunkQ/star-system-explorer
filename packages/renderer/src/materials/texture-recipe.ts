// A texture (YD9, the Yard design 10.4): a procedural pattern worked out in real metres on a surface, written as a
// bounded recipe (`sse.texture/1`) of at most 16 steps chosen from a fixed list. There is no shader code in a recipe
// and no picture: the app turns the steps into maths, once on the processor (tests, the texturizer's previews, a
// pattern's average colour) and once as a three.js TSL node graph (gpu-material.ts), through the same code below over
// the detail ladder's small set of operations (ladder-noise.ts `Ops`), so the two never drift. Shipped textures (the
// base-ships pack's `built_textures`) and a maker's own are the same records read the same way.
//
// Wording (Alex, 8 Dec 2026 15:09 UTC): a "texture" is only one of these procedural patterns. Anything a person
// uploads is a decal, which this file knows nothing about.
//
// A step either makes a pattern from the current surface point (a piece: cells, stripes, rings, dots, bricks, hexes,
// noise) or joins earlier steps (mix, mask, multiply) or moves the point the later pieces read (bend, repeat). Every
// step's value is 0 to 1; the last step's value is the texture's. Joins name earlier steps by their place in the list,
// so a recipe can only ever read backwards and always ends.
import { hash2, NUM, type Ops } from "../ladder-noise.ts";

export const TEXTURE_FORMAT = "sse.texture/1";
/** At most this many steps in one recipe (design 10.4). */
export const MAX_STEPS = 16;
/** Sizes a step may give, in metres: a rivet's head to a kilometre panel row. */
export const MIN_SIZE_M = 1e-3;
export const MAX_SIZE_M = 1e5;

export const PIECES = ["cells", "stripes", "rings", "dots", "bricks", "hexes", "noise"] as const;
export const JOINS = ["mix", "mask", "multiply", "bend", "repeat"] as const;
export type Piece = (typeof PIECES)[number];
export type Join = (typeof JOINS)[number];

/** What every step may carry: a seed for the pieces that scatter, and a remap of its value. */
interface Common {
  /** Scatters a piece's cells differently (0 to 288; the hash's period). */
  seed?: number;
  /** Remap the value through a soft step from lo to hi (both 0 to 1, lo below hi). */
  lo?: number;
  hi?: number;
  /** One minus the value. */
  invert?: boolean;
}

export type Step = Common &
  (
    | { op: "cells"; size_m: number; /** How far each cell's point wanders, 0 (a square grid) to 1. */ jitter?: number; /** The border's width as a share of a cell (0 to 0.5). */ edge?: number; out?: "edge" | "id" | "fill" }
    | { op: "stripes"; period_m: number; /** The stripe's share of each period. */ width?: number; /** Softness of its edges, a share of the period (0 to 0.5). */ soft?: number; /** "band" (default) or "ramp": a straight-sided rise and fall over each period (for chevrons and bends). */ out?: "band" | "ramp" }
    | { op: "rings"; period_m: number; /** The ring's radius as a share of the period (0 to 0.5). */ radius?: number; width?: number; soft?: number; stagger?: number }
    | { op: "dots"; period_m: number; radius?: number; soft?: number; /** Every other row moved along by this share of a period. */ stagger?: number }
    | { op: "bricks"; w_m: number; h_m: number; stagger?: number; /** The gap between bricks in metres. */ mortar_m?: number; out?: "edge" | "id" | "shade" }
    | { op: "hexes"; /** Across the flats, in metres. */ size_m: number; edge_m?: number; out?: "edge" | "id" | "shade" }
    | { op: "noise"; size_m: number; /** 1 to 4 layers, each half the size of the last. */ octaves?: number; /** Each layer's share of the last (0 to 1). */ gain?: number }
    | { op: "mix"; a: number; b: number; /** A step whose value mixes them, or a fixed share. */ t?: number; amount?: number }
    | { op: "mask"; a: number; b: number; m: number }
    | { op: "multiply"; a: number; b: number }
    | { op: "bend"; by: number; amount_m: number; axis?: "x" | "y" | "both" }
    | { op: "repeat"; /** The later pieces repeat this many times more often (0.01 to 100). */ scale?: number; angle_deg?: number; offset_m?: [number, number] }
  );

export interface TextureRecipe {
  format?: typeof TEXTURE_FORMAT;
  id: string;
  name?: string;
  steps: Step[];
  /** What it is for and where it came from (the texturizer writes its family and settings here). */
  why?: string;
}

/** The operations a texture is worked out in: the ladder's, plus division and the size of a pixel (fwidth: 0 on the
 * processor, so edges there are sharp). */
export interface TOps<S> extends Ops<S> {
  div(a: S, b: S): S;
  fw(a: S): S;
}

export const NUM_T: TOps<number> = { ...NUM, div: (a, b) => a / b, fw: () => 0 };

// Small helpers over any TOps.
const clamp01 = <S>(o: TOps<S>, a: S) => o.min(o.max(a, o.k(0)), o.k(1));
const fract = <S>(o: TOps<S>, a: S) => o.sub(a, o.floor(a));
const mix = <S>(o: TOps<S>, a: S, b: S, t: S) => o.add(a, o.mul(o.sub(b, a), t));
function smooth<S>(o: TOps<S>, e0: S, e1: S, x: S): S {
  const t = clamp01(o, o.div(o.sub(x, e0), o.max(o.sub(e1, e0), o.k(1e-6))));
  return o.mul(o.mul(t, t), o.sub(o.k(3), o.mul(t, o.k(2))));
}
/** 1 where x is under `edge`, 0 over it, the change spread over ±e (at least the pixel's own size there). */
const under = <S>(o: TOps<S>, edge: S, x: S, e: S) => o.sub(o.k(1), smooth(o, o.sub(edge, e), o.add(edge, e), x));
const mod2 = <S>(o: TOps<S>, a: S) => o.sub(a, o.mul(o.floor(o.mul(a, o.k(0.5))), o.k(2)));
const seedOf = (s: Step) => Math.round(s.seed ?? 0);

/** The value of one piece at (x, y) in metres. */
function piece<S>(o: TOps<S>, s: Step, x: S, y: S): S {
  switch (s.op) {
    case "stripes": {
      const u = o.mul(x, o.k(1 / s.period_m));
      const d = o.mul(o.abs(o.sub(fract(o, u), o.k(0.5))), o.k(2));
      if (s.out === "ramp") return o.sub(o.k(1), d);
      const e = o.max(o.k(s.soft ?? 0), o.mul(o.fw(u), o.k(2)));
      return under(o, o.k(s.width ?? 0.5), d, e);
    }
    case "dots":
    case "rings": {
      const inv = 1 / s.period_m;
      const row = o.floor(o.mul(y, o.k(inv)));
      const u = o.add(o.mul(x, o.k(inv)), o.mul(mod2(o, row), o.k(s.stagger ?? 0)));
      const v = o.mul(y, o.k(inv));
      const fx = o.sub(fract(o, u), o.k(0.5));
      const fy = o.sub(fract(o, v), o.k(0.5));
      const d = o.sqrt(o.add(o.mul(fx, fx), o.mul(fy, fy)));
      const e = o.max(o.k(s.soft ?? 0), o.mul(o.fw(u), o.k(1.5)));
      if (s.op === "dots") return under(o, o.k(s.radius ?? 0.2), d, e);
      return under(o, o.k((s.width ?? 0.08) / 2), o.abs(o.sub(d, o.k(s.radius ?? 0.3))), e);
    }
    case "bricks": {
      const row = o.floor(o.mul(y, o.k(1 / s.h_m)));
      const x2 = o.add(x, o.mul(mod2(o, row), o.k((s.stagger ?? 0.5) * s.w_m)));
      const col = o.floor(o.mul(x2, o.k(1 / s.w_m)));
      const fx = o.sub(x2, o.mul(col, o.k(s.w_m)));
      const fy = o.sub(y, o.mul(row, o.k(s.h_m)));
      const border = o.min(o.min(fx, o.sub(o.k(s.w_m), fx)), o.min(fy, o.sub(o.k(s.h_m), fy)));
      const half = (s.mortar_m ?? 0.02 * Math.min(s.w_m, s.h_m)) / 2;
      const e = o.max(o.k(half * 0.25), o.fw(x2));
      const edge = smooth(o, o.sub(o.k(half), e), o.add(o.k(half), e), border);
      const id = hash2(o, col, row, seedOf(s));
      return s.out === "id" ? id : s.out === "shade" ? o.mul(edge, mix(o, o.k(0.55), o.k(1), id)) : edge;
    }
    case "hexes": {
      // Centres on two offset grids (spacing 1 by √3 in units of the size); the nearer centre wins.
      const inv = 1 / s.size_m;
      const px = o.mul(x, o.k(inv));
      const py = o.mul(y, o.k(inv));
      const SY = Math.sqrt(3);
      const modk = (a: S, m: number) => o.sub(a, o.mul(o.floor(o.mul(a, o.k(1 / m))), o.k(m)));
      const ax = o.sub(modk(px, 1), o.k(0.5));
      const ay = o.sub(modk(py, SY), o.k(SY / 2));
      const bx = o.sub(modk(o.sub(px, o.k(0.5)), 1), o.k(0.5));
      const by = o.sub(modk(o.sub(py, o.k(SY / 2)), SY), o.k(SY / 2));
      const k = o.step(o.add(o.mul(ax, ax), o.mul(ay, ay)), o.add(o.mul(bx, bx), o.mul(by, by)));
      const gx = mix(o, bx, ax, k);
      const gy = mix(o, by, ay, k);
      const d = o.max(o.abs(gx), o.add(o.mul(o.abs(gx), o.k(0.5)), o.mul(o.abs(gy), o.k(SY / 2))));
      const border = o.sub(o.k(0.5), d);
      const half = ((s.edge_m ?? 0.04 * s.size_m) * inv) / 2;
      const e = o.max(o.k(half * 0.25), o.fw(px));
      const edge = smooth(o, o.sub(o.k(half), e), o.add(o.k(half), e), border);
      // The centre, in half-steps of the grids, names the cell.
      const id = hash2(o, o.floor(o.add(o.mul(o.sub(px, gx), o.k(2)), o.k(0.5))), o.floor(o.add(o.mul(o.sub(py, gy), o.k(2 / SY)), o.k(0.5))), seedOf(s));
      return s.out === "id" ? id : s.out === "shade" ? o.mul(edge, mix(o, o.k(0.55), o.k(1), id)) : edge;
    }
    case "cells": {
      const inv = 1 / s.size_m;
      const px = o.mul(x, o.k(inv));
      const py = o.mul(y, o.k(inv));
      const i = o.floor(px);
      const j = o.floor(py);
      const fx = o.sub(px, i);
      const fy = o.sub(py, j);
      const jit = s.jitter ?? 0.9;
      let f1 = o.k(9);
      let f2 = o.k(9);
      let id = o.k(0);
      for (let a = -1; a <= 1; a++)
        for (let b = -1; b <= 1; b++) {
          const ci = o.add(i, o.k(a));
          const cj = o.add(j, o.k(b));
          const hx = hash2(o, ci, cj, seedOf(s));
          const hy = hash2(o, ci, cj, seedOf(s) + 101);
          const dx = o.sub(o.add(o.k(a + 0.5 - jit / 2), o.mul(hx, o.k(jit))), fx);
          const dy = o.sub(o.add(o.k(b + 0.5 - jit / 2), o.mul(hy, o.k(jit))), fy);
          const d = o.sqrt(o.add(o.mul(dx, dx), o.mul(dy, dy)));
          // Nearer than the nearest so far: it becomes the nearest and names the cell; the old nearest is second.
          const nearer = o.sub(o.k(1), o.step(f1, d));
          f2 = o.min(f2, o.max(f1, d));
          id = mix(o, id, hash2(o, ci, cj, seedOf(s) + 211), nearer);
          f1 = o.min(f1, d);
        }
      if (s.out === "id") return id;
      if (s.out === "fill") return clamp01(o, f1);
      const half = (s.edge ?? 0.08) / 2;
      const e = o.max(o.k(half * 0.25), o.fw(px));
      return smooth(o, o.sub(o.k(half), e), o.add(o.k(half), e), o.mul(o.sub(f2, f1), o.k(0.5)));
    }
    case "noise": {
      const n = Math.max(1, Math.min(4, Math.round(s.octaves ?? 3)));
      const gain = s.gain ?? 0.5;
      let sum = o.k(0);
      let amp = 1;
      let total = 0;
      for (let k = 0; k < n; k++) {
        const f = 2 ** k / s.size_m;
        const px = o.mul(x, o.k(f));
        const py = o.mul(y, o.k(f));
        const i = o.floor(px);
        const j = o.floor(py);
        const ux = fract(o, px);
        const uy = fract(o, py);
        const sx = o.mul(o.mul(ux, ux), o.sub(o.k(3), o.mul(ux, o.k(2))));
        const sy = o.mul(o.mul(uy, uy), o.sub(o.k(3), o.mul(uy, o.k(2))));
        const seed = seedOf(s) + 37 * k;
        const c00 = hash2(o, i, j, seed);
        const c10 = hash2(o, o.add(i, o.k(1)), j, seed);
        const c01 = hash2(o, i, o.add(j, o.k(1)), seed);
        const c11 = hash2(o, o.add(i, o.k(1)), o.add(j, o.k(1)), seed);
        sum = o.add(sum, o.mul(mix(o, mix(o, c00, c10, sx), mix(o, c01, c11, sx), sy), o.k(amp)));
        total += amp;
        amp *= gain;
      }
      return o.mul(sum, o.k(1 / total));
    }
    default:
      return o.k(0.5);
  }
}

/** The texture's value (0 to 1) at (x, y) metres along the surface. */
export function textureValue<S>(o: TOps<S>, r: TextureRecipe, x0: S, y0: S): S {
  const vals: S[] = [];
  let x = x0;
  let y = y0;
  for (const s of r.steps) {
    const prev = vals.length ? vals[vals.length - 1]! : o.k(0.5);
    let v: S;
    switch (s.op) {
      case "mix":
        v = mix(o, vals[s.a]!, vals[s.b]!, s.t !== undefined ? vals[s.t]! : o.k(s.amount ?? 0.5));
        break;
      case "mask":
        v = mix(o, vals[s.b]!, vals[s.a]!, smooth(o, o.k(0.45), o.k(0.55), vals[s.m]!));
        break;
      case "multiply":
        v = o.mul(vals[s.a]!, vals[s.b]!);
        break;
      case "bend": {
        const push = o.mul(o.sub(vals[s.by]!, o.k(0.5)), o.k(s.amount_m));
        if (s.axis !== "y") x = o.add(x, push);
        if (s.axis !== "x") y = o.sub(y, o.mul(push, o.k(s.axis === "y" ? 1 : 0.7)));
        v = prev;
        break;
      }
      case "repeat": {
        const a = ((s.angle_deg ?? 0) * Math.PI) / 180;
        const k = s.scale ?? 1;
        const c = Math.cos(a) * k;
        const sn = Math.sin(a) * k;
        const nx = o.add(o.sub(o.mul(x, o.k(c)), o.mul(y, o.k(sn))), o.k(s.offset_m?.[0] ?? 0));
        const ny = o.add(o.add(o.mul(x, o.k(sn)), o.mul(y, o.k(c))), o.k(s.offset_m?.[1] ?? 0));
        x = nx;
        y = ny;
        v = prev;
        break;
      }
      default:
        v = piece(o, s, x, y);
    }
    if (s.lo !== undefined || s.hi !== undefined) v = smooth(o, o.k(s.lo ?? 0), o.k(s.hi ?? 1), v);
    if (s.invert) v = o.sub(o.k(1), v);
    vals.push(v);
  }
  return vals.length ? vals[vals.length - 1]! : o.k(0.5);
}

/** The sizes a step works at, in its own metres (before any repeat), smallest first. */
function sizesOf(s: Step): number[] {
  switch (s.op) {
    case "cells":
      return [s.size_m * (s.edge ?? 0.08), s.size_m];
    case "stripes":
      return [s.period_m * Math.max(0.02, Math.min(s.width ?? 0.5, 1 - (s.width ?? 0.5))), s.period_m];
    case "rings":
      return [s.period_m * (s.width ?? 0.08), s.period_m];
    case "dots":
      return [s.period_m * (s.radius ?? 0.2), s.period_m];
    case "bricks":
      return [s.mortar_m ?? 0.02 * Math.min(s.w_m, s.h_m), Math.max(s.w_m, s.h_m)];
    case "hexes":
      return [s.edge_m ?? 0.04 * s.size_m, s.size_m];
    case "noise":
      return [s.size_m / 2 ** (Math.max(1, Math.min(4, Math.round(s.octaves ?? 3))) - 1), s.size_m];
    default:
      return [];
  }
}

export interface TextureStats {
  /** The average value over a wide patch: what the texture folds to far away. */
  mean: number;
  /** Its finest detail and its largest repeat, in metres on the surface. */
  finest_m: number;
  largest_m: number;
}

/** A texture's average and its scale, worked out once on the processor. */
export function textureStats(r: TextureRecipe): TextureStats {
  let scale = 1;
  let finest = Infinity;
  let largest = 0;
  for (const s of r.steps) {
    if (s.op === "repeat") scale *= s.scale ?? 1;
    const z = sizesOf(s);
    if (z.length) {
      finest = Math.min(finest, z[0]! / scale);
      largest = Math.max(largest, z[1]! / scale);
    }
  }
  if (!Number.isFinite(finest)) (finest = 1), (largest = 1);
  // Sample a patch many repeats wide on a grid offset from the pattern's own (an irrational step).
  const span = 17.3 * largest;
  const n = 48;
  let sum = 0;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) sum += textureValue(NUM_T, r, ((i + 0.37) / n) * span, ((j + 0.61) / n) * span * 1.07);
  return { mean: sum / (n * n), finest_m: finest, largest_m: largest };
}

const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** The format check every reader runs (the shared cases are tests/formats/sse.texture-1.json): the reasons it is
 * refused, in words, or none. Nothing is dropped silently: an unknown field is a reason. */
export function checkTexture(r: unknown): string[] {
  const why: string[] = [];
  if (!r || typeof r !== "object" || Array.isArray(r)) return ["a texture must be an object"];
  const t = r as Record<string, unknown>;
  for (const k of Object.keys(t)) if (!["format", "id", "name", "steps", "why"].includes(k)) why.push(`unknown field "${k}"`);
  if (t.format !== undefined && t.format !== TEXTURE_FORMAT) why.push(`format must be "${TEXTURE_FORMAT}"`);
  if (typeof t.id !== "string" || !validId(t.id)) why.push("id must be a-z, 0-9, '-' and '.', starting with a letter or digit, at most 64 characters");
  if (t.name !== undefined && (typeof t.name !== "string" || t.name.length > 80)) why.push("name must be text of at most 80 characters");
  if (t.why !== undefined && (typeof t.why !== "string" || t.why.length > 400)) why.push("why must be text of at most 400 characters");
  if (!Array.isArray(t.steps) || t.steps.length < 1 || t.steps.length > MAX_STEPS) {
    why.push(`steps must be a list of 1 to ${MAX_STEPS} steps`);
    return why;
  }
  t.steps.forEach((s, i) => why.push(...checkStep(s, i).map((w) => `step ${i + 1}: ${w}`)));
  return why;
}

export function validId(id: string): boolean {
  return /^[a-z0-9][a-z0-9.-]{0,63}$/.test(id);
}

const FIELDS: Record<Piece | Join, Record<string, "size" | "share" | "half" | "count" | "index" | "scale" | "angle" | "pair" | readonly string[]>> = {
  cells: { size_m: "size", jitter: "share", edge: "half", out: ["edge", "id", "fill"] },
  stripes: { period_m: "size", width: "share", soft: "half", out: ["band", "ramp"] },
  rings: { period_m: "size", radius: "half", width: "half", soft: "half", stagger: "share" },
  dots: { period_m: "size", radius: "half", soft: "half", stagger: "share" },
  bricks: { w_m: "size", h_m: "size", stagger: "share", mortar_m: "size", out: ["edge", "id", "shade"] },
  hexes: { size_m: "size", edge_m: "size", out: ["edge", "id", "shade"] },
  noise: { size_m: "size", octaves: "count", gain: "share" },
  mix: { a: "index", b: "index", t: "index", amount: "share" },
  mask: { a: "index", b: "index", m: "index" },
  multiply: { a: "index", b: "index" },
  bend: { by: "index", amount_m: "size", axis: ["x", "y", "both"] },
  repeat: { scale: "scale", angle_deg: "angle", offset_m: "pair" },
};
const NEEDED: Record<Piece | Join, string[]> = {
  cells: ["size_m"],
  stripes: ["period_m"],
  rings: ["period_m"],
  dots: ["period_m"],
  bricks: ["w_m", "h_m"],
  hexes: ["size_m"],
  noise: ["size_m"],
  mix: ["a", "b"],
  mask: ["a", "b", "m"],
  multiply: ["a", "b"],
  bend: ["by", "amount_m"],
  repeat: [],
};

function checkStep(s: unknown, at: number): string[] {
  if (!s || typeof s !== "object" || Array.isArray(s)) return ["must be an object"];
  const t = s as Record<string, unknown>;
  const op = t.op as Piece | Join;
  if (!(op in FIELDS)) return [`op must be one of ${[...PIECES, ...JOINS].join(", ")}`];
  const why: string[] = [];
  const fields = FIELDS[op];
  for (const n of NEEDED[op]) if (t[n] === undefined) why.push(`${op} needs ${n}`);
  for (const [k, v] of Object.entries(t)) {
    if (k === "op") continue;
    if (k === "seed") {
      if (!Number.isInteger(v) || (v as number) < 0 || (v as number) > 288) why.push("seed must be a whole number from 0 to 288");
      continue;
    }
    if (k === "lo" || k === "hi") {
      if (!isNum(v) || v < 0 || v > 1) why.push(`${k} must be from 0 to 1`);
      continue;
    }
    if (k === "invert") {
      if (typeof v !== "boolean") why.push("invert must be true or false");
      continue;
    }
    const kind = fields[k];
    if (!kind) {
      why.push(`unknown field "${k}" for ${op}`);
      continue;
    }
    if (Array.isArray(kind)) {
      if (!kind.includes(v as string)) why.push(`${k} must be one of ${kind.join(", ")}`);
    } else if (kind === "pair") {
      if (!Array.isArray(v) || v.length !== 2 || !v.every((x) => isNum(x) && Math.abs(x) <= MAX_SIZE_M)) why.push(`${k} must be two numbers of metres`);
    } else if (!isNum(v)) why.push(`${k} must be a number`);
    else if (kind === "size" && (v < MIN_SIZE_M || v > MAX_SIZE_M)) why.push(`${k} must be from ${MIN_SIZE_M} to ${MAX_SIZE_M} m`);
    else if (kind === "share" && (v < 0 || v > 1)) why.push(`${k} must be from 0 to 1`);
    else if (kind === "half" && (v < 0 || v > 0.5)) why.push(`${k} must be from 0 to 0.5`);
    else if (kind === "count" && (!Number.isInteger(v) || v < 1 || v > 4)) why.push(`${k} must be a whole number from 1 to 4`);
    else if (kind === "scale" && (v < 0.01 || v > 100)) why.push(`${k} must be from 0.01 to 100`);
    else if (kind === "angle" && Math.abs(v) > 360) why.push(`${k} must be within ±360`);
    else if (kind === "index" && (!Number.isInteger(v) || v < 0 || v >= at)) why.push(`${k} must name an earlier step, counted from 0 (0 to ${at - 1})`);
  }
  if ((op === "rings" || op === "dots") && isNum(t.radius) && isNum(t.width) && t.radius + t.width / 2 > 0.5) why.push("the ring must fit inside its period");
  if (isNum(t.lo) && isNum(t.hi) && t.lo >= t.hi) why.push("lo must be below hi");
  return why;
}
