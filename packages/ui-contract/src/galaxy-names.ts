// Galaxies' names (GZM1; Alex, 23 Dec 2026: "Allow the players to name galaxies like stars and planets"). A galaxy is
// named as a world is: a typed common name on its address in the campaign's record, undone like any edit. This file is
// the one place that says what a galaxy is called: its given name, else "Our galaxy" for home, else its number in the
// catalogue. Read from the kernel in one ask (`read_names` with `kinds`), the game master's only.
import { editedAt } from "./edit.ts";
import { cellHalo } from "./galaxy.ts";
import type { IntentResult, ViewSession } from "./session.ts";
import type { Workspace } from "./view.ts";

/** Every given name, by the galaxy's address. */
export type GalaxyNames = Readonly<Record<string, string>>;

/** The address kinds that are galaxies: a catalogued halo, and a satellite that fell into one. */
export const GALAXY_KINDS: readonly string[] = ["halo", "prog"];
/** The record's field for a typed common name (the kernel's `rename` writes it). */
export const COMMON_NAME = "name.common";

export function isGalaxy(address: string): boolean {
  return GALAXY_KINDS.includes(address.split("/").at(-1)!.split(":")[0]!);
}

/** What a galaxy is called when nobody has named it. */
export function catalogueName(address: string, home: string | null = null): string {
  if (home && address === home) return "Our galaxy";
  const c = cellHalo(address);
  if (c) return `Halo ${c.key}, cell ${c.cell.join(".")}`;
  const sat = /\/prog:([^/]+)$/.exec(address);
  return sat ? `Satellite ${sat[1]}` : (address.split("/").at(-1) ?? address);
}

/** What a galaxy is called. */
export function galaxyLabel(address: string, names: GalaxyNames = {}, home: string | null = null): string {
  return names[address] ?? catalogueName(address, home);
}

/** Whether the GM can name a galaxy here: where a change is the campaign's (never in a what-if or on a desk that only
 * tries things), as a world's Name field. */
export function canNameGalaxy(session: Pick<ViewSession, "seat">, ws: Pick<Workspace, "mode" | "branch">): boolean {
  return session.seat.authority === "gm" && ws.mode === "edit" && !ws.branch;
}

/** Name a galaxy, or with no text put its catalogue name back. Kept in the record and on the undo list. Returns what
 * stopped it, in words, or null. */
export async function nameGalaxy(session: Pick<ViewSession, "send">, ws: Parameters<typeof editedAt>[0] & Pick<Workspace, "noteApplied">, address: string, text: string, names: GalaxyNames, home: string | null = null): Promise<string | null> {
  const given = text.trim() || null;
  const was = names[address] ?? null;
  if (given === was) return null;
  const r: IntentResult = await session.send({ kind: "rename", address, layer: "common", text: given, at_yr: editedAt(ws) });
  if (r.status === "pending") return "Sent to the GM to approve.";
  if (r.status === "refused") return r.reason;
  if (r.status === "error") return r.message;
  const said = (v: string | null) => ({ value: v, display: v ?? catalogueName(address, home) });
  ws.noteApplied({ address, field: COMMON_NAME, before: said(was), after: said(given), event_id: r.event_id });
  return null;
}
