// Where the chart room keeps the open campaign between visits (U10): one
// save in this browser's local storage, written after every change, plus the
// same save as a file the GM downloads or opens. Storage can be absent or
// full (private windows, quotas): every call says what happened instead of
// throwing, and the campaign always opens, fresh if it has to.
import { SAMPLE_UNIVERSE, checkUniverse, universeOfSave, type UniverseIdentity } from "../../ui-contract/src/index.ts";
import { assetsSection, checkCampaignSave, fetchExplorers, fromBase64, gzipText, isKeptEvents, isPacked, toBase64, KEPT_EVENTS, PACKED_EVENTS, type CampaignSave, type Json, type KeptEvents, type PackedEvents } from "../../ui-contract/src/index.ts";

export const CAMPAIGN_KEY = "sse4.campaign";
/** A save that could not be reopened is set aside here, never thrown away. */
export const SET_ASIDE_KEY = "sse4.campaign.set-aside";
/** The universe the next fresh campaign opens in (New campaign), read once on the next page load. */
export const NEXT_UNIVERSE_KEY = "sse4.campaign.next-universe";

/**
 * The universe this page's campaign lives in (launch review 3.2): the kept campaign's own, else the one New campaign
 * chose for the next fresh start (read once, then forgotten), else the sample (Kestrel). Read before the kernel opens,
 * because every address the page makes starts with its id.
 */
export function campaignUniverse(): UniverseIdentity {
  try {
    const raw = localStorage.getItem(CAMPAIGN_KEY);
    if (raw) {
      const u = universeOfSave(JSON.parse(raw));
      if (u) return u;
    }
    const next = localStorage.getItem(NEXT_UNIVERSE_KEY);
    if (next) {
      localStorage.removeItem(NEXT_UNIVERSE_KEY);
      const u = JSON.parse(next) as UniverseIdentity;
      if (!checkUniverse(u).length) return { id: u.id, seed: u.seed };
    }
  } catch {
    // Storage absent or unreadable: the sample opens.
  }
  return SAMPLE_UNIVERSE;
}

/** Choose the universe the next fresh campaign opens in; null when kept, else why not. */
export function chooseNextUniverse(u: UniverseIdentity): string | null {
  try {
    localStorage.setItem(NEXT_UNIVERSE_KEY, JSON.stringify(u));
    return null;
  } catch {
    return "this browser does not allow storage here";
  }
}

export function readStored(root: string): { save: CampaignSave | null; problem: string | null } {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(CAMPAIGN_KEY);
  } catch {
    return { save: null, problem: null };
  }
  if (!raw) return { save: null, problem: null };
  try {
    const doc = JSON.parse(raw) as unknown;
    const bad = checkCampaignSave(doc, root);
    return bad.length ? { save: null, problem: bad.join("; ") } : { save: doc as CampaignSave, problem: null };
  } catch {
    return { save: null, problem: "the kept save is not readable" };
  }
}

// Once this page has begun to leave its campaign (Start fresh, Clear everything, Clear all data, or a file or set-aside
// copy being opened in its place), nothing it still has in flight may write the campaign back: an autosave already past
// its timer when the GM pressed would otherwise land after the clear or the new save and before the reload, and the
// wrong campaign reopens. Only a new page keeps saves again.
let leaving: string | null = null;

/** Keep a save; null when kept, else a sentence on why not. */
export function writeStored(save: CampaignSave): string | null {
  if (leaving) return leaving;
  try {
    localStorage.setItem(CAMPAIGN_KEY, JSON.stringify(save));
    return null;
  } catch (e) {
    return /quota/i.test(String(e)) ? "this browser's storage is full" : "this browser does not allow storage here";
  }
}

/** Whether this page is on its way into another campaign, or none. */
export const isLeaving = (): boolean => leaving !== null;

/** From now on this page keeps no save (it is about to reload into another campaign, or none). */
export function stopKeeping(why: string): void {
  leaving ??= why;
}

// Keeping a save (its packs and events into IndexedDB, then its stub into local storage) and letting go of what no save
// names take turns. Run side by side, the clean-up read which keys were named before a save being kept had named its
// new ones, then deleted them once stored: a file opened in a fresh browser just after its first autosave reopened
// without its events or pack (saves e2e line 79 on Firefox, 9 to 11 Dec 2026).
let turn: Promise<unknown> = Promise.resolve();
function inTurn<T>(f: () => Promise<T>): Promise<T> {
  const r = turn.then(f, f);
  turn = r.catch(() => undefined);
  return r;
}

/**
 * The campaign's record and the state it makes, of one moment. They are two answers from the kernel, and a change that
 * landed between them left a save marked with the new state but holding the old record (1 Jan 2027): asked again until
 * the state is the same on both sides. Null when the record cannot be read, or changes too fast to be caught.
 */
export async function recordOf<R extends { ok: boolean }>(s: { stateHash(): Promise<string>; exportChronicle(): Promise<R> }): Promise<{ record: Extract<R, { ok: true }>; state_hash: string } | null> {
  let before = await s.stateHash();
  for (let i = 0; i < 20; i++) {
    const record = await s.exportChronicle();
    if (!record.ok) return null;
    const after = await s.stateHash();
    if (after === before) return { record: record as Extract<R, { ok: true }>, state_hash: after };
    before = after;
  }
  return null;
}

/**
 * Read the campaign to keep it, asking again while it can't be read: after 0.6 s, then twice as long each time up to 10 s.
 * `stuck` is told at the third failure, so the person knows; a moment's trouble says nothing. Null once it is no longer
 * `wanted` (a newer change has its own save due, or the campaign is closed).
 */
export async function readToKeep<T>(read: () => Promise<T | null>, wanted: () => boolean, stuck: () => void, wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))): Promise<T | null> {
  for (let i = 0; ; i++) {
    const got = await read().catch(() => null);
    if (got) return got;
    if (!wanted()) return null;
    if (i === 2) stuck();
    await wait(Math.min(10_000, 600 * 2 ** i));
    if (!wanted()) return null;
  }
}

/** Keep the open campaign (the autosave): slimmed, in its turn. Null when kept, else why not. */
export function keepSave(full: CampaignSave): Promise<string | null> {
  return inTurn(async () => leaving ?? writeStored(await slimSave(full)));
}

/** Keep a save for the reload that opens it, and keep nothing after it on this page. Null when kept, else why not. */
export function keepForReload(save: CampaignSave): Promise<string | null> {
  return inTurn(async () => {
    const bad = leaving ?? writeStored(await slimSave(save));
    if (!bad) stopKeeping("another campaign is being opened");
    return bad;
  });
}

/** Move the kept save aside (it failed to reopen), so the next visit starts fresh but nothing is lost. */
export function setAside(): void {
  try {
    const raw = localStorage.getItem(CAMPAIGN_KEY);
    if (raw) localStorage.setItem(SET_ASIDE_KEY, raw);
    localStorage.removeItem(CAMPAIGN_KEY);
  } catch {
    // Nothing kept, nothing to move.
  }
}

/** Forget the kept save, for good on this page: later writes are refused until the page reloads. */
export function clearStored(): void {
  stopKeeping("this campaign is being forgotten");
  try {
    localStorage.removeItem(CAMPAIGN_KEY);
  } catch {
    // Nothing kept.
  }
}

/**
 * Offer a save as a file download: gzipped (save size, 6 Dec 2026), with its free packs whole and its pictures inline
 * (`fileSave`), so it opens on any device. The Open door unzips it (zip.ts fileText). The file always holds the GM's
 * notes (it is their copy); `notes` marks it `record_public` so Explorers keeps them when it is published.
 */
export async function download(save: CampaignSave, name: string, notes = false): Promise<void> {
  const file: CampaignSave = { ...(await fileSave(save)) };
  delete file.record_public;
  if (notes) file.record_public = true;
  offerBytes(await gzipText(JSON.stringify(file)), name);
}

export function offerBytes(bytes: Uint8Array, name: string, type = "application/gzip"): void {
  const url = URL.createObjectURL(new Blob([bytes as Uint8Array<ArrayBuffer>], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// Packs kept beside the save (CM0; save size, 6 Dec 2026, Alex: "Yes to all", installed packs referred to by name and
// never copied in). A pack added to the campaign is installed once in this browser's IndexedDB, by the SHA-256 of its
// text, and every save names it with a `sse.pack.kept/1` stub: its id, version, fingerprint and, when it came from
// Explorers, the link it came from. The kept save and the downloaded file both carry the stub only. Reopening puts the
// pack back from this browser; a file opened in another browser fetches each pack it lacks from its Explorers link and
// checks its fingerprint, or says which pack to add first. Without IndexedDB (a private window, say) the pack stays in
// the save in full, exactly as before.
export const PACK_DB = "sse-packs";
const PACK_STORE = "packs";
export const KEPT_PACK = "sse.pack.kept/1";

export interface KeptPack {
  format: typeof KEPT_PACK;
  id: string;
  version: string;
  sha256: string;
  /** The Explorers link the pack came from, when it came from one: another browser fetches it from there. */
  from?: string;
  /** Bought: a downloaded file names it and never carries it (launch review question 5). */
  paid?: true;
}

const isKept = (x: unknown): x is KeptPack => !!x && typeof x === "object" && (x as KeptPack).format === KEPT_PACK && typeof (x as KeptPack).sha256 === "string";

function packDb(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    try {
      const r = indexedDB.open(PACK_DB, 1);
      r.onupgradeneeded = () => r.result.createObjectStore(PACK_STORE);
      r.onsuccess = () => {
        // A delete (Clear all data) asks open connections to close: this one does, so the delete is not held up.
        r.result.onversionchange = () => r.result.close();
        resolve(r.result);
      };
      r.onerror = () => resolve(null);
      r.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function step<T>(db: IDBDatabase, mode: IDBTransactionMode, go: (s: IDBObjectStore) => IDBRequest<T>): Promise<T | null> {
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(PACK_STORE, mode);
      const r = go(tx.objectStore(PACK_STORE));
      tx.oncomplete = () => resolve(r.result ?? null);
      tx.onerror = tx.onabort = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function sha256(text: string): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, "0")).join("");
}

// The same pack object is saved after every change: its stub is worked out once.
const stubs = new WeakMap<object, KeptPack>();
// Where a pack came from, by "id version", until its stub is made (a stub keeps it from then on, and a reopened save
// carries it on). By name, not by object: the stack holds its own copies of what was added.
const origins = new Map<string, { link?: string; paid?: true }>();
const named = (doc: { id?: unknown; version?: unknown }) => `${String(doc.id ?? "")} ${String(doc.version ?? "")}`;

/** Whether a pack came from Explorers in this session (its link is known): the push names it as a need, never copies it. */
export function cameFromExplorers(doc: { id?: unknown; version?: unknown }): boolean {
  return !!origins.get(named(doc))?.link;
}

/** Say where a pack came from (its Explorers link) and whether it is paid for, so saves can name it there. */
export function packCameFrom(doc: { id?: unknown; version?: unknown }, link: string, paid = false): void {
  origins.set(named(doc), { link, ...(paid ? { paid: true as const } : {}) });
}

// The universe's events kept beside the save the same way (save size, 6 Dec 2026): the save's packed events
// (chronicle-pack.ts) are kept in IndexedDB as the bytes themselves, by their SHA-256, and the save names them with a
// `sse.events.kept/1` stub. Local storage holds two bytes a letter, so base64 there cost about 2.7 bytes for every byte
// of events, and hex before it about four; IndexedDB holds one, and is not held to local storage's five million letters.
const EVENT_LISTS = ["events", "record"] as const;

async function sha256Bytes(b: Uint8Array): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", b as Uint8Array<ArrayBuffer>);
  return Array.from(new Uint8Array(d), (x) => x.toString(16).padStart(2, "0")).join("");
}

/** The save's packed event lists kept as bytes in IndexedDB, named by stubs; as it was when IndexedDB is not there. */
async function slimEvents(save: CampaignSave): Promise<CampaignSave> {
  const ex = save.export as Record<string, Json> | null;
  if (!ex || typeof ex !== "object" || !EVENT_LISTS.some((k) => isPacked(ex[k]))) return save;
  const db = await packDb();
  if (!db) return save;
  const out: Record<string, Json> = { ...ex };
  for (const k of EVENT_LISTS) {
    const p = ex[k];
    if (!isPacked(p)) continue;
    const bytes = fromBase64(p.base64);
    const stub: KeptEvents = { format: KEPT_EVENTS, count: p.count, sha256: await sha256Bytes(bytes), bytes: bytes.length };
    const have = await step(db, "readonly", (st) => st.count(stub.sha256));
    if (!have && (await step(db, "readwrite", (st) => st.put(bytes, stub.sha256))) === null) continue;
    out[k] = stub as unknown as Json;
  }
  db.close();
  return { ...save, export: out };
}

/** A kept save's event stubs put back as packed events; a problem in words when the bytes are gone or damaged. */
async function fullEvents(save: CampaignSave): Promise<{ save: CampaignSave | null; problem: string | null }> {
  const ex = save.export as Record<string, Json> | null;
  if (!ex || typeof ex !== "object" || !EVENT_LISTS.some((k) => isKeptEvents(ex[k]))) return { save, problem: null };
  const db = await packDb();
  const out: Record<string, Json> = { ...ex };
  for (const k of EVENT_LISTS) {
    const stub = ex[k];
    if (!isKeptEvents(stub)) continue;
    const got = db ? await step<unknown>(db, "readonly", (st) => st.get(stub.sha256)) : null;
    const bytes = got instanceof Uint8Array ? got : got instanceof ArrayBuffer ? new Uint8Array(got) : null;
    if (!bytes || (await sha256Bytes(bytes)) !== stub.sha256) {
      db?.close();
      return { save: null, problem: `its ${k === "events" ? "universe's events are" : "record is"} no longer kept in this browser` };
    }
    out[k] = { format: PACKED_EVENTS, count: stub.count, base64: toBase64(bytes) } satisfies PackedEvents as unknown as Json;
  }
  db?.close();
  return { save: { ...save, export: out }, problem: null };
}

/** The save's packs installed in IndexedDB and named by stubs; a pack stays in full only where IndexedDB is not there. */
async function stubPacks(save: CampaignSave): Promise<CampaignSave> {
  const added = save.stack?.added ?? [];
  if (!added.some((p) => p && typeof p === "object" && !isKept(p))) return save;
  let db: IDBDatabase | null | undefined;
  const out: unknown[] = [];
  for (const p of added) {
    if (!p || typeof p !== "object" || isKept(p)) {
      out.push(p);
      continue;
    }
    let stub = stubs.get(p);
    if (!stub) {
      db ??= await packDb();
      if (!db) {
        out.push(p);
        continue;
      }
      const text = JSON.stringify(p);
      const doc = p as { id?: unknown; version?: unknown };
      const o = origins.get(named(doc));
      const from = o?.link;
      const s: KeptPack = { format: KEPT_PACK, id: String(doc.id ?? ""), version: String(doc.version ?? ""), sha256: await sha256(text), ...(from ? { from } : {}), ...(o?.paid ? { paid: true as const } : {}) };
      const have = await step(db, "readonly", (st) => st.count(s.sha256));
      if (!have && (await step(db, "readwrite", (st) => st.put(text, s.sha256))) === null) {
        out.push(p);
        continue;
      }
      stub = s;
      stubs.set(p, s);
    }
    out.push(stub);
  }
  db?.close();
  return { ...save, stack: { ...save.stack!, added: out as Json[] } };
}

/** The save as it is kept in this browser: its packs and the universe's events replaced by stubs, each kept once in IndexedDB. */
export async function slimSave(full: CampaignSave): Promise<CampaignSave> {
  return stubPacks(await slimEvents(full));
}

/**
 * The save as a downloaded file carries it (launch review question 5, Alex 7 Dec 2026: yes): every free pack whole and
 * the campaign's pictures and uploaded things inline, so the file opens on any device, offline; a paid pack is named
 * by a stub only. Its events stay packed in the file itself.
 */
export async function fileSave(full: CampaignSave): Promise<CampaignSave> {
  const added = full.stack?.added ?? [];
  let out = full;
  if (added.some((p) => p && typeof p === "object" && !isKept(p) && origins.get(named(p as object))?.paid)) {
    const paid = await stubPacks({ ...full, stack: { ...full.stack!, added: added.filter((p) => p && typeof p === "object" && !isKept(p) && origins.get(named(p as object))?.paid) } });
    const stubs = (paid.stack?.added ?? []) as unknown[];
    const stubbed = new Map(stubs.filter((x): x is KeptPack => isKept(x)).map((s) => [`${s.id} ${s.version}`, s]));
    out = { ...full, stack: { ...full.stack!, added: added.map((p) => (p && typeof p === "object" && !isKept(p) ? ((stubbed.get(named(p as object)) as unknown as Json | undefined) ?? p) : p)) } };
  }
  const assets = await assetsSection(full.campaign?.id);
  return assets ? { ...out, assets } : out;
}

/**
 * The set-aside campaign (one that failed to open) as a file to rescue it (launch review 3.6: the old "Download it"
 * wrote only the browser's stubs, hashes pointing into this browser, so the file held none of the campaign). Its events,
 * packs and pictures are put back from this browser wherever they still are; what is gone is named, never hidden.
 */
export async function rescueFile(raw: string): Promise<{ bytes: Uint8Array; missing: string[] } | null> {
  let kept: CampaignSave;
  try {
    kept = JSON.parse(raw) as CampaignSave;
  } catch {
    return { bytes: await gzipText(raw), missing: ["the kept text is not readable, so it is given as it was"] };
  }
  if (!kept || typeof kept !== "object") return null;
  const missing: string[] = [];
  let save = kept;
  const ev = await fullEvents(save);
  if (ev.save) save = ev.save;
  else missing.push(ev.problem ?? "its events");
  const added = save.stack?.added ?? [];
  if (added.some(isKept)) {
    const out: unknown[] = [];
    for (const p of added) {
      if (!isKept(p)) {
        out.push(p);
        continue;
      }
      const one = await fullSave({ ...save, export: { events: [] } as unknown as Json, stack: { ...save.stack!, added: [p] as Json[] } });
      const doc = one.save?.stack?.added[0];
      if (doc && !isKept(doc)) out.push(doc);
      else (out.push(p), missing.push(`the pack ${p.id} ${p.version}`));
    }
    save = { ...save, stack: { ...save.stack!, added: out as Json[] } };
  }
  return { bytes: await gzipText(JSON.stringify(await fileSave(save))), missing };
}

/** Offer the set-aside campaign as a rescue file; what could not be put back, in words. */
export async function downloadRescue(raw: string, name: string): Promise<string[]> {
  const r = await rescueFile(raw);
  if (!r) return ["nothing readable is set aside"];
  offerBytes(r.bytes, name);
  return r.missing;
}

/**
 * A kept save, or an opened file, with its packs and events put back; a problem in words when something it names is
 * neither in this browser nor to be had from where it came. `get` fetches a pack this browser lacks from its Explorers
 * link (a file opened in another browser); a fetched pack is installed here before the save is reopened.
 */
export async function fullSave(kept: CampaignSave, get?: typeof fetch): Promise<{ save: CampaignSave | null; problem: string | null }> {
  const ev = await fullEvents(kept);
  if (!ev.save) return ev;
  const save = ev.save;
  const added = save.stack?.added ?? [];
  if (!added.some(isKept)) return { save, problem: null };
  const db = await packDb();
  const out: unknown[] = [];
  const read = async (text: string | null, p: KeptPack): Promise<unknown> => {
    try {
      return text && (await sha256(text)) === p.sha256 ? JSON.parse(text) : null;
    } catch {
      return null;
    }
  };
  for (const p of added) {
    if (!isKept(p)) {
      out.push(p);
      continue;
    }
    let doc = await read(db ? await step<string>(db, "readonly", (st) => st.get(p.sha256) as IDBRequest<string>) : null, p);
    if (!doc && p.from && get) {
      const r = await fetchExplorers(p.from, get);
      // The pack's own text, as this browser writes it, must match the fingerprint the save names.
      let text: string | null = null;
      try {
        text = r.ok ? JSON.stringify(JSON.parse(r.text)) : null;
      } catch {
        text = null;
      }
      const fetched = await read(text, p);
      if (fetched) {
        doc = fetched;
        if (db) await step(db, "readwrite", (st) => st.put(JSON.stringify(fetched), p.sha256));
      }
    }
    if (!doc) {
      db?.close();
      return { save: null, problem: p.from ? `the pack ${p.id} ${p.version} it uses is not in this browser and could not be fetched from Explorers` : `it uses the pack ${p.id} ${p.version}, which is not in this browser: add that pack first` };
    }
    stubs.set(doc as object, p);
    if (p.from) origins.set(named(p), { link: p.from, ...(p.paid ? { paid: true as const } : {}) });
    out.push(doc);
  }
  db?.close();
  return { save: { ...save, stack: { ...save.stack!, added: out as Json[] } }, problem: null };
}

/** Let go of kept packs that neither the kept save nor its set-aside copy names any more. */
export function pruneKeptPacks(): Promise<void> {
  return inTurn(pruneNow);
}
async function pruneNow(): Promise<void> {
  // A page leaving its campaign lets the next page decide what is still named.
  if (leaving) return;
  const named = new Set<string>();
  for (const k of [CAMPAIGN_KEY, SET_ASIDE_KEY]) {
    try {
      const s = JSON.parse(localStorage.getItem(k) ?? "null") as CampaignSave | null;
      for (const p of s?.stack?.added ?? []) if (isKept(p)) named.add(p.sha256);
      for (const k of EVENT_LISTS) {
        const e = (s?.export as Record<string, unknown> | undefined)?.[k];
        if (isKeptEvents(e)) named.add(e.sha256);
      }
    } catch {
      return; // Cannot tell what is named: keep everything.
    }
  }
  const db = await packDb();
  if (!db) return;
  const keys = (await step(db, "readonly", (st) => st.getAllKeys())) ?? [];
  for (const k of keys) if (typeof k === "string" && !named.has(k)) await step(db, "readwrite", (st) => st.delete(k));
  db.close();
}
