// A base by a liquid, whichever it is (WC1; Alex, 31 Dec 2026: "watercraft I guess and docks... we need to extend colonies to recognise
// water"). What lies near a base is read from the kernel's own ground: a sea or a lake of any liquid, or a flowing river,
// with where its top stands and how deep it is. From that a dock is laid out from the shore to where a boat floats, a
// track is run to it, and the base's boats are moored along it. Everything here floats: how deep a hull sits is its mass
// over what the liquid weighs and how much of the surface it covers, so the same boat sits twice as deep on methane as on
// water. Pure numbers, metres east and north of the base's middle.
import { type GroundSpot, type MatterReader, type PartsPalette, readRow, spotBeside } from "../../ui-contract/src/index.ts";
import type { FleetOne, Parked } from "./base-vehicles.ts";
import { yardOf, groundReach, type SetDig, type SetPiece } from "./base-maker.ts";
import { digReach } from "./base-digs.ts";
import { buildOfPlan, type BasePlan } from "./base-plan.ts";
import { routeWays } from "./base-ways.ts";
import type { River } from "./ground-rivers.ts";
import { draughtOf, floats, type Hull, type Liquid } from "./floating.ts";
import { metresFrom, patchRound, RIVERS_ONLY, type SetReader } from "./settle-set.ts";
import type { BuildRecipe, BuiltWay } from "./ship-build.ts";
import { placeBuild } from "./ship-build.ts";
import { isSea, type Patch } from "./surface-patch.ts";

export type LiquidAt = (east_m: number, north_m: number) => Liquid | null;

/** The sea or lake over a point of a patch; null on land, on ice and past its edge. */
export function liquidOfPatch(p: Patch, x: number, y: number): Liquid | null {
  if (Math.max(Math.abs(x), Math.abs(y)) > p.half_m) return null;
  const [fi, fj] = [x, y].map((v) => Math.min(p.n - 1.0001, Math.max(0, (v + p.half_m) / p.step_m))) as [number, number];
  const near = Math.round(fj) * p.n + Math.round(fi);
  if (!isSea(p.cover[near]!)) return null;
  const [i, j] = [Math.floor(fi), Math.floor(fj)];
  const [a, b] = [fi - i, fj - j];
  const f = (ii: number, jj: number) => p.floor_m[jj * p.n + ii]!;
  const floor = (f(i, j) * (1 - a) + f(i + 1, j) * a) * (1 - b) + (f(i, j + 1) * (1 - a) + f(i + 1, j + 1) * a) * b;
  const level_m = p.height_m[near]!;
  return level_m - floor > 0 ? { level_m, depth_m: level_m - floor } : null;
}

/** How much of a river's width its bed takes to come down to its full depth, from each side (fudge register, WC1-docks). */
const BED_SIDE = 0.2;
/** The highest a river's bank may stand over it for a dock to be put there, m. */
const BANK_MOST_M = 8;

/** The flowing rivers of a read as liquid over a point. `high`: those whose banks are cliffs too. */
export function liquidOfRivers(rivers: readonly River[], at: GroundSpot, radius_m: number, high = false): LiquidAt {
  const runs = rivers.filter((r) => r.state === "flowing").flatMap((r) => r.vertices.slice(1).flatMap((q, i) => {
    const p = r.vertices[i]!;
    if (!(p.width_m > 0 && q.width_m > 0) || (!high && Math.max(p.bank_m - p.z_m, q.bank_m - q.z_m) > BANK_MOST_M)) return [];
    return [{ p, q, a: metresFrom(at, p, radius_m), b: metresFrom(at, q, radius_m) }];
  }));
  return (x, y) => {
    let best: Liquid | null = null;
    for (const { p, q, a, b } of runs) {
      const [ex, ey] = [b[0] - a[0], b[1] - a[1]];
      const l2 = ex * ex + ey * ey;
      const t = l2 > 0 ? Math.min(1, Math.max(0, ((x - a[0]) * ex + (y - a[1]) * ey) / l2)) : 0;
      const at_ = (u: number, v: number) => u + t * (v - u);
      const wide = at_(p.width_m, q.width_m);
      const in_ = wide / 2 - Math.hypot(x - a[0] - t * ex, y - a[1] - t * ey);
      if (!(in_ > 0)) continue;
      const depth_m = at_(p.depth_m, q.depth_m) * Math.min(1, in_ / (BED_SIDE * wide));
      if (!best || depth_m > best.depth_m) best = { level_m: at_(p.z_m, q.z_m), depth_m };
    }
    return best;
  };
}

/** What a liquid weighs, kg/m³, by the name the kernel calls it; null where the sheet does not say. */
export async function liquidDensity(k: MatterReader, name: string): Promise<number | null> {
  let of = densities.get(k);
  if (!of) densities.set(k, (of = new Map()));
  let got = of.get(name);
  if (!got) {
    got = (async () => {
      const l = await k.readMatter({ table: "substances" });
      const ids = l.ok ? ((l.value as unknown as { substances?: string[] }).substances ?? []) : [];
      for (const id of ids) {
        const r = await readRow<{ names?: Record<string, string>; phases?: { density_liquid?: { v?: number } } }>(k, "substances", id);
        if (r && (id === name || r.row.names?.physics === name || r.row.names?.plain === name)) return r.row.phases?.density_liquid?.v ?? null;
      }
      return null;
    })().catch(() => null);
    of.set(name, got);
  }
  return got;
}
const densities = new WeakMap<object, Map<string, Promise<number | null>>>();

/** What lies round a base: its liquid by the point, and what that weighs, kg/m³. */
export interface Wet {
  at: LiquidAt;
  density: number;
  /** What it is, in the kernel's word. */
  name?: string;
}
/** Read the liquid round a spot. `patch`: the ground there, where it is read already. Null where there is none, or nobody can say what it weighs. */
export async function readWet(k: Pick<SetReader, "groundCharacter" | "surfaceTilesAt"> & MatterReader, system: string, body: string, radius_m: number, middle: GroundSpot, half_m: number, patch?: Patch | null): Promise<Wet | null> {
  const [p, r] = await Promise.all([
    patch ?? patchRound(k, system, body, middle, radius_m, half_m, 161).catch(() => null),
    k.groundCharacter({ system, body, tiles: [], site: { lat_deg: middle.lat_deg, lon_deg: middle.lon_deg, ...RIVERS_ONLY } }).catch(() => null),
  ]);
  const ground = r?.ok ? r.ground : null;
  const name = (ground as { liquid?: string } | null)?.liquid;
  const seen = !!p && p.cover.some((c) => isSea(c));
  const rivers = (ground?.rivers ?? []) as River[];
  if (!name || (!seen && !rivers.some((x) => x.state === "flowing"))) return null;
  const density = await liquidDensity(k, name);
  if (!density) return null;
  const run = liquidOfRivers(rivers, middle, radius_m);
  return { density, name, at: (x, y) => (p && liquidOfPatch(p, x, y)) ?? run(x, y) };
}

// ── The dock ──

/** The dock's parts (base-parts): a float, the head it ends in, and a wide one for a base with bigger boats. */
export const DOCK = { float: "dock-float", head: "dock-head", quay: "dock-quay" } as const;
export const isDock = (r: BuildRecipe): boolean => r.parts.some((p) => p.part === DOCK.head || p.part === DOCK.quay);
/** How far past a base's own ground a shore is still its own, m, and the longest dock anybody builds. */
export const SHORE_WITHIN_M = 400;
const DOCK_MOST_M = 72;
/** Liquid wanted under a keel, m, and clear liquid left past a dock's head as a share of a river's width. */
const UNDER_KEEL_M = 0.4;
const RIVER_SHARE = 0.4;

export interface Dock {
  recipe: BuildRecipe;
  /** Its middle, and the way it runs out, degrees clockwise from north. */
  east_m: number;
  north_m: number;
  faces_deg: number;
  length_m: number;
  half_m: number;
  /** Where it leaves the shore. */
  shore: [number, number];
}

const bearing = (u: readonly [number, number]) => ((Math.atan2(u[0], u[1]) * 180) / Math.PI + 360) % 360;
const r1 = (x: number) => Math.round(x * 10) / 10 + 0;

/** A dock of so many floats and a head, as a build. */
export function dockRecipe(name: string, n: number, big: boolean): BuildRecipe {
  const end = big ? DOCK.quay : DOCK.head;
  return { format: "sse.build/1", name, parts: [...Array.from({ length: n }, (_, i) => ({ key: `float-${i + 1}`, part: DOCK.float as string, ...(i ? { on: `float-${i}`, place: "front" as const } : {}) })), { key: "head", part: end, on: `float-${n}`, place: "front" as const }] };
}

/**
 * The best place for a dock: the shore nearest a base's main door from which a short dock reaches liquid `need_m` deep, with
 * room for a boat `beam_m` wide at each side. Null where there is none within reach.
 */
export function findDock(at: LiquidAt, palette: PartsPalette, o: { from: readonly [number, number]; within_m: number; need_m: number; long_m: number; beam_m: number; big: boolean; clear: (x: number, y: number) => boolean; name: string }): Dock | null {
  const part = (id: string) => palette.parts.find((p) => p.id === id)?.shape;
  const [float, head] = [part(DOCK.float), part(o.big ? DOCK.quay : DOCK.head)];
  if (!float || !head) return null;
  const deep = (x: number, y: number) => at(x, y)?.depth_m ?? 0;
  let best: { cost: number; dock: Dock } | null = null;
  for (let k = 0; k < 72; k++) {
    const a = (k * Math.PI) / 36;
    const u: [number, number] = [Math.sin(a), Math.cos(a)];
    // Out along this bearing to the first liquid.
    let r = 0;
    while (r <= o.within_m && !(deep(o.from[0] + r * u[0], o.from[1] + r * u[1]) > 0)) r += 5;
    if (r > o.within_m || r === 0) continue;
    let [dry, wet] = [r - 5, r];
    for (let i = 0; i < 5; i++) {
      const m = (dry + wet) / 2;
      if (deep(o.from[0] + m * u[0], o.from[1] + m * u[1]) > 0) wet = m;
      else dry = m;
    }
    // As deep as that at its very edge, it is a cliff's foot: no way down to a dock.
    if (deep(o.from[0] + wet * u[0], o.from[1] + wet * u[1]) > BANK_MOST_M) continue;
    const shore: [number, number] = [o.from[0] + dry * u[0], o.from[1] + dry * u[1]];
    if (!o.clear(...shore)) continue;
    // The way the liquid lies and deepens from there.
    let [ox, oy] = [0, 0];
    for (let q = 0; q < 24; q++) for (const d of [10, 20, 40]) {
      const b = (q * Math.PI) / 12;
      const w = Math.min(4, deep(shore[0] + d * Math.sin(b), shore[1] + d * Math.cos(b)));
      ((ox += w * Math.sin(b)), (oy += w * Math.cos(b)));
    }
    const l = Math.hypot(ox, oy);
    if (!(l > 0)) continue;
    const out: [number, number] = [ox / l, oy / l];
    const p = (s: number, side = 0) => deep(shore[0] + s * out[0] + side * out[1], shore[1] + s * out[1] - side * out[0]);
    // How far over it is to dry ground, and the shortest dock with a boat's length of deep liquid along its end.
    let over = 0;
    while (over < 400 && (over < 8 || p(over) > 0)) over += 4;
    const half = Math.max(head.span_m ?? 0, 2 * head.radius_m) / 2;
    for (let n = 1; n * float.length_m + head.length_m <= DOCK_MOST_M; n++) {
      const L = n * float.length_m + head.length_m;
      if (over < 400 && L > RIVER_SHARE * over) break;
      let ok = true;
      for (let s = L - o.long_m; ok && s <= L; s += 2) for (const side of [-half - o.beam_m, 0, half + o.beam_m]) if (p(s, side) < o.need_m) ok = false;
      if (!ok) continue;
      const cost = dry + 3 * L;
      if (!best || cost < best.cost - 1e-6) best = { cost, dock: { recipe: dockRecipe(o.name, n, o.big), east_m: r1(shore[0] + (L / 2) * out[0]), north_m: r1(shore[1] + (L / 2) * out[1]), faces_deg: r1(bearing(out)), length_m: L, half_m: half, shore: [r1(shore[0]), r1(shore[1])] } };
      break;
    }
  }
  return best?.dock ?? null;
}

/** A dock that stands already, by its build, its middle and the way it runs. */
export function dockAt(recipe: BuildRecipe, palette: PartsPalette, east_m: number, north_m: number, faces_deg: number): Dock {
  const { placed } = placeBuild(recipe, palette);
  const L = placed.reduce((t, q) => t + q.part.shape.length_m, 0);
  const end = placed.at(-1)?.part.shape;
  const a = (faces_deg * Math.PI) / 180;
  return { recipe, east_m, north_m, faces_deg, length_m: L, half_m: Math.max(end?.span_m ?? 0, 2 * (end?.radius_m ?? 0)) / 2, shore: [r1(east_m - (L / 2) * Math.sin(a)), r1(north_m - (L / 2) * Math.cos(a))] };
}

/** A boat a base may keep: which it is, and the hull it has. */
export interface Boat {
  one: FleetOne;
  hull: Hull;
}
/** Room left between a boat and the dock, and between one boat and the next, m. */
const FENDER_M = 0.5;
const APART_M = 2;

/** Moor boats: along both sides of a dock from its head in, then at anchor off its head. One with nowhere deep enough is left out. `there`: what lies there already. */
export function moorBoats(dock: Dock, boats: readonly Boat[], wet: Wet, there: readonly { east_m: number; north_m: number; reach_m: number }[] = []): Parked[] {
  const a = (dock.faces_deg * Math.PI) / 180;
  const [out, side] = [[Math.sin(a), Math.cos(a)] as const, [Math.cos(a), -Math.sin(a)] as const];
  const at = (s: number, w: number): [number, number] => [dock.shore[0] + s * out[0] + w * side[0], dock.shore[1] + s * out[1] + w * side[1]];
  const taken: { s: number; w: number; half_l: number; half_w: number }[] = [];
  const got: Parked[] = [];
  boats.forEach(({ one, hull }, i) => {
    const [half_l, half_w] = [one.vehicle.size_m[0] / 2, one.vehicle.size_m[1] / 2];
    const need = draughtOf(hull, wet.density) + UNDER_KEEL_M;
    const free = (s: number, w: number) =>
      taken.every((t) => Math.abs(t.s - s) > t.half_l + half_l + APART_M || Math.abs(t.w - w) > t.half_w + half_w + APART_M) &&
      [[0, 0], [1, 1], [1, -1], [-1, 1], [-1, -1]].every(([p, q]) => (wet.at(...at(s + p! * half_l, w + q! * half_w))?.depth_m ?? 0) >= need) &&
      there.every((t) => Math.hypot(at(s, w)[0] - t.east_m, at(s, w)[1] - t.north_m) > t.reach_m + Math.min(half_l, 2 * half_w));
    const by = dock.half_m + FENDER_M + half_w;
    const tries: [number, number][] = [];
    for (let s = dock.length_m - half_l - 0.5; s - half_l > 2; s -= 1) for (const w of i % 2 ? [-by, by] : [by, -by]) tries.push([s, w]);
    // Off the head, lying to an anchor.
    for (const s of [18, 34]) for (const w of [14, -14, 34, -34]) tries.push([dock.length_m + s, w]);
    const spot = tries.find(([s, w]) => free(s, w));
    if (!spot) return;
    taken.push({ s: spot[0], w: spot[1], half_l, half_w });
    const [e, n] = at(...spot);
    // Bows out at a berth; at anchor, each its own way.
    const turn = spot[0] > dock.length_m ? 25 * (i % 2 ? 1 : -1) : 0;
    got.push({ ...one, east_m: r1(e), north_m: r1(n), faces_deg: r1((dock.faces_deg + turn + 360) % 360) });
  });
  return got;
}

/** What a base has at the shore: its dock, the track to it, and its boats. */
export interface Shoreside {
  /** Absent where it has one already. */
  dock?: Dock;
  /** The stores and the tank on the bank at the dock's foot, where there is level ground for them. */
  works?: SetPiece;
  ways: BuiltWay[];
  boats: Parked[];
}

/** The yard at a dock's foot: how far back from the shore and along it it may stand, and half the hard ground from it to the dock, m. */
const YARD = { back_m: 40, across_m: 42, half_m: 3 } as const;
/** What stands on the bank by a dock, in its base's own walls and paint. Null where nothing level and clear is there. */
function dockYard(dock: Dock, palette: PartsPalette, like: BuildRecipe | undefined, ok: (x: number, y: number) => boolean): SetPiece | null {
  const parts = new Set(palette.parts.map((p) => p.id));
  if (!parts.has("room-stores") || !parts.has("room-tank")) return null;
  const root = like?.parts.find((p) => p.style || p.paint);
  const own = { ...(root?.paint ? { paint: root.paint } : {}), ...(root?.style ? { style: root.style } : {}) };
  const a = (dock.faces_deg * Math.PI) / 180;
  const [out, side] = [[Math.sin(a), Math.cos(a)], [Math.cos(a), -Math.sin(a)]] as const;
  const [store, tank] = [{ key: "stores", part: "room-stores", e: 1, n: 1.5, turn: 0, ...own }, { key: "tank", part: "room-tank", e: 3, n: 1, turn: 0, ...own }];
  // Both, or on a tight bank the one there is room for.
  for (const rooms of [[store, tank], [store], [{ ...tank, e: 1 }]]) {
    const recipe = buildOfPlan({ name: "dock stores", cell_m: 3.6, rooms, rest: [{ key: "lamp", part: "floodlight", on: rooms[0]!.key, place: "hull", clock_deg: 0, along: 0.92 }], ways: [] }, palette);
    const r = groundReach(recipe, palette);
    const ring = Array.from({ length: 12 }, (_, i) => [r * Math.sin((i * Math.PI) / 6), r * Math.cos((i * Math.PI) / 6)] as const);
    let best: { d: number; x: number; y: number } | null = null;
    for (let back = r + 1; back <= YARD.back_m; back += 3) for (let across = -YARD.across_m; across <= YARD.across_m; across += 3) {
      const [x, y] = [dock.shore[0] - back * out[0] + across * side[0], dock.shore[1] - back * out[1] + across * side[1]];
      const d = Math.hypot(back, across);
      if ((!best || d < best.d) && ok(x, y) && ring.every(([e, n]) => ok(x + e, y + n))) best = { d, x, y };
    }
    if (best) return { id: "works-shore", name: "dock stores", recipe, east_m: r1(best.x), north_m: r1(best.y) };
  }
  return null;
}

/**
 * A base's dock and boats, where a shore is near enough and its boats float on what is there. `list`: the vehicles it has
 * the people for (`chooseFleet`); only those kept `by` a dock are looked at. `had`: the dock it has. `hull`: a design's hull.
 */
export function shoreside(set: { plan: BasePlan | null; pieces: readonly SetPiece[]; digs?: readonly SetDig[] }, list: readonly FleetOne[], palette: PartsPalette, wet: Wet, hull: (design: string) => Hull | null, more: { had?: Dock; standing?: readonly { east_m: number; north_m: number; reach_m: number }[]; flat?: (east_m: number, north_m: number) => boolean } = {}): Shoreside | null {
  const boats = list.filter((v) => v.job.by === "dock").flatMap((one): Boat[] => {
    const h = hull(one.vehicle.id);
    return h && floats(h, wet.density) ? [{ one, hull: h }] : [];
  });
  if (!boats.length) return null;
  if (more.had) return { ways: [], boats: moorBoats(more.had, boats, wet, more.standing) };
  const rest = set.pieces.filter((p) => p.id !== "base");
  const yard = set.plan?.rooms.length ? yardOf(set.plan, [...rest], palette, () => 0) : null;
  const from: [number, number] = yard ? yard.hall : [0, 0];
  const base = set.pieces.find((p) => p.id === "base");
  const own = yard?.reach ?? (base ? groundReach(base.recipe, palette) : 0);
  const discs = [
    ...(yard ? [] : [{ x: 0, y: 0, r: own }]),
    ...rest.map((p) => ({ x: p.east_m, y: p.north_m, r: groundReach(p.recipe, palette) + 6 })),
    ...(set.digs ?? []).map((d) => ({ x: d.east_m, y: d.north_m, r: digReach(d.digs) + 6 })),
    ...(more.standing ?? []).map((s) => ({ x: s.east_m, y: s.north_m, r: s.reach_m + 4 })),
  ];
  const clear = (x: number, y: number) => discs.every((d) => Math.hypot(d.x - x, d.y - y) > d.r) && (yard?.blocked ?? []).every((b) => Math.hypot(b.x - x, b.y - y) > b.r + 4);
  // As long as its longest boat needs; where that is nowhere, as its shortest does.
  const long = [...boats].sort((a, b) => b.one.vehicle.size_m[0] - a.one.vehicle.size_m[0]);
  for (const b of new Set([long[0]!, long.at(-1)!])) {
    const dock = findDock(wet.at, palette, { from, within_m: own + SHORE_WITHIN_M, need_m: draughtOf(b.hull, wet.density) + UNDER_KEEL_M, long_m: b.one.vehicle.size_m[0], beam_m: b.one.vehicle.size_m[1] + 1, big: b.one.vehicle.size_m[0] > 9, clear, name: "dock" });
    if (!dock) continue;
    const moored = moorBoats(dock, boats, wet, more.standing);
    if (!moored.length) continue;
    const ways = yard ? routeWays([{ from: yard.hall, to: dock.shore, kind: "track" }], [...yard.blocked, ...discs.slice(rest.length)]) : [];
    // What comes and goes by the dock is kept at its foot: off the track, on level dry ground.
    const near = (x: number, y: number) => ways.some((w) => w.points.slice(1).some((q, i) => toLine(x, y, w.points[i]!, q) < 2.5));
    const works = dockYard(dock, palette, base?.recipe, (x, y) => clear(x, y) && !wet.at(x, y) && !near(x, y) && (more.flat?.(x, y) ?? true));
    // Hard ground from its door to where the dock leaves the bank.
    if (works && yard) ways.push({ kind: "road", points: [[works.east_m, works.north_m], [r1(dock.shore[0] - 6 * Math.sin((dock.faces_deg * Math.PI) / 180)), r1(dock.shore[1] - 6 * Math.cos((dock.faces_deg * Math.PI) / 180))], dock.shore], half_m: YARD.half_m });
    return { dock, ...(works ? { works } : {}), ways, boats: moored };
  }
  return null;
}

/** The ground a dock and its boats take, as discs for whatever is parked after them to keep off. */
const toLine = (x: number, y: number, a: readonly [number, number], b: readonly [number, number]) => {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const t = Math.min(1, Math.max(0, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy);
};
export function shoresideStands(w: Shoreside): { east_m: number; north_m: number; reach_m: number }[] {
  const d = w.dock;
  return d ? [{ east_m: d.shore[0], north_m: d.shore[1], reach_m: 8 }, { east_m: d.east_m, north_m: d.north_m, reach_m: d.length_m / 2 }] : [];
}

/** How far off a shore a base looks for one when it is meant to be by one, m, and how far back from it its middle goes. */
const LOOK_M = 9000;
const BACK_M = 150;
/** The shore of a lake or a sea on the line from a dry spot to its middle, and as far back from it as a base stands: by
 * halves, so a sea as wide as a country is a dozen reads. Null where its middle is dry, the spot is not, or nothing can be read. */
export async function shoreward(k: Pick<SetReader, "surfaceTilesAt">, system: string, body: string, radius_m: number, spot: GroundSpot, middle: GroundSpot, isDry: IsDry = anywhere): Promise<GroundSpot | null> {
  const turn = ((((middle.lon_deg - spot.lon_deg + 180) % 360) + 360) % 360) - 180;
  const at = (t: number): GroundSpot => ({ lat_deg: spot.lat_deg + (middle.lat_deg - spot.lat_deg) * t, lon_deg: spot.lon_deg + turn * t });
  const wet = async (t: number) => {
    const p = await patchRound(k, system, body, at(t), radius_m, 200, 5);
    return p ? isSea(p.cover[(p.n * p.n - 1) / 2]!) : null;
  };
  const [mid, here] = await Promise.all([wet(1), wet(0)]);
  if (!mid || here !== false) return null;
  let [dry, in_] = [0, 1];
  const far = Math.hypot(...metresFrom(spot, middle, radius_m));
  while ((in_ - dry) * far > 10) {
    const t = (dry + in_) / 2;
    const w = await wet(t);
    if (w === null) return null;
    if (w) in_ = t;
    else dry = t;
  }
  return dryBack(k, system, body, radius_m, isDry, (m) => (m < dry * far ? at(dry - m / far) : null));
}

/** Whether a landing would come down dry at a spot. It reads the ground a little more broadly than it is drawn, which on flat land moves a shore by hundreds of metres. */
export type IsDry = (at: GroundSpot) => Promise<boolean>;
const anywhere: IsDry = async () => true;

/** Back from a shore to where a base's own ground is dry, as drawn and as landed on, by `back`: farther where the land is so flat that the liquid lies in pools behind it. */
async function dryBack(k: Pick<SetReader, "surfaceTilesAt">, system: string, body: string, radius_m: number, dry: IsDry, back: (m: number) => GroundSpot | null): Promise<GroundSpot | null> {
  for (let m = BACK_M; m <= LOOK_M; m *= 2) {
    const s = back(m);
    const p = s && (await patchRound(k, system, body, s, radius_m, BACK_M / 2, 7));
    if (!p) return null;
    if (!p.cover.some((c) => isSea(c)) && (await dry(s))) return s;
  }
  return null;
}

/** Dry ground by the shore nearest a spot, for a base that wants to be by a liquid; null where there is none near. */
export async function besideLiquid(k: Pick<SetReader, "groundCharacter" | "surfaceTilesAt"> & MatterReader, system: string, body: string, radius_m: number, spot: GroundSpot, dry: IsDry = anywhere): Promise<GroundSpot | null> {
  const wet = await readWet(k, system, body, radius_m, spot, LOOK_M);
  if (!wet) return null;
  let best: { r: number; x: number; y: number } | null = null;
  const step = 60;
  for (let a = 0; a < 96; a++) {
    const u = [Math.sin((a * Math.PI) / 48), Math.cos((a * Math.PI) / 48)] as const;
    for (let r = 0; r < (best?.r ?? LOOK_M); r += step) if ((wet.at(r * u[0], r * u[1])?.depth_m ?? 0) > 1) {
      // Back from it the way it was come upon.
      best = { r, x: u[0], y: u[1] };
      break;
    }
  }
  // Nearer than that already, it backs off; in it, or with more of it behind, there is no shore here.
  if (!best || best.r === 0) return null;
  const { r, x, y } = best;
  return dryBack(k, system, body, radius_m, dry, (m) => (wet.at((r - m) * x, (r - m) * y) ? null : spotBeside(spot, radius_m, (r - m) * x, (r - m) * y)));
}
