// The campaign's pictures and other uploaded things, kept in one store (launch review 3.6; Alex, 7 Dec 2026: "yes to
// your recs", pictures, uploaded art and credits are part of the campaign file). Before this, photographs lived only in
// the browser, shared by every campaign, and the local map's background picture sat in a device setting: neither
// travelled with the campaign. Now every such thing is an asset: bytes plus what they are (kind, subject, credit,
// licence, where it came from), kept in this browser's IndexedDB and tagged with the campaign it belongs to. A
// downloaded campaign file carries the campaign's assets inline (`assetsSection`); opening one puts them back
// (`takeAssetsSection`). One store, one door: the Body screen's photographs, the local map's picture and the V3
// importer's art all go through `keepAsset`. Every call tolerates storage being unavailable (private windows): the
// asset is then kept for this page only.
import type { Json } from "./json.ts";
import { fromBase64, toBase64 } from "./chronicle-pack.ts";
import { campaignId } from "./campaign-id.ts";

export const ASSETS = "sse.assets/1";

/** photo: taken in the app; art: uploaded or imported for a subject; map-picture: behind the local map; logo; model: a 3D hull (GLB). */
export type AssetKind = "photo" | "art" | "map-picture" | "logo" | "model";
export const ASSET_KINDS: readonly AssetKind[] = ["photo", "art", "map-picture", "logo", "model"];

/** What an asset is, without its bytes. */
export interface AssetMeta {
  id: string;
  kind: AssetKind;
  mime: string;
  /** SHA-256 of the bytes, hex; empty for a `ref` that carries none. */
  sha256: string;
  bytes: number;
  created: string;
  width?: number;
  height?: number;
  /** The address it belongs to (a world, a ship), or `map:<root>` for a map's picture. */
  subject?: string;
  title?: string;
  /** The GM's own label for an upload, apart from its title. */
  name?: string;
  caption?: string;
  /** Who made it, in words. */
  credit?: string;
  /** Its licence ("CC BY 4.0"), kept apart from the credit. */
  licence?: string;
  /** Where it came from. */
  source_url?: string;
  /** Captured by the GM in this campaign (a photo), so never counted as uncredited art. */
  captured_in_app?: boolean;
  /** A picture that ships with an app (an app path or an https address): no bytes carried, said honestly. */
  ref?: string;
  /** How it sits where it is used (the map picture's width, centre, turn and strength). */
  place?: Json;
  /** The campaign it belongs to (`campaign.id` of the save). */
  campaign?: string;
}

/** An asset as kept: its bytes as a Blob (absent for a `ref`). */
export interface Asset extends AssetMeta {
  blob?: Blob;
}

/** The campaign file's section: every asset of the campaign, its bytes inline as base64. */
export interface AssetsSection {
  format: typeof ASSETS;
  items: (AssetMeta & { base64?: string })[];
}

export const isAssetsSection = (x: unknown): x is AssetsSection => !!x && typeof x === "object" && (x as AssetsSection).format === ASSETS && Array.isArray((x as AssetsSection).items);

const DB = "sse-media";
const STORE = "photographs";
const memory = new Map<string, Asset>();

function open(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    try {
      const r = indexedDB.open(DB, 1);
      r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: "id" });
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

// Photographs kept before assets had a kind are photographs (a PNG under `png`).
function asAsset(x: Record<string, unknown>): Asset {
  const a = { ...x } as Record<string, unknown>;
  if (!a.kind) a.kind = "photo";
  if (!a.blob && a.png instanceof Blob) a.blob = a.png;
  delete a.png;
  if (!a.mime) a.mime = (a.blob as Blob | undefined)?.type || "image/png";
  if (typeof a.bytes !== "number") a.bytes = (a.blob as Blob | undefined)?.size ?? 0;
  if (typeof a.sha256 !== "string") a.sha256 = "";
  return a as unknown as Asset;
}

async function all(): Promise<Asset[]> {
  const db = await open();
  const fromDb: Asset[] = !db
    ? []
    : await new Promise((resolve) => {
        try {
          const r = db.transaction(STORE, "readonly").objectStore(STORE).getAll();
          r.onsuccess = () => resolve((r.result as Record<string, unknown>[]).map(asAsset));
          r.onerror = () => resolve([]);
        } catch {
          resolve([]);
        }
      });
  db?.close();
  const ids = new Set(fromDb.map((a) => a.id));
  return [...fromDb, ...[...memory.values()].filter((a) => !ids.has(a.id))];
}

async function sha256Hex(b: Uint8Array): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", b as Uint8Array<ArrayBuffer>);
  return Array.from(new Uint8Array(d), (x) => x.toString(16).padStart(2, "0")).join("");
}

/** A random id for a new asset. */
export const assetId = (kind: AssetKind): string => `${kind}-${crypto.randomUUID()}`;

/**
 * Keep an asset (new, or changed: same id replaces). It belongs to the open campaign unless it names one. Its bytes'
 * fingerprint and size are worked out here. "device" when kept in this browser, "page" when only for this page.
 */
export async function keepAsset(a: Asset): Promise<"device" | "page"> {
  const blob = a.blob;
  const bytes = blob ? new Uint8Array(await blob.arrayBuffer()) : null;
  const item: Asset = { ...a, mime: a.mime || blob?.type || "application/octet-stream", bytes: bytes?.length ?? 0, sha256: bytes ? await sha256Hex(bytes) : "", campaign: a.campaign ?? campaignId() };
  const db = await open();
  if (!db) return (memory.set(item.id, item), "page");
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).put(item);
      tx.oncomplete = () => (db.close(), memory.delete(item.id), resolve("device"));
      tx.onerror = tx.onabort = () => (db.close(), memory.set(item.id, item), resolve("page"));
    } catch {
      db.close();
      memory.set(item.id, item);
      resolve("page");
    }
  });
}

/** Change what an asset says about itself (its place, caption, credit), keeping its bytes. */
export async function reviseAsset(id: string, change: Partial<Omit<AssetMeta, "id" | "sha256" | "bytes">>): Promise<void> {
  const a = (await all()).find((x) => x.id === id);
  if (a) await keepAsset({ ...a, ...change });
}

/** The open campaign's assets (and any kept before assets had a campaign), newest first, by kind and subject. */
export async function listAssets(o: { kind?: AssetKind; subject?: string; campaign?: string } = {}): Promise<Asset[]> {
  const campaign = o.campaign ?? campaignId();
  return (await all()).filter((a) => (!a.campaign || a.campaign === campaign) && (!o.kind || a.kind === o.kind) && (!o.subject || a.subject === o.subject)).sort((a, b) => (a.created < b.created ? 1 : -1));
}

export async function getAsset(id: string): Promise<Asset | null> {
  return (await all()).find((a) => a.id === id) ?? null;
}

export async function removeAsset(id: string): Promise<void> {
  memory.delete(id);
  const db = await open();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).delete(id);
      tx.oncomplete = tx.onerror = tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
  db.close();
}

/** A campaign's assets (the open one's unless named) as the campaign file carries them, bytes inline; null when none. */
export async function assetsSection(campaign?: string): Promise<AssetsSection | null> {
  const items: AssetsSection["items"] = [];
  for (const a of await listAssets(campaign ? { campaign } : {})) {
    const { blob, campaign: _c, ...meta } = a;
    items.push(blob ? { ...meta, base64: toBase64(new Uint8Array(await blob.arrayBuffer())) } : meta);
  }
  return items.length ? { format: ASSETS, items } : null;
}

/**
 * A campaign file's assets put into this browser, for `campaignId`. An item whose bytes do not match its fingerprint
 * is left out and named in the answer, never kept wrong.
 */
export async function takeAssetsSection(sec: unknown, campaignId: string | undefined): Promise<{ kept: number; refused: string[] }> {
  if (!isAssetsSection(sec)) return { kept: 0, refused: [] };
  let kept = 0;
  const refused: string[] = [];
  for (const it of sec.items) {
    if (!it || typeof it.id !== "string" || !ASSET_KINDS.includes(it.kind)) {
      refused.push(String(it?.id ?? "an asset with no id"));
      continue;
    }
    const { base64, ...meta } = it;
    let blob: Blob | undefined;
    if (typeof base64 === "string") {
      const b = fromBase64(base64);
      if (it.sha256 && (await sha256Hex(b)) !== it.sha256) {
        refused.push(it.id);
        continue;
      }
      blob = new Blob([b as Uint8Array<ArrayBuffer>], { type: it.mime });
    }
    await keepAsset({ ...meta, ...(campaignId ? { campaign: campaignId } : {}), ...(blob ? { blob } : {}) });
    kept++;
  }
  return { kept, refused };
}

/** Forget every asset this browser keeps (Clear everything). */
export async function clearAssets(): Promise<void> {
  memory.clear();
  await new Promise<void>((resolve) => {
    try {
      const r = indexedDB.deleteDatabase(DB);
      r.onsuccess = r.onerror = r.onblocked = () => resolve();
    } catch {
      resolve();
    }
  });
}
