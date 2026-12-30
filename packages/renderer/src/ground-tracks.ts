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
  /** The ground it covers where that is not one round slab, site metres: a yard about each disc of it. */
  ground?: readonly { x: number; y: number; r: number }[];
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
  const out: WornStrip[] = places.flatMap((e) => (e.ground?.length ? e.ground : [{ x: e.at_m[0], y: e.at_m[1], r: e.radius_m }]).map((g) => ({ ax: g.x, ay: g.y, bx: g.x, by: g.y, r: g.r + YARD_M })));
  // The shortest tree (Prim): the nearest thing not yet joined, joined to the one it is nearest.
  const forked = new Set<readonly [number, number]>();
  // What the laid ways already reach is joined.
  const laid = ends.flatMap((e) => (e.ways ?? []).map((w) => ({ kind: w.kind, half_m: w.half_m ?? WAY_HALF_M[w.kind], points: w.points.map(([x, y]): [number, number] => [x + e.at_m[0], y + e.at_m[1]]) })));
  const served = (e: TrackEnd) => (e.ways?.length ?? 0) > 0 || laid.some((w) => w.points.some((p) => Math.hypot(p[0] - e.at_m[0], p[1] - e.at_m[1]) < e.radius_m + ON_WAY_M));
  const joined = new Set<number>(places.flatMap((e, i) => (served(e) ? [i] : [])));
  for (const w of laid) for (let i = 1; i < w.points.length; i++) out.push({ ax: w.points[i - 1]![0], ay: w.points[i - 1]![1], bx: w.points[i]![0], by: w.points[i]![1], r: w.half_m, ruts: w.kind === "track" });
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

/** The most discs one thing's ground is covered with, and how much of a disc's ground halving it has to save to be worth it. */
const DISCS = { most: 8, saves: 0.35 } as const;
/**
 * A few discs that cover these outlines and little else: one where they stand together, more where they are spread or lie in
 * a line, so ground well away from every one of them is left as it was.
 */
export function discsOver(outlines: readonly (readonly (readonly [number, number])[])[]): { at: [number, number]; r: number }[] {
  type Group = { of: typeof outlines; at: [number, number]; r: number };
  const box = (pts: readonly (readonly [number, number])[], k: 0 | 1): [number, number] => pts.reduce<[number, number]>((b, p) => [Math.min(b[0], p[k]), Math.max(b[1], p[k])], [Infinity, -Infinity]);
  const round = (of: typeof outlines): Group => {
    const pts = of.flat();
    const at = ([0, 1] as const).map((k) => box(pts, k)).map(([a, b]) => (a + b) / 2) as [number, number];
    return { of, at, r: pts.reduce((r, p) => Math.max(r, Math.hypot(p[0] - at[0], p[1] - at[1])), 0) };
  };
  /** The best cut of a group in two across either way, and the ground it saves, m². */
  const cut = (g: Group): { two: [Group, Group]; saves: number } | null => {
    let best: { two: [Group, Group]; saves: number } | null = null;
    for (const k of [0, 1] as const) {
      const mid = (o: (typeof outlines)[number]) => box(o, k).reduce((a, b) => a + b) / 2;
      const by = [...g.of].sort((a, b) => mid(a) - mid(b));
      for (let i = 1; i < by.length; i++) {
        const two: [Group, Group] = [round(by.slice(0, i)), round(by.slice(i))];
        const saves = g.r ** 2 - two[0].r ** 2 - two[1].r ** 2;
        if (!best || saves > best.saves) best = { two, saves };
      }
    }
    return best && best.saves > DISCS.saves * g.r ** 2 ? best : null;
  };
  const some = outlines.filter((o) => o.length);
  if (!some.length) return [];
  let out = [{ g: round(some), cut: cut(round(some)) }];
  while (out.length < DISCS.most) {
    const next = out.reduce((a, b) => ((b.cut?.saves ?? 0) > (a.cut?.saves ?? 0) ? b : a));
    if (!next.cut) break;
    out = [...out.filter((o) => o !== next), ...next.cut.two.map((g) => ({ g, cut: cut(g) }))];
  }
  return out.map(({ g }) => ({ at: g.at, r: g.r }));
}

/** One straight run of a vehicle's ruts in site metres: from a to b, the ruts `apart` to each side of it. */
export interface RutRun {
  ax: number;
  ay: number;
  bx: number;
  by: number;
  /** Half the way between the two ruts, half a rut's flat floor, how far its side runs, and how deep it is, m. */
  apart: number;
  half: number;
  side: number;
  depth: number;
}
/** Runs drawn at once, in groups that each ask nothing of ground outside their own circle: the nearest groups to the eye. */
export const RUTS_IN_GROUP = 8;
export const RUT_GROUPS = 12;
export interface RutGroup {
  x: number;
  y: number;
  r: number;
  runs: readonly RutRun[];
}
/** Runs in the order they were driven, as groups with a circle round each: a group is one vehicle's, without a break. */
export function rutGroups(runs: readonly RutRun[]): RutGroup[] {
  const out: RutGroup[] = [];
  const goesOn = (a: RutRun, b: RutRun) => Math.hypot(b.ax - a.bx, b.ay - a.by) < 0.5 && a.apart === b.apart && a.half === b.half && a.side === b.side && a.depth === b.depth;
  for (let i = 0, k = 1; i < runs.length; i = k++) {
    while (k < runs.length && k - i < RUTS_IN_GROUP && goesOn(runs[k - 1]!, runs[k]!)) k++;
    const own = runs.slice(i, k);
    const [xs, ys] = [own.flatMap((r) => [r.ax, r.bx]), own.flatMap((r) => [r.ay, r.by])];
    const [x, y] = [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
    const wide = Math.max(...own.map((r) => r.apart + r.half + r.side));
    out.push({ x, y, r: Math.max(...xs.map((v, k) => Math.hypot(v - x, ys[k]! - y))) + wide, runs: own });
  }
  return out;
}
/** The groups drawn from where the eye is: all of them, or the nearest. */
export function nearestRuts(groups: readonly RutGroup[], x: number, y: number): readonly RutGroup[] {
  if (groups.length <= RUT_GROUPS) return groups;
  const off = (g: RutGroup) => Math.hypot(g.x - x, g.y - y) - g.r;
  return [...groups].sort((a, b) => off(a) - off(b)).slice(0, RUT_GROUPS);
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
 * Where a camera on the ground stands to watch a craft come down at `at` along `heading` (unit): on the bare yard about
 * the place, near its far edge, so the craft comes toward it over open ground and no crown hangs between. `deck_m`: the
 * raised pad's own radius, stood on where there is one, since its edge would hide the craft from the ground beside it.
 * Null where the place has no yard as wide as `least` metres.
 */
export function standToWatch(worn: readonly WornStrip[], at: readonly [number, number], heading: readonly [number, number], least: number, deck_m?: number): [number, number] | null {
  const yard = worn.find((s) => s.ax === s.bx && s.ay === s.by && Math.hypot(s.ax - at[0], s.ay - at[1]) < Math.min(12, s.r));
  if (!yard) return null;
  const r = (deck_m ?? yard.r) - EDGE_M;
  const l = Math.hypot(heading[0], heading[1]);
  if (!(r >= least) || !(l > 0)) return null;
  // A little off its line: head on, a craft shows only its nose.
  const [c, s] = [Math.cos(OFF_LINE), Math.sin(OFF_LINE)];
  const [ux, uy] = [heading[0] / l, heading[1] / l];
  return [yard.ax + r * (ux * c - uy * s), yard.ay + r * (ux * s + uy * c)];
}
const OFF_LINE = 0.6;

/** Kept from the deck's edge and from the craft's side where one stands on the deck beside it, metres. */
const EDGE_M = 1.5;
const BESIDE_M = 4;

/**
 * Where to stand on a deck beside a craft lying along it (nose to +x), from the craft's middle, metres: near the edge,
 * three quarters on from the nose, on the side `toward` lies. Null where the deck leaves no room: a raised deck's edge
 * hides a low craft from the ground beside it, and a craft too wide to stand beside is tall enough to be seen from there.
 */
export function standOnDeck(deck_m: number, half_wide_m: number, toward: number): [number, number] | null {
  const r = deck_m - EDGE_M;
  const y = r * Math.sin(Math.PI / 3);
  if (!(y - half_wide_m >= BESIDE_M)) return null;
  return [r * 0.5, toward < 0 ? -y : y];
}
