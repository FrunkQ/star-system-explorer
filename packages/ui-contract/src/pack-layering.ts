// One layering rule for data (store packs design 7.1, SP2), first part: warnings, nothing refused. The app's copy of
// the kernel's `crates/sse-pack/src/layering.rs`, passing the same cases (`crates/sse-pack/pack-layering-cases.json`).
// Every thing two packs define differently is found and the winner named; a pack that means it names the thing in
// `replaces` (`{ flow: "engines/paper.orion", pack, range }`), and the clash is then on purpose.
import table from "../../../crates/sse-pack/pack-contents.json" with { type: "json" };
import type { PackDoc } from "./physics.ts";

export interface Clash { thing: string; packs: string[]; wins: string; on_purpose: boolean }
export interface OneAtATime { family: string; packs: string[]; in_force: string }
export interface Layering { clashes: Clash[]; one_at_a_time: OneAtATime[] }

type Obj = Record<string, unknown>;
const wholeKeys = new Set(table.keys.filter((k) => k.rule === "whole").map((k) => k.key));
const rows = new Map(table.keys.map((k) => [k.key, k]));

/** How packs layer a key (the key table, settings door SD1): whole, by_id or by_value; undefined for a key it does not know. */
export const keyRule = (key: string): string | undefined => rows.get(key)?.rule;

/** One "refers to" row of the key table (push to the store, PS2): in a thing of this key (of family `in` under it),
 * the ids at path `at` name things of the families `to`. The walker itself is the kernel's (`plan_push`). */
export interface RefersTo { in?: string; at: string; to: string[] }
/** A key's "refers to" rows; undefined when it has none, so it goes to the store only as a whole pack. */
export const refersTo = (key: string): RefersTo[] | undefined => (rows.get(key) as { refers_to?: RefersTo[] } | undefined)?.refers_to;

/** Whether a clash is under a by-id key, which the kernel refuses until the higher pack names it in `replaces`. */
export const refusedClash = (c: Clash): boolean => keyRule(c.thing.split("/")[0]!) === "by_id";

/** Entries a pack names outside its own namespace (pack contract sse.pack/2, handover/design/SSE4-pack-contract.md):
 * an official `sse.*` pack may name its entries bare; any other pack names each new thing under a by-id key with its
 * maker segment (`acme.ion` in `acme.drives`; `local.` for a pack not yet published). A thing it names in `replaces`
 * is someone else's, on purpose, and is fine. The store refuses a pack with any; the editors show them. */
export function outsideNamespace(p: PackDoc): string[] {
  const id = typeof p.id === "string" ? p.id : "";
  if (id.startsWith("sse.")) return [];
  const prefix = `${id.split(".")[0]}.`;
  const replaced = new Set((p.replaces ?? []).map((r) => r.flow));
  const other = ((p.provides as { other?: Obj } | undefined)?.other ?? {}) as Obj;
  const out: string[] = [];
  for (const key of sortedKeys(other)) {
    if (keyRule(key) !== "by_id") continue;
    for (const [path, thing] of things(key, other[key])) {
      const at = `${path}/${thing}`;
      if (!thing.startsWith(prefix) && !replaced.has(at)) out.push(at);
    }
  }
  return out;
}

/** Keys a stack's packs carry that nothing reads, as the kernel reports them (`sse_pack::keys::unread`), in stack order. */
export function unreadKeys(stack: readonly PackDoc[]): { pack: string; key: string }[] {
  const out: { pack: string; key: string }[] = [];
  for (const p of stack) {
    const other = isObj(p.provides?.other) ? (p.provides!.other as Obj) : {};
    for (const k of sortedKeys(other)) if ((rows.get(k)?.read_by ?? "nobody") === "nobody") out.push({ pack: p.id, key: k });
  }
  return out;
}
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const looksLikeId = (k: string) => k.includes(".") || k.includes("-");
const sortedKeys = (m: Obj) => Object.keys(m).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

/** Content compared by value, key order aside (the kernel's maps are sorted). */
function same(a: unknown, b: unknown): boolean {
  const canon = (v: unknown): unknown => (Array.isArray(v) ? v.map(canon) : isObj(v) ? Object.fromEntries(sortedKeys(v).map((k) => [k, canon(v[k])])) : v);
  return JSON.stringify(canon(a)) === JSON.stringify(canon(b));
}

/** The (path, id, content) of every thing a family value defines; the same shapes as the kernel. */
export function things(family: string, v: unknown): [string, string, unknown][] {
  const shaped = (path: string, x: unknown): [string, string, unknown][] | null => {
    if (Array.isArray(x) && x.length && x.every((e) => isObj(e) && typeof e.id === "string")) return x.map((e) => [path, (e as Obj).id as string, e]);
    if (isObj(x)) {
      const ks = sortedKeys(x);
      if (ks.length && ks.every((k) => isObj(x[k]) && looksLikeId(k))) return ks.map((k) => [path, k, x[k]]);
    }
    return null;
  };
  const top = shaped(family, v);
  if (top) return top;
  const out: [string, string, unknown][] = [];
  if (isObj(v)) for (const k of sortedKeys(v)) out.push(...(shaped(`${family}/${k}`, v[k]) ?? []));
  return out;
}

/** The layering of a stack, bottom first. */
export function layeringOf(stack: readonly PackDoc[]): Layering {
  const byThing = new Map<string, [string, unknown][]>();
  const once = new Map<string, string[]>();
  for (const p of stack) {
    const other = isObj(p.provides?.other) ? (p.provides!.other as Obj) : {};
    for (const k of sortedKeys(other)) {
      if (table.neutral.includes(k)) continue;
      // A whole-block key has one block in force, the top pack's (the key table, settings door SD1).
      if (wholeKeys.has(k)) {
        once.set(k, [...(once.get(k) ?? []), p.id]);
        continue;
      }
      for (const [path, id, content] of things(k, other[k])) {
        const key = `${path}/${id}`;
        byThing.set(key, [...(byThing.get(key) ?? []), [p.id, content]]);
      }
    }
  }
  const clashes: Clash[] = [];
  for (const thing of [...byThing.keys()].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))) {
    const defs = byThing.get(thing)!;
    if (defs.length < 2 || defs.every(([, c]) => same(c, defs[0]![1]))) continue;
    const packs = defs.map(([p]) => p);
    const wins = packs[packs.length - 1]!;
    const top = stack.find((p) => p.id === wins);
    const on_purpose = !!top?.replaces?.some((r) => r.flow === thing);
    clashes.push({ thing, packs, wins, on_purpose });
  }
  const one_at_a_time = [...once.keys()]
    .sort()
    .filter((f) => once.get(f)!.length > 1)
    .map((family) => ({ family, packs: once.get(family)!, in_force: once.get(family)!.at(-1)! }));
  return { clashes, one_at_a_time };
}
