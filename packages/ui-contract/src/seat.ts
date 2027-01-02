// Seats (H8.7) and the approval rule. The GM is the seat whose audience is
// all knowledge and whose intents apply at once (H8.8).
import type { SeatBrand } from "./brand.ts";
import type { Json } from "./json.ts";
import { GM, membersOf } from "./access.ts";
import type { ViewRecord } from "./bookmark.ts";
import type { Approach } from "./approach.ts";
import type { Freedom } from "./freedom.ts";
import { INTENT_KINDS, type IntentKind } from "./intent.ts";

/**
 * What the table is shown (the landing run-through, 23 Nov; PV1): the place the GM last sent, or screens off. Players'
 * screens build their scene for this scope; nothing the GM looks at privately reaches them until it is sent.
 *
 * A send is a postcard (what players see design 4.1): the place variant IS the bookmark's record of where and how
 * (`ViewRecord`: scope, scale, world, instrument, date, view style with its lens, selection and camera), so what the GM
 * is looking at is what arrives, and the rest are what the table is shown with it. Nothing about knowledge travels: the
 * record says where to look, the role's knowledge says what is there.
 */
export interface ShownPlace extends ViewRecord {
  title?: string;
  /** The players' screen document to show it on (`documents/<screen>`); absent: the seat's own screen. */
  screen?: string;
  /** The players' part that draws the instrument live (PV1, players-reach.ts `withReach`): it takes the sent box of the role's layout. Put on at the wire by the GM's machine. */
  part?: string;
  /** A landing the table is watching (renderer's `LandingShow`, ui-contract landing.ts): players replay it on their own kernel. */
  landing?: Json;
  /** The focus world's air for the "In orbit" screen (LR4b, renderer `AirFacts` with its optics), as the GM's kernel read it; a seat cannot read resolved systems. */
  air?: Json;
  /** The party's ship circling the selected world on the "In orbit" screen (LR4c), by its name; absent: none shown. */
  ship?: string;
  /**
   * The system's primary star, by its address in the GM's scene (PV). A players' screen draws the system itself where
   * the GM's draws the primary, so a camera (`pose.about`) or selection naming it stands by the system there.
   */
  star?: string;
  /** Words over the picture (PB6, a Read aloud with "also show on screens"): a plain card the players read. */
  say?: string;
  /** How much of the screen is the player's (PV1, freedom.ts): absent is Adjust. Watch takes no input but sound. */
  freedom?: Freedom;
  /** A photograph of an instrument players cannot draw yet (PV2, reach.ts), taken on the GM's machine as a role sees it. */
  photo?: SentPhoto;
  /** A photograph went with this send to other roles, not this one (PV2, `photoFor`): what it showed, in words. */
  photo_withheld?: string;
  /**
   * The postcard's way of arriving (travelogues TL5): the screens zoom in to the place instead of cutting to it. Each
   * screen gets its levels ready, says so to the GM (a `ready` on the wire), and waits for `play`.
   */
  travel?: Approach;
  /** A tab of this role's console to open in front (CN1, console.ts), by its id; one the role has not got opens nothing. */
  console?: string;
  /** The GM pressed Play on this travelogue (TL5): every screen starts it together. Absent, the screens wait. */
  play?: number;
}

/**
 * A record of where and how as a send carries it (PV1): every field of the bookmark's record, copied as plain data, so
 * a bookmark, a postcard and where the GM is now all go whole. The bookmark's own name, id and stamp stay at home.
 */
export function sendOf(r: Partial<Record<keyof ViewRecord, unknown>> & { scope: string }, extra: Omit<ShownPlace, keyof ViewRecord> = {}): ShownPlace {
  const keep: (keyof ViewRecord)[] = ["scope", "scale", "world", "above", "site", "instrument", "at_yr", "view", "selected", "pose"];
  const out: Record<string, unknown> = {};
  // A null camera or place step is nothing; a null selection or date says "none" and "follows now", so it stays.
  for (const k of keep) if (r[k] !== undefined && (r[k] !== null || k === "selected" || k === "at_yr")) out[k] = JSON.parse(JSON.stringify(r[k]));
  return { ...(out as unknown as ViewRecord), ...extra };
}

/**
 * A still sent in place of a live picture (PV2, design 4.3): taken on the GM's machine through one audience's knowledge,
 * so it goes only to screens whose role sees as that audience (`photoFor`). One file, once: the GM streams only data.
 */
export interface SentPhoto {
  /** The picture, as a data URL (JPEG or WebP; under PHOTO_MOST_CHARS). */
  picture: string;
  /** The audience it was seen as when taken: the GM's See as. */
  audience: string;
  /** When it was taken, as the GM's clock said it ("21:43"), for "a still, as sent at 21:43". */
  taken: string;
  /** The instrument it shows, in words ("Cutaway"). */
  what: string;
  /**
   * The GM's own view, sent to every screen because the GM chose to after the Switchboard warned that it may show what
   * only the GM knows (an instrument that does not draw through See as yet). Absent, it goes only to its audience.
   */
  gm_view?: boolean;
}

/** The most a sent photograph may be, in characters: well inside the 5 MB ruled for pictures, and kind to the relay. */
export const PHOTO_MOST_CHARS = 1_500_000;

/** Is this a photograph a screen may draw: a picture as plain data, not too big. */
export function isSentPhoto(x: unknown): x is SentPhoto {
  const p = x as SentPhoto | null;
  return !!p && typeof p === "object" && typeof p.picture === "string" && p.picture.length <= PHOTO_MOST_CHARS && /^data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(p.picture) && typeof p.audience === "string" && typeof p.taken === "string" && typeof p.what === "string";
}

/**
 * The send as one role's screens get it (PV2): a photograph seen as another audience is taken off, so knowledge never
 * travels, and the screen draws the nearest live part instead and says why (`photo_withheld`). The GM's own seats
 * ("gm" audience, Full control) take any photograph, and a photograph the GM let go as their own view (`gm_view`)
 * goes to every screen.
 */
export function photoFor(s: Shown, audience: string): Shown {
  if ("off" in s || !s.photo) return s;
  if (audience === GM || membersOf(s.photo.audience).every((a) => membersOf(audience).includes(a)) || s.photo.gm_view === true) return s;
  const { photo, ...rest } = s;
  return { ...rest, photo_withheld: photo.what };
}

export type Shown =
  | ShownPlace
  /**
   * Nothing of any place: screens off, or a held line (Switchboard, PB1). `card` is the holding card's words, chosen on
   * the GM's machine ("Awaiting transmission", a joke, a quote); absent or empty, the screen is blank. Older screens draw blank.
   */
  | {
      off: true;
      card?: string;
      /** Who said it, beneath a quote (PC5, postcards design 8.4). Older screens ignore it. */
      by?: string;
      /** A joke or a quote is its own words (12A point 5): nothing is added at the foot. Absent: blank, plain or typed words, which may carry a waiting line. */
      kind?: "joke" | "quote";
      /** The picture behind the card (PC5): a postcard, as the role may see it. Absent: no ground. Older screens ignore it. */
      ground?: HeldGround;
    };

/** A held screen's ground on the wire (PC5): the postcard's picture as data, its name, and its caption. */
export interface HeldGround {
  /** Which postcard, so a screen can tell a new one (a fade) from the same one again. */
  id: string;
  name: string;
  /** The postcard's kept picture (a data URL); every screen draws it the same. */
  picture: string;
  caption?: string;
}

/** May a waiting line from the Atlas banner picker go at the foot of this held screen (12A point 5)? Only under a
 * blank or plain card (or typed words), never under a quote or a joke: one piece of words per held screen. */
export function waitingLineFits(s: Shown | null | undefined): boolean {
  return !!s && "off" in s && !s.kind;
}

export interface AutoApprove {
  intent: IntentKind;
  /** Addresses (and everything inside them) where the intent applies without asking. */
  scope: string[];
  /** For set_value: only these fields apply without asking (absent: any field). */
  fields?: string[];
}

export interface Seat {
  id: string;
  label: string;
  /** Whose knowledge the seat shows; "gm" for the GM, "everyone" for the default table (access.ts). */
  audience: string;
  authority: "gm" | "player";
  may_send: IntentKind[];
  auto_approve?: AutoApprove[];
  /** Roles the seat holds beyond "seat" (access.ts; crew roles later): ops that need a role ask for it. */
  roles?: string[];
  sealed: boolean;
  /** Screen documents this seat opens (V10): one or several, each its own window or device. Absent: the default player screen. */
  screens?: string[];
  /** Data view the seat looks through instead of its audience's own (H8.7 `lens`). */
  lens?: string;
  /** Tabletops this seat's view may be shown inside (V3 gap 26, `?embed=1`): exact origins, no wildcards. */
  embed_origins?: string[];
  /** A faction's name and logo shown on this seat's screens (V3 gap 25). Presentation only. */
  brand?: SeatBrand;
  /**
   * The interface kit the role wears (AT14, atlas design 11A.4): a kit's id ("sse.kit.hauler", or a pack's own),
   * read with the Atlas's `resolveKit`. Absent: today's screens. A layout chosen for the role (`screens`) still wins.
   */
  kit?: string;
  /** The kit's palette the role's screens use: a palette id. Absent: the kit's first, its default. */
  palette?: string;
  /**
   * Quick overrides (V3 gap 25): the GM's live switches for this seat's screens, set from the Seats panel and sent
   * at once ("hide labels" on a wall screen). Presentation only, never saved with the campaign: player view
   * parameters by name, laid over every screen this seat shows.
   */
  live?: Record<string, boolean>;
  /**
   * What this seat alone is shown (Looks 4D seat rows, first cut): the GM's per-seat "Send" or "Screens off". Absent:
   * the seat sees what the whole table is shown. Like `live`, sent at once and never saved; "Send this view" for
   * everyone clears it.
   */
  shown?: Shown;
  /** What is on this seat's console (CN1), each entry as its audience may have it. Like `shown`, sent and never saved with the seat. */
  console?: import("./console.ts").ConsoleEntry[];
  /** Changes with every send to this seat, so a tab the player opened gives way even to the same place sent again. Only with a console. */
  turn?: string;
  /**
   * The other roles this seat's screen plays too (CN2), by seat id, or every one there is (a game for one): a tab for
   * each, and it knows what any of them knows. Each stays a role of its own, with its own knowledge, screen and console.
   */
  plays?: string[] | typeof EVERY_ROLE;
  /** It knows what the whole table has been told besides what it alone has (CN2): a member of the crew. */
  with_table?: true;
  /** What each of those roles is shown and keeps, as this seat's screen may have it. Like `shown`, sent and never saved with the seat. */
  parts?: SeatPart[];
}

/** `Seat.plays` for a seat that plays every role, those made later too. */
export const EVERY_ROLE = "every";

/** One role a seat plays besides its own (CN2), as its screen gets it. */
export type SeatPart = Pick<Seat, "id" | "label" | "shown" | "console" | "turn" | "screens" | "kit" | "palette" | "brand">;

export type Decision = { action: "apply" } | { action: "ask_gm" } | { action: "refuse"; reason: string };

export function gmSeat(): Seat {
  return { id: "gm", label: "Game master", audience: GM, authority: "gm", may_send: [...INTENT_KINDS], sealed: false };
}

export function tableSeat(): Seat {
  return { id: "table", label: "Table", audience: "everyone", authority: "player", may_send: [], sealed: false };
}

/**
 * The table in a shared session (V4/V5): sees "everyone", and may ask the GM to set a value or type a name over
 * anything, a feature found on a world included (GU3d: players rename by over-typing); never applied without
 * approval unless the GM auto-approves it. The kernel's table seat (`sse-trigger` `Seat::table`) matches.
 */
export function sharedTableSeat(): Seat {
  return { ...tableSeat(), may_send: ["set_value", "rename"] };
}

/** `inner` is `outer` or lies inside it (address segments, not string prefixes). */
export function within(inner: string, outer: string): boolean {
  return inner === outer || inner.startsWith(outer + "/");
}

/** The kernel audience a seat sees as. */
export function audienceOf(seat: Pick<Seat, "audience" | "authority">): string {
  return seat.authority === "gm" ? GM : seat.audience;
}
