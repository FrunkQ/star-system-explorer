// A face on a ship (SF1): a pair of eyes, worked out from a handful of numbers, in three styles. The same few lines are
// run twice over the texture recipes' small set of operations (texture-recipe.ts `TOps`): on the processor for the
// choosers' little pictures and the tests, and as three.js nodes on the GPU (gpu-face.ts), so the two never drift. There
// is no picture file and no texture: a face costs its ship one small draw and a few numbers when its mood changes.
//
// Presentation only: nothing here is ever read by a sum. The expressions are our own; a chart of cartoon expressions by
// u/tengam15 on Reddit was the inspiration.
import { NUM_T, type TOps } from "../materials/texture-recipe.ts";

export const FACE_STYLES = ["cartoon", "between", "real"] as const;
export type FaceStyle = (typeof FACE_STYLES)[number];
export const FACE_STYLE_WORDS: Record<FaceStyle, { label: string; says: string }> = {
  cartoon: { label: "Cartoon", says: "Bold ink and flat white" },
  between: { label: "Storybook", says: "Coloured eyes with soft painted lids" },
  real: { label: "Lifelike", says: "Wet eyes behind the ship's own metal lids" },
};

/**
 * One eye. Lengths are in the face's own units: the two eyes stand `EYE_APART` either side of its middle. `x` runs
 * outward from the nose on both eyes, so the same numbers give a mirrored pair.
 */
export interface EyePose {
  /** Half its width and half its height. */
  w: number;
  h: number;
  /** Moved out from its place, and up. */
  out: number;
  up: number;
  /** How far the upper lid has come down and the lower up, shares of the eye's height (below 0: well clear of it). */
  top: number;
  bottom: number;
  /** The upper lid's rise per unit outward: above 0 the inner end is low (cross), below 0 the outer (sad). */
  slant: number;
  /** How far the lower lid bows up in its middle, a share of half the height (a smile seen in the eyes). */
  bow: number;
  /** The iris's size, 1 as usual. */
  iris: number;
  /** 0: an eye. 1: a stroke in its place (`stroke`). */
  shut: number;
}
/** What stands in for an eye that is shut: a line bowed up by `bow`, a cross, or screwed tight ("> <"). */
export const STROKES = ["line", "cross", "tight"] as const;
export type Stroke = (typeof STROKES)[number];

export interface FacePose {
  left: EyePose;
  right: EyePose;
  stroke: Stroke;
  /** Tired rings under the eyes, trembling lines beside them, and colour in the cheeks, 0 to 1. */
  rings: number;
  tremble: number;
  blush: number;
  /** Where it looks when nothing draws its eye: right and up as it faces us, -1 to 1. */
  look: readonly [number, number];
}

export const EYE_APART = 0.52;
/** The painted patch reaches this far from the face's middle, across and up. */
export const FACE_REACH: readonly [number, number] = [1.35, 1.05];

const EYE: EyePose = { w: 0.36, h: 0.5, out: 0, up: 0, top: -0.4, bottom: -0.4, slant: 0, bow: 0, iris: 1, shut: 0 };
export const CALM: FacePose = { left: EYE, right: EYE, stroke: "line", rings: 0, tremble: 0, blush: 0, look: [0, 0] };

/** A pose as data gives it: what differs from calm, for both eyes or for one. */
export interface PoseData extends Partial<Omit<EyePose, "bow">> {
  bow?: number;
  left?: Partial<EyePose>;
  right?: Partial<EyePose>;
  stroke?: Stroke;
  rings?: number;
  tremble?: number;
  blush?: number;
  look?: [number, number];
}
const EYE_KEYS = Object.keys(EYE) as (keyof EyePose)[];
/** Every number is held to what the drawing can take, so a pack's slip gives an odd face and never a broken picture. */
const held = (e: EyePose): EyePose => ({
  w: Math.min(0.5, Math.max(0.05, e.w)), h: Math.min(0.8, Math.max(0.04, e.h)),
  out: Math.min(0.5, Math.max(-0.2, e.out)), up: Math.min(0.5, Math.max(-0.5, e.up)),
  top: Math.min(1, Math.max(-0.6, e.top)), bottom: Math.min(1, Math.max(-0.6, e.bottom)),
  slant: Math.min(1.5, Math.max(-1.5, e.slant)), bow: Math.min(2, Math.max(-1, e.bow)),
  iris: Math.min(1.8, Math.max(0.05, e.iris)), shut: Math.min(1, Math.max(0, e.shut)),
});
const finite = (o: Partial<EyePose> | undefined): Partial<EyePose> => Object.fromEntries(EYE_KEYS.flatMap((k) => (typeof o?.[k] === "number" && Number.isFinite(o[k]) ? [[k, o[k]]] : [])));
const share = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0);

export function poseOf(d: PoseData): FacePose {
  const both = finite(d);
  const look = Array.isArray(d.look) && d.look.length === 2 && d.look.every(Number.isFinite) ? (d.look.map((x) => Math.min(1, Math.max(-1, x))) as [number, number]) : CALM.look;
  return {
    left: held({ ...EYE, ...both, ...finite(d.left) }),
    right: held({ ...EYE, ...both, ...finite(d.right) }),
    stroke: STROKES.includes(d.stroke as Stroke) ? d.stroke! : "line",
    rings: share(d.rings), tremble: share(d.tremble), blush: share(d.blush), look,
  };
}

/** Part of the way from one pose to another. A stroke is not halfway to an eye: the caller changes it while they are shut. */
export function between(a: FacePose, b: FacePose, t: number): FacePose {
  const m = (x: number, y: number) => x + (y - x) * t;
  const eye = (p: EyePose, q: EyePose) => Object.fromEntries(EYE_KEYS.map((k) => [k, m(p[k], q[k])])) as unknown as EyePose;
  return { left: eye(a.left, b.left), right: eye(a.right, b.right), stroke: t < 0.5 ? a.stroke : b.stroke, rings: m(a.rings, b.rings), tremble: m(a.tremble, b.tremble), blush: m(a.blush, b.blush), look: [m(a.look[0], b.look[0]), m(a.look[1], b.look[1])] };
}

/** The eyes drawn shut by a share, as in a blink. */
export function blinked(p: FacePose, k: number): FacePose {
  if (!(k > 0)) return p;
  // The lids meet a little below the middle, and flatten as they do.
  const eye = (e: EyePose): EyePose => {
    if (e.shut > 0.5) return e;
    const top = Math.max(e.top, 0);
    const bottom = Math.max(e.bottom, 0);
    return { ...e, top: top + (Math.max(top, 0.62 - 0.02) - top) * k, bottom: bottom + (Math.max(bottom, 0.38 - 0.02) - bottom) * k, slant: e.slant * (1 - k), bow: e.bow * (1 - k) };
  };
  return { ...p, left: eye(p.left), right: eye(p.right) };
}

/** A pose as the numbers the drawing reads, eye by eye and then the face's own (`FaceNumbers`'s order). */
export const EYE_NUMBERS = 10;
export function eyeNumbers(e: EyePose): number[] {
  return EYE_KEYS.map((k) => e[k]);
}

/** The colours a face is drawn in, linear. */
export interface FaceInk<S> {
  /** The iris, and the lids (the hull's own paint, as a rule). */
  iris: readonly [S, S, S];
  lid: readonly [S, S, S];
}
/** One eye's numbers, in `EyePose`'s order, over any operations. */
export type EyeOf<S> = Record<keyof EyePose, S>;

/** What is painted at a point. */
export interface FacePaint<S> {
  colour: [S, S, S];
  /** How much of the hull it covers, 0 to 1. */
  cover: S;
  /** How wet it is, 0 to 1. */
  wet: S;
  /** How the surface leans, to the face's right and up: slopes. */
  lean: [S, S];
}

/**
 * One side of the face at a point. `x` outward from its middle, `y` up, `px` a pixel's size there, all in the face's
 * units; `look` is where it looks (already turned to this eye's own outward x).
 */
export function eyePaint<S>(o: TOps<S>, style: FaceStyle, x: S, y: S, px: S, e: EyeOf<S>, f: { cross: S; tight: S; rings: S; tremble: S; blush: S; look: readonly [S, S] }, ink: FaceInk<S>): FacePaint<S> {
  const k = o.k;
  const [add, sub, mul, div, min, max, abs, sqrt] = [o.add, o.sub, o.mul, o.div, o.min, o.max, o.abs, o.sqrt];
  const [zero, one] = [k(0), k(1)];
  const sat = (a: S) => min(max(a, zero), one);
  /** 0 at a to 1 at b, whichever of them is the greater. */
  const soft = (a: S, b: S, v: S) => {
    const t = sat(div(sub(v, a), sub(b, a)));
    return mul(mul(t, t), sub(k(3), mul(k(2), t)));
  };
  const mix = (a: S, b: S, t: S) => add(a, mul(sub(b, a), t));
  const len = (a: S, b: S) => sqrt(add(add(mul(a, a), mul(b, b)), k(1e-9)));
  type C = [S, S, S];
  const rgb = (r: number, g: number, b: number): C => [k(r), k(g), k(b)];
  const mix3 = (a: C, b: C, t: S): C => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
  const by3 = (a: C, t: S): C => [mul(a[0], t), mul(a[1], t), mul(a[2], t)];
  /** 1 inside a signed distance of nothing, softened over a pixel. */
  const inside = (d: S) => sat(sub(k(0.5), div(d, px)));
  const line = (d: S, half: number) => inside(sub(abs(d), k(half)));

  const [w, h] = [e.w, e.h];
  const qx = sub(x, add(k(EYE_APART), e.out));
  const qy = sub(y, e.up);
  // How far outside the eyeball's outline, near enough close to it.
  const outline = (sx: S, sy: S) => {
    const a = len(div(qx, sx), div(qy, sy));
    const g = len(div(qx, mul(sx, sx)), div(qy, mul(sy, sy)));
    return div(mul(a, sub(a, one)), max(g, k(1e-3)));
  };
  const ball = outline(w, h);
  const ux = div(qx, w);
  const upper = add(mul(h, sub(one, mul(k(2), e.top))), mul(e.slant, qx));
  const lower = add(sub(mul(h, mul(k(2), e.bottom)), h), mul(mul(e.bow, h), sub(one, mul(ux, ux))));
  const square = div(one, sqrt(add(one, mul(e.slant, e.slant))));
  const under = mul(sub(qy, upper), square);
  const over = mul(sub(lower, qy), k(0.85));
  const gap = max(ball, max(under, over));
  const eye = sub(one, o.step(k(0.5), e.shut));

  const real = style === "real";
  const flat = style === "cartoon";
  const edge = flat ? 0.036 : real ? 0.02 : 0.026;

  // The ball: white, the iris where it looks, the pupil and the glints.
  const size = min(w, h);
  const ix = sub(qx, mul(mul(f.look[0], w), k(0.42)));
  const iy = sub(qy, mul(mul(f.look[1], h), k(0.45)));
  const r = len(ix, iy);
  const R = mul(mul(size, e.iris), k(flat ? 0.5 : 0.66));
  const s = div(r, R);
  let c: C;
  let wet: S = zero;
  if (flat) {
    c = mix3(rgb(0.86, 0.86, 0.83), rgb(0.012, 0.012, 0.016), inside(sub(r, R)));
    const glint = inside(sub(len(add(ix, mul(R, k(0.34))), sub(iy, mul(R, k(0.38)))), mul(R, k(0.27))));
    c = mix3(c, rgb(0.86, 0.86, 0.83), glint);
  } else {
    // The white is shaded round by the socket and by the lid over it.
    const round = sub(one, mul(k(real ? 0.5 : 0.28), soft(k(0.45), k(1.05), len(ux, div(qy, h)))));
    const shade = mul(round, mix(k(real ? 0.45 : 0.68), one, soft(zero, mul(h, k(0.42)), mul(under, k(-1)))));
    c = by3(real ? rgb(0.72, 0.68, 0.64) : rgb(0.84, 0.83, 0.8), shade);
    if (real) {
      // Fine veins from the corners.
      const a = mul(add(qy, mul(k(0.03), o.sin(mul(qx, k(31))))), k(58));
      const vein = mul(soft(k(0.93), one, o.sin(add(a, mul(k(2), o.sin(mul(qx, k(17))))))), soft(k(0.35), one, abs(ux)));
      c = mix3(c, rgb(0.5, 0.12, 0.1), mul(vein, k(0.42)));
    }
    // The iris: darker at its rim and over its top, brighter low down where the light comes through, with its rays.
    const iris: C = [ink.iris[0], ink.iris[1], ink.iris[2]];
    const low = soft(k(0.7), k(-0.9), div(iy, R));
    let tone = mix(k(0.45), k(1.55), low);
    if (real) {
      const [cx, sy] = [div(ix, max(r, k(1e-4))), div(iy, max(r, k(1e-4)))];
      // Rays without an angle's seam: sums of waves in the direction itself.
      const rays = mul(o.sin(add(mul(cx, k(23)), mul(sy, k(9)))), o.sin(sub(mul(sy, k(27)), mul(cx, k(7)))));
      const fine = o.sin(add(mul(mul(cx, sy), k(61)), mul(cx, k(19))));
      tone = mul(tone, add(one, add(mul(rays, k(0.28)), mul(fine, k(0.16)))));
      tone = mul(tone, mix(k(1.5), one, soft(k(0.45), k(0.62), s)));
    }
    tone = mul(tone, mix(one, k(0.16), soft(k(0.78), one, s)));
    c = mix3(c, by3(iris, tone), inside(sub(r, R)));
    c = mix3(c, rgb(0.006, 0.006, 0.008), inside(sub(r, mul(R, k(real ? 0.4 : 0.47)))));
    const spot = (dx: number, dy: number, half: number) => inside(sub(len(sub(ix, mul(R, k(dx))), sub(iy, mul(R, k(dy)))), mul(R, k(half))));
    c = mix3(c, rgb(0.95, 0.96, 1), mul(max(spot(-0.36, 0.42, real ? 0.13 : 0.23), mul(spot(0.34, -0.4, real ? 0.07 : 0.12), k(0.7))), one));
    wet = inside(gap);
  }

  const black: C = rgb(0.01, 0.01, 0.013);
  let cover: S;
  // The lids: what of the ball they cover, in the hull's paint.
  let lids: S = zero;
  let lean: [S, S] = [zero, zero];
  if (flat) cover = inside(sub(gap, k(edge)));
  else {
    lids = mul(inside(ball), sub(one, inside(gap)));
    const fold = line(sub(under, mul(h, k(0.2))), real ? 0.012 : 0.009);
    let lid = by3([ink.lid[0], ink.lid[1], ink.lid[2]], mix(k(0.62), one, soft(zero, mul(h, k(0.5)), max(under, over))));
    lid = by3(lid, sub(one, mul(fold, k(0.6))));
    if (real) {
      // Shutter leaves, a line every sixth of the eye.
      const leaf = div(under, mul(h, k(0.3)));
      const slat = abs(sub(sub(leaf, o.floor(leaf)), k(0.5)));
      lid = by3(lid, mix(k(0.55), one, sub(one, soft(k(0.43), k(0.5), slat))));
    }
    c = mix3(c, lid, lids);
    // A soft socket round it, then its ink.
    cover = inside(sub(ball, k(edge)));
  }
  const inkAt = flat ? line(gap, edge) : max(mul(line(gap, edge * 0.8), inside(sub(ball, k(edge)))), line(ball, edge));
  c = mix3(c, black, inkAt);
  if (!flat) {
    // The ball bulges; its lids do too.
    const bulge = k(real ? 0.95 : 0.6);
    lean = [mul(mul(ux, bulge), inside(ball)), mul(mul(div(qy, h), bulge), inside(ball))];
    wet = mul(wet, sub(one, inkAt));
  }
  if (real) {
    // The hull is let in round the eye.
    const rim = mul(soft(k(0.085), zero, ball), k(0.7));
    c = mix3(black, c, cover);
    cover = max(cover, rim);
  }

  // Shut: the lid drawn right down, in its own paint with a soft edge of ink, and a bold stroke across it, so it is read
  // over soot, seams and numbers alike.
  const bowed = sub(qy, mul(mul(e.bow, h), sub(k(0.6), mul(ux, ux))));
  const steep = mul(mul(k(2), mul(e.bow, h)), div(ux, w));
  const arc = max(div(abs(bowed), sqrt(add(one, mul(steep, steep)))), sub(abs(qx), w));
  const seg = (ax: S, ay: S, bx: S, by: S) => {
    const [dx, dy] = [sub(bx, ax), sub(by, ay)];
    const [vx, vy] = [sub(qx, ax), sub(qy, ay)];
    const t = sat(div(add(mul(vx, dx), mul(vy, dy)), add(mul(dx, dx), mul(dy, dy))));
    return len(sub(vx, mul(dx, t)), sub(vy, mul(dy, t)));
  };
  const a = mul(w, k(0.7));
  const n = mul(a, k(-1));
  const crossed = min(seg(n, n, a, a), seg(n, a, a, n));
  const t = mul(a, k(0.72));
  const screwed = min(seg(n, zero, a, t), seg(n, zero, a, mul(t, k(-1))));
  const away = mix(mix(arc, crossed, f.cross), screwed, f.tight);
  const drawn = outline(add(w, k(0.05)), add(mul(max(w, h), k(0.78)), k(0.03)));
  const down = by3([ink.lid[0], ink.lid[1], ink.lid[2]], mix(k(0.78), k(1.12), soft(mul(h, k(-0.7)), mul(h, k(0.5)), qy)));
  const shut = mix3(mix3(down, black, mul(line(drawn, edge * 0.7), k(0.8))), black, inside(sub(away, k(edge * 1.7))));
  c = mix3(shut, c, eye);
  cover = mix(inside(sub(drawn, k(edge * 0.7))), cover, eye);
  wet = mul(wet, eye);
  lean = [mul(lean[0], eye), mul(lean[1], eye)];

  // Lines round the eye: rings under it when it is tired, two beside it when it trembles.
  const round = (grown: number) => abs(outline(mul(w, k(grown)), mul(h, k(grown))));
  const ringed = mul(inside(sub(round(1.3), k(edge * 0.7))), mul(soft(k(-0.3), k(-0.45), div(qy, h)), soft(k(-0.75), k(-0.4), ux)));
  const beside = mul(max(inside(sub(round(1.32), k(edge * 0.7))), inside(sub(round(1.62), k(edge * 0.6)))), mul(soft(k(0.55), k(0.7), ux), soft(k(0.95), k(0.8), div(abs(qy), h))));
  const marks = max(mul(ringed, f.rings), mul(beside, f.tremble));
  c = mix3(c, black, mul(marks, sub(one, cover)));
  // Colour in the cheeks, soft, under all of it.
  const cheek = mul(mul(soft(one, k(0.15), len(div(sub(x, k(0.86)), k(0.3)), div(add(y, k(0.72)), k(0.2)))), k(0.75)), f.blush);
  const had = max(cover, marks);
  const all = max(had, cheek);
  c = mix3(rgb(0.85, 0.16, 0.16), c, div(had, max(all, k(1e-3))));
  return { colour: c, cover: all, wet, lean };
}

/** The whole face as a small picture, worked out on the processor: straight (not premultiplied) sRGB with its cover as
 * alpha, for a canvas. `width` by `height` pixels show `FACE_REACH` either way. */
export function facePicture(p: FacePose, style: FaceStyle, ink: FaceInk<number>, width: number, height: number): Uint8ClampedArray<ArrayBuffer> {
  const out = new Uint8ClampedArray(4 * width * height);
  const [rx, ry] = FACE_REACH;
  const px = (2 * rx) / width;
  const srgb = (v: number) => 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);
  const how = { cross: +(p.stroke === "cross"), tight: +(p.stroke === "tight"), rings: p.rings, tremble: p.tremble, blush: p.blush };
  for (let j = 0; j < height; j++) for (let i = 0; i < width; i++) {
    const x = ((i + 0.5) / width) * 2 * rx - rx;
    const side = x < 0 ? -1 : 1;
    const f = eyePaint(NUM_T, style, Math.abs(x), ry - ((j + 0.5) / height) * 2 * ry, px, side < 0 ? p.left : p.right, { ...how, look: [side * p.look[0], p.look[1]] }, ink);
    out.set([srgb(f.colour[0]), srgb(f.colour[1]), srgb(f.colour[2]), 255 * f.cover], 4 * (j * width + i));
  }
  return out;
}
