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
import { approachFrom, type Approach } from "./approach.ts";

export const CARD_SCHEMA = "sse.bookmark/2";

/** The globe of a world and the system chart, by their screen document ids: the two instruments a still is drawn from today. */
export const GLOBE_INSTRUMENT = "sse.workspace.gm.body";
export const SYSTEM_INSTRUMENT = "sse.workspace.gm";
/** The Shipyard's ship builder: its postcard is a kept ship design drawn from the build camera (`design:<id>`). */
export const SHIP_BUILDER_INSTRUMENT = "sse.workspace.gm.ship-builder";
/** Voyages, the flight chart (travelogues TL2): a card of it keeps the route of the party's flight. */
export const VOYAGES_INSTRUMENT = "sse.workspace.gm.voyages";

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
  /** The same date to the second, from the universe's present: a year count is half a minute coarse at a star's age, and a ship is elsewhere by then. */
  at_s?: number;
  /** How it is looked at: view style, seen from, scale, band, HUD. */
  view?: ViewChoice;
  /** What is selected. Present (even null) makes the record exact: the selection and camera are set, not kept. */
  selected?: string | null;
  /** The exact camera (PC1). Absent on an exact record: the view's fixed "Seen from" framing. */
  pose?: Pose;
  /** Which flight it shows (travelogues TL1): part of what the view is, so a still card of a flight chart draws the
   * same track with no travel part at all. A pointer into the kernel's flight log, never solved numbers. */
  route?: RouteRef;
  /** Watched from inside a world's air (HL1): the pose's craft is held there. */
  aloft?: AirSeat;
}

/** How a world's air is looked at from inside it (HL1, DV1). Its camera is the pose, about the craft, in directions east, north and up. */
export interface AirSeat {
  /** Beside her, on her hull, or beside what hangs on her line. */
  seat: "beside" | "aboard" | "end";
  /** The star's hour angle, degrees: nothing at noon. */
  hour_deg: number;
  /** Seconds into her shaking, or into what falls past. */
  t_s: number;
  /** How deep the eye is, bar: for a card of the air itself, whose camera is about the world (its looking alone counts), or off the level of what it is beside. */
  bar?: number;
  /** Over what latitude. */
  lat_deg?: number;
}
/** One read leniently: null when it is not one. */
export function airSeatFrom(raw: unknown): AirSeat | null {
  const o = (raw ?? {}) as Partial<AirSeat>;
  if (o.seat !== "beside" && o.seat !== "aboard" && o.seat !== "end") return null;
  if (!Number.isFinite(o.hour_deg) || Math.abs(o.hour_deg!) > 180 || !Number.isFinite(o.t_s) || o.t_s! < 0) return null;
  if (o.bar !== undefined && !(Number.isFinite(o.bar) && o.bar > 0)) return null;
  if (o.lat_deg !== undefined && !(Number.isFinite(o.lat_deg) && Math.abs(o.lat_deg) <= 90)) return null;
  return { seat: o.seat, hour_deg: o.hour_deg!, t_s: o.t_s!, ...(o.bar !== undefined ? { bar: o.bar } : {}), ...(o.lat_deg !== undefined ? { lat_deg: o.lat_deg } : {}) };
}

/** A ship's flight as a view shows it (travelogues design section 3): the ship and the stretch of its log, in seconds
 * from the universe's present (the flight door's axis, as `flight_track` and a pack's logs count them). Left out, the
 * dates are the track's as the kernel draws it. A course still being planned is kept as the flight
 * computer's inputs instead (TL2). */
export interface RouteRef {
  ship: string;
  from_s?: number;
  to_s?: number;
}
/** A route pointer is under this many bytes (design section 3 rule 7). */
export const ROUTE_MOST_BYTES = 150;
/** A card's travel part is under this many bytes (design section 3 rule 7). */
export const TRAVEL_MOST_BYTES = 300;

/** A route pointer read leniently: null when it is not one (the card keeps going without it). */
export function routeFrom(raw: unknown): RouteRef | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const o = raw as Record<string, unknown>;
  if (typeof o.ship !== "string" || !o.ship || Object.keys(o).some((k) => !["ship", "from_s", "to_s"].includes(k))) return null;
  const sec = (x: unknown) => typeof x === "number" && Number.isFinite(x);
  if ((o.from_s !== undefined && !sec(o.from_s)) || (o.to_s !== undefined && !sec(o.to_s))) return null;
  if (sec(o.from_s) && sec(o.to_s) && (o.to_s as number) < (o.from_s as number)) return null;
  const r: RouteRef = { ship: o.ship, ...(o.from_s !== undefined ? { from_s: o.from_s as number } : {}), ...(o.to_s !== undefined ? { to_s: o.to_s as number } : {}) };
  return JSON.stringify(r).length < ROUTE_MOST_BYTES ? r : null;
}

/** A travel part read leniently: null when it is not a good way in or is over its size (the card is then arrived at by
 * a cut, as any card without one). */
export function travelFrom(raw: unknown): Approach | null {
  const a = approachFrom(raw);
  return a && JSON.stringify(a).length < TRAVEL_MOST_BYTES ? a : null;
}

export interface Card extends ViewRecord {
  schema: typeof CARD_SCHEMA;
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
  /**
   * How to arrive (travelogues TL1): the card's optional travel part, the Grand Zoom's way in (`sse.approach/1`) kept
   * on the card. A card with one is a travelogue; take it off and the card is the still it ends on. Beside the view
   * record, never inside it: what stays what, how stays how.
   */
  travel?: Approach;
  /**
   * A card of a route whose view is a picture picked along it (Alex, 31 Dec 2026: "the user is able to select any
   * picture from the journey, and that becomes the default place/time you arrive"): that picture is its front and a
   * press on it opens there. Left out, its front is the whole route. The route and the ride stay as they are.
   */
  picked?: true;
  /**
   * "Hide from store" (Alex, 26 Dec 2026): a postcard only the game master is told of. They use it and show it like any
   * other; the store page, the pictures offered to it, the counts and the postcards that turn by themselves on a held
   * screen leave it out. Not a lock: whoever opens the file it is saved in can find it.
   */
  gm_only?: true;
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
  /** The same date, whole seconds from the universe's present. */
  now_s?: number;
  /** The instrument in front, by its screen document's id. */
  instrument: string;
  scale?: string;
  above?: string;
  site?: Place["site"];
  view?: ViewChoice;
  selected: string | null;
  /** The camera of the view in front, when it has one. */
  pose?: Pose | null;
  /** The route the view in front shows (TL2): the ship selected and the dates of its track as drawn. The shutter keeps
   * it on the card by itself. */
  route?: RouteRef | null;
  aloft?: AirSeat | null;
}

const ID = /^b(\d+)$/;

/** The next free id: b1, b2, ... (never reused while the list holds a higher one). */
export function nextCardId(list: readonly Card[]): string {
  let n = 0;
  for (const b of list) {
    const m = ID.exec(b.id);
    if (m) n = Math.max(n, Number(m[1]));
  }
  return `b${n + 1}`;
}

/** A plain name for where the GM is: "Mars, Globe", "The Solar System, Chart". A repeat gets " 2", " 3". */
export function cardName(list: readonly Card[], what: string, instrument: string): string {
  const base = instrument && instrument.toLowerCase() !== what.toLowerCase() ? `${what}, ${instrument}` : what;
  const taken = new Set(list.map((b) => b.name));
  if (!taken.has(base)) return base;
  for (let i = 2; ; i++) if (!taken.has(`${base} ${i}`)) return `${base} ${i}`;
}

/** A card (an in-campaign postcard) of where the GM is. `what` and `instrumentWords` make the name. */
export function makeCard(list: readonly Card[], at: Whereabouts, what: string, instrumentWords: string): Card {
  return {
    schema: CARD_SCHEMA,
    id: nextCardId(list),
    name: cardName(list, what, instrumentWords),
    scope: at.scope,
    at_yr: at.now_yr,
    ...(at.now_s !== undefined && Number.isSafeInteger(at.now_s) ? { at_s: at.now_s } : {}),
    instrument: at.instrument,
    ...(at.scale ? { scale: at.scale } : {}),
    ...(at.above ? { above: at.above } : {}),
    ...(at.site ? { site: { ...at.site } } : {}),
    ...(at.view ? { view: { ...at.view } } : {}),
    selected: at.selected,
    ...(at.pose && poseFrom(at.pose) ? { pose: poseFrom(at.pose)! } : {}),
    ...(at.route && routeFrom(at.route) ? { route: routeFrom(at.route)! } : {}),
    ...(at.aloft && airSeatFrom(at.aloft) ? { aloft: airSeatFrom(at.aloft)! } : {}),
  };
}

/** A card of a place at no date of its own: it shows whatever the campaign's now is. */
export function makePlaceCard(list: readonly Card[], at: Pick<Whereabouts, "scope" | "instrument" | "scale" | "selected">, what: string): Card {
  return { schema: CARD_SCHEMA, id: nextCardId(list), name: cardName(list, what, ""), scope: at.scope, at_yr: null, instrument: at.instrument, ...(at.scale ? { scale: at.scale } : {}), selected: at.selected };
}

export function addCard(list: readonly Card[], b: Card): Card[] {
  return [...list.filter((x) => x.id !== b.id), b];
}
/** The bookmark with its stamp kept (the same list when it already has this one, or the stamp is not one). */
export function withStamp(list: readonly Card[], id: string, uri: string): Card[] {
  if (!isStamp(uri) || !list.some((b) => b.id === id && b.stamp !== uri)) return [...list];
  return list.map((b) => (b.id === id ? { ...b, stamp: uri } : b));
}
export function renameCard(list: readonly Card[], id: string, name: string): Card[] {
  const n = name.trim();
  return n ? list.map((b) => (b.id === id ? { ...b, name: n } : b)) : [...list];
}
export function removeCard(list: readonly Card[], id: string): Card[] {
  return list.filter((b) => b.id !== id);
}
/** Drag reorder: the bookmark at `from` goes to `to`. */
export function moveCard(list: readonly Card[], from: number, to: number): Card[] {
  if (from < 0 || from >= list.length || to < 0 || to >= list.length || from === to) return [...list];
  const next = [...list];
  const [b] = next.splice(from, 1);
  next.splice(to, 0, b!);
  return next;
}
/** "Update from live": the same bookmark, now where the GM is. Keeps its id, name and way of arriving. */
export function updateCard(list: readonly Card[], id: string, at: Whereabouts): Card[] {
  return list.map((b) => (b.id === id ? { ...makeCard([], at, b.name, ""), id: b.id, name: b.name, ...(b.travel ? { travel: b.travel } : {}), ...(b.gm_only ? { gm_only: true as const } : {}) } : b));
}
/** The card's way of arriving set (TL4's Arrive by row), or taken off with null (a cut). A way in that does not check
 * or is over its size leaves the list as it was. */
export function withTravel(list: readonly Card[], id: string, travel: Approach | null): Card[] {
  const t = travel ? travelFrom(travel) : null;
  if (travel && !t) return [...list];
  return list.map((b) => {
    if (b.id !== id) return b;
    const { travel: _old, ...rest } = b;
    return t ? { ...rest, travel: t } : rest;
  });
}

/** The view in front, picked along a card's route, made that card's own: its picture, and where a press on it goes. Its
 * name, route and way of arriving stay. A card that is not the campaign's own (a pack's) is kept as a new one. */
export function withPicture(list: readonly Card[], of: Card, here: Card): { list: Card[]; id: string } {
  const mine = list.some((b) => b.id === of.id && b.scope === of.scope);
  const { stamp: _s, route: _r, travel: _t, gm_only: _g, ...view } = here;
  const card: Card = { ...view, id: mine ? of.id : here.id, name: of.name, picked: true, ...(of.route ? { route: of.route } : {}), ...(of.travel ? { travel: of.travel } : {}), ...(of.gm_only ? { gm_only: true as const } : {}) };
  return { list: mine ? list.map((b) => (b.id === of.id ? card : b)) : addCard(list, card), id: card.id };
}
/** The whole route on a card's front again; the view it was picked at stays where it opens. */
export function withRouteFront(list: readonly Card[], id: string): Card[] {
  return list.map((b) => {
    if (b.id !== id) return b;
    const { picked: _p, stamp: _s, ...rest } = b;
    return rest;
  });
}

/** A card hidden from the store and players, or not any more. */
export function withGmOnly(list: readonly Card[], id: string, on: boolean): Card[] {
  return list.map((b) => {
    if (b.id !== id) return b;
    const { gm_only: _old, ...rest } = b;
    return on ? { ...rest, gm_only: true } : rest;
  });
}

/** The universe an address belongs to: "kestrel" for "u:kestrel/sys:@1"; "" when it names none. */
export function universeOf(address: string): string {
  return /^u:([^/]+)/.exec(address)?.[1] ?? "";
}

/** Can the shell go back to it from here (`here`, any address in the campaign)? Another universe's place cannot be
 * opened from this one; another system of the same universe can (`go` opens it, or says why not). */
export function cardReachable(b: Pick<ViewRecord, "scope">, here: string): boolean {
  return universeOf(b.scope) === universeOf(here);
}

/** Why a kept thing is not a bookmark this version reads, in words; null when it is one (or is not one at all). */
export function cardRefusal(raw: unknown): string | null {
  const schema = raw && typeof raw === "object" ? (raw as { schema?: unknown }).schema : undefined;
  const m = typeof schema === "string" ? /^sse\.bookmark\/(\d+)$/.exec(schema) : null;
  if (!m || schema === CARD_SCHEMA) return null;
  return Number(m[1]) > 2 ? "made by a newer version of SSE4" : "an older kind this version no longer reads";
}

/** Bookmarks read from a save or a pack: anything that is not one is left out, never guessed at. (The shell keeps what
 * it left out in the save untouched and says why, with `cardRefusal`.) */
export function cardsFrom(raw: unknown): Card[] {
  if (!Array.isArray(raw)) return [];
  const out: Card[] = [];
  const ids = new Set<string>();
  for (const r of raw) {
    if (!r || typeof r !== "object") continue;
    const o = r as Record<string, unknown>;
    if (o.schema !== CARD_SCHEMA || typeof o.id !== "string" || ids.has(o.id) || typeof o.name !== "string" || typeof o.scope !== "string" || typeof o.instrument !== "string") continue;
    if (o.at_yr !== null && typeof o.at_yr !== "number") continue;
    ids.add(o.id);
    out.push({
      schema: CARD_SCHEMA,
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
    if (o.at_yr !== null && Number.isSafeInteger(o.at_s)) out[out.length - 1]!.at_s = o.at_s as number;
    // A malformed camera is dropped, never the bookmark.
    const pose = o.pose === undefined ? null : poseFrom(o.pose);
    if (pose) out[out.length - 1]!.pose = pose;
    // A stamp that is not a small picture is dropped, never the bookmark.
    if (isStamp(o.stamp)) out[out.length - 1]!.stamp = o.stamp;
    // A way of arriving or a route that does not read is dropped, never the bookmark: the card is then a still.
    const travel = o.travel === undefined ? null : travelFrom(o.travel);
    if (travel) out[out.length - 1]!.travel = travel;
    const route = o.route === undefined ? null : routeFrom(o.route);
    if (route) out[out.length - 1]!.route = route;
    const aloft = o.aloft === undefined ? null : airSeatFrom(o.aloft);
    if (aloft) out[out.length - 1]!.aloft = aloft;
    if (o.picked === true && route) out[out.length - 1]!.picked = true;
    if (o.gm_only === true) out[out.length - 1]!.gm_only = true;
  }
  return out;
}
