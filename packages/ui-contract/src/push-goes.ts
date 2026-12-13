// What leaves the device on a push to the store (PS1; handover/design/SSE4-push-to-store-design.md section 7, and
// licences and credit, section 6). One table, `crates/sse-pack/push-goes.json`, read here and copied by the Explorers
// store, so the two cannot disagree.
//
// A push is BUILT from the goes list, never made by deleting from a save: each path the table names is goes, asks (a
// tick, off by default) or stays, and a path it does not name stays. A path with named children is a container, and
// only those children are looked at, so a section a later save gains stays at home until someone adds it to the table.
import table from "../../../crates/sse-pack/push-goes.json" with { type: "json" };
import type { BuiltOn } from "./pack-label.ts";

export type GoesVerdict = "goes" | "asks" | "stays";
export type TickId = (typeof table.ticks)[number]["id"];
export interface Licence { id: string; words: string; may: string; copy: boolean; share_alike: boolean; non_commercial: boolean; default?: boolean }

const CAMPAIGN = table.campaign as Record<string, GoesVerdict>;
const ASKS = table.asks as Record<string, TickId>;
const PACK = table.pack as Record<string, GoesVerdict>;

/** The ticks a push may ask, in order, each off by default. */
export const TICKS: readonly { id: TickId; words: string }[] = table.ticks;
/** The shared licence list (design 6.1); the first marked default is CC BY 4.0. */
export const LICENCES: readonly Licence[] = table.licences;
export const DEFAULT_LICENCE = LICENCES.find((l) => l.default)!.id;

/** A licence by id; one not on the list is shown as written and treated as all rights reserved (design 6.1). */
export function licenceOf(id: string | null | undefined): Licence {
  const l = LICENCES.find((x) => x.id === id);
  if (l) return l;
  const arr = LICENCES.find((x) => x.id === "all-rights-reserved")!;
  return { ...arr, id: id ?? arr.id, words: id ? `${id} (read as all rights reserved)` : arr.words };
}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);

/** What a path is in the campaign table (unknown: stays). */
export function campaignVerdict(path: string): GoesVerdict {
  return CAMPAIGN[path] ?? "stays";
}

/** One thing left at home, and why, in words. */
export interface Left { path: string; why: string }

function hasChildren(path: string, t: Record<string, unknown>): boolean {
  const p = `${path}.`;
  return Object.keys(t).some((k) => k.startsWith(p));
}

function assemble(v: Obj, prefix: string, t: Record<string, GoesVerdict>, ticks: ReadonlySet<string>, left: Left[]): Obj {
  const out: Obj = {};
  for (const [k, x] of Object.entries(v)) {
    const path = prefix ? `${prefix}.${k}` : k;
    const verdict = t[path];
    if (verdict === undefined) {
      left.push({ path, why: "the store's list does not name it, so it stays on this device" });
      continue;
    }
    if (verdict === "stays") {
      left.push({ path, why: "it never leaves this device" });
      continue;
    }
    if (verdict === "asks" && !ticks.has(ASKS[path] ?? "")) {
      left.push({ path, why: `"${TICKS.find((tk) => tk.id === ASKS[path])?.words ?? path}" is not ticked` });
      continue;
    }
    out[k] = isObj(x) && hasChildren(path, t) ? assemble(x, path, t, ticks, left) : x;
  }
  return out;
}

/**
 * A campaign as it goes to the store: built from the goes list, with the chosen ticks, its licence and its built-on
 * list. `record_public` is set when "Include GM notes" is ticked, which the store already honours. Nothing of the save
 * is changed; what stayed is listed with its reason, for the sheet's "Stays here".
 */
export function campaignForPush(save: unknown, o: { ticks?: Iterable<string>; licence?: string; built_on?: BuiltOn[] } = {}): { doc: Obj; left: Left[] } {
  const ticks = new Set(o.ticks ?? []);
  const src: Obj = isObj(save) ? { ...save } : {};
  if (ticks.has("gm-notes")) src.record_public = true;
  else delete src.record_public;
  src.licence = o.licence ?? (typeof src.licence === "string" ? src.licence : DEFAULT_LICENCE);
  if (o.built_on?.length) src.built_on = o.built_on;
  const left: Left[] = [];
  return { doc: assemble(src, "", CAMPAIGN, ticks, left), left };
}

/** A pack as it goes: only the manifest's known fields (everything under `provides` came from the walker). */
export function packForPush(pack: unknown): { doc: Obj; left: Left[] } {
  const left: Left[] = [];
  return { doc: isObj(pack) ? assemble(pack, "", PACK, new Set(), left) : {}, left };
}

/**
 * The licences a push may carry, given what it was built on (design 6.2, PS6): share-alike work stays share-alike,
 * non-commercial work stays non-commercial, and a copy of all-rights-reserved work cannot be pushed at all (the one
 * `refused` sentence). `licenceOfPack` gives the licence of a built-on pack as recorded on its entry.
 */
export function allowedLicences(builtOn: readonly BuiltOn[]): { allowed: Licence[]; refused: string | null; why: string | null } {
  const flat: BuiltOn[] = [];
  const walk = (l: readonly BuiltOn[]) => l.forEach((b) => (flat.push(b), walk(b.built_on ?? [])));
  walk(builtOn);
  const closed = flat.find((b) => !licenceOf(b.licence).copy);
  if (closed) return { allowed: [], refused: `${closed.pack} ${closed.version} is ${licenceOf(closed.licence).words}, so a copy of it cannot be published`, why: null };
  const sa = flat.find((b) => licenceOf(b.licence).share_alike);
  if (sa) return { allowed: LICENCES.filter((l) => l.share_alike), refused: null, why: `it is built on ${sa.pack}, which is share-alike` };
  const nc = flat.find((b) => licenceOf(b.licence).non_commercial);
  if (nc) return { allowed: LICENCES.filter((l) => l.non_commercial), refused: null, why: `it is built on ${nc.pack}, which is never for sale` };
  return { allowed: [...LICENCES], refused: null, why: null };
}

/**
 * A copy's built-on list (design 6.2): the source pack at its version, its maker and licence, and the source's own list.
 * The list only grows; nothing here ever removes an entry. Copies of copies keep their sources one level deep.
 */
export function builtOnFor(source: { pack: string; version: string; maker?: string; licence?: string; built_on?: readonly BuiltOn[] }, have: readonly BuiltOn[] = []): BuiltOn[] {
  if (have.some((b) => b.pack === source.pack && b.version === source.version)) return [...have];
  const own = (source.built_on ?? []).map(({ built_on: _, ...b }) => b);
  const entry: BuiltOn = { pack: source.pack, version: source.version, ...(source.maker ? { maker: source.maker } : {}), ...(source.licence ? { licence: source.licence } : {}), ...(own.length ? { built_on: own } : {}) };
  return [...have, entry];
}
