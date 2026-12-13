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
}

/** The needs (and, separately, the suggestions) a pack names that nothing in the stack, nor the floor beneath it, meets by id. */
export function unmetNeeds(pack: PackDoc, stack: readonly PackDoc[]): { needs: Need[]; suggests: Need[] } {
  const have = new Set([...stack.map((p) => p.id), ...FLOOR_PACKS]);
  const list = (v: unknown): Need[] =>
    (Array.isArray(v) ? v : []).filter((r): r is Need => !!r && typeof (r as Need).id === "string" && typeof (r as Need).range === "string" && !have.has((r as Need).id));
  return { needs: list(pack.requires), suggests: list(pack.suggests) };
}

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
  return { ok: true, plan: { packs, missing: body.missing as NeedsPlan["missing"], totalBytes: Number(body.totalBytes) || 0, cut: body.cut === true } };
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
