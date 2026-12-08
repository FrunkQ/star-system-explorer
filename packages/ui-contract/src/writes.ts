// The one door for writes (shared play and saving). The GM's kernel is the single writer of the shared universe, and
// players' screens follow it by replaying, in order, every intent the GM's session applied (p2p.ts). So a write that
// reaches the kernel any other way never reaches players: the GM's state moves, the next logged change no longer
// replays to the same state hash, the player is told to reload, and every later joiner is too (proved by running,
// 6 Dec 2026: set_home and commit_look_ahead did exactly that). This file says, once, where every kernel write goes.
//
//   shared   changes the universe everyone shares: it travels only as a `write` intent (intent.ts), so it is applied,
//            logged and replayed like every other change.
//   local    changes only this machine's own working state, never the shared universe or its state hash: what-if
//            branches, stepped jobs, and flights held from a pack the screen already has (each screen holds its own
//            from the date it shows).
//   opening  starts a universe: the pack stack and the universe at opening (Session.open), and a kept campaign put in
//            its place (import_chronicle). A session that imports tells its listeners (Session[REOPENED]), so the GM
//            host starts players afresh from it.
//
// Everything else is a read. The session refuses a shared write that does not come through the intent path, so a new
// session method that writes straight to the kernel fails the first time it runs, not silently at the table.
// The kernel's op table (thread "Build one op table at the kernel door") will say read or write for every op; when it
// lands, `isRead` below takes its answer and a test checks every write op is named here.
import type { Json } from "./json.ts";

/** Writes to the shared universe: carried by the `write` intent, never sent straight to the kernel. */
export const SHARED_WRITE_OPS = [
  // The record (flight logs, kept values, constructs, people, notes) and the campaign's now.
  "log_flight",
  "commit_flight",
  "change_flight",
  "set_kept",
  "create",
  "retire",
  "add_actor",
  "add_note",
  "set_campaign_now",
  // A link between two places (a route on the Local galaxy map).
  "set_link",
  // A light someone placed, switched or took away (track LT, a deed in the record).
  "set_light",
  // The campaign's ship designs (SD1), placed on a craft or not.
  "keep_design",
  // The universe's home galaxy, a system's place in it, a field star catalogued.
  "set_home",
  "set_star_slot",
  "promote_star",
  // Ageing a system: the look-ahead is opened where it was opened in the log, so keeping it replays exactly.
  "look_ahead",
  "commit_look_ahead",
  // Sector imports and rolled profiles write when applied; their previews are reads (WRITE_WHEN_APPLIED).
  "import_sector",
  "roll_profile",
] as const;
export type WriteOp = (typeof SHARED_WRITE_OPS)[number];

/** Ops whose write depends on their `apply` flag: without it they only preview, and are reads. */
export const WRITE_WHEN_APPLIED: readonly WriteOp[] = ["import_sector", "roll_profile"];

/** Writes to this machine's own working state only (see above). */
export const LOCAL_WRITE_OPS = ["branch", "branch_set", "discard", "start_job", "step_job", "cancel_job", "hold_flights"] as const;

/** Writes that start a universe (see above). */
export const OPENING_OPS = ["load_stack", "open_universe", "import_chronicle"] as const;

export type Door = "read" | "shared" | "local" | "opening";

const has = (list: readonly string[], op: string) => list.includes(op);

/** Where one kernel request goes. */
export function doorFor(request: unknown): Door {
  const r = request as { op?: unknown; apply?: unknown } | null;
  const op = typeof r?.op === "string" ? r.op : "";
  if (has(SHARED_WRITE_OPS, op)) return has(WRITE_WHEN_APPLIED, op) && r!.apply !== true ? "read" : "shared";
  if (has(LOCAL_WRITE_OPS, op)) return "local";
  if (has(OPENING_OPS, op)) return "opening";
  return "read";
}

/** Why a `write` intent is malformed, or null. */
export function checkWrite(op: string, ask: Json): string | null {
  if (!has(SHARED_WRITE_OPS, op)) return `${op} is not a write to the shared universe (writes: ${SHARED_WRITE_OPS.join(", ")})`;
  if (!ask || typeof ask !== "object" || Array.isArray(ask) || "op" in (ask as object)) return "a write's ask is an object without its own op";
  if (has(WRITE_WHEN_APPLIED, op) && (ask as { apply?: unknown }).apply !== true) return `${op} without apply is a preview, not a write`;
  if (op === "set_campaign_now" && !(typeof (ask as { at_s?: Json }).at_s === "string" && /^-?\d+$/.test((ask as { at_s: string }).at_s))) return "the campaign's now is a whole universe second, written as digits";
  return null;
}
