// A base and everything that stands by it, put on a world as one change (BM1): the base maker and the Base yard both put
// theirs down here. Every piece is built from its own recipe, so it can be changed on its card after.
import { withSizes, besideLiquid, shoreward, buildOfPlan, chooseFleet, deepOf, digReach, dockAt, flatRound, fleetOfBuild, fleetSpot, grownBy, grownMine, groundReach, isDock, layRound, levelNear, minedFor, movedBy, peopleOf, planOfBuild, readBaseRules, readMotors, roundToPut, shortName, afloatWords, wetRound, type BasePlan, type BuildRecipe, type Dig, type Fleet, type SetDig, type SetPiece, type WorkedAt } from "../../../renderer/src/index.ts";
import { commitGroundwork, DESIGN_FIELD, findSite, type BaseSite, nextGroundworkId, PRESENT_S, putConstructs, say, secondsNotAfter, sincePresent, spotBeside, systemOfPlace, type AdoptedFrom, type ConstructPlace, type Groundwork, type GroundworkDraft, type GroundSpot, type LandingBuilt, type Json, type MadeFrom, type PartsPalette, type ViewSession, type Workspace } from "../../../ui-contract/src/index.ts";

type World = ConstructPlace & { around: "world" };

export { parkedAt, readMotors, type Motors } from "../../../renderer/src/index.ts";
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
/** The same for one put down to be by a liquid. */
const LEVEL_BY_SHORE_M = 150;
/** Kinds of place that are liquid, or that a river runs in: what goes there wants its shore. */
const LIQUID = /sea|lake|lacus|sinus|river|flumen|ocean|bay|lagoon/;
/** A good spot for a base by a point that suits it (`findSite`), and by the shore itself where the point is a sea, a lake or a river. */
export async function findBaseSite(session: ViewSession, world: { address: string; radius_m: number; label: string }, kinds: readonly string[] | undefined, seed: number, taken: readonly { lat_deg: number; lon_deg: number }[] = []): Promise<BaseSite & { shore?: true }> {
  const site = await findSite(session, world, kinds, seed, taken);
  const system = systemOfPlace(world.address);
  if (!system || !site.by || !LIQUID.test(site.by.kind)) return site;
  const at = [session, system, world.address, world.radius_m, site.spot] as const;
  const dry = async (s: GroundSpot) => {
    const j = await session.planDescent({ system, body: world.address, lat_deg: s.lat_deg, lon_deg: s.lon_deg, lander: "capsule" });
    return j.ok && !j.plan.site.under_liquid;
  };
  const spot = (/^river/.test(site.by.kind) ? null : await shoreward(...at, site.by, dry).catch(() => null)) ?? (await besideLiquid(...at, dry).catch(() => null));
  return spot ? { ...site, spot, shore: true } : site;
}
const WINDS = ["east", "north-east", "north", "north-west", "west", "south-west", "south", "south-east"];

/** `adopt`: the world's own call that the first piece answers. `from`: where someone stands, metres east and north of
 * `middle`, kept clear. `digs`: the ground its people have worked, dug in the same deed. `just_there`: the spot was chosen for its shape. Else on a slope it goes to the levellest ground near, and `moved` says where, in words. */
export async function putBase(session: ViewSession, workspace: Workspace, o: { label: string; pieces: readonly SetPiece[]; digs?: readonly SetDig[]; world: World; middle: GroundSpot; palette: PartsPalette; adopt?: string; from?: { x: number; y: number }; just_there?: boolean; /** It was put by a shore, and is to stay there. */ shore?: boolean; /** Leave its vehicles out. */ no_vehicles?: boolean; /** Left out: `PLACED_IS_KNOWN`. */ players_know?: boolean }): Promise<Awaited<ReturnType<typeof putConstructs>> & { moved?: string; /** Its dock and boats, in words. */ afloat?: string }> {
  const reach = Math.max(...o.pieces.map((p) => Math.hypot(p.east_m, p.north_m) + groundReach(p.recipe, o.palette)), ...(o.digs ?? []).map((d) => Math.hypot(d.east_m, d.north_m) + digReach(d.digs)));
  const over = Math.min(90, Math.max(30, groundReach(o.pieces[0]!.recipe, o.palette)));
  const system = systemOfPlace(o.world.world);
  const level = system && !o.just_there ? await levelNear(session, system, o.world.world, o.world.radius_m, o.middle, o.shore ? LEVEL_BY_SHORE_M : LEVEL_WITHIN_M, over, o.from && { ...o.from, r_m: reach + 10 }).catch(() => null) : null;
  const middle = level?.at ?? o.middle;
  const off = level ? Math.hypot(level.east_m, level.north_m) : 0;
  const moved = level && off > 1 ? `${say(off, "length", undefined, { sig: 2 }).text} to the ${WINDS[(Math.round(Math.atan2(level.north_m, level.east_m) / (Math.PI / 4)) + 8) % 8]}, where the ground is leveller` : undefined;
  // Its vehicles and its dock first: the track to the dock is part of its own build.
  let came: ReturnType<typeof roundToPut> = [];
  let ways: BuildRecipe["ways"] = [];
  let afloat = "";
  if (!o.no_vehicles) {
    const base = o.pieces[0]!.recipe;
    const plan = planOfBuild(base, o.palette);
    const [motors, rules, spot] = await Promise.all([readMotors(session), readBaseRules(session), base.fleet ? {} : fleetSpot(session, o.world.world, middle)]);
    const f = rules && fleetOfBuild(base, plan, rules, o.palette, spot);
    if (f) {
      const [flat, wet] = await Promise.all([flatRound(session, o.world.world, o.world.radius_m, middle, reach + 120), wetRound(session, o.world, middle, groundReach(base, o.palette))]);
      const round = layRound({ plan, pieces: o.pieces, ...(o.digs ? { digs: o.digs } : {}) }, chooseFleet(f.fleet, f.people, motors.offered, o), motors, f.fleet.seed, { wet, ...(flat ? { flat } : {}) });
      came = roundToPut(motors, o.label, o.world, middle, round);
      ways = round.ways;
      afloat = afloatWords(round, wet);
    }
  }
  const set = o.pieces.map((p, i): { from: MadeFrom | AdoptedFrom; name: string; at: ConstructPlace } => {
    const name = i === 0 ? o.label : `${o.label} ${p.name.trim()}`;
    const mined_m = i === 0 ? (p.recipe.mined_m ?? minedOf(p.recipe, o.digs, o.palette)) : 0;
    const made = plainJson(withSizes({ build: { ...p.recipe, name, ...(i === 0 && ways?.length ? { ways: [...(p.recipe.ways ?? []), ...ways] } : {}), ...(mined_m ? { mined_m } : {}) } satisfies BuildRecipe }, o.palette));
    return {
      from: i === 0 && o.adopt ? { adopt: o.adopt, made } : { design: { id: `base-${p.id}`, kind: "site", label: name, made } },
      name,
      at: { ...o.world, ground: i === 0 ? middle : spotBeside(middle, o.world.radius_m, p.east_m, p.north_m) },
    };
  });
  set.push(...came);
  // One place marks the whole of it: the rest stand at theirs without a mark of their own on the map.
  const r = await putConstructs(session, workspace, { name: o.label, set, since_present_s: await putAt(session, workspace), one_place: true, ...(o.players_know !== undefined ? { players_know: o.players_know } : {}) });
  if (!r.ok) return r;
  const dug = await dig(session, workspace, o, middle, r.made[0]!);
  return dug ? { ok: false, message: dug, made: r.made } : { ...r, ...(moved ? { moved } : {}), ...(afloat ? { afloat } : {}) };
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
  // One made before bases had vehicles is given its rules now, by the rooms it had (WC1).
  const rules = here && before && plan && !o.old.fleet ? await readBaseRules(session) : null;
  const fleet: Fleet | undefined = o.old.fleet ?? (rules ? fleetOfBuild(o.old, before, rules, o.palette, await fleetSpot(session, o.world, here!))?.fleet : undefined);
  const { ways: _, ...bare } = o.build;
  const build = plainJson(withSizes({ build: { ...(g ? { ...bare, ...(g.ways.length ? { ways: g.ways } : {}) } : o.build), ...grownBy(o.old), ...(fleet ? { fleet } : {}), ...(mined_m ? { mined_m } : {}) } }, o.palette));
  const r = await session.send({ kind: "set_value", address: o.address, field: DESIGN_FIELD, value: build, at_yr: o.at_yr });
  if (r.status !== "applied") return { ok: false, message: r.status === "refused" ? r.reason : r.status === "error" ? r.message : "Sent to the game master." };
  workspace.noteApplied({ address: o.address, field: DESIGN_FIELD, before: { value: plainJson(o.was), display: `${o.name} as it was` }, after: { value: build, display: `${o.name}'s blocks` }, event_id: r.event_id, at_yr: o.at_yr });
  const kept = { ok: true, build: (build as { build: unknown }).build as BuildRecipe };
  // Its new vehicles first: what they are parked clear of is what stands there now.
  const came = here && plan && before && fleet ? await moreVehicles(session, workspace, o, here, fleet, before, plan, [[PIT, pit, g?.pit], [TIP, tip, g?.tip && [g.tip]]].flatMap(([kind, was, now]): SetDig[] => (was ? [{ id: kind === PIT ? "pit" : "tip", name: "", east_m: (was as WorkedAt).east_m, north_m: (was as WorkedAt).north_m, digs: [...((now as Dig[] | undefined) ?? (was as WorkedAt).digs)] }] : []))) : "";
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
async function moreVehicles(session: ViewSession, workspace: Workspace, o: Parameters<typeof keepGrown>[2], here: LandingBuilt, fleet: Fleet, before: BasePlan, plan: BasePlan, digs: readonly SetDig[]): Promise<string> {
  const motors = await readMotors(session);
  const list = (p: BasePlan) => chooseFleet(fleet, peopleOf(fleet, p, o.palette), motors.offered, { pieces: known, digs });
  const flat = flatFrom(here, o.radius_m);
  const recipeOf = (b: LandingBuilt) => b.model.build as unknown as BuildRecipe | undefined;
  const label = here.name || o.name;
  const hadDesigns = o.round.flatMap((b) => (b.name.startsWith(`${label} `) ? [...motors.designs.values()].filter((d) => d.class === "vehicle" && b.name.slice(label.length + 1).replace(/ \d+$/, "") === shortName(d)).map((d) => d.id) : []));
  // Its own pads, fuel and works are known by the names they were put down with.
  const known = o.round.flatMap((b): SetPiece[] => {
    const own = b.id !== o.address && b.name.startsWith(`${label} `) ? b.name.slice(label.length + 1) : "";
    const n = Number(/\d+$/.exec(own)?.[0] ?? 1);
    const id = /^(landing pad|pad \d+)$/.test(own) ? `pad-${n}` : /^launch pad$/.test(own) ? "launch" : /^fuel \d+$/.test(own) ? `fuel-${n}` : /^dome$/.test(own) ? "dome" : recipeOf(b)?.parts.some((p) => p.part.startsWith("works-")) && own ? `works-${b.id}` : "";
    return id && recipeOf(b) ? [{ id, name: own, recipe: recipeOf(b)!, ...flat(b.lat_deg, b.lon_deg) }] : [];
  });
  // What it had is what its rules say it had; where it had no rules, what stands there by its name.
  const had = new Set(o.old.fleet ? list(before).map((v) => v.id) : []);
  const there = o.old.fleet ? [] : [...hadDesigns];
  const need = list(plan).filter((v) => {
    const i = there.indexOf(v.vehicle.id);
    if (i >= 0) there.splice(i, 1);
    return i < 0 && !had.has(v.id);
  });
  if (!need.length) return "";
  const mine = new Set(known.map((p) => `${p.east_m},${p.north_m}`));
  const standing = o.round.filter((b) => b.id !== o.address).map((b) => ({ ...flat(b.lat_deg, b.lon_deg), reach_m: recipeOf(b) ? groundReach(recipeOf(b)!, motors.palette) : LANDED_REACH_M })).filter((b) => !mine.has(`${b.east_m},${b.north_m}`));
  const reach = Math.max(120, ...known.map((p) => Math.hypot(p.east_m, p.north_m)), ...digs.map((d) => Math.hypot(d.east_m, d.north_m)));
  const middle: GroundSpot = { lat_deg: here.lat_deg, lon_deg: here.lon_deg };
  const world: World = { around: "world", world: o.world, label: "", radius_m: o.radius_m, height_km: 0, angle_deg: 0 };
  const [level, wet] = await Promise.all([flatRound(session, o.world, o.radius_m, middle, reach + 120), wetRound(session, world, middle, groundReach(o.build, motors.palette))]);
  // More boats lie at the dock it has.
  const pier = o.round.find((b) => b.name.startsWith(`${label} `) && recipeOf(b) && isDock(recipeOf(b)!));
  const at = pier && flat(pier.lat_deg, pier.lon_deg);
  const round = layRound({ plan, pieces: known, digs }, need, motors, fleet.seed, { standing: standing.filter((b) => b.east_m !== at?.east_m || b.north_m !== at.north_m), wet, ...(level ? { flat: level } : {}), ...(pier ? { had: dockAt(recipeOf(pier)!, motors.palette, at!.east_m, at!.north_m, pier.faces_deg ?? 0) } : {}) });
  const parked = round.parked;
  const set = roundToPut(motors, label, world, middle, { ...round, ways: [] }, hadDesigns);
  if (!set.length) return "";
  const r = await putConstructs(session, workspace, { name: `${label}'s vehicles`, set: set.map((s) => ({ ...s, at: { ...s.at, ground: { ...(s.at as World).ground!, ...(o.place ? { place: o.place } : {}) } } as ConstructPlace })), since_present_s: await putAt(session, workspace), known_with: o.address, joined: true, one_place: true });
  const names = parked.map((v) => motors.designs.get(v.vehicle.id)?.name).filter((x) => x !== undefined);
  const count = (n: string) => names.filter((x) => x === n).length;
  return r.ok ? `It has more to drive: ${[...new Set(names)].map((n) => (count(n) > 1 ? `${n} (${count(n)})` : n)).join(", ")}.${round.dock ? ` It has ${afloatWords(round, wet)}.` : ""}` : `Not all its new vehicles were put there: ${r.message}.`;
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
