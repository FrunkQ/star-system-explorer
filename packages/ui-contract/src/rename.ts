// Renaming a thing that is already there (ED15; Alex, 29 Dec 2026: "we cant edit a worlds name after placement?"). One
// way for a star, a world, a moon, a belt and a system: the name on its card, typed over, kept in the campaign's record
// at its own address and undone in one step. Everything else in a campaign holds a thing by its address, so nothing
// that points at it has to be told; a pack's own copy of a real world is never touched.
import type { Json } from "./json.ts";
import type { AppliedEdit, Workspace } from "./view.ts";
import type { SceneFact } from "./scene.ts";
import type { ViewSession } from "./session.ts";
import { commitEdit, factEdit } from "./edit.ts";
import { isCloudBody, nameSmallBody } from "./small-bodies.ts";

/** The longest name, in letters (the kernel's `MAX_NAME`). */
export const NAME_LETTERS = 64;

/** A typed name as it is kept, or why it cannot be one. */
export function readName(text: string): { ok: true; name: string } | { ok: false; message: string } {
  const name = text.normalize("NFC").replace(/[\s\p{Cc}\p{Cf}]+/gu, " ").trim();
  if (!name) return { ok: false, message: "A name needs some letters." };
  const n = [...name].length;
  return n > NAME_LETTERS ? { ok: false, message: `That is ${n} letters; a name holds ${NAME_LETTERS}.` } : { ok: true, name };
}

/** Name the thing at `address`, whose name line is `fact`. Returns what stopped it, in words, or null. */
export async function renameThing(session: ViewSession, ws: Workspace, address: string, fact: SceneFact, text: string): Promise<string | null> {
  const t = readName(text);
  if (!t.ok) return t.message;
  if (t.name === fact.value) return null;
  // A body of a belt or cloud nobody has named before is made real by it.
  if (isCloudBody(address) && fact.source !== "authored") return nameSmallBody(session, ws, address, t.name);
  const e = factEdit(fact, t.name);
  const r = await commitEdit(session, ws, { address, field: e.field, value: e.value, display: t.name, before: { value: e.before, display: fact.display } });
  if (r.status === "applied") return null;
  return r.status === "pending" ? "Sent to the GM to approve." : r.status === "refused" ? r.reason : `The kernel refused this: ${r.message}`;
}

const isNameField = (field: string) => field === "name" || field === "name.common";

/** The name typed for `address` this campaign (null: taken away again), or undefined where none was. */
export function typedName(applied: Workspace["applied"], address: string): Json | undefined {
  return (applied[`${address}#name.common`] ?? applied[`${address}#name`])?.value;
}

/** What a thing was called before its renames, from the undo and redo lists: words written then may still say so. */
export function formerNames(ws: { undo: readonly AppliedEdit[]; redo: readonly AppliedEdit[] }, address: string): string[] {
  const out = new Set<string>();
  for (const e of [...ws.undo, ...ws.redo]) if (e.address === address && isNameField(e.field)) for (const v of [e.before.value, e.after.value]) if (typeof v === "string" && v) out.add(v);
  return [...out];
}
