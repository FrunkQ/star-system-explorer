// A base and everything that stands by it, put on a world as one change (BM1): the base maker and the Base yard both put
// theirs down here. Every piece is built from its own recipe, so it can be changed on its card after.
import { buildOfPlan, chooseFleet, deepOf, digReach, grownBy, Library, readLooks, grownMine, groundReach, groundHeightAt, levelNear, minedFor, movedBy, parkFleet, patchRound, peopleOf, planOfBuild, type BasePlan, type BuildRecipe, type Dig, type SetDig, everyPart, type Parked, type SetPiece, type WorkedAt } from "../../../renderer/src/index.ts";
import { baseVehicles, commitGroundwork, packDesigns, readPartsFile, readShipsFile, type BaseVehicle, type ShipDesign, DESIGN_FIELD, nextGroundworkId, PRESENT_S, putConstructs, say, secondsNotAfter, sincePresent, spotBeside, systemOfPlace, type AdoptedFrom, type ConstructPlace, type Groundwork, type GroundworkDraft, type GroundSpot, type LandingBuilt, type Json, type MadeFrom, type PartsPalette, type ViewSession, type Workspace } from "../../../ui-contract/src/index.ts";

type World = ConstructPlace & { around: "world" };

export const plainJson = (v: unknown): Json => JSON.parse(JSON.stringify(v)) as Json;

type Apart = { pieces: SetPiece[]; digs?: SetDig[] };
/** Something apart from a base's rooms, as its floor plan shows it. `dug`: ground its people have worked, in a word or two. */
export interface StandsApart {
  id: string;
  name: string;
  east_m: number;
  north_m: number;
  r_m: number;
  dug?: string;
}
/** What stands apart from a base's own rooms, for its floor plan: its other pieces, and the ground its people have worked. */
export function standsApart(made: Apart, palette: PartsPalette): StandsApart[] {
  const apart = (x: SetPiece | SetDig, r_m: number) => ({ id: x.id, name: x.name.trim().replace(/^./, (c) => c.toUpperCase()), east_m: x.east_m, north_m: x.north_m, r_m });
  return [...made.pieces.slice(1).map((p) => apart(p, groundReach(p.recipe, palette))), ...(made.digs ?? []).map((d) => ({ ...apart(d, digReach(d.digs)), dug: d.id === "pit" ? PIT : TIP }))];
}
/** The same with one of them moved. */
export function movedApart(made: Apart, id: string, east_m: number, north_m: number): Apart {
  const to = <T extends { id: string }>(x: T): T => (x.id === id ? { ...x, east_m, north_m } : x);
  return { pieces: made.pieces.map(to), ...(made.digs ? { digs: made.digs.map(to) } : {}) };
}

/** A base's own build and its mine with a changed plan: rooms added to it dig its pit on (mine-growth.ts). */
export function withPlan<T extends Apart & { plan: BasePlan }>(made: T, plan: BasePlan, palette: PartsPalette): T {
  const [pit, tip] = (["pit", "tip"] as const).map((id) => made.digs?.find((d) => d.id === id));
  // What its rooms were laid out with says how much rock goes with each metre of them, however often it is changed after.
  const mined_m = pit ? (made.pieces[0]?.recipe.mined_m ?? minedFor(made.plan, pit.digs, palette)) : undefined;
  const others = made.pieces.slice(1).map((p) => ({ east_m: p.east_m, north_m: p.north_m, reach_m: groundReach(p.recipe, palette) }));
  const g = pit ? grownMine(plan, palette, others, pit, tip ?? null, mined_m!) : null;
  const now = g ? { ...plan, ways: g.ways } : plan;
  const base = { ...buildOfPlan(now, palette), ...grownBy(made.pieces[0]?.recipe ?? buildOfPlan(now, palette)), ...(mined_m ? { mined_m } : {}) };
  return { ...made, plan: now, pieces: made.pieces.map((p, i) => (i ? p : { ...p, recipe: base })), ...(g ? { digs: made.digs!.map((d) => (d.id === "pit" ? { ...d, digs: g.pit } : g.tip ? { ...d, digs: [g.tip] } : d)) } : {}) };
}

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
export function parkedAt(made: Apart & { plan?: BasePlan }, offered: readonly BaseVehicle[], palette: PartsPalette, flat?: (east_m: number, north_m: number) => boolean): Parked[] {
  const base = made.pieces[0];
  const fleet = base?.recipe.fleet;
  const plan = made.plan ?? (base && planOfBuild(base.recipe, palette));
  if (!fleet || !plan) return [];
  return parkFleet({ plan, pieces: made.pieces, ...(made.digs ? { digs: made.digs } : {}) }, chooseFleet(fleet, peopleOf(fleet, plan, palette), offered), palette, fleet.seed, flat ? { flat } : {});
}
/** The steepest ground a vehicle is left standing on, rise over run (about 11°; fudge register, GV5-fleet). */
const PARK_SLOPE = 0.2;
/** Whether ground is dry and level enough to park on, read once for all of a base. */
async function flatRound(session: ViewSession, world: string, radius_m: number, middle: GroundSpot, half_m: number): Promise<((east_m: number, north_m: number) => boolean) | undefined> {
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
/** What a vehicle is called for short: "Hare" for the Hare open buggy. */
const shortName = (d: ShipDesign) => (d.name ?? d.id).replace(/ .*$/, "");
/** Its vehicles as things to put down: each the pack's own design, so it can be driven. */
function vehiclesToPut(motors: Motors, label: string, world: World, middle: GroundSpot, parked: readonly Parked[], had: readonly string[] = []) {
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

/** The clock second things are put at: the date the chart shows, else the campaign's now. */
export async function putAt(session: ViewSession, workspace: Workspace): Promise<number> {
  return sincePresent(await clockNow(session, workspace));
}
async function clockNow(session: ViewSession, workspace: Workspace): Promise<bigint> {
  const now = await session.campaignNow();
  return workspace.time?.view_s ?? (now.ok ? now.at_s : PRESENT_S);
}

/** How far a base may go for level ground, m: still in sight of where it was asked for, and a short walk. */
const LEVEL_WITHIN_M = 800;
const WINDS = ["east", "north-east", "north", "north-west", "west", "south-west", "south", "south-east"];

/** `adopt`: the world's own call that the first piece answers. `from`: where someone stands, metres east and north of
 * `middle`, kept clear. `digs`: the ground its people have worked, dug in the same deed. `just_there`: the spot was chosen for its shape. Else on a slope it goes to the levellest ground near, and `moved` says where, in words. */
export async function putBase(session: ViewSession, workspace: Workspace, o: { label: string; pieces: readonly SetPiece[]; digs?: readonly SetDig[]; world: World; middle: GroundSpot; palette: PartsPalette; adopt?: string; from?: { x: number; y: number }; just_there?: boolean; /** Leave its vehicles out. */ no_vehicles?: boolean; /** Left out: `PLACED_IS_KNOWN`. */ players_know?: boolean }): Promise<Awaited<ReturnType<typeof putConstructs>> & { moved?: string }> {
  const reach = Math.max(...o.pieces.map((p) => Math.hypot(p.east_m, p.north_m) + groundReach(p.recipe, o.palette)), ...(o.digs ?? []).map((d) => Math.hypot(d.east_m, d.north_m) + digReach(d.digs)));
  const over = Math.min(90, Math.max(30, groundReach(o.pieces[0]!.recipe, o.palette)));
  const system = systemOfPlace(o.world.world);
  const level = system && !o.just_there ? await levelNear(session, system, o.world.world, o.world.radius_m, o.middle, LEVEL_WITHIN_M, over, o.from && { ...o.from, r_m: reach + 10 }).catch(() => null) : null;
  const middle = level?.at ?? o.middle;
  const off = level ? Math.hypot(level.east_m, level.north_m) : 0;
  const moved = level && off > 1 ? `${say(off, "length", undefined, { sig: 2 }).text} to the ${WINDS[(Math.round(Math.atan2(level.north_m, level.east_m) / (Math.PI / 4)) + 8) % 8]}, where the ground is leveller` : undefined;
  const set = o.pieces.map((p, i): { from: MadeFrom | AdoptedFrom; name: string; at: ConstructPlace } => {
    const name = i === 0 ? o.label : `${o.label} ${p.name.trim()}`;
    const mined_m = i === 0 ? (p.recipe.mined_m ?? minedOf(p.recipe, o.digs, o.palette)) : 0;
    const made = plainJson({ build: { ...p.recipe, name, ...(mined_m ? { mined_m } : {}) } satisfies BuildRecipe });
    return {
      from: i === 0 && o.adopt ? { adopt: o.adopt, made } : { design: { id: `base-${p.id}`, kind: "site", label: name, made } },
      name,
      at: { ...o.world, ground: i === 0 ? middle : spotBeside(middle, o.world.radius_m, p.east_m, p.north_m) },
    };
  });
  if (!o.no_vehicles) {
    const [motors, flat] = await Promise.all([readMotors(session), flatRound(session, o.world.world, o.world.radius_m, middle, reach + 120)]);
    set.push(...vehiclesToPut(motors, o.label, o.world, middle, parkedAt({ pieces: [...o.pieces], ...(o.digs ? { digs: [...o.digs] } : {}) }, motors.offered, o.palette, flat)));
  }
  // One place marks the whole of it: the rest stand at theirs without a mark of their own on the map.
  const r = await putConstructs(session, workspace, { name: o.label, set, since_present_s: await putAt(session, workspace), one_place: true, ...(o.players_know !== undefined ? { players_know: o.players_know } : {}) });
  if (!r.ok) return r;
  const dug = await dig(session, workspace, o, middle, r.made[0]!);
  return dug ? { ok: false, message: dug, made: r.made } : moved ? { ...r, moved } : r;
}

const minedOf = (base: BuildRecipe, digs: readonly SetDig[] | undefined, palette: PartsPalette): number => {
  const pit = digs?.find((d) => d.id === "pit");
  const plan = pit && planOfBuild(base, palette);
  return plan ? minedFor(plan, pit.digs, palette) : 0;
};

const [PIT, TIP] = ["mine pit", "spoil tip"] as const;

/** Metres east and north of a spot on a world this size. */
const flatFrom = (at: GroundSpot, radius_m: number) => (lat: number, lon: number) => {
  const m = (radius_m * Math.PI) / 180;
  return { east_m: ((((lon - at.lon_deg + 540) % 360) + 360) % 360 - 180) * m * Math.cos((at.lat_deg * Math.PI) / 180), north_m: (lat - at.lat_deg) * m };
};
/** A base's own pit, or its own tip, among a world's worked ground: the records round one middle. */
function ownWorks(works: readonly Groundwork[], address: string, kind: string): Groundwork[] {
  const all = works.filter((g) => g.made_for === address && g.kind === kind && g.shape.line.length === 1 && "by_m" in g.shape.change);
  return all.filter((g) => String(g.shape.line) === String(all[0]!.shape.line));
}

/** The pit and the tip of a base that stands already, for its floor plan. */
export async function mineOf(session: ViewSession, workspace: Workspace, o: { address: string; world: string; radius_m: number; at: GroundSpot }): Promise<StandsApart[]> {
  const standing = await session.groundworksOn?.({ world: o.world, at_s: secondsNotAfter(await clockNow(session, workspace)) });
  if (!standing?.ok) return [];
  return [PIT, TIP].flatMap((kind) => {
    const own = ownWorks(standing.works, o.address, kind);
    if (!own.length) return [];
    const r_m = Math.max(...own.map((g) => g.shape.half_width_m + g.shape.side_m));
    return [{ id: kind, name: kind.replace(/^./, (c) => c.toUpperCase()), ...flatFrom(o.at, o.radius_m)(...own[0]!.shape.line[0]!), r_m, dug: kind }];
  });
}

/**
 * A base that stands already, kept with its rooms changed: its build, and its pit dug on where it has grown, as one deed with
 * one Undo. `was` is what its design field says now, `old` the build that is, `round` what stands about it. Says how deep the
 * pit is now, or why it was not kept.
 */
export async function keepGrown(session: ViewSession, workspace: Workspace, o: { address: string; name: string; world: string; radius_m: number; was: Json; old: BuildRecipe; build: BuildRecipe; palette: PartsPalette; at_yr: number; round: readonly LandingBuilt[]; /** The marked place it stands at, which what comes to it joins. */ place?: string }): Promise<{ ok: boolean; message?: string; build?: BuildRecipe }> {
  const here = o.round.find((b) => b.id === o.address);
  const at_s = secondsNotAfter(await clockNow(session, workspace));
  const standing = here && session.groundworksOn ? await session.groundworksOn({ world: o.world, at_s }) : null;
  const works = standing?.ok ? standing.works : [];
  const own = (kind: string) => ownWorks(works, o.address, kind);
  const flat = (lat: number, lon: number) => flatFrom(here!, o.radius_m)(lat, lon);
  const worked = (gs: readonly Groundwork[]) => (gs.length ? { ...flat(...gs[0]!.shape.line[0]!), digs: gs.map((g) => ({ half_width_m: g.shape.half_width_m, side_m: g.shape.side_m, by_m: (g.shape.change as { by_m: number }).by_m })) } : null);
  const [pits, tips] = [own(PIT), own(TIP)];
  const [pit, tip] = [worked(pits), worked(tips)];
  const [before, plan] = [planOfBuild(o.old, o.palette), planOfBuild(o.build, o.palette)];
  const mined_m = pit && before ? (o.old.mined_m ?? minedFor(before, pit.digs, o.palette)) : 0;
  const others = o.round.filter((b) => b.id !== o.address).map((b) => ({ ...flat(b.lat_deg, b.lon_deg), reach_m: b.model.build ? groundReach(b.model.build as unknown as BuildRecipe, o.palette) : LANDED_REACH_M }));
  const g = pit && plan ? grownMine(plan, o.palette, others, pit, tip, mined_m) : null;
  const { ways: _, ...bare } = o.build;
  const build = plainJson({ build: { ...(g ? { ...bare, ...(g.ways.length ? { ways: g.ways } : {}) } : o.build), ...grownBy(o.old), ...(mined_m ? { mined_m } : {}) } });
  const r = await session.send({ kind: "set_value", address: o.address, field: DESIGN_FIELD, value: build, at_yr: o.at_yr });
  if (r.status !== "applied") return { ok: false, message: r.status === "refused" ? r.reason : r.status === "error" ? r.message : "Sent to the game master." };
  workspace.noteApplied({ address: o.address, field: DESIGN_FIELD, before: { value: plainJson(o.was), display: `${o.name} as it was` }, after: { value: build, display: `${o.name}'s blocks` }, event_id: r.event_id, at_yr: o.at_yr });
  const kept = { ok: true, build: (build as { build: unknown }).build as BuildRecipe };
  // Its new vehicles first: what they are parked clear of is what stands there now.
  const came = here && plan && before && o.old.fleet ? await moreVehicles(session, workspace, o, here, before, plan, [[PIT, pit, g?.pit], [TIP, tip, g?.tip && [g.tip]]].flatMap(([kind, was, now]): SetDig[] => (was ? [{ id: kind === PIT ? "pit" : "tip", name: "", east_m: (was as WorkedAt).east_m, north_m: (was as WorkedAt).north_m, digs: [...((now as Dig[] | undefined) ?? (was as WorkedAt).digs)] }] : []))) : "";
  if (!g) return came ? { ...kept, message: came } : kept;
  const ids: { id: string }[] = [...works];
  for (const [had, digs] of [[pits, g.pit], [tips, g.tip ? [g.tip] : []]] as const) {
    for (let i = 0; i < Math.max(had.length, digs.length); i++) {
      const [was, d] = [had[i] ?? null, digs[i]];
      // A tip that has not grown keeps its own; a pit dug in fewer, higher benches leaves none of the old ones.
      if (!d && had === tips) continue;
      const like = was ?? had[0]!;
      const id = was?.id ?? nextGroundworkId(ids);
      if (!was) ids.push({ id });
      // It stays the thing's own, so who does not know of the base is not told of its hole.
      const now: GroundworkDraft | null = d ? { world: o.world, id, shape: { line: like.shape.line, half_width_m: d.half_width_m, side_m: d.side_m, change: { by_m: d.by_m } }, ...(like.name ? { name: like.name } : {}), ...(like.kind ? { kind: like.kind } : {}), ...(like.made_by ? { made_by: like.made_by } : {}), made_for: o.address, ...(like.natural !== undefined ? { natural: like.natural } : {}) } : null;
      const done = await commitGroundwork(session, workspace, was, now, at_s, true);
      if (done.status !== "applied") return { ...kept, message: `Its rooms are kept, and not all of its pit was dug: ${done.status === "refused" ? done.reason : done.status === "error" ? done.message : "it waits for the game master's screen"}.` };
    }
  }
  const m = (x: number) => say(x, "length", undefined, { sig: 2 }).text;
  return { ...kept, message: `It has grown, so its pit is dug on: ${m(deepOf(g.pit))} deep and ${m(2 * digReach(g.pit))} across${movedBy(tip?.digs ?? []) && g.tip ? ", with more on its tip" : ""}.${g.short ? " What stands round it leaves no room to dig all it would." : ""}${came ? ` ${came}` : ""}` };
}
/** The vehicles a base has come to need by growing, parked clear of what stands there, as part of the change that grew it. What it had stays where it is. Says what came. */
async function moreVehicles(session: ViewSession, workspace: Workspace, o: Parameters<typeof keepGrown>[2], here: LandingBuilt, before: BasePlan, plan: BasePlan, digs: readonly SetDig[]): Promise<string> {
  const fleet = o.old.fleet!;
  const motors = await readMotors(session);
  const list = (p: BasePlan) => chooseFleet(fleet, peopleOf(fleet, p, o.palette), motors.offered);
  const had = new Set(list(before).map((v) => v.id));
  const need = list(plan).filter((v) => !had.has(v.id));
  if (!need.length) return "";
  const flat = flatFrom(here, o.radius_m);
  const recipeOf = (b: LandingBuilt) => b.model.build as unknown as BuildRecipe | undefined;
  const label = here.name || o.name;
  // Its own pads, fuel and works are known by the names they were put down with.
  const known = o.round.flatMap((b): SetPiece[] => {
    const own = b.id !== o.address && b.name.startsWith(`${label} `) ? b.name.slice(label.length + 1) : "";
    const n = Number(/\d+$/.exec(own)?.[0] ?? 1);
    const id = /^(landing pad|pad \d+)$/.test(own) ? `pad-${n}` : /^launch pad$/.test(own) ? "launch" : /^fuel \d+$/.test(own) ? `fuel-${n}` : /^dome$/.test(own) ? "dome" : recipeOf(b)?.parts.some((p) => p.part.startsWith("works-")) && own ? `works-${b.id}` : "";
    return id && recipeOf(b) ? [{ id, name: own, recipe: recipeOf(b)!, ...flat(b.lat_deg, b.lon_deg) }] : [];
  });
  const mine = new Set(known.map((p) => `${p.east_m},${p.north_m}`));
  const standing = o.round.filter((b) => b.id !== o.address).map((b) => ({ ...flat(b.lat_deg, b.lon_deg), reach_m: recipeOf(b) ? groundReach(recipeOf(b)!, motors.palette) : LANDED_REACH_M })).filter((b) => !mine.has(`${b.east_m},${b.north_m}`));
  const reach = Math.max(120, ...known.map((p) => Math.hypot(p.east_m, p.north_m)), ...digs.map((d) => Math.hypot(d.east_m, d.north_m)));
  const middle: GroundSpot = { lat_deg: here.lat_deg, lon_deg: here.lon_deg };
  const level = await flatRound(session, o.world, o.radius_m, middle, reach + 120);
  const parked = parkFleet({ plan, pieces: known, digs }, need, o.palette, fleet.seed, { standing, ...(level ? { flat: level } : {}) });
  const hadDesigns = o.round.flatMap((b) => (b.name.startsWith(`${label} `) ? [...motors.designs.values()].filter((d) => d.class === "vehicle" && b.name.slice(label.length + 1).replace(/ \d+$/, "") === shortName(d)).map((d) => d.id) : []));
  const world: World = { around: "world", world: o.world, label: "", radius_m: o.radius_m, height_km: 0, angle_deg: 0 };
  const set = vehiclesToPut(motors, label, world, middle, parked, hadDesigns);
  if (!set.length) return "";
  const r = await putConstructs(session, workspace, { name: `${label}'s vehicles`, set: set.map((s) => ({ ...s, at: { ...s.at, ground: { ...(s.at as World).ground!, ...(o.place ? { place: o.place } : {}) } } as ConstructPlace })), since_present_s: await putAt(session, workspace), known_with: o.address, joined: true, one_place: true });
  const names = parked.map((v) => motors.designs.get(v.vehicle.id)?.name).filter((x) => x !== undefined);
  const count = (n: string) => names.filter((x) => x === n).length;
  return r.ok ? `It has more to drive: ${[...new Set(names)].map((n) => (count(n) > 1 ? `${n} (${count(n)})` : n)).join(", ")}.` : `Not all its new vehicles were put there: ${r.message}.`;
}
/** How far something reaches whose shape is not read here (a landed ship), m. */
const LANDED_REACH_M = 40;

/** Its pit and its tip as records of worked ground, part of the deed that put it down. Says why when one was refused. */
async function dig(session: ViewSession, workspace: Workspace, o: { label: string; digs?: readonly SetDig[]; world: World }, middle: GroundSpot, made_for: string): Promise<string | null> {
  if (!o.digs?.length) return null;
  if (!session.groundworksOn) return "ground is dug on the game master's machine";
  const at_s = secondsNotAfter(await clockNow(session, workspace));
  const world = o.world.world;
  const standing = await session.groundworksOn({ world, at_s });
  if (!standing.ok) return standing.message;
  const ids: { id: string }[] = [...standing.works];
  for (const d of o.digs) {
    const at = spotBeside(middle, o.world.radius_m, d.east_m, d.north_m);
    for (const { half_width_m, side_m, by_m } of d.digs) {
      const id = nextGroundworkId(ids);
      ids.push({ id });
      const shape = { line: [[at.lat_deg, at.lon_deg] as [number, number]], half_width_m, side_m, change: { by_m } };
      const r = await commitGroundwork(session, workspace, null, { world, id, shape, name: `${o.label} ${d.name.trim()}`, kind: d.id === "pit" ? PIT : TIP, made_by: o.label, made_for }, at_s, true);
      if (r.status !== "applied") return r.status === "refused" ? r.reason : r.status === "error" ? r.message : "the digging waits for the game master's screen";
    }
  }
  return null;
}
