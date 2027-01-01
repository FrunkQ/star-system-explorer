// The Ground level's Chart 2D (CF1; Alex, 19 Dec 2026: "a contour map with crosses and markers to indicate formations
// and peaks... Like a real map"; 1 Jan 2027: "the terrain lines are perhaps black and you use the every fifth one in the
// brownish color"). Everything is read from a ground patch the kernel already gave: height lines at one round step,
// every fifth an index line with its height written on it, shores, and crosses on the tops. Nothing is made up between
// the patch's points: they are joined smoothly (Catmull-Rom), as a drawn map's lines are. Pure numbers; x runs east and
// y south from the sheet's top left corner, each 0 to 1.
import { march } from "./globe-wire.ts";
import type { Patch } from "./surface-patch.ts";

/** Every so many height lines one is an index line. */
export const INDEX_EVERY = 5;
/** About how many height lines the sheet holds between its lowest and highest ground. */
const LINES = 24;
/** Points across the sheet the lines are followed on. */
const ACROSS = 241;

/** What of a patch a sheet shows: its middle from the patch's own, and its half width and half height, metres. */
export interface SheetFrame {
  x: number;
  y: number;
  half_x: number;
  half_y: number;
}

export interface ContourSheet {
  /** Metres between two lines. */
  step_m: number;
  /** Segments, two points each (x, y, x, y). */
  lines: Float32Array;
  index: Float32Array;
  shore: Float32Array;
  /** An index line's height written on it, lying along it. */
  labels: { x: number; y: number; turn_deg: number; height_m: number }[];
  /** Tops worth a cross, the one that stands out most first. */
  tops: { x: number; y: number; height_m: number }[];
}

/** The round step (1, 2 or 5 times a power of ten, metres) that draws a range of heights in about `LINES` lines. */
export function contourStep(range_m: number): number {
  const want = Math.max(1, range_m / LINES);
  let p = 1;
  while (10 * p <= want) p *= 10;
  return [p, 2 * p, 5 * p, 10 * p].find((s) => s >= want)!;
}

/** A patch's field at a place (metres east and north of its middle), joined smoothly between its points. */
export function patchReader(p: Patch, f: Float32Array): (x: number, y: number) => number {
  const at = (i: number, j: number) => f[Math.max(0, Math.min(p.n - 1, j)) * p.n + Math.max(0, Math.min(p.n - 1, i))]!;
  const curve = (a: number, b: number, c: number, d: number, t: number) => b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
  return (x, y) => {
    const fi = Math.max(0, Math.min(p.n - 1, ((x + p.half_m) / (2 * p.half_m)) * (p.n - 1)));
    const fj = Math.max(0, Math.min(p.n - 1, ((y + p.half_m) / (2 * p.half_m)) * (p.n - 1)));
    const i = Math.floor(fi);
    const j = Math.floor(fj);
    const row = (q: number) => curve(at(i - 1, q), at(i, q), at(i + 1, q), at(i + 2, q), fi - i);
    return curve(row(j - 1), row(j), row(j + 1), row(j + 2), fj - j);
  };
}

/** The sheet's lines, labels and tops. */
export function contourSheet(p: Patch, frame: SheetFrame): ContourSheet {
  const s = ACROSS;
  const ground = patchReader(p, p.height_m);
  const floor = patchReader(p, p.floor_m);
  const height = new Float32Array(s * s);
  const depth = new Float32Array(s * s);
  let lo = Infinity;
  let hi = -Infinity;
  for (let j = 0; j < s; j++)
    for (let i = 0; i < s; i++) {
      const x = frame.x + ((2 * i) / (s - 1) - 1) * frame.half_x;
      const y = frame.y + (1 - (2 * j) / (s - 1)) * frame.half_y;
      const k = j * s + i;
      const h = ground(x, y);
      height[k] = h;
      depth[k] = h - floor(x, y);
      if (depth[k]! > WET_M) continue;
      lo = Math.min(lo, h);
      hi = Math.max(hi, h);
    }
  const step_m = contourStep(hi > lo ? hi - lo : 1);
  const at = (x: number, y: number) => [x / (s - 1), y / (s - 1)];
  const lines: number[] = [];
  const index: number[] = [];
  const shore: number[] = [];
  const labels: ContourSheet["labels"] = [];
  if (hi > lo)
    for (let n = Math.ceil(lo / step_m); n * step_m <= hi; n++) {
      const to: number[] = [];
      march(s, (k) => (depth[k]! > WET_M ? NaN : height[k]!), n * step_m, at, to);
      const isIndex = n % INDEX_EVERY === 0;
      const all = isIndex ? index : lines;
      for (const v of to) all.push(v);
      if (isIndex) label(to, n * step_m, labels);
    }
  march(s, (k) => depth[k]!, WET_M, at, shore);
  return { step_m, lines: new Float32Array(lines), index: new Float32Array(index), shore: new Float32Array(shore), labels, tops: topsOf(height, depth, s, step_m) };
}

/** Deeper liquid than this over the ground is drawn as liquid, metres. */
export const WET_M = 0.5;
/** Labels and crosses keep this far apart, in sheet widths, and off the sheet's edge. */
const APART = 0.14;
const EDGE = 0.04;
const inside = (x: number, y: number) => x > EDGE && x < 1 - EDGE && y > EDGE && y < 1 - EDGE;

/** One height written on its line, at the first place clear of the heights already written. */
function label(seg: readonly number[], height_m: number, labels: ContourSheet["labels"]): void {
  let put = 0;
  for (let q = 0; q + 3 < seg.length && put < 2; q += 4) {
    const [ax, ay, bx, by] = [seg[q]!, seg[q + 1]!, seg[q + 2]!, seg[q + 3]!];
    const [x, y] = [(ax + bx) / 2, (ay + by) / 2];
    if (!inside(x, y) || labels.some((l) => Math.hypot(l.x - x, l.y - y) < APART)) continue;
    // Upright enough to read: never upside down.
    let turn = (Math.atan2(by - ay, bx - ax) * 180) / Math.PI;
    if (turn > 90) turn -= 180;
    if (turn <= -90) turn += 180;
    labels.push({ x, y, turn_deg: turn, height_m });
    put++;
  }
}

/** The tops: points higher than all round them, by how far they stand over the lowest ground near, spaced apart. */
function topsOf(height: Float32Array, depth: Float32Array, s: number, step_m: number): ContourSheet["tops"] {
  const R = 6;
  const found: { x: number; y: number; height_m: number; over: number }[] = [];
  for (let j = R; j < s - R; j++)
    for (let i = R; i < s - R; i++) {
      const k = j * s + i;
      const h = height[k]!;
      if (depth[k]! > WET_M) continue;
      let low = h;
      let top = true;
      for (let b = -R; b <= R && top; b++)
        for (let a = -R; a <= R; a++) {
          const o = height[k + b * s + a]!;
          if (o > h || (o === h && (b < 0 || (b === 0 && a < 0)))) {
            top = false;
            break;
          }
          low = Math.min(low, o);
        }
      if (top && h - low >= step_m) found.push({ x: i / (s - 1), y: j / (s - 1), height_m: h, over: h - low });
    }
  found.sort((a, b) => b.over - a.over || a.x - b.x);
  const out: ContourSheet["tops"] = [];
  for (const { over: _o, ...t } of found) if (out.length < 12 && inside(t.x, t.y) && !out.some((q) => Math.hypot(q.x - t.x, q.y - t.y) < APART)) out.push(t);
  return out;
}
