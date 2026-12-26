// A base and everything that stands by it, put on a world as one change (BM1): the base maker and the Base yard both put
// theirs down here. Every piece is built from its own recipe, so it can be changed on its card after.
import type { BuildRecipe, SetPiece } from "../../../renderer/src/index.ts";
import { PRESENT_S, putConstructs, sincePresent, spotBeside, type AdoptedFrom, type ConstructPlace, type GroundSpot, type Json, type MadeFrom, type ViewSession, type Workspace } from "../../../ui-contract/src/index.ts";

type World = ConstructPlace & { around: "world" };

export const plainJson = (v: unknown): Json => JSON.parse(JSON.stringify(v)) as Json;

/** The clock second things are put at: the date the chart shows, else the campaign's now. */
export async function putAt(session: ViewSession, workspace: Workspace): Promise<number> {
  const now = await session.campaignNow();
  return sincePresent(workspace.time?.view_s ?? (now.ok ? now.at_s : PRESENT_S));
}

/** `adopt`: the world's own call that the first piece answers. */
export async function putBase(session: ViewSession, workspace: Workspace, o: { label: string; pieces: readonly SetPiece[]; world: World; middle: GroundSpot; adopt?: string }): Promise<Awaited<ReturnType<typeof putConstructs>>> {
  const set = o.pieces.map((p, i): { from: MadeFrom | AdoptedFrom; name: string; at: ConstructPlace } => {
    const name = i === 0 ? o.label : `${o.label} ${p.name.trim()}`;
    const made = plainJson({ build: { ...p.recipe, name } satisfies BuildRecipe });
    return {
      from: i === 0 && o.adopt ? { adopt: o.adopt, made } : { design: { id: `base-${p.id}`, kind: "site", label: name, made } },
      name,
      at: { ...o.world, ground: i === 0 ? o.middle : spotBeside(o.middle, o.world.radius_m, p.east_m, p.north_m) },
    };
  });
  // One place marks the whole of it: the rest stand at theirs without a mark of their own on the map.
  return putConstructs(session, workspace, { name: o.label, set, since_present_s: await putAt(session, workspace), one_place: true });
}
