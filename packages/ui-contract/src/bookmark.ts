// Bookmarks (PB2b, design SSE4-playbook-and-switchboard-design.md section 4A): where the GM is and how they are
// looking at it, saved. "Bookmarks define what, layouts define how it looks, playbooks store them" (Alex, 24 Nov).
// A bookmark holds nothing about players: no role, no look, no knowledge. It is the top-level design's place mark, so
// tours, presets and layouts all share it. Kept with the campaign; plain data, never read by physics.
//
// DR3b (drive API design 4.4): the bookmark is the one record of "where and how". A place link, a walk's place step, a
// start line and a postcard are ways of writing it, and the shell's one `go` takes it. Version 2 keeps the instrument as a
// screen document's own id ("sse.workspace.gm.body"), never the shell's key for it or a file name, so the
// shell can rename and regroup its screens without breaking a kept bookmark (launch review 3.11).
import type { ViewChoice } from "./view-controls.ts";
import { poseFrom, type Pose } from "./pose.ts";
import type { Place } from "./place.ts";

export const BOOKMARK_SCHEMA = "sse.bookmark/2";

/** The globe of a world and the system chart, by their screen document ids: the two instruments a still is drawn from today. */
export const GLOBE_INSTRUMENT = "sse.workspace.gm.body";
export const SYSTEM_INSTRUMENT = "sse.workspace.gm";
/** The Shipyard's ship builder: its postcard is a kept ship design drawn from the build camera (`design:<id>`). */
export const SHIP_BUILDER_INSTRUMENT = "sse.workspace.gm.ship-builder";

/**
 * Where and how, as `go` takes it. Every field but the system may be left out: a place link names a scale, a world and
 * perhaps an instrument; a bookmark names everything. What is left out stays as it is.
 */
export interface ViewRecord {
  /** The system's full address ("u:<universe>/sys:<id>"): the universe it belongs to is the address's first part. */
  scope: string;
  /** The rail's scale (system, world, galaxy, ..., or workshop). */
  scale?: string;
  /** The world, at world scale, when it is not the one selected. */
  world?: string;
  /** Above a system: which one at that scale, in the scale view's own id ("cell:0.0.0", a halo address). */
  above?: string;
  /** A site on the world to land at (Place.site). */
  site?: Place["site"];
  /** The instrument in front, by its screen document's id. Absent: the scale's first. */
  instrument?: string;
  /** The ruler's date, in years; null follows the campaign's now. */
  at_yr?: number | null;
  /** How it is looked at: view style, seen from, scale, band, HUD. */
  view?: ViewChoice;
  /** What is selected. Present (even null) makes the record exact: the selection and camera are set, not kept. */
  selected?: string | null;
  /** The exact camera (PC1). Absent on an exact record: the view's fixed "Seen from" framing. */
  pose?: Pose;
}

export interface Bookmark extends ViewRecord {
  schema: typeof BOOKMARK_SCHEMA;
  id: string;
  name: string;
  /** The ruler's date, in years; null follows the campaign's now. */
  at_yr: number | null;
  /** The instrument in front, by its screen document's id ("sse.workspace.gm.body", "sse.workspace.gm"). */
  instrument: string;
  /** What was selected, if anything. */
  selected: string | null;
  /**
   * The card's small kept picture (a data URI, at most STAMP_SIDE across), saved with the campaign so the postcard
   * wall shows something at once on any device the file is opened on (FC1b; Alex, 1 Dec: "all postcards/photos/
   * bookmarks ARE saved with their universe file"). Light by rule: the card still draws live from its own numbers, and
   * a stamp is never the only way to see it.
   */
  stamp?: string;
}

/** The most a kept stamp may be, in characters: a 160 px WebP is a few kilobytes; anything far bigger is not a stamp. */
export const STAMP_MOST_CHARS = 64_000;
/** Is this a stamp a save may keep: a small picture as a data URI. */
export function isStamp(x: unknown): x is string {
  return typeof x === "string" && x.length <= STAMP_MOST_CHARS && /^data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(x);
}

/** Where the GM is now, as the shell knows it. */
export interface Whereabouts {
  scope: string;
  now_yr: number;
  /** The instrument in front, by its screen document's id. */
  instrument: string;
  scale?: string;
  above?: string;
  site?: Place["site"];
  view?: ViewChoice;
  selected: string | null;
  /** The camera of the view in front, when it has one. */
  pose?: Pose | null;
}

const ID = /^b(\d+)$/;

/** The next free id: b1, b2, ... (never reused while the list holds a higher one). */
export function nextBookmarkId(list: readonly Bookmark[]): string {
  let n = 0;
  for (const b of list) {
    const m = ID.exec(b.id);
    if (m) n = Math.max(n, Number(m[1]));
  }
  return `b${n + 1}`;
}

/** A plain name for where the GM is: "Mars, Globe", "The Solar System, Chart". A repeat gets " 2", " 3". */
export function bookmarkName(list: readonly Bookmark[], what: string, instrument: string): string {
  const base = instrument && instrument.toLowerCase() !== what.toLowerCase() ? `${what}, ${instrument}` : what;
  const taken = new Set(list.map((b) => b.name));
  if (!taken.has(base)) return base;
  for (let i = 2; ; i++) if (!taken.has(`${base} ${i}`)) return `${base} ${i}`;
}

/** Bookmark where the GM is. `what` and `instrumentWords` make the name. */
export function makeBookmark(list: readonly Bookmark[], at: Whereabouts, what: string, instrumentWords: string): Bookmark {
  return {
    schema: BOOKMARK_SCHEMA,
    id: nextBookmarkId(list),
    name: bookmarkName(list, what, instrumentWords),
    scope: at.scope,
    at_yr: at.now_yr,
    instrument: at.instrument,
    ...(at.scale ? { scale: at.scale } : {}),
    ...(at.above ? { above: at.above } : {}),
    ...(at.site ? { site: { ...at.site } } : {}),
    ...(at.view ? { view: { ...at.view } } : {}),
    selected: at.selected,
    ...(at.pose && poseFrom(at.pose) ? { pose: poseFrom(at.pose)! } : {}),
  };
}

export function addBookmark(list: readonly Bookmark[], b: Bookmark): Bookmark[] {
  return [...list.filter((x) => x.id !== b.id), b];
}
/** The bookmark with its stamp kept (the same list when it already has this one, or the stamp is not one). */
export function withStamp(list: readonly Bookmark[], id: string, uri: string): Bookmark[] {
  if (!isStamp(uri) || !list.some((b) => b.id === id && b.stamp !== uri)) return [...list];
  return list.map((b) => (b.id === id ? { ...b, stamp: uri } : b));
}
export function renameBookmark(list: readonly Bookmark[], id: string, name: string): Bookmark[] {
  const n = name.trim();
  return n ? list.map((b) => (b.id === id ? { ...b, name: n } : b)) : [...list];
}
export function removeBookmark(list: readonly Bookmark[], id: string): Bookmark[] {
  return list.filter((b) => b.id !== id);
}
/** Drag reorder: the bookmark at `from` goes to `to`. */
export function moveBookmark(list: readonly Bookmark[], from: number, to: number): Bookmark[] {
  if (from < 0 || from >= list.length || to < 0 || to >= list.length || from === to) return [...list];
  const next = [...list];
  const [b] = next.splice(from, 1);
  next.splice(to, 0, b!);
  return next;
}
/** "Update from live": the same bookmark, now where the GM is. Keeps its id and name. */
export function updateBookmark(list: readonly Bookmark[], id: string, at: Whereabouts): Bookmark[] {
  return list.map((b) => (b.id === id ? { ...makeBookmark([], at, b.name, ""), id: b.id, name: b.name } : b));
}

/** The universe an address belongs to: "kestrel" for "u:kestrel/sys:@1"; "" when it names none. */
export function universeOf(address: string): string {
  return /^u:([^/]+)/.exec(address)?.[1] ?? "";
}

/** Can the shell go back to it from here (`here`, any address in the campaign)? Another universe's place cannot be
 * opened from this one; another system of the same universe can (`go` opens it, or says why not). */
export function bookmarkReachable(b: Pick<ViewRecord, "scope">, here: string): boolean {
  return universeOf(b.scope) === universeOf(here);
}

/** Why a kept thing is not a bookmark this version reads, in words; null when it is one (or is not one at all). */
export function bookmarkRefusal(raw: unknown): string | null {
  const schema = raw && typeof raw === "object" ? (raw as { schema?: unknown }).schema : undefined;
  const m = typeof schema === "string" ? /^sse\.bookmark\/(\d+)$/.exec(schema) : null;
  if (!m || schema === BOOKMARK_SCHEMA) return null;
  return Number(m[1]) > 2 ? "made by a newer version of SSE4" : "an older kind this version no longer reads";
}

/** Bookmarks read from a save or a pack: anything that is not one is left out, never guessed at. (The shell keeps what
 * it left out in the save untouched and says why, with `bookmarkRefusal`.) */
export function bookmarksFrom(raw: unknown): Bookmark[] {
  if (!Array.isArray(raw)) return [];
  const out: Bookmark[] = [];
  const ids = new Set<string>();
  for (const r of raw) {
    if (!r || typeof r !== "object") continue;
    const o = r as Record<string, unknown>;
    if (o.schema !== BOOKMARK_SCHEMA || typeof o.id !== "string" || ids.has(o.id) || typeof o.name !== "string" || typeof o.scope !== "string" || typeof o.instrument !== "string") continue;
    if (o.at_yr !== null && typeof o.at_yr !== "number") continue;
    ids.add(o.id);
    out.push({
      schema: BOOKMARK_SCHEMA,
      id: o.id,
      name: o.name,
      scope: o.scope,
      at_yr: o.at_yr as number | null,
      instrument: o.instrument,
      ...(typeof o.scale === "string" ? { scale: o.scale } : {}),
      ...(typeof o.above === "string" ? { above: o.above } : {}),
      ...(o.site && typeof o.site === "object" && Number.isFinite((o.site as { lat_deg?: unknown }).lat_deg) && Number.isFinite((o.site as { lon_deg?: unknown }).lon_deg) ? { site: o.site as Place["site"] } : {}),
      ...(o.view && typeof o.view === "object" ? { view: o.view as ViewChoice } : {}),
      selected: typeof o.selected === "string" ? o.selected : null,
    });
    // A malformed camera is dropped, never the bookmark.
    const pose = o.pose === undefined ? null : poseFrom(o.pose);
    if (pose) out[out.length - 1]!.pose = pose;
    // A stamp that is not a small picture is dropped, never the bookmark.
    if (isStamp(o.stamp)) out[out.length - 1]!.stamp = o.stamp;
  }
  return out;
}
