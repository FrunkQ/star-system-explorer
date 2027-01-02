// The "this needs" sheet (store packs design section 5, SP4). A pack that needs others is no longer simply refused
// with "requires X, which is not lower in the stack": the app asks Explorers for a plan (`/api/v4/resolve`, Explorers
// D-105), shows one sheet with every pack it would fetch (maker, licence, price, size) and what nobody has published,
// and one press fetches them all. Each file goes through `fetchExplorers`, the same three-way sha256 check as any
// Explorers link, and must also be the file the plan named; one that is not stops there and says which. The fetched
// packs go below the pack that needs them, bottom first, and the whole stack then goes through the existing preview
// before Add. Suggest, never refuse: what is missing is said, and nothing here blocks the pack itself.
import table from "../../../crates/sse-pack/pack-contents.json" with { type: "json" };
import { explorersUrl, fetchExplorers, type ExplorersListing } from "./open-file.ts";
import type { PackDoc } from "./physics.ts";
import { newer, satisfies } from "./semver.ts";

/**
 * The built-in packs beneath every stack: the settings door's declared floor (each key table row's `floor`, a folder
 * under `packs/`, whose pack id is `sse.<folder>`). A requirement on one is met without loading it, as the kernel's
 * `resolve_on_floor` meets it, so the history of spaceflight can require the Solar System (`sse.base-sol`) and nobody
 * is sent to Explorers for a pack the app already carries. The kernel still checks the version range.
 */
export const FLOOR_PACKS: ReadonlySet<string> = new Set(
  table.keys.flatMap((k) => (typeof k.floor === "string" ? [`sse.${k.floor.split("/")[0]}`] : [])),
);

export const EXPLORERS_ORIGIN = "https://explorers.starsystemx.com";

export interface Need { id: string; range: string }

export interface PlannedPack {
  id: string;
  version: string;
  sha256: string;
  byteSize: number;
  licence: string | null;
  maker: { name: string; handle: string | null } | null;
  price: string;
  listed: boolean;
  neededBy: string[];
  metaUrl: string;
}

export interface NeedsPlan {
  packs: PlannedPack[];
  missing: { id: string; range: string; why: string; neededBy: string }[];
  totalBytes: number;
  cut: boolean;
  /** Answered from the packs kept on this device, without asking Explorers (shell, device/shelf.ts). */
  kept?: true;
}

const needsOf = (v: unknown): Need[] => (Array.isArray(v) ? v : []).filter((r): r is Need => !!r && typeof (r as Need).id === "string" && typeof (r as Need).range === "string");

/** Whether a stack pack meets a need: the same id at a version in its range (the kernel's own test). */
const meets = (p: PackDoc | undefined, n: Need) => !!p && satisfies(p.version, n.range);

/**
 * The needs (and, separately, the suggestions) a pack names that nothing in the stack, nor the floor beneath it,
 * meets: a pack of that id at a version in range. A pack of that id at a version out of range does not meet it.
 */
export function unmetNeeds(pack: PackDoc, stack: readonly PackDoc[]): { needs: Need[]; suggests: Need[] } {
  const byId = new Map(stack.map((p) => [p.id, p]));
  const unmet = (v: unknown) => needsOf(v).filter((n) => !FLOOR_PACKS.has(n.id) && !meets(byId.get(n.id), n));
  return { needs: unmet(pack.requires), suggests: unmet(pack.suggests) };
}

/** The stack as the session holds it: `base` is everything under the campaign's own pack (the opening packs, then
 * the added ones), `added` the packs the campaign added, `campaign` its own pack. */
export interface StackParts { base: readonly PackDoc[]; added: readonly PackDoc[]; campaign?: PackDoc | null }

/** One requirement as the needs sheet shows it (Alex, 14 Dec 2026: say whether it is available, the version the
 * campaign has and the one needed, and offer the needed version or the newest). */
export interface NeedRow {
  id: string;
  /** The range the pack needs. */
  range: string;
  /** What this campaign has: its version, and whether it was added (so can be upgraded), is one of the packs the
   * app opens with, is the campaign's own, or is built into SSE4 (the floor; its version is the kernel's to check). */
  have: { version: string | null; where: "added" | "opening" | "campaign" | "built-in" } | null;
  /** Met by what the campaign has. */
  met: boolean;
  /** On Explorers: the highest version in range, and the newest of all; null when it has none (or was not asked). */
  fits: string | null;
  newest: string | null;
  /** Those two are what this device keeps; Explorers was not asked. */
  kept?: true;
}

/** Every requirement of a pack, with what the campaign has (Explorers not asked yet). */
export function needRows(pack: PackDoc, stack: StackParts): NeedRow[] {
  const added = new Map(stack.added.map((p) => [p.id, p]));
  const base = new Map(stack.base.map((p) => [p.id, p]));
  return needsOf(pack.requires).map((n) => {
    const a = added.get(n.id);
    const own = stack.campaign?.id === n.id ? stack.campaign : undefined;
    const b = base.get(n.id);
    const doc = a ?? own ?? b;
    const have: NeedRow["have"] = doc
      ? { version: doc.version, where: a ? "added" : own ? "campaign" : "opening" }
      : FLOOR_PACKS.has(n.id)
        ? { version: null, where: "built-in" }
        : null;
    const met = doc ? meets(doc, n) : FLOOR_PACKS.has(n.id);
    return { id: n.id, range: n.range, have, met, fits: null, newest: null };
  });
}

/** Whether Explorers can bring this need a version: only packs the campaign added, or does not have. */
const fetchable = (r: NeedRow) => !r.have || r.have.where === "added";

export interface NeedsSheet {
  rows: NeedRow[];
  /** Explorers' plan for the needs not met, in range. */
  fit: NeedsPlan;
  /** Explorers' plan for the newest version of every need it could bring. */
  newest: NeedsPlan;
}

const EMPTY: NeedsPlan = { packs: [], missing: [], totalBytes: 0, cut: false };

/**
 * The needs sheet for a pack, or null when it needs nothing Explorers could bring (every need built in, or among the
 * packs the app opens with). Explorers is asked twice, at once: for the needs not met (in range) and for the newest
 * version of each need it could bring, so an upgrade can be offered even where the need is met.
 */
export async function askNeeds(pack: PackDoc, stack: StackParts, get: typeof fetch = fetch): Promise<{ ok: true; sheet: NeedsSheet | null } | { ok: false; why: string; rows: NeedRow[] }> {
  const rows = needRows(pack, stack);
  const asked = rows.filter(fetchable);
  if (!asked.length) return { ok: true, sheet: null };
  const unmet = asked.filter((r) => !r.met).map((r) => ({ id: r.id, range: r.range }));
  const [fit, newest] = await Promise.all([askPlan(unmet, get), askPlan(asked.map((r) => ({ id: r.id, range: "*" })), get)]);
  if (!fit.ok) return { ok: false, why: fit.why, rows };
  if (!newest.ok) return { ok: false, why: newest.why, rows };
  const version = (plan: NeedsPlan, id: string) => plan.packs.find((p) => p.id === id)?.version ?? null;
  for (const r of asked) {
    r.fits = r.met ? (r.have?.version ?? null) : version(fit.plan, r.id);
    r.newest = version(newest.plan, r.id);
    if (newest.plan.kept) r.kept = true;
  }
  return { ok: true, sheet: { rows, fit: fit.plan, newest: newest.plan } };
}

/** The two ways to meet a pack's needs: the versions it needs, or the newest of each. */
export type NeedsChoice = "needed" | "newest";

/**
 * What one choice fetches: the plan's packs the campaign does not already have at that version or newer, and the
 * added packs they replace (an upgrade takes the old one's place). "needed" fetches only what is not met; "newest"
 * also upgrades met needs that Explorers has newer.
 */
export function choicePlan(sheet: NeedsSheet, choice: NeedsChoice, stack: StackParts): { plan: NeedsPlan; replaces: string[] } {
  const added = new Map(stack.added.map((p) => [p.id, p]));
  const fixed = new Set([...stack.base.filter((p) => !added.has(p.id)).map((p) => p.id), ...(stack.campaign ? [stack.campaign.id] : []), ...FLOOR_PACKS]);
  const unmet = new Set(sheet.rows.filter((r) => !r.met).map((r) => r.id));
  const from = choice === "needed" ? sheet.fit : sheet.newest;
  const packs = from.packs.filter((p) => {
    if (fixed.has(p.id)) return false;
    const had = added.get(p.id);
    if (!had) return true;
    return choice === "needed" ? unmet.has(p.id) && had.version !== p.version : newer(p.version, had.version);
  });
  const replaces = packs.filter((p) => added.has(p.id)).map((p) => p.id);
  return { plan: { ...from, packs, totalBytes: packs.reduce((s, p) => s + (p.byteSize || 0), 0) }, replaces };
}

/** The added packs with fetched ones in: an upgrade takes its old version's place in the order, a new one goes on top. */
export function stackWith(added: readonly PackDoc[], fetched: readonly PackDoc[]): PackDoc[] {
  const out = [...added];
  for (const d of fetched) {
    const i = out.findIndex((p) => p.id === d.id);
    if (i >= 0) out[i] = d;
    else out.push(d);
  }
  return out;
}

/** One requirement in words: what is needed, what the campaign has, and what Explorers has. */
export function needRowWords(r: NeedRow): string {
  const needs = `${r.id} ${r.range}`;
  if (r.have?.where === "built-in") return `${needs}: built into SSE4.`;
  const have = !r.have
    ? "not in this campaign"
    : `you have ${r.have.version}${r.met ? "" : ", which is not a version it can use"}${r.have.where === "opening" ? " (one of SSE4's own)" : r.have.where === "campaign" ? " (this campaign's own)" : ""}`;
  if (r.have && !fetchable(r)) return `${needs}: ${have}.`;
  if (r.kept) {
    const other = r.newest && (!r.have?.version || newer(r.newest, r.have.version));
    return `${needs}: ${have}.${other ? ` ${r.newest} is kept on this device.` : ""}`;
  }
  const shelf = !r.newest
    ? "Not on Explorers."
    : r.met
      ? r.have?.version && newer(r.newest, r.have.version)
        ? `Explorers has a newer one, ${r.newest}${satisfies(r.newest, r.range) ? "" : `, which is outside ${r.range}`}.`
        : "That is the newest on Explorers."
      : r.fits
        ? `Explorers has ${r.fits}${r.newest !== r.fits ? `; the newest is ${r.newest}${satisfies(r.newest, r.range) ? "" : `, outside ${r.range}`}` : ""}.`
        : `Explorers has none in ${r.range}; the newest is ${r.newest}.`;
  return `${needs}: ${have}. ${shelf}`;
}

/** The device's standing answer to the needs sheet, kept in local storage: fetch without asking, as chosen. */
export const NEEDS_CHOICE_KEY = "sse4.packs.needs-choice";
export const readNeedsChoice = (store: Pick<Storage, "getItem"> | undefined): NeedsChoice | null => {
  const v = store?.getItem(NEEDS_CHOICE_KEY);
  return v === "needed" || v === "newest" ? v : null;
};

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** Ask Explorers for the plan. Only Explorers is asked, and only its own `/api/v4/<slug>` links are kept. */
export async function askPlan(needs: readonly Need[], get: typeof fetch = fetch): Promise<{ ok: true; plan: NeedsPlan } | { ok: false; why: string }> {
  if (!needs.length) return { ok: true, plan: { packs: [], missing: [], totalBytes: 0, cut: false } };
  const q = needs.map((n) => `${n.id}@${n.range}`).join(",");
  let body: unknown;
  try {
    const r = await get(`${EXPLORERS_ORIGIN}/api/v4/resolve?need=${encodeURIComponent(q)}`);
    if (!r.ok) return { ok: false, why: `Explorers answered ${r.status} when asked what it needs.` };
    body = await r.json();
  } catch (e) {
    return { ok: false, why: `Explorers could not be reached to ask what it needs (${(e as Error).message}).` };
  }
  if (!isObj(body) || !Array.isArray(body.packs) || !Array.isArray(body.missing)) return { ok: false, why: "Explorers' answer about what it needs could not be read." };
  const packs = (body.packs as unknown[]).filter(
    (p): p is PlannedPack => isObj(p) && typeof p.id === "string" && typeof p.version === "string" && typeof p.sha256 === "string" && typeof p.metaUrl === "string" && explorersUrl(p.metaUrl) !== null,
  );
  return { ok: true, plan: { packs, missing: body.missing as NeedsPlan["missing"], totalBytes: Number(body.totalBytes) || 0, cut: body.cut === true, ...(body.kept === true ? { kept: true as const } : {}) } };
}

export type Fetched = { ok: true; packs: { doc: PackDoc; listing: ExplorersListing }[] } | { ok: false; why: string; pack: string };

/** Fetch every planned pack not already in the stack, bottom first, each checked; the first that fails stops it. */
export async function fetchPlanned(plan: NeedsPlan, stack: readonly PackDoc[], get: typeof fetch = fetch): Promise<Fetched> {
  const have = new Set(stack.map((p) => p.id));
  const out: { doc: PackDoc; listing: ExplorersListing }[] = [];
  for (const p of plan.packs) {
    if (have.has(p.id)) continue;
    const r = await fetchExplorers(p.metaUrl, get);
    const who = `${p.id} ${p.version}`;
    if (!r.ok) return { ok: false, pack: who, why: `${who}: ${r.why}` };
    if (r.listing.sha256.toLowerCase() !== p.sha256.toLowerCase()) return { ok: false, pack: who, why: `${who}: the file is not the one the plan named (its sha256 differs), so nothing was added.` };
    let doc: PackDoc;
    try {
      doc = JSON.parse(r.text) as PackDoc;
    } catch {
      return { ok: false, pack: who, why: `${who}: the file is not a pack.` };
    }
    if (doc.id !== p.id || doc.version !== p.version) return { ok: false, pack: who, why: `${who}: the file is ${doc.id} ${doc.version}, not the pack the plan named.` };
    out.push({ doc, listing: r.listing });
    have.add(p.id);
  }
  return { ok: true, packs: out };
}

/** "Kestrel yards needs 3 more packs, 5.2 MB"; the size is said by the caller's byte words. */
export function sheetWords(title: string, plan: NeedsPlan, stack: readonly PackDoc[], bytes: (n: number) => string): string {
  const have = new Set(stack.map((p) => p.id));
  const fetch = plan.packs.filter((p) => !have.has(p.id));
  const n = fetch.length;
  return n ? `${title} needs ${n} more ${n === 1 ? "pack" : "packs"}, ${bytes(fetch.reduce((s, p) => s + (p.byteSize || 0), 0))}` : `${title} needs nothing more from Explorers`;
}
