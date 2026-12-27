// A base and everything that stands by it, put on a world as one change (BM1): the base maker and the Base yard both put
// theirs down here. Every piece is built from its own recipe, so it can be changed on its card after.
import { groundReach, levelNear, type BuildRecipe, type SetPiece } from "../../../renderer/src/index.ts";
import { PRESENT_S, putConstructs, say, sincePresent, spotBeside, systemOfPlace, type AdoptedFrom, type ConstructPlace, type GroundSpot, type Json, type MadeFrom, type PartsPalette, type ViewSession, type Workspace } from "../../../ui-contract/src/index.ts";

type World = ConstructPlace & { around: "world" };

export const plainJson = (v: unknown): Json => JSON.parse(JSON.stringify(v)) as Json;

/** The clock second things are put at: the date the chart shows, else the campaign's now. */
export async function putAt(session: ViewSession, workspace: Workspace): Promise<number> {
  const now = await session.campaignNow();
  return sincePresent(workspace.time?.view_s ?? (now.ok ? now.at_s : PRESENT_S));
}

/** How far a base may go for level ground, m: still in sight of where it was asked for, and a short walk. */
const LEVEL_WITHIN_M = 800;
const WINDS = ["east", "north-east", "north", "north-west", "west", "south-west", "south", "south-east"];

/** `adopt`: the world's own call that the first piece answers. `from`: where someone stands, metres east and north of
 * `middle`, kept clear. `just_there`: the spot was chosen for its shape. Else on a slope it goes to the levellest ground near, and `moved` says where, in words. */
export async function putBase(session: ViewSession, workspace: Workspace, o: { label: string; pieces: readonly SetPiece[]; world: World; middle: GroundSpot; palette: PartsPalette; adopt?: string; from?: { x: number; y: number }; just_there?: boolean; /** Left out: `PLACED_IS_KNOWN`. */ players_know?: boolean }): Promise<Awaited<ReturnType<typeof putConstructs>> & { moved?: string }> {
  const reach = Math.max(...o.pieces.map((p) => Math.hypot(p.east_m, p.north_m) + groundReach(p.recipe, o.palette)));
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
  return moved ? { ...r, moved } : r;
}
