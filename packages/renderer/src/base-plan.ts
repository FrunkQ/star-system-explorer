// A base as a floor plan (BM1): rooms on a grid of square cells, and the same rooms as a build recipe (ship-build.ts).
// The base maker lays rooms out here, and the hand plan (FloorPlan.svelte) moves them about here, so a generated base
// and one put together by hand are the same thing. Pure numbers. East and north in cells; a room's place is its middle.
import type { Part, PartsPalette } from "../../ui-contract/src/index.ts";
import { isRoom } from "./room-pieces.ts";
import type { BuildRecipe, BuiltPart, BuiltWay } from "./ship-build.ts";

/** One room on the plan. */
export interface PlanRoom {
  key: string;
  part: string;
  /** Its middle, in cells east and north. */
  e: number;
  n: number;
  /** 0, 90, 180 or 270: which way the wall with its door looks: south, west, north, east. */
  turn: number;
  paint?: string;
  style?: string;
  cover_m?: number;
  opening?: BuiltPart["opening"];
  /** A garage's gate: shut unless this is false. */
  shut?: boolean;
  /** Its gate opens by itself for a craft that comes, unless this is false. */
  visitors?: boolean;
}

export interface BasePlan {
  name: string;
  cell_m: number;
  crew?: number;
  rooms: PlanRoom[];
  /** What stands on the rooms (a loft, a mast, a lamp), as the recipe has it. */
  rest: BuiltPart[];
  ways: BuiltWay[];
}

export const quarter = (deg: number): 0 | 1 | 2 | 3 => (((Math.round(deg / 90) % 4) + 4) % 4) as 0 | 1 | 2 | 3;
/** East and north of the way a room's door looks, by its quarter turn. */
export const LOOKS: readonly [number, number][] = [[0, -1], [-1, 0], [0, 1], [1, 0]];

/** How many cells a room covers east and north, as it is turned. */
export function cellsOf(part: Part, turn: number): [number, number] {
  const s = part.shape;
  const cell = s.cell_m ?? 2 * s.radius_m;
  const w = Math.max(1, Math.round((2 * s.radius_m) / cell));
  const h = Math.max(1, Math.round((s.span_m ?? 2 * s.radius_m) / cell));
  return quarter(turn) % 2 ? [h, w] : [w, h];
}

/** The cells a room covers, each by its south-west corner. */
export function coveredBy(r: PlanRoom, part: Part): [number, number][] {
  const [w, h] = cellsOf(part, r.turn);
  const [e0, n0] = [Math.round(r.e - w / 2), Math.round(r.n - h / 2)];
  const out: [number, number][] = [];
  for (let i = 0; i < w; i++) for (let k = 0; k < h; k++) out.push([e0 + i, n0 + k]);
  return out;
}

/** The nearest place on the grid for a room of this part, turned so. */
export function snapped(part: Part, turn: number, e: number, n: number): [number, number] {
  const [w, h] = cellsOf(part, turn);
  return [Math.round(e - w / 2) + w / 2, Math.round(n - h / 2) + h / 2];
}

const partsById = (palette: PartsPalette) => new Map(palette.parts.map((p) => [p.id, p]));

/** Whether a room can stand there: none of its cells taken by another. */
export function fits(plan: BasePlan, room: PlanRoom, palette: PartsPalette): boolean {
  const parts = partsById(palette);
  const mine = parts.get(room.part);
  if (!mine) return false;
  const taken = new Set(plan.rooms.filter((r) => r.key !== room.key).flatMap((r) => (parts.has(r.part) ? coveredBy(r, parts.get(r.part)!) : [])).map(String));
  return coveredBy(room, mine).every((c) => !taken.has(String(c)));
}

/** The plan of a build made of rooms; null when it has none, or when they do not stand on one grid (a build put together
 * freely in the Shipyard keeps to the Shipyard's own bench). */
export function planOfBuild(r: BuildRecipe, palette: PartsPalette): BasePlan | null {
  const parts = partsById(palette);
  const root = r.parts[0];
  const rootPart = root && parts.get(root.part);
  if (!root || !rootPart || root.on !== undefined || !isRoom(rootPart.shape)) return null;
  const cell = rootPart.shape.cell_m ?? 2 * rootPart.shape.radius_m;
  const [w0, h0] = cellsOf(rootPart, root.turn_deg ?? 0);
  // The root's middle is put where its walls fall on whole cells.
  const [e0, n0] = [(w0 % 2) / 2, (h0 % 2) / 2];
  const rooms: PlanRoom[] = [];
  const rest: BuiltPart[] = [];
  for (const b of r.parts) {
    const p = parts.get(b.part);
    if (b !== root && !(p && isRoom(p.shape) && b.on === root.key && b.place === "hull")) {
      rest.push(b);
      continue;
    }
    const c = ((b.clock_deg ?? 0) * Math.PI) / 180;
    const d = b === root ? 0 : (rootPart.shape.radius_m + p!.shape.radius_m + (b.out_m ?? 0)) / cell;
    const [e, n] = [e0 + d * Math.sin(c), n0 + d * Math.cos(c)];
    // A room drawn in a little to meet a curve (a rotunda) still belongs to the nearest cells.
    const [se, sn] = snapped(p!, b.turn_deg ?? 0, e, n);
    if (Math.hypot(se - e, sn - n) > 0.3) return null;
    rooms.push({ key: b.key, part: b.part, e: se, n: sn, turn: quarter(b.turn_deg ?? 0) * 90, ...(b.paint ? { paint: b.paint } : {}), ...(b.style ? { style: b.style } : {}), ...(b.cover_m ? { cover_m: b.cover_m } : {}), ...(b.opening ? { opening: b.opening } : {}), ...(b.shut !== undefined ? { shut: b.shut } : {}), ...(b.visitors === false ? { visitors: false } : {}) });
  }
  return { name: r.name, cell_m: cell, ...(r.crew !== undefined ? { crew: r.crew } : {}), rooms, rest, ways: r.ways ?? [] };
}

/** How far a room round at both ends is drawn in towards the one it joins, cells: its curve would only touch it. */
const ROUND_IN = 0.15;

/** The build of a plan: the first room at its middle, every other clipped to its side at its own bearing and distance. */
export function buildOfPlan(plan: BasePlan, palette: PartsPalette): BuildRecipe {
  const parts = partsById(palette);
  const [root, ...others] = plan.rooms;
  const own = (r: PlanRoom) => ({ key: r.key, part: r.part, ...(r.turn ? { turn_deg: r.turn } : {}), ...(r.paint ? { paint: r.paint } : {}), ...(r.style ? { style: r.style } : {}), ...(r.cover_m ? { cover_m: r.cover_m } : {}), ...(r.opening ? { opening: r.opening } : {}), ...(r.shut !== undefined ? { shut: r.shut } : {}), ...(r.visitors === false ? { visitors: false } : {}) });
  const near = (x: number) => Math.round(x * 1e9) / 1e9;
  const body: BuiltPart[] = root
    ? [
        own(root),
        ...others.flatMap((r): BuiltPart[] => {
          const [p, q] = [parts.get(root.part), parts.get(r.part)];
          if (!p || !q) return [];
          let [e, n] = [r.e, r.n];
          if (q.shape.round_ends === 2) {
            // In towards the room it touches.
            const mine = coveredBy(r, q);
            const [we, wn] = cellsOf(q, r.turn);
            for (const [de, dn] of LOOKS) {
              const by = mine.map(([a, b]) => String([a + de, b + dn]));
              if (plan.rooms.some((o) => o.key !== r.key && parts.has(o.part) && coveredBy(o, parts.get(o.part)!).some((c) => by.includes(String(c)) && Math.abs((c[0] + 0.5 - r.e) * dn) < we / 4 && Math.abs((c[1] + 0.5 - r.n) * de) < wn / 4))) {
                [e, n] = [e + de * ROUND_IN, n + dn * ROUND_IN];
                break;
              }
            }
          }
          const [de, dn] = [(e - root.e) * plan.cell_m, (n - root.n) * plan.cell_m];
          return [{ ...own(r), on: root.key, place: "hull", along: 0.5, clock_deg: near(((Math.atan2(de, dn) * 180) / Math.PI + 360) % 360), out_m: near(Math.hypot(de, dn) - p.shape.radius_m - q.shape.radius_m) }];
        }),
      ]
    : [];
  const kept = new Set(body.map((b) => b.key));
  // What stood on a room that has gone goes with it.
  const rest: BuiltPart[] = [];
  for (const b of plan.rest) if (b.on === undefined || kept.has(b.on)) (rest.push(b), kept.add(b.key));
  return { format: "sse.build/1", name: plan.name, ...(plan.crew !== undefined ? { crew: plan.crew } : {}), parts: [...body, ...rest], ...(plan.ways.length ? { ways: plan.ways } : {}) };
}

/** Rooms that share a wall, by key: what is joined to what. */
export function joinsOf(plan: BasePlan, palette: PartsPalette): Map<string, Set<string>> {
  const parts = partsById(palette);
  const at = new Map<string, string>();
  for (const r of plan.rooms) if (parts.has(r.part)) for (const c of coveredBy(r, parts.get(r.part)!)) at.set(String(c), r.key);
  const out = new Map(plan.rooms.map((r) => [r.key, new Set<string>()]));
  for (const [c, k] of at) {
    const [x, y] = c.split(",").map(Number) as [number, number];
    for (const [de, dn] of LOOKS) {
      const o = at.get(String([x + de, y + dn]));
      if (o && o !== k) out.get(k)!.add(o);
    }
  }
  return out;
}

/** The outer walls and roofs, m2, and the room inside, m3: what the kernel's second ask reads. */
export function shellOf(plan: BasePlan, palette: PartsPalette): { shell_m2: number; volume_m3: number } {
  const parts = partsById(palette);
  const all = plan.rooms.flatMap((r) => (parts.has(r.part) ? coveredBy(r, parts.get(r.part)!).map((c) => ({ c, tall: parts.get(r.part)!.shape.length_m })) : []));
  const taken = new Set(all.map((x) => String(x.c)));
  const a = plan.cell_m;
  let shell_m2 = 0;
  let volume_m3 = 0;
  for (const { c, tall } of all) {
    shell_m2 += a * a + LOOKS.filter(([e, n]) => !taken.has(String([c[0] + e, c[1] + n]))).length * a * tall;
    volume_m3 += a * a * tall;
  }
  return { shell_m2, volume_m3 };
}

// ── Changing a plan by hand: each gives a new plan, so an undo is the old one kept ──

/** The ways are drawn from the first room's middle: when that moves, they stay where they lay. */
function keepWays(plan: BasePlan, from: PlanRoom | undefined, to: PlanRoom | undefined): BuiltWay[] {
  if (!from || !to || (from.e === to.e && from.n === to.n)) return plan.ways;
  const [de, dn] = [(from.e - to.e) * plan.cell_m, (from.n - to.n) * plan.cell_m];
  return plan.ways.map((w) => ({ ...w, points: w.points.map(([x, y]): [number, number] => [x + de, y + dn]) }));
}

/** A room put on the plan, under a key of its own. */
export function withRoom(plan: BasePlan, room: Omit<PlanRoom, "key">): { plan: BasePlan; key: string } {
  const stem = room.part.replace(/^room-/, "");
  const taken = new Set([...plan.rooms, ...plan.rest].map((r) => r.key));
  let key = stem;
  for (let i = 2; taken.has(key); i++) key = `${stem}-${i}`;
  return { plan: { ...plan, rooms: [...plan.rooms, { ...room, key }] }, key };
}

/** One room changed: moved, turned, painted. */
export function roomChanged(plan: BasePlan, key: string, to: Partial<Omit<PlanRoom, "key">>): BasePlan {
  const rooms = plan.rooms.map((r) => (r.key === key ? { ...r, ...to } : r));
  return { ...plan, rooms, ways: keepWays(plan, plan.rooms[0], rooms[0]) };
}

/** A room taken away, with what stood on it. */
export function withoutRoom(plan: BasePlan, key: string): BasePlan {
  const rooms = plan.rooms.filter((r) => r.key !== key);
  const gone = new Set([key]);
  for (const b of plan.rest) if (b.on !== undefined && gone.has(b.on)) gone.add(b.key);
  return { ...plan, rooms, rest: plan.rest.filter((b) => !gone.has(b.key)), ways: keepWays(plan, plan.rooms[0], rooms[0]) };
}

/** The whole plan in another style: its walls, and its paints where they were the old style's. */
export function restyled(plan: BasePlan, from: { paints?: readonly string[] } | null, to: { id: string; paints?: readonly string[] }): BasePlan {
  return {
    ...plan,
    rooms: plan.rooms.map((r) => {
      const i = from?.paints?.indexOf(r.paint ?? "") ?? -1;
      const paint = i >= 0 || !r.paint ? to.paints?.[Math.max(0, i) % Math.max(1, to.paints.length)] : r.paint;
      return { ...r, style: to.id, ...(paint ? { paint } : {}) };
    }),
  };
}
