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
// Which door each write takes is declared once, on the op itself (`#[op(writes, door = ...)]` in the kernel's
// crates/sse-kernel/src/protocol.rs); the lists here are read from the generated op table, so a new write op names its
// door where it is declared and nowhere else. A write that writes only when asked names the field that asks
// (`writes_when`: `apply` on a sector import, `from_star` on a formation run); without it the op previews, and reads.
import type { Json } from "./json.ts";
import { OPS, type Op } from "../../contracts/src/index.ts";

type Row = { readonly reads: boolean; readonly door?: string; readonly writesWhen?: string };
const row = (op: string): Row | undefined => (Object.prototype.hasOwnProperty.call(OPS, op) ? (OPS[op as Op] as Row) : undefined);
type DoorOf<D extends string> = { [K in Op]: (typeof OPS)[K] extends { readonly door: D } ? K : never }[Op];
const opsAt = <D extends string>(door: D) => (Object.keys(OPS) as Op[]).filter((op) => row(op)!.door === door) as DoorOf<D>[];

/** Writes to the shared universe: carried by the `write` intent, never sent straight to the kernel. */
export const SHARED_WRITE_OPS: readonly WriteOp[] = opsAt("shared");
export type WriteOp = DoorOf<"shared">;

/** Shared writes that write only when asked (their `writesWhen` field): without it they only preview, and are reads. */
export const WRITE_WHEN_APPLIED: readonly WriteOp[] = SHARED_WRITE_OPS.filter((op) => row(op)!.writesWhen !== undefined);

/** Writes to this machine's own working state only (see above). */
export const LOCAL_WRITE_OPS: readonly DoorOf<"local">[] = opsAt("local");

/** Writes that start a universe (see above). */
export const OPENING_OPS: readonly DoorOf<"opening">[] = opsAt("opening");

export type Door = "read" | "shared" | "local" | "opening";

/** Whether the field that makes a preview a write asks for the write: true, or any value but false and null. */
const asks = (v: unknown) => v !== undefined && v !== null && v !== false;

/** Where one kernel request goes. */
export function doorFor(request: unknown): Door {
  const r = request as Record<string, unknown> | null;
  const def = row(typeof r?.op === "string" ? r.op : "");
  if (!def || def.reads || !def.door) return "read";
  if (def.writesWhen !== undefined && !asks(r![def.writesWhen])) return "read";
  return def.door as Door;
}

/** Why a `write` intent is malformed, or null. */
export function checkWrite(op: string, ask: Json): string | null {
  const def = row(op);
  if (!def || def.door !== "shared") return `${op} is not a write to the shared universe (writes: ${SHARED_WRITE_OPS.join(", ")})`;
  if (!ask || typeof ask !== "object" || Array.isArray(ask) || "op" in (ask as object)) return "a write's ask is an object without its own op";
  if (def.writesWhen !== undefined && !asks((ask as Record<string, unknown>)[def.writesWhen])) return `${op} without ${def.writesWhen} is a preview, not a write`;
  if (op === "set_campaign_now" && !(typeof (ask as { at_s?: Json }).at_s === "string" && /^-?\d+$/.test((ask as { at_s: string }).at_s))) return "the campaign's now is a whole universe second, written as digits";
  return null;
}
