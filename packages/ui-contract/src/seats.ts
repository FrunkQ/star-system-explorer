// Seats and audiences (V10, H8.7). One shared table by default; more seats
// only when the GM asks for them. An audience is a knowledge group: what it
// has been shown lives in the chronicle as grants per audience (K9), so two
// empires at one table can know different things about the same system.
// A seat is a place at the table: whose knowledge it shows, which screens it
// opens, what it may ask for and what applies without asking.
import { EVERYONE, GM, PLAYERS, joinAudiences } from "./access.ts";
import { embedOrigin } from "./embed.ts";
import { checkBrand, type SeatBrand } from "./brand.ts";
import type { Intent, IntentKind } from "./intent.ts";
import { INTENT_KINDS } from "./intent.ts";
import { EVERY_ROLE, sharedTableSeat, type Seat } from "./seat.ts";
import type { ObserveSetup } from "./data-views.ts";

export { EVERYONE };

export interface Audience {
  id: string;
  label: string;
  /** The tag that marks what this audience has discovered ("discovered:vesh"): fog of war by tag. */
  tag?: string;
  /** Data view in force before anything is granted to this audience (a fog-of-war audience starts with one that shows nothing). Absent: the campaign default. */
  starts_with?: string;
  /** Data view a discovery grants. Absent: the campaign's "before" view. */
  discovered_view?: string;
}

export interface SeatPlan {
  schema: "sse.seats/0";
  audiences: Audience[];
  seats: Seat[];
}

/** The default: everyone at one table, which may ask the GM to set a value. No seat UI is shown for it. */
export function defaultPlan(): SeatPlan {
  return { schema: "sse.seats/0", audiences: [{ id: EVERYONE, label: "Everyone" }], seats: [sharedTableSeat()] };
}

/** True when the plan is the default one table (the GM sees one line, not a seat list). */
export function isDefaultPlan(p: SeatPlan): boolean {
  return p.seats.length === 1 && p.seats[0]!.id === "table" && p.audiences.length === 1;
}

/** A lower-case id from a label ("Empire: Vesh" -> "empire-vesh"). */
export function slug(label: string): string {
  return (
    label
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 32) || "seat"
  );
}

const RESERVED = new Set([EVERYONE, GM, PLAYERS, "all"]);

/** Kernel grant field for an audience at an address (K9: `observe.view`, or `observe.view.<audience>`). */
export function grantField(audience: string): string {
  return audience === EVERYONE ? "observe.view" : `observe.view.${audience}`;
}

/**
 * Add a seat with its own audience. `fog` gives the audience a view that
 * shows nothing until the GM marks discoveries (fog of war). `names` lets the
 * seat ask for names; `sealed` serves it finished scenes only, never the seed,
 * from its own room; `autoNames` applies those names without asking, inside
 * `scope`.
 */
/**
 * A new seat's id (launch review 3.6, 7 Dec 2026): its label's slug for reading, then six random letters, so two
 * campaigns' roles never share an id when files meet and renaming a role never changes it. The seat's own audience
 * takes the same id. Tests pass `(base) => base` for ids they can name.
 */
export const mintSeatId = (base: string): string => `${base}-${Array.from(crypto.getRandomValues(new Uint8Array(3)), (b) => b.toString(16).padStart(2, "0")).join("")}`;

export function addSeat(p: SeatPlan, o: { label: string; fog?: { starts_with: string; discovered_view: string }; names?: boolean; autoNames?: string[]; screens?: string[]; sealed?: boolean; embedOrigins?: string[]; brand?: SeatBrand; audience?: string; roles?: string[]; plays?: Seat["plays"]; withTable?: boolean }, mint: (base: string) => string = mintSeatId): SeatPlan {
  const base = mint(slug(o.label));
  let id = base;
  const taken = new Set([...p.seats.map((s) => s.id), ...p.audiences.map((a) => a.id), ...RESERVED]);
  for (let n = 2; taken.has(id); n++) id = `${base}-${n}`;
  // Sharing knowledge (PB7): a role may know what another role's audience knows, so a seat with two screens becomes
  // two roles with one audience between them.
  const shared = o.audience && p.audiences.some((a) => a.id === o.audience) ? o.audience : null;
  const audience: Audience | null = shared ? null : o.fog ? { id, label: o.label, tag: `discovered:${id}`, starts_with: o.fog.starts_with, discovered_view: o.fog.discovered_view } : { id, label: o.label };
  const seat: Seat = {
    id,
    label: o.label,
    audience: shared ?? id,
    authority: "player",
    may_send: o.names ? ["set_value"] : [],
    ...(o.names && o.autoNames?.length ? { auto_approve: [{ intent: "set_value" as const, scope: [...o.autoNames], fields: ["name"] }] } : {}),
    sealed: o.sealed === true,
    ...(o.screens?.length ? { screens: [...o.screens] } : {}),
    ...(o.withTable && !shared ? { with_table: true as const } : {}),
    ...(o.roles?.length ? { roles: [...o.roles] } : {}),
    ...(o.plays?.length && !o.sealed ? { plays: o.plays === EVERY_ROLE ? EVERY_ROLE : [...o.plays] } : {}),
    ...(o.embedOrigins?.length ? { embed_origins: [...o.embedOrigins] } : {}),
    ...(o.brand ? { brand: { ...o.brand } } : {}),
  };
  return { ...p, audiences: audience ? [...p.audiences, audience] : p.audiences, seats: [...p.seats, seat] };
}

/** A kit's or palette's id: dotted words, as the Atlas's kits name them ("sse.kit.hauler"). */
const KIT_ID = /^[a-z0-9][a-z0-9._-]{0,79}$/;

/** What the role card changes on a seat (PB7). `null` takes a field away. Sealed is chosen when the role is made. */
export interface SeatChange {
  label?: string;
  names?: boolean;
  /** Names apply without asking, inside these scopes; empty: they are asked for. */
  autoNames?: string[];
  embedOrigins?: string[];
  brand?: SeatBrand | null;
  /** The one layout (screen document) its screens open; null: the default player screen. */
  screen?: string | null;
  /** The interface kit the role wears (AT14); null: none. Choosing another kit forgets the palette. */
  kit?: string | null;
  /** One of the kit's palettes; null: the kit's default. */
  palette?: string | null;
  /**
   * Full control: the role's screens can see and do everything, as the GM can (another GM screen). Its audience is
   * the GM's while it holds it; taken away, it sees as its own audience again (or everyone). Never the table or a
   * sealed role.
   */
  fullControl?: boolean;
  /** The other roles its screen plays too (CN2); empty or null: its own alone. */
  plays?: Seat["plays"] | null;
  /** It also knows what everyone has been shown (CN2). */
  withTable?: boolean;
}

/** May this seat's role be played on another role's screen: a player's own, neither the open table nor sealed. */
const playable = (s: Seat): boolean => s.authority === "player" && !s.sealed && s.id !== "table" && s.plays !== EVERY_ROLE;

/** The other roles a seat's screen plays too, in the order the table has them. Roles those play are not added. */
export function alsoPlays(p: Pick<SeatPlan, "seats">, seat: Pick<Seat, "id" | "plays" | "sealed" | "authority">): Seat[] {
  if (!seat.plays || seat.sealed || seat.authority === "gm") return [];
  return p.seats.filter((s) => s.id !== seat.id && playable(s) && (seat.plays === EVERY_ROLE || seat.plays!.includes(s.id)));
}

/** The seat as its screen is: a member of the crew knows what the table does too, and one that plays several roles knows what any of them knows, and may do what any of them may. */
export function asPlayed(p: Pick<SeatPlan, "seats">, seat: Seat): Seat {
  const parts = alsoPlays(p, seat);
  const all = [seat, ...parts];
  const table = seat.authority === "player" && all.some((s) => s.with_table);
  if (!parts.length && !table) return seat;
  const auto = all.flatMap((s) => s.auto_approve ?? []);
  const roles = [...new Set(all.flatMap((s) => s.roles ?? []))];
  return {
    ...seat,
    audience: joinAudiences([...(table ? [EVERYONE] : []), ...all.map((s) => s.audience)]),
    may_send: [...new Set(all.flatMap((s) => s.may_send))],
    ...(auto.length ? { auto_approve: auto } : {}),
    ...(roles.length ? { roles } : {}),
  };
}

/** Change a seat from its role card. Its own audience takes the new name too; the table keeps its id. */
export function updateSeat(p: SeatPlan, id: string, c: SeatChange): SeatPlan {
  const seat = p.seats.find((s) => s.id === id);
  if (!seat) return p;
  const n: Seat = { ...seat };
  if (c.label !== undefined && c.label.trim()) n.label = c.label.trim();
  if (c.fullControl === true && id !== "table" && id !== "gm" && !seat.sealed) {
    n.authority = "gm";
    n.audience = GM;
    n.may_send = [...INTENT_KINDS];
    delete n.auto_approve;
  } else if (c.fullControl === false && seat.authority === "gm" && id !== "gm") {
    // Back to a player's role: its own audience, sending nothing until the card says so again.
    n.authority = "player";
    n.audience = p.audiences.some((a) => a.id === id) ? id : EVERYONE;
    n.may_send = [];
  }
  if (c.withTable !== undefined) {
    if (c.withTable) n.with_table = true;
    else delete n.with_table;
  }
  if (c.names !== undefined) n.may_send = c.names ? [...new Set([...n.may_send, "set_value" as const])] : n.may_send.filter((k) => k !== "set_value");
  if (c.autoNames !== undefined || c.names === false) {
    const auto = n.may_send.includes("set_value") ? (c.autoNames ?? n.auto_approve?.[0]?.scope ?? []) : [];
    if (auto.length) n.auto_approve = [{ intent: "set_value", scope: [...auto], fields: ["name"] }];
    else delete n.auto_approve;
  }
  if (c.embedOrigins !== undefined) {
    if (c.embedOrigins.length) n.embed_origins = [...c.embedOrigins];
    else delete n.embed_origins;
  }
  if (c.brand !== undefined) {
    if (c.brand) n.brand = { ...c.brand };
    else delete n.brand;
  }
  if (c.kit !== undefined && c.kit !== (n.kit ?? null)) {
    if (c.kit) n.kit = c.kit;
    else delete n.kit;
    delete n.palette;
  }
  if (c.palette !== undefined) {
    if (c.palette) n.palette = c.palette;
    else delete n.palette;
  }
  if (c.screen !== undefined) {
    if (c.screen) n.screens = [c.screen];
    else delete n.screens;
  }
  if (c.plays !== undefined) {
    if (c.plays?.length && !seat.sealed && n.authority === "player") n.plays = c.plays === EVERY_ROLE ? EVERY_ROLE : [...c.plays];
    else delete n.plays;
  }
  if (n.authority === "gm") delete n.plays;
  const audiences = c.label?.trim() && seat.audience === seat.id ? p.audiences.map((a) => (a.id === seat.audience ? { ...a, label: c.label!.trim() } : a)) : p.audiences;
  return { ...p, audiences, seats: p.seats.map((s) => (s.id === id ? n : s)) };
}

/**
 * One layout per role (PB7, design 7.3 and question 4): a seat that opens several screen documents becomes one role
 * per document, sharing its audience ("Bridge", "Bridge: Tarn survey report"). The first keeps the seat's id.
 */
export function oneLayoutPerRole(p: SeatPlan, label: (screen: string) => string = (s) => s.replace(/^players\.|\.screen\.json$/g, "")): SeatPlan {
  if (!p.seats.some((s) => (s.screens?.length ?? 0) > 1)) return p;
  const seats: Seat[] = [];
  const taken = new Set([...p.seats.map((s) => s.id), ...p.audiences.map((a) => a.id), ...RESERVED]);
  for (const s of p.seats) {
    const [first, ...rest] = s.screens ?? [];
    if (!rest.length) {
      seats.push(s);
      continue;
    }
    seats.push({ ...s, screens: [first!] });
    for (const sc of rest) {
      let id = `${s.id}-${slug(label(sc))}`;
      for (let k = 2; taken.has(id); k++) id = `${s.id}-${slug(label(sc))}-${k}`;
      taken.add(id);
      const { shown: _shown, live: _live, ...keep } = s;
      seats.push({ ...keep, id, label: `${s.label}: ${label(sc)}`, screens: [sc] });
    }
  }
  return { ...p, seats };
}

/** Remove a seat, and its audience when no other seat uses it. */
export function removeSeat(p: SeatPlan, id: string): SeatPlan {
  const seat = p.seats.find((s) => s.id === id);
  if (!seat || id === "table") return p;
  const seats = p.seats.filter((s) => s.id !== id).map((s) => {
    if (!Array.isArray(s.plays) || !s.plays.includes(id)) return s;
    const { plays, ...rest } = s;
    const left = plays.filter((x) => x !== id);
    return left.length ? { ...rest, plays: left } : rest;
  });
  const audiences = p.audiences.filter((a) => a.id === EVERYONE || a.id !== seat.audience || seats.some((s) => s.audience === a.id));
  return { ...p, audiences, seats };
}

/** Why a plan cannot be used, one line per problem; empty when it is sound. */
export function checkSeats(p: SeatPlan, ctx: { views?: string[]; screens?: string[] } = {}): string[] {
  const out: string[] = [];
  if (p.schema !== "sse.seats/0") out.push("not a seats document (sse.seats/0)");
  const aud = new Set<string>();
  for (const a of p.audiences) {
    if (!/^[a-z0-9][a-z0-9-]*$/.test(a.id)) out.push(`audience id ${a.id} must be lower-case letters, digits and dashes`);
    if (aud.has(a.id)) out.push(`two audiences are called ${a.id}`);
    if (a.id !== EVERYONE && RESERVED.has(a.id)) out.push(`audience id ${a.id} is reserved`);
    aud.add(a.id);
    for (const v of [a.starts_with, a.discovered_view]) if (v && ctx.views && !ctx.views.includes(v)) out.push(`audience ${a.label}: no data view ${v}`);
  }
  if (!aud.has(EVERYONE)) out.push("the audience everyone always exists");
  const ids = new Set<string>();
  for (const s of p.seats) {
    if (ids.has(s.id)) out.push(`two seats are called ${s.id}`);
    ids.add(s.id);
    if (s.authority === "gm") {
      // Full control (another GM screen): it sees as the GM, and is neither the open table nor a sealed role.
      if (s.audience !== GM) out.push(`seat ${s.label}: a role with full control sees as ${GM}, not ${s.audience}`);
      if (s.id === "table") out.push("the table cannot have full control: it is the open link");
      if (s.sealed) out.push(`seat ${s.label}: a sealed role cannot have full control`);
    } else if (s.authority !== "player") out.push(`seat ${s.label}: no authority ${String(s.authority)}`);
    else if (!aud.has(s.audience)) out.push(`seat ${s.label}: no audience ${s.audience}`);
    if (s.lens && ctx.views && !ctx.views.includes(s.lens)) out.push(`seat ${s.label}: no data view ${s.lens}`);
    for (const k of s.may_send) if (!INTENT_KINDS.includes(k as IntentKind)) out.push(`seat ${s.label}: unknown intent ${k}`);
    for (const a of s.auto_approve ?? []) if (!s.may_send.includes(a.intent)) out.push(`seat ${s.label}: applies ${a.intent} without asking but may not send it`);
    for (const sc of s.screens ?? []) if (ctx.screens && !ctx.screens.includes(sc)) out.push(`seat ${s.label}: no screen ${sc}`);
    if (s.plays !== undefined) {
      if (s.sealed) out.push(`seat ${s.label}: a sealed role plays only itself`);
      if (s.plays !== EVERY_ROLE && !(Array.isArray(s.plays) && s.plays.every((x) => x !== s.id && p.seats.some((y) => y.id === x)))) out.push(`seat ${s.label}: it plays a role that is not there`);
    }
    if (s.sealed && s.id === "table") out.push("the table cannot be sealed: it is the open link");
    if (s.brand) for (const b of checkBrand(s.brand)) out.push(`seat ${s.label}: ${b}`);
    if (s.kit !== undefined && !KIT_ID.test(s.kit)) out.push(`seat ${s.label}: ${JSON.stringify(s.kit)} is not a kit id`);
    if (s.palette !== undefined && !KIT_ID.test(s.palette)) out.push(`seat ${s.label}: ${JSON.stringify(s.palette)} is not a palette id`);
    if (s.palette !== undefined && s.kit === undefined) out.push(`seat ${s.label}: a palette with no kit`);
    for (const o of s.embed_origins ?? []) {
      const r = embedOrigin(o);
      if (!r.ok) out.push(`seat ${s.label}: tabletop ${r.reason}`);
      else if (r.origin !== o) out.push(`seat ${s.label}: tabletop ${o} should be written ${r.origin}`);
    }
  }
  if (!ids.has("table")) out.push("the table seat always exists");
  return out;
}

/**
 * The intents that set each fog-of-war audience's starting view on the
 * universe root (K9 reads `observe.view.<audience>.default` there). The GM
 * sends them once when the seat is added.
 */
export function startIntents(p: SeatPlan, root: string, at_yr: number): Intent[] {
  return p.audiences
    .filter((a) => a.id !== EVERYONE && a.starts_with)
    .map((a) => ({ kind: "grant" as const, address: root, audience: a.id, view: a.starts_with!, default: true, at_yr }));
}

/**
 * Mark `address` (and everything in it: moons follow their planet) as
 * discovered by an audience, or take the discovery back. A grant per
 * audience, chronicled, so "when did Vesh learn of Tarn" is history.
 */
export function discoverIntent(a: Audience, address: string, known: boolean, fallbackView: string, at_yr: number): Intent {
  // Taking a discovery back removes the grant, so the body falls back to its parent, its tags and the audience's starting view.
  return { kind: "grant", address, audience: a.id, view: known ? (a.discovered_view ?? fallbackView) : null, at_yr };
}

/**
 * The join link for a seat ("table" is the plain room link) and, optionally, one of its screens. `key` is the seat's
 * join key (GmHost `seatKey`): the GM's machine joins a screen as its link's seat only with it, else as the table.
 * The key rides in the fragment (`#key=`), which browsers never send to a server and keep out of referrers, so it
 * stays out of server logs (security review 7 Dec 2026, 3.9). Add to a join link through URL, never by appending text.
 */
export function joinLink(base: string, room: string, seat = "table", screen?: string, key?: string): string {
  const q = new URLSearchParams({ join: room });
  if (seat !== "table") q.set("seat", seat);
  if (screen) q.set("screen", screen);
  const u = new URL(`players.html?${q}`, base);
  if (seat !== "table" && key) u.hash = new URLSearchParams({ key }).toString();
  return u.href;
}

/** A join link marked for a virtual tabletop (`?embed=1`, embed.ts), its key kept in the fragment. */
export function withEmbed(link: string): string {
  const u = new URL(link);
  u.searchParams.set("embed", "1");
  return u.href;
}

/** A join link's seat key, from its fragment (`#key=`), or undefined. */
export function seatKeyOf(hash: string): string | undefined {
  return new URLSearchParams(hash.replace(/^#/, "")).get("key") ?? undefined;
}

/**
 * A role's clean output link (PB8, design 9): its join link with no controls, at a fixed 16:9, for an OBS browser
 * source; `clear` drops the page's ground so the picture floats over the streamer's own scene.
 */
export function outputLink(join: string, clear = false): string {
  const u = new URL(join);
  u.searchParams.set("clean", "1");
  if (!u.searchParams.has("name")) u.searchParams.set("name", "Output");
  if (clear) u.searchParams.set("ground", "none");
  return u.href;
}

/**
 * The views fog of war needs from the campaign's data views: one that shows
 * nothing at all (the audience does not learn a body exists) to start with,
 * and the campaign's "before" view for a discovery. Null when the campaign
 * has no view that shows nothing.
 */
export function fogViews(setup: Pick<ObserveSetup, "views" | "campaign"> | null | undefined): { starts_with: string; discovered_view: string } | null {
  if (!setup) return null;
  const blank = setup.views.find((v) => v.show_tiers.length === 0 && !v.overrides?.some((o) => o.show) && v.tags.mode === "none" && v.unknown_style === "omit");
  return blank ? { starts_with: blank.id, discovered_view: setup.campaign.before } : null;
}

/** The join link for a sealed seat: its own room, never the shared one (whose events carry every fact). */
export function sealedLink(base: string, room: string, seat: string, screen?: string): string {
  const q = new URLSearchParams({ sealed: room, seat });
  if (screen) q.set("screen", screen);
  return new URL(`players.html?${q}`, base).href;
}
