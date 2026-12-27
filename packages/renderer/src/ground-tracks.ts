// Ground worn bare round what is built and between it: a yard about each founded thing, and a track joining the things of
// one camp. Nobody draws them: they follow from what stands there, so any base has them. Under rain they are mud (the
// weather's own wetness, gpu-ground.ts); on a dry or airless world, bare trodden ground. Pure numbers.
import type { BuiltWay } from "./ship-build.ts";

/** A strip of worn ground in site metres, from a to b, `r` its half width; a yard is a strip of no length. */
export interface WornStrip {
  ax: number;
  ay: number;
  bx: number;
  by: number;
  r: number;
  /** Wheels run on it: two ruts. Missing: they do, on any strip with a length. */
  ruts?: boolean;
}

/** What stands somewhere, as the tracks ask of it: where, how far its slab reaches, and whether people and craft come to it. */
export interface TrackEnd {
  at_m: readonly [number, number];
  radius_m: number;
  /** Its ways in, site metres: a track goes to the nearest rather than to its middle. */
  doors?: readonly (readonly [number, number])[];
  /** Ways laid out with it (BM1), from its own middle, metres: these serve in place of tracks worn by themselves. */
  ways?: readonly BuiltWay[];
}

/** The yard round a founded thing past its slab, a track's half width, and the longest track worn, m: a picture choice (fudge register, JD2-worn-ground). */
export const YARD_M = 5;
export const TRACK_HALF_M = 4.5;
export const TRACK_MAX_M = 400;
/** A slab narrower than this is a mast's foot, not a place: no yard and no track. */
export const PLACE_MIN_M = 5;
/** The most strips the ground draws at once: the nearest to the eye, where a base has more (`nearestWorn`). */
export const MAX_WORN = 24;
/** Half widths of the ways laid with a base, m: feet, one vehicle, two that pass. */
export const WAY_HALF_M: Record<BuiltWay["kind"], number> = { path: 1.1, track: 2.4, road: 4 };
/** A thing this near a way's bend or end is on it, m past its own reach. */
const ON_WAY_M = 14;

/** The worn ground about these things: a yard each, and the shortest set of tracks that joins every one within reach. */
export function wornGround(ends: readonly TrackEnd[]): WornStrip[] {
  const places = ends.filter((e) => e.radius_m >= PLACE_MIN_M).slice(0, 12);
  const out: WornStrip[] = places.map((e) => ({ ax: e.at_m[0], ay: e.at_m[1], bx: e.at_m[0], by: e.at_m[1], r: e.radius_m + YARD_M }));
  // The shortest tree (Prim): the nearest thing not yet joined, joined to the one it is nearest.
  const forked = new Set<readonly [number, number]>();
  // What the laid ways already reach is joined.
  const laid = ends.flatMap((e) => (e.ways ?? []).map((w) => ({ kind: w.kind, points: w.points.map(([x, y]): [number, number] => [x + e.at_m[0], y + e.at_m[1]]) })));
  const served = (e: TrackEnd) => (e.ways?.length ?? 0) > 0 || laid.some((w) => w.points.some((p) => Math.hypot(p[0] - e.at_m[0], p[1] - e.at_m[1]) < e.radius_m + ON_WAY_M));
  const joined = new Set<number>(places.flatMap((e, i) => (served(e) ? [i] : [])));
  for (const w of laid) for (let i = 1; i < w.points.length; i++) out.push({ ax: w.points[i - 1]![0], ay: w.points[i - 1]![1], bx: w.points[i]![0], by: w.points[i]![1], r: WAY_HALF_M[w.kind], ruts: w.kind === "track" });
  if (!joined.size && places.length) joined.add(0);
  for (;;) {
    let best: [number, number, number] | null = null;
    for (const i of joined)
      for (let j = 0; j < places.length; j++) {
        if (joined.has(j)) continue;
        const d = Math.hypot(places[i]!.at_m[0] - places[j]!.at_m[0], places[i]!.at_m[1] - places[j]!.at_m[1]);
        if (d <= TRACK_MAX_M && (!best || d < best[2])) best = [i, j, d];
      }
    if (!best) {
      // A second camp out of reach of the first starts its own tree.
      const next = places.findIndex((_, j) => !joined.has(j));
      if (next < 0) return out;
      joined.add(next);
      continue;
    }
    const [a, b] = [places[best[0]]!, places[best[1]]!];
    const nearest = (e: TrackEnd, to: readonly [number, number]) => [...(e.doors ?? [])].sort((p, q) => Math.hypot(p[0] - to[0], p[1] - to[1]) - Math.hypot(q[0] - to[0], q[1] - to[1]))[0] ?? e.at_m;
    const from = nearest(a, b.at_m);
    const to = nearest(b, from);
    out.push({ ax: from[0], ay: from[1], bx: to[0], by: to[1], r: TRACK_HALF_M });
    // A fork to each other way in, off the middle of the track.
    for (const [e, used] of [[a, from], [b, to]] as const)
      for (const d of e.doors ?? []) if (d !== used && !forked.has(d)) (forked.add(d), out.push({ ax: (from[0] + to[0]) / 2, ay: (from[1] + to[1]) / 2, bx: d[0], by: d[1], r: TRACK_HALF_M }));
    joined.add(best[1]);
  }
}

/** The strips drawn from where the eye is: all of them, or the nearest where there are more than the ground can draw. */
export function nearestWorn(worn: readonly WornStrip[], x: number, y: number): readonly WornStrip[] {
  if (worn.length <= MAX_WORN) return worn;
  return worn
    .map((s) => ({ s, d: offStrip(s, x, y) }))
    .sort((a, b) => a.d - b.d)
    .slice(0, MAX_WORN)
    .map((q) => q.s);
}

/** How far a point lies outside a strip, m (under 0: inside it). */
export function offStrip(s: WornStrip, x: number, y: number): number {
  const [dx, dy] = [s.bx - s.ax, s.by - s.ay];
  const l2 = dx * dx + dy * dy;
  const t = l2 > 0 ? Math.min(1, Math.max(0, ((x - s.ax) * dx + (y - s.ay) * dy) / l2)) : 0;
  return Math.hypot(x - s.ax - t * dx, y - s.ay - t * dy) - s.r;
}

/**
 * Where to stand to watch a landing at `at`: `back` metres off along the track that leaves it (an open line to the
 * place, whatever grows round it); null where no track does.
 */
export function standOnTrack(worn: readonly WornStrip[], at: readonly [number, number], back: number): [number, number] | null {
  for (const s of worn) {
    const l = Math.hypot(s.bx - s.ax, s.by - s.ay);
    if (!(l > 0)) continue;
    for (const [x, y, ux, uy] of [[s.ax, s.ay, (s.bx - s.ax) / l, (s.by - s.ay) / l], [s.bx, s.by, (s.ax - s.bx) / l, (s.ay - s.by) / l]] as const)
      if (Math.hypot(x - at[0], y - at[1]) < 12) {
        const d = Math.min(back, l * 0.6);
        return [x + ux * d, y + uy * d];
      }
  }
  return null;
}

/**
 * How far back along a line to stand so that a craft on a raised deck is seen over the deck's edge, metres. From
 * `back` it goes on back until four fifths of the craft's height shows, or to `most` times as far, and then the best
 * of those. `eye_z` is an eye's height standing that far back; `foot_z` the craft's foot, `high_m` its height, and
 * `rim_m` how far the deck reaches from it (0: it stands on the ground, and nothing is in the way).
 */
export function standToSee(back: number, eye_z: (back: number) => number, foot_z: number, high_m: number, rim_m: number, most = 2.5): number {
  if (!(rim_m > 0) || !(high_m > 0)) return back;
  let best = back;
  let most_seen = -Infinity;
  for (let k = 1; k <= most + 1e-9; k += 0.125) {
    const d = back * k;
    if (d <= rim_m) continue;
    const under = foot_z - eye_z(d);
    // The line of sight that grazes the edge meets the craft this far up it.
    const seen = under <= 0 ? 1 : 1 - (under * (d / (d - rim_m)) - under) / high_m;
    if (seen >= 0.8) return d;
    if (seen > most_seen + 1e-6) [most_seen, best] = [seen, d];
  }
  return best;
}
