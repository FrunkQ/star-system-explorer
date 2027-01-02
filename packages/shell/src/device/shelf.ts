// Packs from Explorers kept on this device (OF1), so they can be added to any campaign with no connection. A pack used
// by a campaign is already kept beside that campaign (campaign-store.ts); this shelf holds the ones the person chose to
// have at hand, used or not. Each is the very file Explorers lists, checked by `fetchExplorers` as any link is, and kept
// with its listing: who made it, its licence and its credit go wherever it goes.
//
// `shelfFetch` is the door: it stands where `fetch` stood for Explorers' pack addresses, answers from the shelf what the
// shelf holds, and asks Explorers only for the rest.
import { EXPLORERS_ORIGIN, FLOOR_PACKS, fetchExplorers, newer, satisfies, type Need } from "../../../ui-contract/src/index.ts";

export const SHELF_DB = "sse-shelf";
const META = "packs";
const FILES = "files";

/** A pack as Explorers lists it on its shelves (GET /api/v4?kind=pack), the fields used here. */
export interface ShelfItem {
  slug: string;
  id: string;
  version: string;
  title: string;
  summary: string;
  maker: string | null;
  licence: string | null;
  sha256: string;
  bytes: number;
  requires: Need[];
  metaUrl: string;
}

export interface KeptItem extends ShelfItem {
  /** The listing as Explorers gave it, handed back word for word. */
  listing: unknown;
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown) => (typeof v === "string" && v.trim() ? v : null);

/** One listed pack, or null for anything that is not one. */
export function readItem(v: unknown): ShelfItem | null {
  if (!isObj(v)) return null;
  const [slug, id, version, sha256, metaUrl] = [str(v.slug), str(v.pack_id), str(v.pack_version), str(v.sha256), str(v.metaUrl)];
  if (!slug || !id || !version || !sha256 || !metaUrl) return null;
  const requires = (Array.isArray(v.requires) ? v.requires : []).filter((r): r is Need => isObj(r) && typeof r.id === "string" && typeof r.range === "string");
  return { slug, id, version, title: str(v.title) ?? id, summary: str(v.summary) ?? "", maker: isObj(v.creator) ? str(v.creator.name) : null, licence: str(v.licence), sha256, bytes: Number(v.byte_size) || 0, requires, metaUrl };
}

/** The newest version of each pack. */
export function newestOf(items: readonly ShelfItem[]): ShelfItem[] {
  const by = new Map<string, ShelfItem>();
  for (const i of items) {
    const had = by.get(i.id);
    if (!had || newer(i.version, had.version)) by.set(i.id, i);
  }
  return [...by.values()].sort((a, b) => a.title.localeCompare(b.title));
}

const OPEN = /^(CC-BY(-NC)?(-SA)?-4\.0|CC0-1\.0|Apache-2\.0|MIT)$/;
/**
 * Whether a pack may be suggested: one of SSE4's own, or one whose licence is, as written, one of the open ones that let
 * anybody keep a copy. A licence in the maker's own words is for a person to read, so those are listed apart.
 */
export function suggested(i: Pick<ShelfItem, "id" | "licence">): boolean {
  if (i.id.startsWith("sse.")) return true;
  const parts = (i.licence ?? "").split(/\s+(?:AND|OR)\s+/);
  return parts.every((p) => OPEN.test(p.replace(/[()]/g, "").trim()));
}

/** What is picked and everything it needs from the same shelves, needs first; `missing` names needs nobody lists. */
export function withNeeds(picked: readonly string[], items: readonly ShelfItem[]): { items: ShelfItem[]; missing: string[] } {
  const by = new Map(items.map((i) => [i.id, i]));
  const out: ShelfItem[] = [];
  const seen = new Set<string>();
  const missing = new Set<string>();
  const take = (id: string) => {
    if (seen.has(id)) return;
    seen.add(id);
    const i = by.get(id);
    if (!i) return;
    for (const r of i.requires) {
      if (FLOOR_PACKS.has(r.id)) continue;
      const need = by.get(r.id);
      if (need && satisfies(need.version, r.range)) take(r.id);
      else missing.add(`${r.id} ${r.range}`);
    }
    out.push(i);
  };
  picked.forEach(take);
  return { items: out, missing: [...missing] };
}

/** Every pack on Explorers' shelves, newest version of each. Asked only on a press. */
export async function readShelves(get: typeof fetch = fetch): Promise<{ ok: true; items: ShelfItem[] } | { ok: false; why: string }> {
  const all: ShelfItem[] = [];
  try {
    for (let page = 1; page <= 10; page++) {
      const r = await get(`${EXPLORERS_ORIGIN}/api/v4?kind=pack&limit=50&page=${page}`, { signal: AbortSignal.timeout(15_000) });
      if (!r.ok) return { ok: false, why: `Explorers answered ${r.status}.` };
      const body = (await r.json()) as { items?: unknown[] };
      if (!Array.isArray(body.items)) return { ok: false, why: "Explorers' answer could not be read." };
      all.push(...body.items.map(readItem).filter((i): i is ShelfItem => !!i));
      if (body.items.length < 50) break;
    }
  } catch {
    return { ok: false, why: "Explorers could not be reached." };
  }
  return { ok: true, items: newestOf(all) };
}

function open(): Promise<IDBDatabase | null> {
  return new Promise((done) => {
    try {
      const r = indexedDB.open(SHELF_DB, 1);
      r.onupgradeneeded = () => (r.result.createObjectStore(META, { keyPath: "slug" }), r.result.createObjectStore(FILES));
      r.onsuccess = () => {
        r.result.onversionchange = () => r.result.close();
        done(r.result);
      };
      r.onerror = r.onblocked = () => done(null);
    } catch {
      done(null);
    }
  });
}

/** One transaction; false when it did not go through. */
async function change(go: (meta: IDBObjectStore, files: IDBObjectStore) => void): Promise<boolean> {
  const db = await open();
  if (!db) return false;
  const ok = await new Promise<boolean>((done) => {
    try {
      const tx = db.transaction([META, FILES], "readwrite");
      go(tx.objectStore(META), tx.objectStore(FILES));
      tx.oncomplete = () => done(true);
      tx.onerror = tx.onabort = () => done(false);
    } catch {
      done(false);
    }
  });
  db.close();
  return ok;
}

async function read<T>(store: string, go: (s: IDBObjectStore) => IDBRequest<T>): Promise<T | null> {
  const db = await open();
  if (!db) return null;
  const v = await new Promise<T | null>((done) => {
    try {
      const r = go(db.transaction(store, "readonly").objectStore(store));
      r.onsuccess = () => done(r.result ?? null);
      r.onerror = () => done(null);
    } catch {
      done(null);
    }
  });
  db.close();
  return v;
}

/** What is on this device's shelf, by title. */
export async function keptItems(): Promise<KeptItem[]> {
  return ((await read<KeptItem[]>(META, (s) => s.getAll())) ?? []).sort((a, b) => a.title.localeCompare(b.title));
}

export const keptFile = (slug: string): Promise<Uint8Array | null> => read<Uint8Array>(FILES, (s) => s.get(slug));

export async function dropItem(slug: string): Promise<void> {
  await change((m, f) => (m.delete(slug), f.delete(slug)));
}

/** Fetch one listed pack, check it is the listed file, and keep it in place of any older version. Null when kept. */
export async function keepItem(i: ShelfItem, get: typeof fetch = fetch): Promise<string | null> {
  const r = await fetchExplorers(i.metaUrl, get);
  if (!r.ok) return `${i.title}: ${r.why}`;
  if (r.listing.sha256.toLowerCase() !== i.sha256.toLowerCase()) return `${i.title}: Explorers changed it meanwhile. Look again, then fetch it.`;
  const older = (await keptItems()).filter((k) => k.id === i.id && k.slug !== i.slug).map((k) => k.slug);
  const kept: KeptItem = { ...i, requires: i.requires.map((n) => ({ id: n.id, range: n.range })), listing: r.listing };
  const ok = await change((m, f) => {
    m.put(kept);
    f.put(r.bytes, i.slug);
    for (const s of older) (m.delete(s), f.delete(s));
  });
  return ok ? null : `${i.title}: this browser would not keep it. Its storage may be full, or turned off.`;
}

const json = (v: unknown) => new Response(JSON.stringify(v), { headers: { "content-type": "application/json" } });

/** The store's own answer to "what would meet these needs" (/api/v4/resolve), from the shelf alone; null when it cannot meet them all. */
export function planFrom(needs: readonly Need[], kept: readonly KeptItem[]): { packs: object[]; missing: []; totalBytes: number; cut: false; kept: true } | null {
  const plan = withNeeds(needs.map((n) => n.id), kept);
  const by = new Map(kept.map((k) => [k.id, k]));
  if (plan.missing.length || needs.some((n) => !by.has(n.id) || !satisfies(by.get(n.id)!.version, n.range))) return null;
  const packs = plan.items.map((i) => ({ id: i.id, version: i.version, sha256: i.sha256, byteSize: i.bytes, licence: i.licence, maker: i.maker ? { name: i.maker, handle: null } : null, price: "free", listed: true, neededBy: [], metaUrl: i.metaUrl }));
  return { packs, missing: [], totalBytes: packs.reduce((n, p) => n + p.byteSize, 0), cut: false, kept: true };
}

/** `fetch`, with Explorers' pack addresses answered from this device's shelf wherever it holds the answer. */
export const shelfFetch: typeof fetch = async (input, init) => {
  const url = new URL(input instanceof Request ? input.url : String(input), document.baseURI);
  if (url.origin !== EXPLORERS_ORIGIN || (init?.method ?? "GET") !== "GET") return fetch(input, init);
  if (url.pathname === "/api/v4/resolve") {
    const needs = (url.searchParams.get("need") ?? "").split(",").map((n) => ({ id: n.slice(0, n.indexOf("@")), range: n.slice(n.indexOf("@") + 1) }));
    const plan = planFrom(needs, await keptItems());
    return plan ? json(plan) : fetch(input, init);
  }
  const m = /^\/api\/v4\/([A-Za-z0-9._-]+?)(\/file)?\/?$/.exec(url.pathname);
  const item = m && (await read<KeptItem>(META, (s) => s.get(m[1]!)));
  if (!item) return fetch(input, init);
  if (!m[2]) return json(item.listing);
  const file = await keptFile(item.slug);
  return file ? new Response(file as Uint8Array<ArrayBuffer>, { headers: { "x-sse-sha256": item.sha256 } }) : fetch(input, init);
};
