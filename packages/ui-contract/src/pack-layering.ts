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
      if (table.one_at_a_time.includes(k)) {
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
