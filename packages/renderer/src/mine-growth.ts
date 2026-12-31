// A mine that grows with its base (Alex, 30 Dec 2026: "grow it as the base grows rather than that arbitrary time ... the
// bigger the base gets the deeper the hole"). A base's rooms say how much rock its pit has given; when rooms are added the
// pit is dug on by as much, and its tip is heaped on. It never reaches a building or a road that goes by: where there is no
// room to widen it is dug steeper, and then no farther. Rooms taken away fill nothing in. Pure numbers; metres east and
// north of the base's middle.
import type { PartsPalette } from "../../ui-contract/src/index.ts";
import { digReach, MINE_ROOM, movedBy, pitOf, tipOf, WAY_STOPS_M, type Dig } from "./base-digs.ts";
import { coveredBy, type BasePlan } from "./base-plan.ts";
import type { BuiltWay } from "./ship-build.ts";

/** Ground worked round one middle. */
export interface WorkedAt {
  east_m: number;
  north_m: number;
  digs: readonly Dig[];
}
export interface MineGrown {
  pit: Dig[];
  /** Its tip as it is now; absent where it has none. */
  tip?: Dig;
  /** The base's ways, those that ran to the old edge cut back to the new. */
  ways: BuiltWay[];
  /** There was no room for all of it. */
  short: boolean;
}

/** What is left clear between a mine and anything that stands, m, and half the width of a road. */
const CLEAR_M = 6;
const ROAD_HALF_M = 4;

/** The ground its rooms cover, m². */
export const floorOf = (plan: BasePlan, parts: ReadonlyMap<string, PartsPalette["parts"][number]>) => plan.rooms.reduce((t, r) => t + (parts.has(r.part) ? coveredBy(r, parts.get(r.part)!).length : 0), 0) * plan.cell_m ** 2;

/** The rock a pit has given for each square metre of the rooms of the base that dug it, m. */
export function minedFor(plan: BasePlan, pit: readonly Dig[], palette: PartsPalette): number {
  const floor = floorOf(plan, new Map(palette.parts.map((p) => [p.id, p])));
  return floor > 0 ? movedBy(pit) / floor : 0;
}

/** How many of a plan's rooms stand on each piece of worked ground, or reach over its edge; what none touches is left out. */
export function roomsOnDug(plan: Pick<BasePlan, "rooms" | "cell_m">, palette: PartsPalette, dug: readonly { name: string; east_m: number; north_m: number; r_m: number }[]): { name: string; rooms: number }[] {
  const parts = new Map(palette.parts.map((p) => [p.id, p]));
  const root = plan.rooms[0];
  if (!root) return [];
  const near = (v: number, c: number) => Math.max(v, Math.min(v + plan.cell_m, c));
  const on = (r: BasePlan["rooms"][number], d: (typeof dug)[number]) =>
    parts.has(r.part) && coveredBy(r, parts.get(r.part)!).some(([x, y]) => Math.hypot(near((x - root.e) * plan.cell_m, d.east_m) - d.east_m, near((y - root.n) * plan.cell_m, d.north_m) - d.north_m) < d.r_m);
  return dug.map((d) => ({ name: d.name, rooms: plan.rooms.filter((r) => on(r, d)).length })).filter((d) => d.rooms);
}

type Spot = readonly [number, number];
const apart = (a: Spot, b: Spot) => Math.hypot(a[0] - b[0], a[1] - b[1]);
/** How near a straight stretch comes to a spot. */
function nearest(a: Spot, b: Spot, c: Spot): number {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const t = Math.max(0, Math.min(1, ((c[0] - a[0]) * dx + (c[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
  return apart([a[0] + t * dx, a[1] + t * dy], c);
}
/** A way that comes in to a spot, cut off where it first gets within `r` of it; null where none of it is left. */
function cutBack(w: BuiltWay, c: Spot, r: number): BuiltWay | null {
  const back = apart(w.points[0]!, c) < apart(w.points.at(-1)!, c);
  const from = back ? [...w.points].reverse() : w.points;
  if (apart(from[0]!, c) <= r) return null;
  const out: [number, number][] = [from[0]!];
  for (let i = 1; i < from.length; i++) {
    const [a, b] = [from[i - 1]!, from[i]!];
    if (nearest(a, b, c) >= r) {
      out.push(b);
      continue;
    }
    // Where this stretch crosses the circle, on its way in.
    const [dx, dy, x, y] = [b[0] - a[0], b[1] - a[1], a[0] - c[0], a[1] - c[1]];
    const [p, q, s] = [dx * dx + dy * dy, x * dx + y * dy, x * x + y * y - r * r];
    const t = (-q - Math.sqrt(Math.max(0, q * q - p * s))) / p;
    out.push([a[0] + t * dx, a[1] + t * dy]);
    break;
  }
  return { ...w, points: back ? out.reverse() : out };
}

/**
 * The mine of a base that is `plan` now, dug on until it has given `mined_m` for each square metre of its rooms. `others` is
 * what else stands there, each with how far it reaches. Null where it is as big as its base already.
 */
export function grownMine(plan: BasePlan, palette: PartsPalette, others: readonly { east_m: number; north_m: number; reach_m: number }[], pit: WorkedAt, tip: WorkedAt | null, mined_m: number): MineGrown | null {
  const parts = new Map(palette.parts.map((p) => [p.id, p]));
  const [was, want] = [movedBy(pit.digs), mined_m * floorOf(plan, parts)];
  const root = plan.rooms[0];
  if (!root || !(want > 1.005 * was)) return null;
  const stands = [
    ...plan.rooms.filter((r) => parts.has(r.part)).flatMap((r) => coveredBy(r, parts.get(r.part)!)).map(([x, y]) => ({ at: [(x + 0.5 - root.e) * plan.cell_m, (y + 0.5 - root.n) * plan.cell_m] as Spot, r: 0.75 * plan.cell_m })),
    ...others.map((o) => ({ at: [o.east_m, o.north_m] as Spot, r: o.reach_m })),
  ];
  const at = (w: WorkedAt): Spot => [w.east_m, w.north_m];
  // A way that ends in the ground kept for this mine is its own and gives way; any other is gone round.
  const its = (w: BuiltWay, m: WorkedAt) => [w.points[0]!, w.points.at(-1)!].some((p) => apart(p, at(m)) < MINE_ROOM * digReach(m.digs) + 2 * WAY_STOPS_M);
  const mine = tip ? [pit, tip] : [pit];
  const passing = plan.ways.filter((w) => w.points.length > 1 && !mine.some((m) => its(w, m)));
  const room = (m: WorkedAt) =>
    Math.min(
      ...stands.map((s) => apart(s.at, at(m)) - s.r - CLEAR_M),
      ...passing.flatMap((w) => w.points.slice(1).map((p, i) => nearest(w.points[i]!, p, at(m)) - (w.half_m ?? ROAD_HALF_M))),
    );
  const between = tip ? apart(at(pit), at(tip)) - CLEAR_M : Infinity;
  const held = Math.max(digReach(pit.digs), Math.min(room(pit), between - (tip ? digReach(tip.digs) : 0)));
  const dug = pitOf(want, held);
  const now = movedBy(dug);
  if (now <= 1.005 * was) return null;
  let heap: Dig | undefined;
  if (tip) {
    const old = tip.digs[0]!;
    const more = tipOf(movedBy(tip.digs) * (now / was), Math.min(room(tip), between - digReach(dug)));
    heap = more.by_m > old.by_m ? more : old;
  }
  let ways: BuiltWay[] = plan.ways;
  for (const [m, digs] of [[pit, dug], ...(tip && heap ? [[tip, [heap]] as const] : [])] as [WorkedAt, Dig[]][]) {
    ways = ways.flatMap((w) => (w.points.length > 1 && its(w, m) ? (cutBack(w, at(m), digReach(digs) + WAY_STOPS_M - 0.01) ?? []) : w));
  }
  return { pit: dug, ...(heap ? { tip: heap } : {}), ways, short: now < 0.97 * want };
}
