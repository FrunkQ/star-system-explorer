// A set of built things round a dam (pack `groups`, `dam`): the wall itself, found by the kernel on the river nearest
// the set, the ground each thing by it stands on, levelled as people would level it, and the ground down the valley
// that a storm over the wall floods. The ground is read, never changed: what is dug and filled comes back as
// groundworks to write in the record.
import { basinShape, damShape, damThrough, lakeSide, spotBeside, type Dam, type DesignGroup, type GroundShape, type GroundSpot, type ViewSession } from "../../ui-contract/src/index.ts";
import type { River } from "./ground-rivers.ts";
import { metresFrom, nearestOn, reachesOf } from "./settle-set.ts";

type Thing = DesignGroup["things"][number];
/** What is levelled where a thing names no width, m, and the way left round the pad below the dam. */
const LEVEL_M = 20;
/** A pad's middle lies this share of its width beyond the wall's end: half dug into the hill, half built out from it. */
const INTO_THE_HILL = 0.5;
/** The thing below the dam stands this far down the river from the wall's middle, m, past what the spillway throws. */
const BELOW_M = 90;
/** A pad below the dam lies this far over the river's bank, clear of an ordinary flood, m. */
const OVER_THE_BANK_M = 3;
const LEVEL_SIDE = 0.6;
/** The storm whose flood says where the flood plain is: a soaking tropical one, over closed woods. */
const PLAIN_STORM_MM_DAY = 60;
/** How deep that flood stands over the ground levelled for a thing there, where the thing does not say, m. */
const FLOOD_DEEP_M = 2.5;

export interface DamWork {
  name: string;
  kind: string;
  shape: GroundShape;
  /** Passed off as a natural feature, under this name ("" for none). */
  natural?: string;
}

/** Two things on the flood plain nearer each other than this in the set keep to each other, the second laid out from the first, m. */
export const BESIDE_M = 400;
/** The made-up track between two such: half as wide as this, and its bank out to this, m. */
const TRACK_HALF_M = 4;
const TRACK_SIDE_M = 20;
/** A place so many metres east and north of another as the set is drawn, turned as that one is. */
export function laidFrom(home: GroundSpot, radius_m: number, x: number, y: number): GroundSpot {
  const f = ((home.faces_deg ?? 0) * Math.PI) / 180;
  return { ...spotBeside(home, radius_m, x * Math.cos(f) + y * Math.sin(f), -x * Math.sin(f) + y * Math.cos(f)), faces_deg: home.faces_deg ?? 0 };
}

/** The same place, moved straight back from the nearest river until its made-up ground, `wide` m out from its middle, leaves the channel and its banks as they were. */
function offTheRiver(at: GroundSpot, wide: number, rivers: readonly River[], radius_m: number): GroundSpot {
  const near = reachesOf(rivers, at, radius_m)
    .map((r) => ({ r, n: nearestOn(r, 0, 0) }))
    .sort((p, q) => p.n.d - p.r.half_m - (q.n.d - q.r.half_m))[0];
  const short_m = near ? near.r.half_m + wide - near.n.d : 0;
  if (!near || !(short_m > 0) || near.n.d < 1) return at;
  return { ...spotBeside(at, radius_m, (-near.n.x / near.n.d) * short_m, (-near.n.y / near.n.d) * short_m), faces_deg: at.faces_deg ?? 0 };
}

/** Where the things round a dam go, what is built and dug there, and which way the valley runs. */
export interface RoundDam {
  /** The things at the wall, below it and on the flood plain. */
  spots: Map<Thing, GroundSpot>;
  works: DamWork[];
  /** Up the valley, as metres east and north for each metre. */
  up: [number, number];
}

/** How far down the river from the wall a thing on the flood plain goes, m: as far as it is from the thing at the wall's end. */
function downRiver(t: Thing, things: readonly Thing[]): number {
  const w = things.find((q) => q.near === "dam");
  return Math.hypot(t.east_m - (w?.east_m ?? 0), t.north_m - (w?.north_m ?? 0));
}

/** Degrees clockwise from north, of a way given east and north. */
const bearing = ([e, n]: readonly [number, number]) => Math.round((((Math.atan2(e, n) * 180) / Math.PI + 360) % 360) * 10) / 10;

export function roundDam(dam: Dam, want: NonNullable<DesignGroup["dam"]>, things: readonly Thing[], rivers: readonly River[], radius_m: number): RoundDam {
  const foot: GroundSpot = { lat_deg: dam.foot[0], lon_deg: dam.foot[1] };
  const xy = (p: readonly [number, number]) => metresFrom(foot, { lat_deg: p[0], lon_deg: p[1] }, radius_m);
  const ends = [xy(dam.wall[0]!), xy(dam.wall[dam.wall.length - 1]!)] as const;
  const l = Math.hypot(ends[1][0] - ends[0][0], ends[1][1] - ends[0][1]) || 1;
  const along: [number, number] = [(ends[1][0] - ends[0][0]) / l, (ends[1][1] - ends[0][1]) / l];
  // The lake lies to the left of the line where `lakeSide` is 1: up the valley is to its left.
  const s = lakeSide(dam, radius_m);
  const up: [number, number] = [-along[1] * s, along[0] * s];
  // The set's own end is the one on the right looking up the valley: the set is turned with the river, never mirrored.
  const out: [number, number] = [up[1], -up[0]];
  const [near, far] = s > 0 ? [ends[1], ends[0]] : [ends[0], ends[1]];
  const faces_deg = bearing(up);
  const at = (x: number, y: number): GroundSpot => ({ ...spotBeside(foot, radius_m, x, y), faces_deg });
  const spots = new Map<Thing, GroundSpot>();
  const flood_m = new Map<Thing, number>();
  const works: DamWork[] = [{ name: want.name, kind: "dam", shape: damShape(dam, want.freeboard_m) }];
  const basin = want.basin && basinShape(dam, radius_m, want.basin);
  if (basin) works.push({ name: `${want.name} basin`, kind: "reservoir basin", shape: basin });
  for (const t of things) {
    const wide = t.level_m ?? LEVEL_M;
    let spot: GroundSpot;
    let to_m = dam.crest_m;
    let by: Thing | undefined;
    if (t.near === "dam") spot = at(near[0] + out[0] * wide * INTO_THE_HILL, near[1] + out[1] * wide * INTO_THE_HILL);
    else if (t.near === "dam's far end") spot = at(far[0] - out[0] * wide * INTO_THE_HILL, far[1] - out[1] * wide * INTO_THE_HILL);
    else if (t.near === "below the dam") {
      const [px, py] = [-up[0] * (BELOW_M + wide), -up[1] * (BELOW_M + wide)];
      const n = reachesOf(rivers, foot, radius_m)
        .map((r) => ({ r, n: nearestOn(r, px, py) }))
        .sort((p, q) => p.n.d - q.n.d)[0];
      // No river read there: beside the foot of the wall, on its own ground.
      const [rx, ry, off] = n ? [n.n.x, n.n.y, n.r.half_m + wide] : [px, py, 0];
      spot = at(rx + out[0] * off, ry + out[1] * off);
      to_m = (n?.r.bank_m ?? dam.foot_m) + OVER_THE_BANK_M;
    } else if (t.near === "flood plain") {
      const down_m = downRiver(t, things);
      // Beside one already there it goes by that one and not by the flood's own steps down the river, which are hundreds of metres
      // apart: the base and its pad were laid 650 m from each other and neither could be seen from the other (2 Jan 2027).
      by = [...flood_m.keys()].find((q) => Math.hypot(t.east_m - q.east_m, t.north_m - q.north_m) <= BESIDE_M);
      const c = [...(dam.flood?.spill?.cuts ?? [])].sort((a, b) => Math.abs(a.along_m - down_m) - Math.abs(b.along_m - down_m))[0];
      if (!c) continue;
      flood_m.set(t, by ? flood_m.get(by)! : c.level_m);
      // At the flood's edge on the set's own side, which is on the left looking down the valley: half dug into the hill.
      const [m, e] = [xy(c.at), xy(c.left)];
      const d = Math.hypot(e[0] - m[0], e[1] - m[1]) || 1;
      const [ex, ey] = [(e[0] - m[0]) / d, (e[1] - m[1]) / d];
      if (by) spot = offTheRiver(laidFrom(spots.get(by)!, radius_m, t.east_m - by.east_m, t.north_m - by.north_m), wide, rivers, radius_m);
      else spot = { ...spotBeside(foot, radius_m, e[0] + ex * wide * INTO_THE_HILL, e[1] + ey * wide * INTO_THE_HILL), faces_deg: bearing([m[0] - e[0], m[1] - e[1]]) };
      to_m = flood_m.get(t)! - (t.flood_deep_m ?? FLOOD_DEEP_M);
    } else continue;
    spots.set(t, spot);
    works.push({ name: `${t.name} ground`, kind: "levelled ground", shape: { line: [[spot.lat_deg, spot.lon_deg]], half_width_m: wide, side_m: Math.max(4, wide * LEVEL_SIDE), change: { to_m: [to_m] } } });
    if (by) {
      // A walk from one to the other: they stand over the flood on ground of their own, with a hollow between them 15 m deep.
      const [q, m] = [spots.get(by)!, metresFrom(spots.get(by)!, spot, radius_m)];
      const [gone, far_m] = [by.level_m ?? LEVEL_M, Math.hypot(m[0], m[1])];
      const ends = [gone - TRACK_HALF_M, far_m - wide + TRACK_HALF_M].map((d) => spotBeside(q, radius_m, (m[0] / far_m) * d, (m[1] / far_m) * d));
      if (far_m > gone + wide)
        works.push({
          name: `${by.name} to ${t.name}`,
          kind: "track",
          shape: { line: ends.map((e): [number, number] => [e.lat_deg, e.lon_deg]), half_width_m: TRACK_HALF_M, side_m: TRACK_SIDE_M, change: { to_m: [flood_m.get(by)! - (by.flood_deep_m ?? FLOOD_DEEP_M), to_m] } },
        });
    }
  }
  return { spots, works, up };
}

/** The dam on the river at a place, and the things of a set round it; or why there is none. */
export async function settleDam(k: Pick<ViewSession, "readDams">, system: string, body: string, radius_m: number, river: GroundSpot, group: Pick<DesignGroup, "dam" | "things">, rivers: readonly River[]): Promise<({ dam: Dam } & RoundDam) | { why: string }> {
  const want = group.dam!;
  const down = group.things.filter((t) => t.near === "flood plain").map((t) => downRiver(t, group.things));
  const r = await damThrough(k, { system, body }, [river.lat_deg, river.lon_deg], want.height_m, radius_m, {
    ...(want.freeboard_m !== undefined ? { freeboard_m: want.freeboard_m } : {}),
    // Past the furthest of them.
    ...(down.length ? { storm: { rain_mm_day: PLAIN_STORM_MM_DAY, woods: 1, run_m: Math.max(3000, 1.5 * Math.max(...down)) } } : {}),
  });
  if (!r.dam?.lake) return { why: r.why || "a wall there holds nothing back" };
  return { dam: r.dam, ...roundDam(r.dam, want, group.things, rivers, radius_m) };
}
