// The ships on a postcard: a card that travels carries the craft beside its worlds, so it opens with them there.
//
// Nothing here says how a ship stands, what holds it or whether it burns: those are facts on the craft and pieces of
// its flight log, and a card carries both as the record has them, word for word. Whatever a later part of the app
// keeps in either comes along unasked. Addresses are the one thing changed: a world or a ship is named by its place on
// the card ("@n2", "@ship:0"), since where the card is opened they stand at others.
import type { Json } from "./json.ts";
import { DESIGN_FIELD } from "./picture.ts";
import { designById, designRefOf } from "./ship-design.ts";
import type { ShipNow } from "./ships.ts";
import type { ViewSession } from "./session.ts";
import type { Hides } from "./card-secrets.ts";

export interface ShipOnCard {
  /** "@ship:0": its name on the card. */
  id: string;
  name: string;
  /** Its authored facts: its design, the state it stands in, its heading, what holds it and where. */
  facts: { field: string; value: Json }[];
  /** The pieces of its flight log about the card's date: the one in force and its neighbours, for a burn between two. */
  pieces: Json[];
}
export interface ShipsOnCard {
  /** The card's date, whole seconds from the universe's present: a date in years is half a minute out at a star's age. */
  at_s: number;
  list: ShipOnCard[];
}

/** The most a card carries, and the most their record may be, bytes of JSON: a pack's craft is a few hundred, one built by hand a few thousand. */
export const CARD_SHIPS_MOST = 24;
export const CARD_SHIPS_BYTES = 200_000;

const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x);
/** What is never sent, whatever it holds: notes and words for the GM, and who knows what (postcard.ts ORIGIN_NEVER). */
const NEVER = /note|secret|known|description|gm/i;
const FIELD = /^[a-z][a-z0-9_.-]*$/;
const goes = (field: string) => FIELD.test(field) && !NEVER.test(field);

/** `v` with each string that is a key of `names` changed for its value: an address for its name on the card, or back. */
export function renamed(v: Json, names: ReadonlyMap<string, string>): Json {
  if (typeof v === "string") return names.get(v) ?? v;
  if (Array.isArray(v)) return v.map((x) => renamed(x as Json, names)) as Json;
  if (isObj(v)) return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, renamed(x as Json, names)])) as Json;
  return v;
}

/** Read leniently: a ship that does not read is left off, and a list too big for a card is none. */
export function shipsOnCardFrom(raw: unknown): ShipsOnCard | null {
  if (!isObj(raw) || !Number.isSafeInteger(raw.at_s) || !Array.isArray(raw.list) || JSON.stringify(raw).length > CARD_SHIPS_BYTES) return null;
  const list = raw.list.slice(0, CARD_SHIPS_MOST).flatMap((s): ShipOnCard[] => {
    if (!isObj(s) || typeof s.id !== "string" || !/^@ship:\d+$/.test(s.id) || typeof s.name !== "string" || !Array.isArray(s.facts) || !Array.isArray(s.pieces) || !s.pieces.every(isObj)) return [];
    const facts = s.facts.flatMap((f) => (isObj(f) && typeof f.field === "string" && goes(f.field) && f.value !== undefined ? [{ field: f.field, value: f.value as Json }] : []));
    return [{ id: s.id, name: s.name.replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, 120), facts, pieces: s.pieces as Json[] }];
  });
  return list.length ? { at_s: raw.at_s as number, list } : null;
}

/** The piece in force at `at_s` and those either side of it. */
export function piecesAbout(pieces: readonly Json[], at_s: number): Json[] {
  const from = (p: Json) => Number((p as { from_s?: unknown }).from_s);
  const i = pieces.reduce<number>((k, p, n) => (from(p) <= at_s ? n : k), 0);
  // Who wrote a piece and why are the campaign's own words, and stay in it.
  return pieces.slice(Math.max(0, i - 1), i + 2).map((p) => {
    const { why: _w, writer: _r, src: _s, ...rest } = p as Record<string, Json>;
    return rest;
  });
}

type Reads = Pick<ViewSession, "shipsAt" | "resolvedSystem" | "flightLog">;

/**
 * The campaign's craft beside the worlds a card carries, at its date. `worlds`: each world's address and its name on the
 * card. `first`: the craft the camera stands by. `hides`: what players do not know of, when the card goes as they know
 * it: such a craft stays behind and is named in `left`, and no fact or piece of another names it. A string says why they
 * cannot go.
 */
export async function shipsForCard(session: Reads, o: { system: string; at_s: number; worlds: ReadonlyMap<string, string>; first?: string; hides?: Hides }): Promise<{ ships: ShipsOnCard | null; names: Map<string, string>; left: string[] } | string> {
  const left: string[] = [];
  const none = { ships: null, names: new Map<string, string>(), left };
  if (!session.shipsAt) return none;
  const now = await session.shipsAt({ at_s: o.at_s, system: o.system });
  if (!now.ok) return `The ships there could not be read: ${now.message}`;
  const by = new Map(now.ships.ships.map((s) => [s.construct, s]));
  let own = now.ships.ships.filter((s) => s.source === "record" && s.near && o.worlds.has(s.near.with ?? s.with ?? ""));
  // As the players know it: the craft they are shown, by the names they are given.
  const called = new Map<string, string>();
  if (o.hides) {
    const told = await session.shipsAt({ at_s: o.at_s, system: o.system, audience: "everyone" });
    if (!told.ok) return `What players know of the ships there could not be read: ${told.message}`;
    for (const s of told.ships.ships) called.set(s.construct, s.name);
    const known: ShipNow[] = [];
    for (const s of own) {
      if (called.has(s.construct) && !(await o.hides(s.construct))) known.push(s);
      else left.push(s.name || "a ship");
    }
    own = known;
  }
  const namesHidden = async (v: Json): Promise<boolean> => {
    if (!o.hides) return false;
    if (typeof v === "string") return o.hides(v);
    for (const x of Array.isArray(v) ? v : isObj(v) ? Object.values(v) : []) if (await namesHidden(x as Json)) return true;
    return false;
  };
  // What holds a craft goes with it, or it would have nothing to be held by; the one the camera is beside goes first.
  const holder = (s: ShipNow): ShipNow => (s.held && by.has(s.held.on) && own.includes(by.get(s.held.on)!) ? holder(by.get(s.held.on)!) : s);
  const groups = new Map<ShipNow, ShipNow[]>();
  for (const s of own) groups.set(holder(s), [...(groups.get(holder(s)) ?? []), s]);
  const has = (g: ShipNow[]) => g.some((s) => s.construct === o.first);
  const picked: ShipNow[] = [];
  for (const g of [...groups.values()].sort((a, b) => Number(has(b)) - Number(has(a)))) if (picked.length + g.length <= CARD_SHIPS_MOST) picked.push(...g);
  if (!picked.length) return none;
  const rs = await session.resolvedSystem(o.system);
  if (!rs.ok) return `The ships there could not be read: ${rs.message}`;
  const names = new Map(picked.map((s, i) => [s.construct, `@ship:${i}`]));
  const all = new Map([...o.worlds, ...names]);
  const list: ShipOnCard[] = [];
  for (const s of picked) {
    const log = await session.flightLog({ construct: s.construct });
    const pieces = log.ok ? ((log.log as { pieces?: Json[] }).pieces ?? []) : [];
    const said = rs.result.evidence?.[s.construct] ?? {};
    const facts: ShipOnCard["facts"] = [];
    for (const [field, value] of Object.entries(rs.result.facts[s.construct] ?? {})) {
      if (!goes(field) || value === undefined || !(said[field]?.evidence ?? "").startsWith("authored")) continue;
      if (o.hides && ((await o.hides(s.construct, field)) || (await namesHidden(value as Json)))) continue;
      facts.push({ field, value: renamed(value as Json, all) });
    }
    const about: Json[] = [];
    for (const p of piecesAbout(pieces, o.at_s)) if (!(await namesHidden(p))) about.push(p);
    list.push({ id: names.get(s.construct)!, name: called.get(s.construct) || s.name || s.construct, facts, pieces: renamed(about as Json, all) as Json[] });
  }
  const ships = { at_s: o.at_s, list };
  return JSON.stringify(ships).length > CARD_SHIPS_BYTES ? "The ships beside it are too much for one postcard. Take it with fewer of them there." : { ships, names, left };
}

type Lays = Pick<ViewSession, "send" | "logFlight" | "designs" | "stack">;

/**
 * Put a card's ships where it is opened. `worlds`: each world's name on the card and its address here; `key` keeps one
 * card's ships from another's. Written as they were kept, never through the ops that join or turn them, which would
 * begin again from now. Answers their addresses and, by name, those whose design is not to be had here.
 */
export async function layShips(session: Lays, ships: ShipsOnCard, o: { system: string; worlds: ReadonlyMap<string, string>; key: string }): Promise<{ at: Map<string, string>; missing: { ship: string; name: string; design: string }[] } | string> {
  // A pack's card is called "fan.hail-mary.card-spinning": an address takes only small letters, digits and "-", 48 at most.
  const key = o.key.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(-40).replace(/^-+|-+$/g, "") || "card";
  const at = new Map(ships.list.map((s) => [s.id, `${o.system}/ship:@${key}-${s.id.slice(6)}`]));
  const back = new Map([...o.worlds, ...at]);
  const missing: { ship: string; name: string; design: string }[] = [];
  const edits = ships.list.flatMap((s) => s.facts.map((f) => ({ address: at.get(s.id)!, field: f.field, value: renamed(f.value, back) })));
  if (edits.length) {
    const r = await session.send({ kind: "set_values", edits, at_yr: 0, evidence: "authored" });
    if (r.status !== "applied") return `Its ships could not be put there: ${r.status === "refused" ? r.reason : r.status === "error" ? r.message : "it waits for approval"}.`;
  }
  for (const s of ships.list) {
    const construct = at.get(s.id)!;
    const ref = designRefOf(s.facts.find((f) => f.field === DESIGN_FIELD)?.value);
    if (ref && !(await designById(session, ref))) missing.push({ ship: construct, name: s.name, design: ref });
    for (const piece of s.pieces) {
      const from_s = Number((piece as { from_s?: unknown }).from_s);
      const r = await session.logFlight({ construct, at_s: Number.isFinite(from_s) ? from_s : ships.at_s, piece: renamed(piece, back) });
      if (!r.ok) return `${s.name} could not be put there: ${r.message}`;
    }
    await session.logFlight({ construct, at_s: ships.at_s, name: s.name });
  }
  return { at, missing };
}

/** The ships that cannot be drawn where the card is opened, in one line; null when all can. */
export function missingWords(missing: readonly { name: string; design: string }[]): string | null {
  if (!missing.length) return null;
  const packs = [...new Set(missing.map((m) => m.design.split(".").slice(0, -1).join(".")))];
  const who = missing.map((m) => m.name);
  const names = who.length > 1 ? `${who.slice(0, -1).join(", ")} and ${who.at(-1)}` : who[0]!;
  return `${names} ${who.length > 1 ? "are" : "is"} not shown: this campaign has no ${who.length > 1 ? "designs for them" : "design for it"}. Add the pack ${packs.join(" and ")} to see ${who.length > 1 ? "them" : "it"}.`;
}
