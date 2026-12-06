// Seats (H8.7) and the approval rule. The GM is the seat whose audience is
// all knowledge and whose intents apply at once (H8.8).
import type { SeatBrand } from "./brand.ts";
import type { Json } from "./json.ts";
import { INTENT_KINDS, type Intent, type IntentKind } from "./intent.ts";

/**
 * What the table is shown (the landing run-through, 23 Nov): the place the GM last sent, or screens off. Players'
 * screens build their scene for this scope; nothing the GM looks at privately reaches them until it is sent.
 */
export type Shown =
  | {
      scope: string;
      title?: string;
      /** The players' screen document to show it on (`documents/<screen>`); absent: the seat's own screen. */
      screen?: string;
      /** A landing the table is watching (renderer's `LandingShow`, ui-contract landing.ts): players replay it on their own kernel. */
      landing?: Json;
      /** The thing a bookmark was looking at (PB3): the screen selects it when its role knows it. Older players ignore it. */
      focus?: string;
      /** Read only (PB3b): the GM steers this screen; it takes no input but sound. Absent: the player's (Theirs). */
      steer?: "read";
      /** The focus world's air for the "In orbit" screen (LR4b, renderer `AirFacts` with its optics), as the GM's kernel read it; a seat cannot read resolved systems. Older players ignore it. */
      air?: Json;
      /** The party's ship circling the focus world on the "In orbit" screen (LR4c), by its name; absent: none shown. */
      ship?: string;
      /** The bookmark's camera (PC1 `Pose`, PC5): a screen that can frame it does, so a sent postcard looks as it was kept. Older players ignore it. */
      pose?: Json;
      /** Words over the picture (PB6, a Read aloud with "also show on screens"): a plain card the players read. Older players ignore it. */
      say?: string;
    }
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
  /** Whose knowledge the seat shows; "all" for the GM, "everyone" for the default table. */
  audience: string;
  authority: "gm" | "player";
  may_send: IntentKind[];
  auto_approve?: AutoApprove[];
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
}

export type Decision = { action: "apply" } | { action: "ask_gm" } | { action: "refuse"; reason: string };

export function gmSeat(): Seat {
  return { id: "gm", label: "Game master", audience: "all", authority: "gm", may_send: [...INTENT_KINDS], sealed: false };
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

export function decide(seat: Seat, intent: Intent): Decision {
  if (!seat.may_send.includes(intent.kind)) return { action: "refuse", reason: `seat ${seat.label} may not send ${intent.kind}` };
  if (seat.authority === "gm") return { action: "apply" };
  // What an audience knows is the GM's to grant (V10): a player seat never sets disclosure, even with auto-approve.
  if (intent.kind === "set_value" && (intent.field === "observe" || intent.field.startsWith("observe."))) return { action: "refuse", reason: "what players know is set by the game master" };
  // Physics, pack and disclosure changes are never auto-approved: they go to the GM (H8.8).
  if (intent.kind === "adopt_physics" || intent.kind === "stack_packs" || intent.kind === "scan_toggle" || intent.kind === "grant") return { action: "ask_gm" };
  // Placing and withdrawing bodies is the GM's (paste and cut on the Edit desk): never auto-approved.
  if (intent.kind === "set_values" || intent.kind === "withdraw" || intent.kind === "restore") return { action: "ask_gm" };
  // Adding a system to the universe is the GM's (V13).
  if (intent.kind === "adopt") return { action: "refuse", reason: "only the game master adds systems to the universe" };
  // Flight logs, kept values and every other write by op are made on the GM's machine; seats ask in other ways.
  if (intent.kind === "write") return { action: "refuse", reason: "the game master writes the shared universe; seats ask" };
  // Who knows what is the GM's (SV): a player seat never reveals or hides, even with auto-approve.
  if (intent.kind === "set_known" || intent.kind === "undo_known") return { action: "refuse", reason: "what players know is set by the game master" };
  // What things are called is the GM's (NM2): a player's rename goes to the GM.
  if (intent.kind === "rename" || intent.kind === "set_naming") return { action: "ask_gm" };
  const ok = (seat.auto_approve ?? []).some(
    (a) => a.intent === intent.kind && a.scope.some((s) => within(intent.address, s)) && (!a.fields || (intent.kind === "set_value" && a.fields.includes(intent.field))),
  );
  return ok ? { action: "apply" } : { action: "ask_gm" };
}

/** The kernel audience a seat sees as. */
export function audienceOf(seat: Pick<Seat, "audience" | "authority">): string {
  return seat.authority === "gm" && seat.audience === "all" ? "gm" : seat.audience;
}
