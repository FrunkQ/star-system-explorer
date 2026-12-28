// Postcards (PC1, SSE4-postcards-design.md sections 3, 4, 7 and 12A). A postcard is a bookmark that can travel: the
// bookmark (where, when, which instrument, how it is looked at), its camera (`pose`), a fixed date, and enough of the
// world to draw it somewhere else. A few kilobytes of plain data, never a picture file: every screen draws its own
// still from it. Inside a campaign there is no separate postcard object (one store, agreed with the Run desk thread):
// a bookmark with a pose and a fixed date is a postcard. `sse.postcard/1` is only the envelope one travels in.
// Nothing about players is in it (no role, look or knowledge). Presentation only: never read by physics, never in the
// state hash.
import { shipsOnCardFrom, type ShipsOnCard } from "./card-ships.ts";
import { CARD_SCHEMA, GLOBE_INSTRUMENT, SHIP_BUILDER_INSTRUMENT, SYSTEM_INSTRUMENT, VOYAGES_INSTRUMENT, cardRefusal, cardsFrom, makeCard, type Card, type Whereabouts } from "./bookmark.ts";
import { placeClip, readClip, type Clip, type ClipEvent, type ClipNode } from "./clip.ts";
import type { Json } from "./json.ts";
import { checkPicture } from "./picture.ts";
import { isPng, pngText, pngWithText } from "./png-text.ts";
import type { ViewChoice } from "./view-controls.ts";

export const POSTCARD_SCHEMA = "sse.postcard/1";
/** The kept picture's longer side (design section 2: "about 640 px wide"). */
export const STAMP_SIDE = 640;
/** The file a postcard goes as when it carries a clip or a stamp. */
export const POSTCARD_FILE_SUFFIX = ".ssepostcard.json";
/** The link's fragment key: `v4.starsystemx.com/#postcard=…`. */
export const POSTCARD_LINK_KEY = "postcard";
export const POSTCARD_SITE = "https://v4.starsystemx.com/";
/** The message box opens holding this (Alex, 25 Nov 01:15). A universe pack may give its own. */
export const DEFAULT_MESSAGE = "Wish you were here!";
/** What the back says where an expired message was (Alex, 25 Nov 01:26). */
export const MESSAGE_EXPIRED = "Message expired, but look at that view!";
export const MESSAGE_MAX = 280;
export const FROM_MAX = 60;
export const NAME_MAX = 120;
export const CAPTION_MAX = 400;
/** A postcard without a clip is a few kilobytes; one with a clip may be bigger, but not a campaign. */
export const POSTCARD_MAX = 512_000;

/** The instruments a still can be drawn from (screen document ids). The globe and the system chart draw one today; the rest
 * as the renderer's still tier reaches them (PC2). Voyages, the flight chart, joined with the travelogues (TL2). */
const SURFACE_INSTRUMENT = "sse.workspace.gm.surface";
export const STILL_INSTRUMENTS = [GLOBE_INSTRUMENT, SYSTEM_INSTRUMENT, SURFACE_INSTRUMENT, "sse.workspace.gm.galaxy", "sse.workspace.gm.cluster", "sse.workspace.gm.web", "sse.workspace.gm.explore", SHIP_BUILDER_INSTRUMENT, VOYAGES_INSTRUMENT] as const;

export interface PackNamed {
  id: string;
  version: string;
}

/** One part of a Composite look: a band, or an emission line in it (the Hubble palette), its weight and the colour it
 * is drawn in. Lines arrive with the light and nebulae thread; the names are fixed here so a shot stores what it is. */
export const MIX_LINES = ["H-alpha", "O III", "S II"] as const;
export interface MixEntry {
  band: string;
  line?: (typeof MIX_LINES)[number];
  weight: number;
  colour: string;
}

/** A Composite mix read leniently: null when it is not one (the view keeps going without it). */
export function mixFrom(raw: unknown): MixEntry[] | null {
  if (!Array.isArray(raw) || !raw.length || raw.length > 8) return null;
  const out: MixEntry[] = [];
  for (const e of raw) {
    if (!isObj(e) || typeof e.band !== "string" || !e.band || typeof e.weight !== "number" || !Number.isFinite(e.weight) || e.weight < 0 || typeof e.colour !== "string" || !/^#[0-9a-f]{6}$/i.test(e.colour)) return null;
    if (e.line !== undefined && !(MIX_LINES as readonly unknown[]).includes(e.line)) return null;
    out.push({ band: e.band, ...(e.line ? { line: e.line as MixEntry["line"] } : {}), weight: e.weight, colour: e.colour });
  }
  return out;
}

/** How a postcard is looked at: the view choice, and a Composite look kept as its mix (12A point 7). */
export type PostcardView = ViewChoice & { mix?: MixEntry[] };

/** The famous picture a reference shot is compared against (renderer check MATCH1). Presentation only; the picture
 * itself never travels. `taken_at` (ISO date) lets the pose's date be checked against it. */
export interface PostcardReference {
  title: string;
  credit: string;
  licence: string;
  url?: string;
  taken_at?: string;
}

function referenceFrom(raw: unknown): PostcardReference | null {
  if (!isObj(raw) || typeof raw.title !== "string" || typeof raw.credit !== "string" || typeof raw.licence !== "string") return null;
  const url = typeof raw.url === "string" && /^https:\/\//.test(raw.url) ? raw.url : undefined;
  const taken_at = typeof raw.taken_at === "string" && /^\d{4}(-\d{2}(-\d{2})?)?$/.test(raw.taken_at) ? raw.taken_at : undefined;
  return { title: plain(raw.title).slice(0, NAME_MAX), credit: plain(raw.credit).slice(0, NAME_MAX), licence: plain(raw.licence).slice(0, NAME_MAX), ...(url ? { url } : {}), ...(taken_at ? { taken_at } : {}) };
}

/** How to get the world (design section 4). */
export type PostcardWorld =
  /** A place in the generated universe: its address, the universe's root and the packs it was made under. */
  | { how: "address"; root: string; packs: PackNamed[]; made_with: string }
  /** An authored place: a clip of the bodies in frame and what they orbit, as authored facts. Never for the shop. */
  | { how: "clip"; clip: Clip; packs: PackNamed[]; made_with: string; /** The clip node the camera is about (its pose names the maker's address, which means nothing elsewhere). */ about?: string; /** The craft beside its worlds (card-ships.ts); `about` may name one of them. */ ships?: ShipsOnCard; /** The age of the system's star, seconds: with it a visit can work the worlds out again. */ age_s?: number; /** Where it was made, so a visit can open the same world. */ origin?: PostcardOrigin; /** The one flight a route card shows, when that flight is the campaign's own (travelogues TL7): its log as the kernel keeps it, made at sending as the clip is. A flight from a pack is never copied: the pack is named as needed. */ flight?: FlightClip }
  /** Kept inside its own campaign: the world is already there. */
  | { how: "here" };

/** One flight's log carried by a sent route card (TL7): the construct, its name, the log's pieces and events, as the
 * kernel's `flight_log` gives them (dates in seconds from the present). Read as data: never laid into a record. */
export interface FlightClip {
  construct: string;
  name: string;
  pieces: Json[];
  events: { at_s: number; kind: string; mark?: string }[];
}
/** The most a carried flight may be, in bytes of JSON: one flight's pieces are a few kilobytes (design section 4). */
export const FLIGHT_CLIP_MOST_BYTES = 100_000;

/** A carried flight read leniently: null when it is not one, or too big to be one flight. */
export function flightClipFrom(raw: unknown): FlightClip | null {
  if (!isObj(raw) || typeof raw.construct !== "string" || !raw.construct || !Array.isArray(raw.pieces) || !raw.pieces.length) return null;
  if (JSON.stringify(raw).length > FLIGHT_CLIP_MOST_BYTES) return null;
  const events = (Array.isArray(raw.events) ? raw.events : [])
    .filter((e): e is Record<string, unknown> => isObj(e) && typeof e.at_s === "number" && Number.isFinite(e.at_s) && typeof e.kind === "string")
    .map((e) => ({ at_s: e.at_s as number, kind: e.kind as string, ...(typeof e.mark === "string" ? { mark: e.mark } : {}) }));
  return { construct: raw.construct, name: typeof raw.name === "string" && raw.name ? plain(raw.name).slice(0, NAME_MAX) : raw.construct, pieces: raw.pieces as Json[], events };
}

/** Where a clip postcard was made (PC4 part 2): the universe and the addresses its bodies had there, with every
 * authored or catalogued fact those bodies hold that shapes how they look (the clip keeps only the few a paste needs). A visit opens
 * the same universe on a kernel of its own and lays these facts in at the same addresses, so the world is the same
 * world, ground and all (design section 4 rule 4). Notes, secrets and Known-to records are never among them. */
export interface PostcardOrigin {
  universe: { id: string; seed: string };
  system: string;
  /** Clip node id to its address where it was made. */
  nodes: Record<string, string>;
  facts: { address: string; field: string; value: Json; impossible?: boolean }[];
}

/** Fields never sent with a postcard's origin, whatever they hold: notes and words for the GM, and who knows what. */
export const ORIGIN_NEVER = /note|secret|known|description|gm/i;
/** A field an authored edit may name (intent.ts): an origin fact that is not one (an import's own bookkeeping) stays home. */
const EDITABLE_FIELD = /^[a-z][a-z0-9_.-]*$/;
/** Whether an authored fact goes with a postcard's origin. */
export const goesInOrigin = (field: string) => EDITABLE_FIELD.test(field) && !ORIGIN_NEVER.test(field);

function originFrom(raw: unknown, nodes: readonly ClipNode[]): PostcardOrigin | undefined {
  if (!isObj(raw) || !isObj(raw.universe) || typeof raw.universe.id !== "string" || typeof raw.universe.seed !== "string") return undefined;
  if (typeof raw.system !== "string" || !raw.system || !isObj(raw.nodes) || !Array.isArray(raw.facts)) return undefined;
  const ids = new Set(nodes.map((n) => n.id));
  const map: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw.nodes)) if (ids.has(k) && typeof v === "string" && v.startsWith(raw.system)) map[k] = v;
  const facts: PostcardOrigin["facts"] = [];
  for (const f of raw.facts) {
    if (!isObj(f) || typeof f.address !== "string" || !f.address.startsWith(raw.system) || typeof f.field !== "string" || !goesInOrigin(f.field) || f.value === undefined) continue;
    facts.push({ address: f.address, field: f.field, value: f.value as Json, ...(f.impossible === true ? { impossible: true } : {}) });
  }
  return { universe: { id: raw.universe.id, seed: raw.universe.seed }, system: raw.system, nodes: map, facts };
}

/** Words on the back for one sending (12A point 8): plain text only, never published to the shop. */
export interface PostcardMessage {
  text: string;
  from: string;
}

export interface Postcard {
  schema: typeof POSTCARD_SCHEMA;
  id: string;
  name: string;
  /** The maker's words, optional. */
  caption?: string;
  /** The bookmark, with a fixed date and an instrument that can draw a still. Its pose, when present, is the camera. */
  bookmark: Card & { at_yr: number; view?: PostcardView };
  world: PostcardWorld;
  /** Who made it, oldest first, as a clip's creditChain. */
  credit: string[];
  /** A small kept picture (about 640 px), shown at once while the real one is drawn. */
  stamp?: string;
  /** This sending's message, when it has one. */
  message?: PostcardMessage;
  /** A reference shot: the famous picture it is compared against. */
  reference?: PostcardReference;
}

const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x);
/** Plain text: no control characters other than a line break. */
const plain = (s: string) => s.replace(/\r\n?/g, "\n").replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, "").trim();

function packsFrom(raw: unknown): PackNamed[] | null {
  if (!Array.isArray(raw)) return null;
  const out: PackNamed[] = [];
  for (const p of raw) {
    if (!isObj(p) || typeof p.id !== "string" || !p.id || typeof p.version !== "string") return null;
    out.push({ id: p.id, version: p.version });
  }
  return out;
}

function worldFrom(raw: unknown): PostcardWorld | string {
  if (!isObj(raw)) return "it does not say how to get its world";
  if (raw.how === "here") return { how: "here" };
  const packs = packsFrom(raw.packs ?? []);
  if (!packs) return "its packs are not a list of names and versions";
  const made_with = typeof raw.made_with === "string" ? raw.made_with : "";
  if (raw.how === "address") {
    if (typeof raw.root !== "string" || !raw.root) return "it does not name its universe";
    return { how: "address", root: raw.root, packs, made_with };
  }
  if (raw.how === "clip") {
    const c = readClip(JSON.stringify(raw.clip ?? null));
    if (!c.ok) return `its clip does not read: ${c.why}`;
    const ships = raw.ships !== undefined ? shipsOnCardFrom(raw.ships) : null;
    const about = typeof raw.about === "string" && (c.clip.nodes.some((n) => n.id === raw.about) || ships?.list.some((s) => s.id === raw.about)) ? raw.about : undefined;
    const age_s = typeof raw.age_s === "number" && Number.isFinite(raw.age_s) && raw.age_s > 0 ? raw.age_s : undefined;
    const origin = originFrom(raw.origin, c.clip.nodes);
    const flight = raw.flight !== undefined ? flightClipFrom(raw.flight) : null;
    return { how: "clip", clip: c.clip, packs, made_with, ...(about ? { about } : {}), ...(ships ? { ships } : {}), ...(age_s ? { age_s } : {}), ...(origin ? { origin } : {}), ...(flight ? { flight } : {}) };
  }
  return "it does not say how to get its world";
}

/** What is wrong with a message, one line; null when it is fine. */
export function checkMessage(m: unknown): string | null {
  if (!isObj(m) || typeof m.text !== "string" || typeof m.from !== "string") return "the message is not words and a name";
  if (plain(m.text).length > MESSAGE_MAX) return `the message is longer than ${MESSAGE_MAX} letters`;
  if (plain(m.from).length > FROM_MAX) return `who it is from is longer than ${FROM_MAX} letters`;
  return null;
}

/** A message for one sending: plain text, trimmed; empty words become the default line. */
export function makeMessage(text: string, from: string, defaultLine = DEFAULT_MESSAGE): PostcardMessage {
  const t = plain(text).slice(0, MESSAGE_MAX);
  return { text: t || defaultLine, from: plain(from).slice(0, FROM_MAX) };
}

export type PostcardRead = { ok: true; postcard: Postcard } | { ok: false; why: string };

const no = (why: string): PostcardRead => ({ ok: false, why: `This is not a postcard SSE4 can open: ${why}.` });

/** Read and check a postcard envelope. Anything wrong refuses it with one plain line; a bad stamp, caption or
 * message is dropped instead, since the postcard still draws without them. */
export function checkPostcard(raw: unknown): PostcardRead {
  if (!isObj(raw)) return no("it is not an object");
  if (raw.schema !== POSTCARD_SCHEMA) return no(typeof raw.schema === "string" && raw.schema.startsWith("sse.postcard/") ? `it is ${raw.schema}, newer than this version reads` : "it has no postcard schema");
  if (typeof raw.id !== "string" || !raw.id) return no("it has no id");
  if (typeof raw.name !== "string" || !plain(raw.name)) return no("it has no name");
  const [b] = cardsFrom([raw.bookmark]);
  if (!b) return no(`its view is ${cardRefusal(raw.bookmark) ?? "not one that reads"}`);
  if (b.at_yr === null) return no("it has no fixed date");
  if (!(STILL_INSTRUMENTS as readonly string[]).includes(b.instrument)) return no(`its instrument "${b.instrument}" cannot draw a picture`);
  if (isObj(raw.bookmark) && raw.bookmark.pose !== undefined && !b.pose) return no("its camera does not read");
  const world = worldFrom(raw.world);
  if (typeof world === "string") return no(world);
  const credit = Array.isArray(raw.credit) ? raw.credit.filter((x): x is string => typeof x === "string").map(plain).filter(Boolean) : [];
  const caption = typeof raw.caption === "string" ? plain(raw.caption).slice(0, CAPTION_MAX) : "";
  const stamp = typeof raw.stamp === "string" && checkPicture(raw.stamp) === null ? raw.stamp : undefined;
  const message = raw.message !== undefined && checkMessage(raw.message) === null ? makeMessage((raw.message as PostcardMessage).text, (raw.message as PostcardMessage).from) : undefined;
  if (b.view && isObj(raw.bookmark) && isObj(raw.bookmark.view) && raw.bookmark.view.mix !== undefined) {
    const mix = mixFrom(raw.bookmark.view.mix);
    if (mix) b.view = { ...b.view, mix } as PostcardView;
    else {
      const { mix: _m, ...v } = b.view as PostcardView;
      b.view = v;
    }
  }
  const reference = raw.reference !== undefined ? referenceFrom(raw.reference) : null;
  return {
    ok: true,
    postcard: {
      schema: POSTCARD_SCHEMA,
      id: raw.id,
      name: plain(raw.name).slice(0, NAME_MAX),
      ...(caption ? { caption } : {}),
      bookmark: b as Card & { at_yr: number },
      world,
      credit,
      ...(stamp ? { stamp } : {}),
      ...(message ? { message } : {}),
      ...(reference ? { reference } : {}),
    },
  };
}

/** What a card was looking from: a camera, or on the ground the site it stood at (the Land screen keeps no camera). */
const standsSomewhere = (b: Card): boolean => !!b.pose || (b.instrument === SURFACE_INSTRUMENT && !!b.site);

/** Inside a campaign, a bookmark with a camera and a fixed date is a postcard (one store). */
export function isPostcard(b: Card): boolean {
  return b.at_yr !== null && standsSomewhere(b) && (STILL_INSTRUMENTS as readonly string[]).includes(b.instrument);
}

/** Why a bookmark cannot be a postcard yet, one line; null when it can. */
export function postcardBlocker(b: Card): string | null {
  if (!(STILL_INSTRUMENTS as readonly string[]).includes(b.instrument)) return "This screen cannot draw a picture, so it cannot be a postcard.";
  if (!standsSomewhere(b)) return "No camera was kept with this postcard: open it, then Update to where I am.";
  return null;
}

/** "Make a postcard" on a bookmark: the same bookmark with its date fixed (a bookmark that follows the campaign's now
 * is fixed at `now_yr`). Kept in the campaign's bookmarks; the world is `here`. */
export function fixDate(b: Card, now_yr: number): Card & { at_yr: number } {
  return { ...b, at_yr: b.at_yr ?? now_yr };
}

let seq = 0;
/** A fresh postcard id. Ids name a postcard on a wall or shelf; they carry nothing. */
export function postcardId(rand: () => number = Math.random): string {
  seq = (seq + 1) % 1296;
  const r = Math.floor(rand() * 2_176_782_336).toString(36).padStart(6, "0");
  return `pc-${r}${seq.toString(36).padStart(2, "0")}`;
}

/** Wrap a bookmark in the envelope it travels in. The bookmark's date must be fixed. */
export function envelope(b: Card & { at_yr: number }, world: PostcardWorld, opts: { id?: string; name?: string; caption?: string; credit?: readonly string[]; stamp?: string | null } = {}): Postcard {
  const caption = opts.caption ? plain(opts.caption).slice(0, CAPTION_MAX) : "";
  // The campaign's own stamp (FC1b) travels on the envelope, never inside the bookmark, so a link stays light.
  const { stamp: kept, ...bare } = b;
  const want = opts.stamp ?? kept;
  const stamp = want && checkPicture(want) === null ? want : undefined;
  return {
    schema: POSTCARD_SCHEMA,
    id: opts.id ?? postcardId(),
    name: plain(opts.name ?? b.name).slice(0, NAME_MAX) || b.name,
    ...(caption ? { caption } : {}),
    bookmark: { ...bare, schema: CARD_SCHEMA },
    world,
    credit: (opts.credit ?? []).map(plain).filter(Boolean),
    ...(stamp ? { stamp } : {}),
  };
}

/** "Make a postcard" from where I am: a bookmark here, its date fixed at now, in its envelope. */
export function postcardHere(list: readonly Card[], at: Whereabouts, what: string, instrumentWords: string, world: PostcardWorld, opts: { credit?: readonly string[]; caption?: string } = {}): Postcard {
  const b = makeCard(list, at, what, instrumentWords);
  return envelope(fixDate(b, at.now_yr), world, opts);
}

/** What a seat can see, for packing a clip (design section 4 rule 1). A GM sending "as I see it" sees everything. */
export interface SeatSees {
  /** May this body go at all? */
  body(node: ClipNode): boolean;
  /** May this fact on it go? (A field held back from the table stays home.) */
  fact(node: ClipNode, field: string): boolean;
}

/** A clip cut to what a seat can see: bodies it cannot see are left out with everything under them, and facts it
 * cannot see are left out of the bodies that go. Notes, secrets and Known-to records are never in a clip. */
export function clipThroughSeat(c: Clip, sees: SeatSees): Clip | null {
  const kept = new Set<string>();
  const nodes: ClipNode[] = [];
  for (const n of c.nodes) {
    if (n.parent !== null && !kept.has(n.parent)) continue;
    if (!sees.body(n)) continue;
    kept.add(n.id);
    nodes.push({ ...n });
  }
  if (!kept.has(c.root)) return null;
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const events: ClipEvent[] = c.events.filter((e) => kept.has(e.node) && sees.fact(byId.get(e.node)!, e.field)).map((e) => ({ ...e }));
  return { ...c, source: { ...c.source, creditChain: [...c.source.creditChain] }, packs: c.packs.map((p) => ({ ...p })), nodes, events };
}

/** "What goes with it" (design section 4 rule 1), in plain words: the bodies by name and the count of facts. */
export function goesWith(p: Postcard): { bodies: string[]; facts: number; words: string } {
  const w = p.world;
  if (w.how === "here") return { bodies: [], facts: 0, words: "Nothing goes with it: it is kept in this campaign." };
  if (w.how === "address") {
    const packs = w.packs.length ? `, made under ${listWords(w.packs.map((x) => x.id))}` : "";
    return { bodies: [], facts: 0, words: `Only its address goes${packs}. The universe makes the rest again where it is opened.` };
  }
  const c = w.clip;
  const bodies = c.nodes.map((n) => {
    const e = c.events.find((x) => x.node === n.id && x.field === "name");
    return typeof e?.value === "string" ? e.value : `an unnamed ${n.kind}`;
  });
  // The origin's facts are the bodies' own (the clip's few are among them); a postcard without one has the clip's alone.
  const facts = w.origin ? new Set([...w.origin.facts.map((f) => `${f.address}|${f.field}`), ...c.events.map((e) => `${w.origin!.nodes[e.node] ?? e.node}|${e.field}`)]).size : c.events.length;
  // A route goes as one flight's log, or as the pack that holds it, named (TL7).
  const beside = w.ships ? ` and ${w.ships.list.length === 1 ? "the ship" : `${w.ships.list.length} ships`} ${listWords(w.ships.list.map((s) => s.name))}` : "";
  const rode = w.flight ? ` and ${w.flight.name}'s flight log` : "";
  const extra = p.bookmark.route && !w.flight ? w.packs.filter((x) => !c.packs.some((y) => y.id === x.id)).map((x) => x.id) : [];
  const tail = extra.length ? `, and it names ${listWords(extra)} for its route` : ", nothing else";
  return { bodies, facts, words: `${listWords(bodies)}: ${facts === 1 ? "one fact" : `${facts} facts`}${beside}${rode}${tail}.` };
}

function listWords(xs: readonly string[]): string {
  return xs.length > 1 ? `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}` : (xs[0] ?? "");
}

/** The state of one pack a postcard needs on this device (12A point 3). */
export type PackState = "have" | "other-version" | "free" | "paid" | "unknown";
export interface PackNeeded {
  id: string;
  version: string;
  state: PackState;
  /** The version this device has, when it has another one. */
  have?: string;
}

/** The packs a postcard needs, each with its state here. `shop` says whether the shop has one free or paid. */
export function packsNeeded(p: Postcard, stack: readonly PackNamed[], shop: (id: string) => "free" | "paid" | null = () => null): PackNeeded[] {
  if (p.world.how === "here") return [];
  return p.world.packs.map((n) => {
    const h = stack.find((s) => s.id === n.id);
    if (h && h.version === n.version) return { ...n, state: "have" as const };
    if (h) return { ...n, state: "other-version" as const, have: h.version };
    return { ...n, state: shop(n.id) ?? "unknown" };
  });
}

/** Why the shop would refuse this postcard, one line; null when it can go up (12A point 4): a published postcard is
 * an address plus named packs, and everything it shows comes from the base game or something on the shop. */
export function shopRefusal(p: Postcard, published: (id: string) => boolean): string | null {
  if (p.world.how === "here") return "A postcard kept in a campaign has to be packed for sending first.";
  if (p.world.how === "clip") return "The shop takes postcards of published places only: publish this world first, then make the postcard there.";
  const missing = p.world.packs.filter((x) => !published(x.id)).map((x) => x.id);
  if (missing.length) return `The shop does not hold ${listWords(missing)}, so nobody could draw this postcard.`;
  return null;
}

/** The envelope as it goes to the shop: no message (that belongs to a sending), credit kept. */
export function forShop(p: Postcard): Postcard {
  const { message: _m, ...rest } = p;
  return rest;
}

/** With a message for this sending, or without (null). */
export function withMessage(p: Postcard, m: PostcardMessage | null): Postcard {
  const { message: _m, ...rest } = p;
  return m ? { ...rest, message: makeMessage(m.text, m.from) } : rest;
}

// The ways a postcard travels (design section 7): clipboard text, a link, a file.

/** Clipboard text: the envelope as JSON. */
export function postcardText(p: Postcard): string {
  return JSON.stringify(p);
}

/** The file it goes as: a plain name and pretty JSON. */
export function postcardFile(p: Postcard): { name: string; text: string } {
  const slug = p.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "postcard";
  return { name: `${slug}${POSTCARD_FILE_SUFFIX}`, text: `${JSON.stringify(p, null, 2)}\n` };
}

function toBase64Url(s: string): string {
  const bytes = new TextEncoder().encode(s);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function fromBase64Url(s: string): string | null {
  if (!/^[A-Za-z0-9_-]*$/.test(s)) return null;
  try {
    const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/"));
    const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
}

export type PostcardLink = { ok: true; url: string } | { ok: false; why: string };

/** A link that opens the postcard with nothing installed. Only one that travels as an address goes in a link; the
 * stamp never does (a web address cannot hold a picture). A message goes with it. */
export function postcardLink(p: Postcard, site = POSTCARD_SITE): PostcardLink {
  if (p.world.how === "clip") return { ok: false, why: "This postcard carries its own world, too much for a link: send it as a file." };
  if (p.world.how === "here") return { ok: false, why: "This postcard is kept in this campaign: pack it for sending first." };
  const { stamp: _s, ...rest } = p;
  return { ok: true, url: `${site.replace(/#.*$/, "")}#${POSTCARD_LINK_KEY}=${toBase64Url(JSON.stringify(rest))}` };
}

/** Read whatever was pasted or opened: a postcard's JSON, a postcard link, or just its `#postcard=` part. */
export function readPostcard(text: string): PostcardRead {
  const t = text.trim();
  if (t.length > POSTCARD_MAX * 2) return no("it is far too big");
  const m = new RegExp(`(?:^|[#&])${POSTCARD_LINK_KEY}=([A-Za-z0-9_-]+)`).exec(t);
  const json: string | null = m ? fromBase64Url(m[1]!) : t.startsWith("{") ? t : null;
  if (json === null) return no(m ? "the link is damaged" : "it is not a postcard or a postcard link");
  if (json.length > POSTCARD_MAX) return no("it is far too big");
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    return no("it is not readable data");
  }
  return checkPostcard(raw);
}

/** The PNG text chunk a saved postcard picture keeps its record under (PC9). */
export const POSTCARD_PNG_KEY = "sse.postcard";

/** A saved picture with its postcard inside (PC9, Alex 11 Dec 2026): the envelope as JSON in a text chunk, so dropping
 * the PNG back on SSE4 reopens the view. The picture is its own stamp and a message belongs to a sending, so neither
 * goes in; what stays is a few kilobytes. */
export function postcardPng(png: Uint8Array, p: Postcard): Uint8Array {
  const { stamp: _s, message: _m, ...rest } = p;
  return pngWithText(png, POSTCARD_PNG_KEY, JSON.stringify(rest));
}

/** The postcard a PNG carries; null when the file is not a PNG or carries none (any picture), else the read. */
export function postcardOfPng(bytes: Uint8Array): PostcardRead | null {
  if (!isPng(bytes)) return null;
  const text = pngText(bytes, POSTCARD_PNG_KEY);
  return text === null ? null : readPostcard(text);
}

/** Does this text look like a postcard (for a paste or a file that has to be told apart from a clip or a save)? */
export function looksLikePostcard(text: string): boolean {
  const t = text.trim();
  return new RegExp(`(?:^|[#&])${POSTCARD_LINK_KEY}=`).test(t) || (t.startsWith("{") && t.includes(`"${POSTCARD_SCHEMA}"`));
}

/** A postcard's clip laid out as a system of its own (design section 4, "a small visiting universe of its own"): a
 * clip whose root is a star becomes the system's star (its facts set on the system's own address, as a campaign's
 * recorded facts are) with everything else round it; any other clip goes round the system's star as it is. `taken`
 * holds the addresses the system already has; `age_s`, the star's age, lets the kernel work its worlds out again. The
 * edits are authored facts; physics works the rest out again. */
export function clipAsSystem(c: Clip, system: string, taken: Iterable<string>, age_s?: number): { edits: { address: string; field: string; value: Json; impossible: boolean }[]; addressOf: Map<string, string> } {
  const root = c.nodes.find((n) => n.id === c.root);
  if (root?.kind !== "star") {
    const p = placeClip(c, { system, host: system, hostKind: "star", taken });
    return { edits: p.edits, addressOf: new Map(c.nodes.map((n, i) => [n.id, p.placed[i]!.address])) };
  }
  const rest: Clip = { ...c, root: c.nodes.find((n) => n.parent === c.root)?.id ?? c.root, nodes: c.nodes.filter((n) => n.id !== c.root).map((n) => ({ ...n, parent: n.parent === c.root ? null : n.parent })), events: c.events.filter((e) => e.node !== c.root) };
  const addressOf = new Map<string, string>([[c.root, system]]);
  const edits = c.events.filter((e) => e.node === c.root && !e.field.startsWith("orbit.")).map((e) => ({ address: system, field: e.field, value: e.value as Json, impossible: e.impossible ?? false }));
  if (age_s) edits.push({ address: system, field: "system.age", value: age_s, impossible: false });
  if (!rest.nodes.length) return { edits, addressOf };
  const p = placeClip(rest, { system, host: system, hostKind: "star", taken });
  rest.nodes.forEach((n, i) => addressOf.set(n.id, p.placed[i]!.address));
  edits.push(...p.edits);
  return { edits, addressOf };
}

/**
 * The view a postcard's front is drawn in (LN4; one lens design 3.0): its own, where a lens is read only if it was
 * taken in True (Chart, 3D and Wireframe keep their own look and carry none). `lens` draws the same card under another
 * lens without changing it (reference postcards compared under every lens); `ev` is the camera's exposure amount.
 * A photograph has labels only if the HUD was chosen, though the views open with it on.
 */
export function frontView(view: PostcardView | undefined, o: { lens?: string; ev?: number } = {}): PostcardView {
  const base: PostcardView = { ...(view ?? { style: "true", seen: "free" }) };
  const kept = base.style === "true";
  if (!kept) {
    delete base.lens;
    delete base.lenses;
    delete base.blend;
    delete base.band;
  }
  if (kept && base.hud === undefined) base.hud = false;
  return { ...base, ...(o.lens ? { lens: o.lens } : {}), ...(o.ev !== undefined && o.ev !== 0 ? { ev: o.ev } : {}) };
}
