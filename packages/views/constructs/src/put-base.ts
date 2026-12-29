// A base and everything that stands by it, put on a world as one change (BM1): the base maker and the Base yard both put
// theirs down here. Every piece is built from its own recipe, so it can be changed on its card after.
import { digReach, groundReach, levelNear, type BuildRecipe, type SetDig, type SetPiece } from "../../../renderer/src/index.ts";
import { commitGroundwork, nextGroundworkId, PRESENT_S, putConstructs, say, secondsNotAfter, sincePresent, spotBeside, systemOfPlace, type AdoptedFrom, type ConstructPlace, type GroundSpot, type Json, type MadeFrom, type PartsPalette, type ViewSession, type Workspace } from "../../../ui-contract/src/index.ts";

type World = ConstructPlace & { around: "world" };

export const plainJson = (v: unknown): Json => JSON.parse(JSON.stringify(v)) as Json;

type Apart = { pieces: SetPiece[]; digs?: SetDig[] };
/** What stands apart from a base's own rooms, for its floor plan: its other pieces, and the ground its people have worked. */
export function standsApart(made: Apart, palette: PartsPalette): { id: string; name: string; east_m: number; north_m: number; r_m: number }[] {
  const apart = (x: SetPiece | SetDig, r_m: number) => ({ id: x.id, name: x.name.trim().replace(/^./, (c) => c.toUpperCase()), east_m: x.east_m, north_m: x.north_m, r_m });
  return [...made.pieces.slice(1).map((p) => apart(p, groundReach(p.recipe, palette))), ...(made.digs ?? []).map((d) => apart(d, digReach(d.digs)))];
}
/** The same with one of them moved. */
export function movedApart(made: Apart, id: string, east_m: number, north_m: number): Apart {
  const to = <T extends { id: string }>(x: T): T => (x.id === id ? { ...x, east_m, north_m } : x);
  return { pieces: made.pieces.map(to), ...(made.digs ? { digs: made.digs.map(to) } : {}) };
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
export async function putBase(session: ViewSession, workspace: Workspace, o: { label: string; pieces: readonly SetPiece[]; digs?: readonly SetDig[]; world: World; middle: GroundSpot; palette: PartsPalette; adopt?: string; from?: { x: number; y: number }; just_there?: boolean; /** Left out: `PLACED_IS_KNOWN`. */ players_know?: boolean }): Promise<Awaited<ReturnType<typeof putConstructs>> & { moved?: string }> {
  const reach = Math.max(...o.pieces.map((p) => Math.hypot(p.east_m, p.north_m) + groundReach(p.recipe, o.palette)), ...(o.digs ?? []).map((d) => Math.hypot(d.east_m, d.north_m) + digReach(d.digs)));
  const over = Math.min(90, Math.max(30, groundReach(o.pieces[0]!.recipe, o.palette)));
  const system = systemOfPlace(o.world.world);
  const level = system && !o.just_there ? await levelNear(session, system, o.world.world, o.world.radius_m, o.middle, LEVEL_WITHIN_M, over, o.from && { ...o.from, r_m: reach + 10 }).catch(() => null) : null;
  const middle = level?.at ?? o.middle;
  const off = level ? Math.hypot(level.east_m, level.north_m) : 0;
  const moved = level && off > 1 ? `${say(off, "length", undefined, { sig: 2 }).text} to the ${WINDS[(Math.round(Math.atan2(level.north_m, level.east_m) / (Math.PI / 4)) + 8) % 8]}, where the ground is leveller` : undefined;
  const set = o.pieces.map((p, i): { from: MadeFrom | AdoptedFrom; name: string; at: ConstructPlace } => {
    const name = i === 0 ? o.label : `${o.label} ${p.name.trim()}`;
    const made = plainJson({ build: { ...p.recipe, name } satisfies BuildRecipe });
    return {
      from: i === 0 && o.adopt ? { adopt: o.adopt, made } : { design: { id: `base-${p.id}`, kind: "site", label: name, made } },
      name,
      at: { ...o.world, ground: i === 0 ? middle : spotBeside(middle, o.world.radius_m, p.east_m, p.north_m) },
    };
  });
  // One place marks the whole of it: the rest stand at theirs without a mark of their own on the map.
  const r = await putConstructs(session, workspace, { name: o.label, set, since_present_s: await putAt(session, workspace), one_place: true, ...(o.players_know !== undefined ? { players_know: o.players_know } : {}) });
  if (!r.ok) return r;
  const dug = await dig(session, workspace, o, middle, r.made[0]!);
  return dug ? { ok: false, message: dug, made: r.made } : moved ? { ...r, moved } : r;
}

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
      const r = await commitGroundwork(session, workspace, null, { world, id, shape, name: `${o.label} ${d.name.trim()}`, kind: d.id === "pit" ? "mine pit" : "spoil tip", made_by: o.label, made_for }, at_s, true);
      if (r.status !== "applied") return r.status === "refused" ? r.reason : r.status === "error" ? r.message : "the digging waits for the game master's screen";
    }
  }
  return null;
}
