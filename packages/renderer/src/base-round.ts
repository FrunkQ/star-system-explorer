// What stands round a base because people live there: its vehicles and, by a shore, its dock and boats (GV5, WC1). Everything
// that puts a base on a world asks here: the base maker, the Base yard, "Put something here", a pack's set of things and a
// postcard. What the campaign's packs offer and what the ground is like are read once for the whole of it.
import { baseVehicles, packDesigns, readBaseSpot, readPartsFile, readShipsFile, spotBeside, systemOfPlace, type BaseDesignRules, type BaseVehicle, type ConstructPlace, type GroundShape, type GroundSpot, type MadeFrom, type PartsPalette, type ShipDesign, type ViewSession } from "../../ui-contract/src/index.ts";
import { everyPart } from "./assembly.ts";
import { groundReach, type SetDig, type SetPiece } from "./base-maker.ts";
import { planOfBuild, type BasePlan } from "./base-plan.ts";
import { readWet, SHORE_WITHIN_M, shoreside, shoresideStands, type Dock, type Wet } from "./base-shore.ts";
import { chooseFleet, fleetOfBuild, parkFleet, peopleOf, type FleetOne, type FleetSpot, type Parked } from "./base-vehicles.ts";
import { floatHullOf, type Hull } from "./floating.ts";
import { Library, readLooks } from "./materials/library.ts";
import { metresFrom, patchRound } from "./settle-set.ts";
import { placeBuild, type BuildRecipe, type BuiltWay } from "./ship-build.ts";
import { heightAt as groundHeightAt } from "./surface-patch.ts";

type World = ConstructPlace & { around: "world" };
type Standing = { east_m: number; north_m: number; reach_m: number };

/** What the packs of this campaign bring for a base to drive: the vehicles, their designs, and every part they are made of. */
export interface Motors {
  offered: BaseVehicle[];
  designs: ReadonlyMap<string, ShipDesign>;
  palette: PartsPalette;
  /** What they are painted and made of, for a picture; null where the page cannot read it. */
  library: Library | null;
}
export async function readMotors(session: ViewSession): Promise<Motors> {
  const [file, looks] = await Promise.all([readPartsFile(), readShipsFile()]);
  const packs = session.stack().base;
  const own = file ? [{ provides: { other: { base_vehicles: file.vehicles } } }] : [];
  return {
    offered: baseVehicles([...own, ...packs]),
    designs: new Map([...(file?.designs ?? []), ...packDesigns(packs).map((d) => d.design)].map((d) => [d.id, d] as const)),
    palette: everyPart(file?.palette ?? { parts: [] } as unknown as PartsPalette, packs),
    library: looks && new Library(readLooks(looks)),
  };
}
/** The vehicles a base has as it is laid out, parked. None where the packs bring none in its look, or it keeps no count of them. */
export function parkedAt(made: { pieces: readonly SetPiece[]; digs?: readonly SetDig[]; plan?: BasePlan }, offered: readonly BaseVehicle[], palette: PartsPalette, flat?: (east_m: number, north_m: number) => boolean): Parked[] {
  const base = made.pieces[0];
  const fleet = base?.recipe.fleet;
  const plan = made.plan ?? (base && planOfBuild(base.recipe, palette));
  if (!fleet || !plan) return [];
  return parkFleet({ plan, pieces: made.pieces, ...(made.digs ? { digs: made.digs } : {}) }, chooseFleet(fleet, peopleOf(fleet, plan, palette), offered, made), palette, fleet.seed, flat ? { flat } : {});
}
/** The steepest ground a vehicle is left standing on, rise over run (about 11°; fudge register, GV5-fleet). */
const PARK_SLOPE = 0.2;
/** Whether ground is dry and level enough to park on, read once for all of a base. */
export async function flatRound(session: ViewSession, world: string, radius_m: number, middle: GroundSpot, half_m: number): Promise<((east_m: number, north_m: number) => boolean) | undefined> {
  const system = systemOfPlace(world);
  const p = system ? await patchRound(session, system, world, middle, radius_m, half_m, 129).catch(() => null) : null;
  if (!p) return undefined;
  const at = (v: number) => Math.min(p.n - 1, Math.max(0, Math.round((v + p.half_m) / p.step_m)));
  return (x, y) => {
    const r = 5;
    const slope = Math.hypot(groundHeightAt(p, x + r, y) - groundHeightAt(p, x - r, y), groundHeightAt(p, x, y + r) - groundHeightAt(p, x, y - r)) / (2 * r);
    const k = at(y) * p.n + at(x);
    return slope <= PARK_SLOPE && p.height_m[k]! - p.floor_m[k]! < 0.05;
  };
}
/** Room a parked vehicle takes either side of its middle, m: it stands whole on ground that was made up, or not there. */
const WHOLE_M = 4;
/**
 * Whether ground is fit to park on once what is put down with the base has reshaped it: on the top of what is levelled, never
 * on its banks, and elsewhere as the ground was. Read before the levelling is done, the old slope alone left a truck in the river.
 */
export function flatOnceWorked(flat: ((east_m: number, north_m: number) => boolean) | undefined, works: readonly GroundShape[], middle: GroundSpot, radius_m: number): ((east_m: number, north_m: number) => boolean) | undefined {
  const made = works.filter((w) => !w.only && !w.under && "to_m" in w.change).map((w) => ({ half_m: w.half_width_m, side_m: w.side_m, line: w.line.map(([lat_deg, lon_deg]) => metresFrom(middle, { lat_deg, lon_deg }, radius_m)) }));
  if (!made.length) return flat;
  return (x, y) => {
    const off = made.map((w) => ({ ...w, d: offLine(w.line, x, y) }));
    return off.some((w) => w.d < w.half_m - WHOLE_M) || (off.every((w) => w.d > w.half_m + w.side_m + WHOLE_M) && (flat?.(x, y) ?? true));
  };
}
/** How far a spot is from a line of points, or from the one point, m. */
function offLine(line: readonly (readonly [number, number])[], x: number, y: number): number {
  return Math.min(...line.map((a, i) => {
    const b = line[i + 1] ?? a;
    const [ux, uy] = [b[0] - a[0], b[1] - a[1]];
    const t = Math.max(0, Math.min(1, ((x - a[0]) * ux + (y - a[1]) * uy) / (ux * ux + uy * uy || 1)));
    return Math.hypot(x - a[0] - ux * t, y - a[1] - uy * t);
  }));
}
/** What a vehicle is called for short: "Hare" for the Hare open buggy. */
export const shortName = (d: ShipDesign) => (d.name ?? d.id).replace(/ .*$/, "");
/** Its vehicles as things to put down: each the pack's own design, so it can be driven. */
export function vehiclesToPut(motors: Motors, label: string, world: World, middle: GroundSpot, parked: readonly Parked[], had: readonly string[] = []) {
  const used = new Map<string, number>();
  for (const id of had) used.set(id, (used.get(id) ?? 0) + 1);
  return parked.flatMap((v): { from: MadeFrom; name: string; at: ConstructPlace }[] => {
    const d = motors.designs.get(v.vehicle.id);
    if (!d) return [];
    const n = (used.get(d.id) ?? 0) + 1;
    used.set(d.id, n);
    const called = `${label} ${shortName(d)}${n > 1 ? ` ${n}` : ""}`;
    return [{ from: { design: { id: d.id, kind: "vehicle", label: d.name ?? d.id } }, name: called, at: { ...world, ground: { ...spotBeside(middle, world.radius_m, v.east_m, v.north_m), faces_deg: v.faces_deg } } }];
  });
}

/** The rules bases are laid out by, as the packs in force have them. */
export const readBaseRules = async (session: ViewSession): Promise<BaseDesignRules | null> => ((await session.settings(["base_design"]).catch(() => ({}) as Record<string, unknown>)).base_design as BaseDesignRules | undefined) ?? null;
/** How far round a base's middle its shore is looked for, m. */
const shoreHalf = (reach_m: number) => reach_m + SHORE_WITHIN_M + 100;
/** The liquid near a base that reaches so far. */
export const wetRound = async (session: ViewSession, world: World, middle: GroundSpot, reach_m: number): Promise<Wet | null> => {
  const system = systemOfPlace(world.world);
  return system ? readWet(session, system, world.world, world.radius_m, middle, shoreHalf(reach_m)).catch(() => null) : null;
};
/** What a spot is like, as far as it says which vehicles go there. */
export async function fleetSpot(session: ViewSession, world: string, at: GroundSpot): Promise<FleetSpot> {
  const s = await readBaseSpot(session, world, at.lat_deg, at.lon_deg).catch(() => null);
  if (!s) return {};
  // The air over ground with no weather is the kernel's to say.
  const sums = s.ask.pressure_pa === undefined ? await session.baseSums({ population: 1, ...s.ask }).catch(() => null) : null;
  const pa = s.ask.pressure_pa ?? (sums?.ok ? sums.sums.outside_pa : undefined);
  return { wet: s.wet, ...(s.temperature_k !== undefined ? { temperature_k: s.temperature_k } : {}), ...(s.gravity_m_s2 !== undefined ? { gravity_m_s2: s.gravity_m_s2 } : {}), ...(pa !== undefined ? { outside_pa: pa } : {}) };
}

/** A base's vehicles where they are parked, its boats among them, and the dock and the track to it that it did not have. */
export interface Round {
  parked: Parked[];
  dock?: Dock;
  works?: SetPiece;
  ways: BuiltWay[];
}
/** Lay them out: the dock first, so that nothing is parked in the way of its dock. */
export function layRound(set: { plan: BasePlan | null; pieces: readonly SetPiece[]; digs?: readonly SetDig[] }, list: readonly FleetOne[], motors: Pick<Motors, "designs" | "palette">, seed: number, o: { flat?: (east_m: number, north_m: number) => boolean; wet?: Wet | null; standing?: readonly Standing[]; had?: Dock } = {}): Round {
  const hull = (id: string): Hull | null => {
    const build = (motors.designs.get(id)?.made as { build?: BuildRecipe } | undefined)?.build;
    return build ? floatHullOf(placeBuild(build, motors.palette).placed) : null;
  };
  const standing = o.standing ?? [];
  const w = o.wet ? shoreside(set, list, motors.palette, o.wet, hull, { standing, ...(o.flat ? { flat: o.flat } : {}), ...(o.had ? { had: o.had } : {}) }) : null;
  const plan = set.plan && w?.ways.length ? { ...set.plan, ways: [...set.plan.ways, ...w.ways] } : set.plan;
  const land = parkFleet({ ...set, plan, pieces: [...set.pieces, ...(w?.works ? [w.works] : [])] }, list, motors.palette, seed, { ...(o.flat ? { flat: o.flat } : {}), standing: [...standing, ...(w ? shoresideStands(w) : [])] });
  return { parked: [...land, ...(w?.boats ?? [])], ...(w?.dock ? { dock: w.dock } : {}), ...(w?.works ? { works: w.works } : {}), ways: w?.ways ?? [] };
}
type Put = { from: MadeFrom; name: string; at: ConstructPlace };
/** Those as things to put down. `had`: the designs of the vehicles it has already, for the numbers in their names. */
export function roundToPut(motors: Motors, label: string, world: World, middle: GroundSpot, round: Round, had: readonly string[] = []): Put[] {
  const d = round.dock;
  const y = round.works;
  const name = `${label} dock`;
  return [
    ...(d ? [{ from: { design: { id: "base-dock", kind: "site" as const, label: name, made: JSON.parse(JSON.stringify({ build: { ...d.recipe, name } })) } }, name, at: { ...world, ground: { ...spotBeside(middle, world.radius_m, d.east_m, d.north_m), faces_deg: d.faces_deg } } }] : []),
    ...(y ? [{ from: { design: { id: "base-dock-stores", kind: "site" as const, label: `${label} ${y.name}`, made: JSON.parse(JSON.stringify({ build: { ...y.recipe, name: `${label} ${y.name}` } })) } }, name: `${label} ${y.name}`, at: { ...world, ground: spotBeside(middle, world.radius_m, y.east_m, y.north_m) } }] : []),
    ...vehiclesToPut(motors, label, world, middle, round.parked, had),
  ];
}
/** In words, what it has at the shore; "" where that is nothing. */
export function afloatWords(round: Round, wet: Wet | null): string {
  const boats = round.parked.filter((v) => v.job.by === "dock").length;
  return boats && wet ? `${boats === 1 ? "a boat" : `${sayCount(boats)} boats`}${round.dock ? ` and a dock` : ""}${round.works ? " with its stores" : ""} on the ${wet.name ?? "shore"}` : "";
}
const sayCount = (n: number) => ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"][n] ?? String(n);

/** Pads this near a base are its own, m. */
const OWN_PAD_M = 450;
/**
 * What comes to the bases among things put on a world: each with people in it parks its vehicles round it, clear of
 * everything else that is put there, and has a dock where a shore is near. `made`: how each is built.
 * `works`: how the ground is reshaped as they are put there.
 */
export async function comesToBases(session: ViewSession, world: World, things: readonly { name: string; design: string; at: GroundSpot; made?: BuildRecipe }[], works: readonly GroundShape[] = []): Promise<Put[]> {
  const [motors, rules] = await Promise.all([readMotors(session), readBaseRules(session)]);
  if (!rules) return [];
  const built = things.map((t) => t.made ?? (motors.designs.get(t.design)?.made as { build?: BuildRecipe } | undefined)?.build);
  const out: Put[] = [];
  const parked: { at: GroundSpot; reach_m: number }[] = [];
  for (const [i, t] of things.entries()) {
    const recipe = built[i];
    const kind = motors.designs.get(t.design)?.class;
    if (!recipe || (kind !== undefined && kind !== "site" && kind !== "base")) continue;
    const plan = planOfBuild(recipe, motors.palette);
    if (!fleetOfBuild(recipe, plan, rules, motors.palette)) continue;
    const middle: GroundSpot = { lat_deg: t.at.lat_deg, lon_deg: t.at.lon_deg };
    const fleet = fleetOfBuild(recipe, plan, rules, motors.palette, await fleetSpot(session, world.world, middle))!;
    const off = (g: GroundSpot) => metresFrom(middle, g, world.radius_m);
    const pieces: SetPiece[] = [{ id: "base", name: t.name, recipe, east_m: 0, north_m: 0 }];
    const standing: Standing[] = parked.map((p) => ({ east_m: off(p.at)[0], north_m: off(p.at)[1], reach_m: p.reach_m }));
    let pads = 0;
    for (const [k, q] of things.entries()) {
      if (k === i) continue;
      const [east_m, north_m] = off(q.at);
      const b = built[k];
      if (b && q.design === "landing-pad" && Math.hypot(east_m, north_m) < OWN_PAD_M) pieces.push({ id: `pad-${++pads}`, name: q.name, recipe: b, east_m, north_m });
      else standing.push({ east_m, north_m, reach_m: b ? groundReach(b, motors.palette) : 40 });
    }
    const reach = Math.max(groundReach(recipe, motors.palette), ...pieces.map((p) => Math.hypot(p.east_m, p.north_m)));
    const [flat, wet] = await Promise.all([flatRound(session, world.world, world.radius_m, middle, reach + 120), wetRound(session, world, middle, groundReach(recipe, motors.palette))]);
    const fit = flatOnceWorked(flat, works, middle, world.radius_m);
    const round = layRound({ plan, pieces }, chooseFleet(fleet.fleet, fleet.people, motors.offered, { pieces }), motors, fleet.fleet.seed, { standing, wet, ...(fit ? { flat: fit } : {}) });
    const put = roundToPut(motors, t.name, world, middle, { ...round, ways: [] });
    for (const p of put) parked.push({ at: (p.at as World).ground!, reach_m: 7 });
    if (round.dock) parked.push({ at: spotBeside(middle, world.radius_m, round.dock.east_m, round.dock.north_m), reach_m: round.dock.length_m / 2 });
    out.push(...put);
  }
  return out;
}
