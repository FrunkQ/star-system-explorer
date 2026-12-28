// Block lettering as four-sided strokes, for what is painted on a hull (part-form.ts): shapes, not a font file and not a
// picture, so a letter ten metres tall has clean edges and costs a few dozen triangles.

/** A letter's width for a height of 1. */
export const GLYPH_WIDE = 0.62;
type P = [number, number];
export type Quad = [P, P, P, P];

const T = 0.17;
const W = GLYPH_WIDE;
const box = (x: number, y: number, w: number, h: number): Quad => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
const L = box(0, 0, T, 1);
const R = box(W - T, 0, T, 1);
const top = box(T, 1 - T, W - T, T);
const foot = box(T, 0, W - T, T);
const mid = box(T, 0.5 - T / 2, W - 2 * T, T);
const inner = (q: Quad): Quad => box(q[0][0], q[0][1], W - 2 * T, T);
const slope = (x0: number, y0: number, x1: number, y1: number, w = T * 1.15): Quad => [[x0, y0], [x0 + w, y0], [x1 + w, y1], [x1, y1]];
const S = W - T * 1.15;

const GLYPHS: Record<string, Quad[]> = {
  A: [L, R, inner(top), box(T, 0.36, W - 2 * T, T)],
  B: [L, inner(top), inner(foot), mid, box(W - T, 0.06, T, 0.4), box(W - T, 0.54, T, 0.4)],
  C: [L, top, foot],
  D: [L, inner(top), inner(foot), box(W - T, 0.09, T, 0.82)],
  E: [L, top, foot, box(T, 0.5 - T / 2, W - 1.6 * T, T)],
  F: [L, top, box(T, 0.5 - T / 2, W - 1.6 * T, T)],
  G: [L, top, foot, box(W - T, T, T, 0.4), box(W * 0.52, 0.4, W * 0.48 - T, T)],
  H: [L, R, mid],
  I: [box((W - T) / 2, 0, T, 1)],
  J: [R, inner(foot), box(0, 0, T, 0.35)],
  K: [L, slope(T * 0.7, 0.45, S, 1), slope(S, 0, T, 0.6)],
  L: [L, foot],
  M: [L, R, slope(W / 2 - T * 0.55, 0.35, T * 0.2, 1, T), slope(W / 2 - T * 0.45, 0.35, W - T * 1.2, 1, T)],
  N: [L, R, slope(S, 0, 0, 1)],
  O: [L, R, inner(top), inner(foot)],
  P: [L, inner(top), mid, box(W - T, 0.5 - T / 2, T, 0.5 + T / 2)],
  Q: [L, R, inner(top), inner(foot), slope(S, -0.08, W * 0.45, 0.26)],
  R: [L, inner(top), mid, box(W - T, 0.5 - T / 2, T, 0.5 + T / 2), slope(S, 0, W * 0.3, 0.45)],
  S: [inner(top), inner(foot), mid, box(0, 0.5 - T / 2, T, 0.5 + T / 2), box(W - T, 0, T, 0.5 + T / 2), box(0, 0, T, 0.26), box(W - T, 0.74, T, 0.26)],
  T: [box((W - T) / 2, 0, T, 1 - T), box(0, 1 - T, W, T)],
  U: [L, R, inner(foot)],
  V: [slope(W / 2 - T * 0.57, 0, 0, 1), slope(W / 2 - T * 0.57, 0, S, 1)],
  W: [L, R, slope(T * 0.2, 0, W / 2 - T * 0.55, 0.65, T), slope(W - T * 1.2, 0, W / 2 - T * 0.45, 0.65, T)],
  X: [slope(0, 0, S, 1), slope(S, 0, 0, 1)],
  Y: [box((W - T) / 2, 0, T, 0.5), slope((W - T) / 2, 0.45, 0, 1), slope((W - T) / 2, 0.45, S, 1)],
  Z: [box(0, 1 - T, W, T), box(0, 0, W, T), slope(0, T, S, 1 - T)],
  "0": [L, R, inner(top), inner(foot)],
  "1": [box((W - T) / 2, 0, T, 1), slope(W * 0.12, 0.72, (W - T) / 2, 1)],
  "2": [box(0, 1 - T, W, T), box(0, 0, W, T), box(0, 0.5 - T / 2, W, T), box(W - T, 0.5, T, 0.4), box(0, 0.1, T, 0.4)],
  "3": [box(0, 1 - T, W, T), box(0, 0, W, T), box(T, 0.5 - T / 2, W - T, T), R],
  "4": [box(0, 0.4, T, 0.6), box(T, 0.4, W - 2 * T, T), R],
  "5": [box(0, 1 - T, W, T), box(0, 0, W, T), box(0, 0.5 - T / 2, W, T), box(0, 0.5, T, 0.4), box(W - T, 0.1, T, 0.4)],
  "6": [L, inner(top), inner(foot), mid, box(W - T, 0, T, 0.5 + T / 2)],
  "7": [box(0, 1 - T, W, T), slope(W * 0.15, 0, S, 1 - T)],
  "8": [L, R, inner(top), inner(foot), mid],
  "9": [R, inner(top), inner(foot), mid, box(0, 0.5 - T / 2, T, 0.5 + T / 2)],
  "-": [box(T, 0.5 - T / 2, W - 2 * T, T)],
  ".": [box((W - T) / 2, 0, T, T)],
};

/** A letter's strokes in a box GLYPH_WIDE by 1, its foot at 0; none for a space or a letter it does not have. */
export function glyph(ch: string): readonly Quad[] {
  return GLYPHS[ch] ?? [];
}
