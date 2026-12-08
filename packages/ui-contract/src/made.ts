// Things the user makes that are not in the kernel: lenses, kept styles, symbologies, picture recipes and composed
// screens (Orac's included). One store for all of them, so each travels with the campaign file the same way
// (CampaignSave.workspace.made): saving takes every kind, reopening puts the campaign's copies back on this device
// beside the ones already here (the campaign's copy wins where ids match), and nothing a user made is lost to a save, a
// new device or "Reset settings". Before 6 Dec 2026 each kind kept its own browser key and none was saved with the
// campaign (proved by running: a lens, a style, a symbology, a recipe and a composed screen were all missing from the
// save). A new kind is one line in MADE_KINDS.
//
// Each kind is a list of documents with an `id`. They belong to the open campaign (launch review 3.6, 7 Dec 2026: before,
// everything a GM ever made on the device was copied into every campaign file, so campaign B's file carried campaign A's
// things) and live in this browser's storage under `sse4.made.<campaign id>.<kind>`; "Reset settings" keeps them
// (your-data.ts), "Clear everything" does not, and starting fresh forgets the old campaign's (`forgetMade`).
import type { Json } from "./json.ts";
import { campaignId } from "./campaign-id.ts";

export const MADE_KINDS = {
  /** View lenses the user made (`sse.lens/1` documents, view-lens.ts). */
  lenses: "Lenses",
  /** Map styles kept from the Styles screen (`sse.style/1`). */
  styles: "Styles",
  /** Symbologies kept from the Symbols screen. */
  symbologies: "Symbologies",
  /** Picture recipes edited on a world's picture (`RecipeDoc`, views/body). */
  recipes: "Picture recipes",
  /** Screens composed for players, by the composer or Orac (`sse.screen/1`); the last is the one handed over. */
  screens: "Composed screens",
  /** Ship designs kept from the Workshop's ship builder (SS1): `{ id, name, build }`, the build an `sse.build/1`
   * recipe whose figures the kernel's ship_sums works out wherever it is opened. */
  ships: "Ship designs",
} as const;
export type MadeKind = keyof typeof MADE_KINDS;
export type Made = Partial<Record<MadeKind, Json[]>>;

export const MADE_PREFIX = "sse4.made.";
const EVENT = "sse-made";
const isDoc = (d: unknown): d is { id: string } => !!d && typeof d === "object" && !Array.isArray(d) && typeof (d as { id?: unknown }).id === "string";

function storage(): Storage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

/** Where one kind of the open campaign's things is kept. */
export const madeKey = (kind: MadeKind, campaign = campaignId()): string => `${MADE_PREFIX}${campaign}.${kind}`;

// Things kept before they belonged to a campaign (`sse4.made.<kind>`) are moved into the open campaign once.
function adopt(kind: MadeKind, s: Storage): void {
  const old = MADE_PREFIX + kind;
  const was = s.getItem(old);
  if (was === null) return;
  if (s.getItem(madeKey(kind)) === null) s.setItem(madeKey(kind), was);
  s.removeItem(old);
}

/** The open campaign's documents of one kind (an empty list when none, or storage is blocked). */
export function readMade(kind: MadeKind): Json[] {
  try {
    const s = storage();
    if (s) adopt(kind, s);
    const raw = JSON.parse(s?.getItem(madeKey(kind)) ?? "[]") as unknown;
    return Array.isArray(raw) ? (raw.filter(isDoc) as unknown as Json[]) : [];
  } catch {
    return [];
  }
}

/** Keep the open campaign's documents of one kind; null when kept, else why not. Everyone watching hears of it. */
export function writeMade(kind: MadeKind, docs: readonly unknown[]): string | null {
  const s = storage();
  if (!s) return "this browser does not allow storage here";
  try {
    s.setItem(madeKey(kind), JSON.stringify(docs.filter(isDoc)));
  } catch (e) {
    return /quota/i.test(String(e)) ? "this browser's storage is full" : "this browser does not allow storage here";
  }
  globalThis.dispatchEvent?.(new CustomEvent(EVENT, { detail: kind }));
  return null;
}

/** Everything made for the open campaign, by kind, for its file (kinds with nothing are left out). */
export function allMade(): Made {
  const out: Made = {};
  for (const k of Object.keys(MADE_KINDS) as MadeKind[]) {
    const docs = readMade(k);
    if (docs.length) out[k] = docs;
  }
  return out;
}

/**
 * A reopened campaign's things put back as its own: same id, the save's copy; anything kept here for this campaign
 * since its last save (made just before the page closed) stays.
 */
export function takeMade(kept: Made | undefined): void {
  if (!kept || typeof kept !== "object") return;
  for (const k of Object.keys(MADE_KINDS) as MadeKind[]) {
    const theirs = Array.isArray(kept[k]) ? kept[k]!.filter(isDoc) : [];
    if (!theirs.length) continue;
    const ids = new Set(theirs.map((d) => (d as { id: string }).id));
    writeMade(k, [...readMade(k).filter((d) => !ids.has((d as unknown as { id: string }).id)), ...theirs]);
  }
}

/** Forget a campaign's things on this device (it was started over, or forgotten). */
export function forgetMade(campaign: string): void {
  const s = storage();
  if (!s) return;
  for (const k of Object.keys(MADE_KINDS) as MadeKind[]) s.removeItem(madeKey(k, campaign));
}

/** Hear when a kind changes on this page (written, or put back from a campaign); returns the way to stop. */
export function onMade(cb: (kind: MadeKind) => void): () => void {
  const f = (e: Event) => cb((e as CustomEvent).detail as MadeKind);
  globalThis.addEventListener?.(EVENT, f);
  return () => globalThis.removeEventListener?.(EVENT, f);
}

/**
 * Hand a composed screen to the players' page on this device (the composer's Show to players, an accepted Orac screen):
 * kept as the last of the composed screens, replacing an older copy with its id. Null when kept, else why not.
 */
export function keepComposed(doc: unknown): string | null {
  if (!isDoc(doc)) return "a composed screen needs an id";
  return writeMade("screens", [...readMade("screens").filter((d) => (d as unknown as { id: string }).id !== doc.id), doc]);
}

/** The composed screen last handed to the players' page, or null. */
export function handedOver(): Json | null {
  return readMade("screens").at(-1) ?? null;
}
