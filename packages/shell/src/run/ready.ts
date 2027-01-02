// A ready-made role at a press (CN2, ui-contract ready-roles.ts): an ordinary role, with the tag that fills its console.
import { emptyConsoles, putOn, readyTag, type ReadyRole, type SeatPort, type Workspace } from "../../../ui-contract/src/index.ts";

/** Adds it and says its id, or why it could not be made. */
export async function addReady(seats: SeatPort, ws: Workspace | undefined, r: ReadyRole): Promise<{ id: string } | { problem: string }> {
  const had = new Set(seats.plan().seats.map((s) => s.id));
  const bad = await seats.add({ label: r.label, withTable: true, roles: [r.does], names: true, screens: r.screen ? [r.screen] : [] });
  if (bad) return { problem: bad };
  const id = seats.plan().seats.find((s) => !had.has(s.id))!.id;
  if (ws) ws.consoles = putOn(ws.consoles ?? emptyConsoles(), id, { tag: readyTag(ws.tags ?? null, r) });
  return { id };
}
