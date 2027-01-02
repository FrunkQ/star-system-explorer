// The Switchboard's board (track PB, `handover/design/SSE4-playbook-and-switchboard-design.md`, sections 3, 5, 6, 11).
// Everything the GM can show is a source; everything that can show it is a destination; a line joins them. This file
// is the board as plain data and the rules that move it: sending, holding, Everyone as a layer that lifts, a screen's
// own line, moving and swapping screens, redirects, and the board's own undo history. It lives on the GM's machine
// only and is never saved with the campaign (5.6). What reaches the wire is still `Shown`, worked out per role and per
// screen by `resolve`, so players' screens read one value whatever made it.
import { photoFor, type HeldGround, type Shown } from "./seat.ts";
import { DEFAULT_FREEDOM, type Freedom } from "./freedom.ts";
import type { HoldingCard } from "./holding.ts";
import type { Json } from "./json.ts";

/** The kinds of holding card (6.2, postcards design 8.1): blank is "Screens off"; plain, joke and quote draw from the pack's list. */
export type HoldKind = "blank" | "plain" | "joke" | "quote";
export const HOLD_KINDS: readonly HoldKind[] = ["blank", "plain", "joke", "quote"];
/**
 * What a held screen shows behind the card (postcards design 8.2 and 8.10, PC5): nothing (today), one postcard (a
 * campaign bookmark that is a postcard, or a postcard from outside), or postcards in turn from a set ("base" is the
 * universe's default set, "campaign" the campaign's own, else a set's id). It sits on the held card, not on the hold's
 * source, so a hold still wins over every layer and nothing of what the screen showed travels.
 */
export type HoldGround = "none" | { bookmark: string } | { postcard: Json } | { set: string };
/**
 * A holding card: a kind, or words typed now ("Incoming transmission…", a transmission card); either may carry a
 * ground. The plain kinds stay bare strings, so older boards and playbooks read as they did.
 */
export type HoldCard = HoldKind | { text: string; ground?: HoldGround } | { kind: HoldKind; ground: HoldGround };

/** The card's kind, or null for typed words. */
export function holdKind(c: HoldCard): HoldKind | null {
  return typeof c === "string" ? c : "kind" in c ? c.kind : null;
}
/** The card's typed words, or null for a kind. */
export function holdText(c: HoldCard): string | null {
  return typeof c === "object" && "text" in c ? c.text : null;
}
/** The card's ground: "none" when it has none. */
export function holdGround(c: HoldCard): HoldGround {
  return typeof c === "object" && c.ground ? c.ground : "none";
}
/** The same card with another ground; "none" gives the bare card back. */
export function withGround(c: HoldCard, g: HoldGround): HoldCard {
  const text = holdText(c);
  if (text !== null) return g === "none" ? { text } : { text, ground: clone(g) };
  const kind = holdKind(c)!;
  return g === "none" ? kind : { kind, ground: clone(g) };
}
/** Another kind or other words with this card's ground kept (the line card's kind choice leaves the ground alone). */
export function withWords(c: HoldCard, next: HoldKind | { text: string }): HoldCard {
  return withGround(next, holdGround(c));
}
/** A ground read from a save or a pack: null when it is not one. */
export function holdGroundFrom(raw: unknown): HoldGround | null {
  if (raw === "none") return "none";
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.bookmark === "string" && r.bookmark) return { bookmark: r.bookmark };
  if (typeof r.set === "string" && r.set) return { set: r.set };
  if (r.postcard && typeof r.postcard === "object" && !Array.isArray(r.postcard)) return { postcard: clone(r.postcard as Json) };
  return null;
}
/** A holding card read from a save or a pack (a playbook's Hold step): null when it is not one. */
export function holdCardFrom(raw: unknown): HoldCard | null {
  if ((HOLD_KINDS as readonly unknown[]).includes(raw)) return raw as HoldKind;
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const g = r.ground === undefined ? "none" : (holdGroundFrom(r.ground) ?? "none");
  if (typeof r.text === "string") return withGround({ text: r.text }, g);
  if ((HOLD_KINDS as readonly unknown[]).includes(r.kind)) return withGround(r.kind as HoldKind, g);
  return null;
}

/** Where a line goes: every role, one role, or one screen. */
export type Dest = "everyone" | `role:${string}` | `screen:${string}`;

export interface Line {
  /** What this destination is sent. */
  source: Shown;
  /** Which source on the board it came from ("live", a preset's id), for drawing its line; absent: the table's opening. */
  from?: string;
  /** Held: the destination shows this card and nothing of the source (6.1). */
  held?: HoldCard;
  /** What this destination showed before this send, for "press again to go back" (5.4). Absent: nothing of its own. */
  before?: Line | null;
  /** Made only to hold a destination that had no line of its own: Release takes the line away again. */
  for_hold?: true;
}

/** A screen the board knows (the screen hello, section 11): its own id kept on its device, its name and its role. */
export interface BoardScreen {
  name: string;
  role: string;
  /** On the GM's own machine (a tab opened from here), so a camera may reach it later (section 10). */
  local?: boolean;
  /** A clean output link (PB8, design 9): a screen like any other, marked "Output". */
  output?: boolean;
}

export interface Board {
  /** Everyone layers over the set-up, top last (5.4). */
  over: Shown[];
  /** Which source each layer came from, beside `over`. */
  over_from?: string[];
  /** The floor ("everyone"), each role's own line and each screen's own line. */
  lines: Partial<Record<Dest, Line>>;
  screens: Record<string, BoardScreen>;
  /** Signal dial levels 0 to 1 by role or screen; a screen's own level wins over its role's (7.1). */
  signal: Partial<Record<Dest, number>>;
  /** Tonight's redirects (5.5): a send to the key role goes to the value role's screens. */
  redirects: Record<string, string>;
  /** Hold all (6.1): every destination shows this card; lines held before stay held after Release all. */
  all?: HoldCard;
  /**
   * How much of each screen is the player's (PV1, what players see design 4.2; it replaced 5.3's Theirs and Read only):
   * Watch, Look, Adjust or Roam. A screen's own stop wins over its role's, a role's over Everyone's; Adjust when none
   * is set.
   */
  freedom?: Partial<Record<Dest, Freedom>>;
  /** The destination the GM is driving, at Watch until let go: as the GM moves, it follows (5.3). */
  driving?: Dest;
  /** How many sends each destination has had tonight (CN1): the same place sent twice is two sends, and a screen that has gone to a tab of its own comes back for the second. */
  sent?: Partial<Record<Dest, number>>;
  /** A preset that set the whole board at once (CN1), and the board it took the place of. */
  staged?: { from: string; before: StagedBefore };
}
/** What a whole-board preset puts back. */
export type StagedBefore = Pick<Board, "over" | "over_from" | "lines" | "staged" | "sent">;

/** The board at the start of a share: the table sees `floor`, nothing else is set. */
export function emptyBoard(floor: Shown): Board {
  return { over: [], lines: { everyone: { source: clone(floor) } }, screens: {}, signal: {}, redirects: {} };
}

/** Today's wire value read as a source: `{off: true}` is a blank hold. */
export function sourceOf(s: Shown): { source: Shown; held?: HoldCard } {
  return "off" in s ? { source: { off: true }, held: "blank" } : { source: clone(s) };
}

/**
 * A board from the state a share had before the Switchboard (the table's `shown` and each seat's own `shown`), so an
 * older session or a reopened one carries on where it was.
 */
export function upgradeBoard(table: Shown, seats: readonly { id: string; shown?: Shown }[]): Board {
  const t = sourceOf(table);
  const b: Board = { over: [], lines: { everyone: { source: t.source, ...(t.held ? { held: t.held } : {}) } }, screens: {}, signal: {}, redirects: {} };
  for (const s of seats) {
    if (!s.shown) continue;
    const o = sourceOf(s.shown);
    b.lines[`role:${s.id}`] = { source: o.source, ...(o.held ? { held: o.held } : {}), before: null };
  }
  return b;
}

const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;

/** Where a send to `dest` really lands tonight: a redirected role's sends go to the role it is on (5.5). */
export function landing(b: Board, dest: Dest): Dest {
  if (!dest.startsWith("role:")) return dest;
  let role = dest.slice(5);
  const seen = new Set<string>();
  while (b.redirects[role] && !seen.has(role)) (seen.add(role), (role = b.redirects[role]!));
  return `role:${role}`;
}

/** Whether any role or screen has a line of its own. */
const hasOwn = (b: Board) => Object.keys(b.lines).some((k) => k !== "everyone");

/**
 * Send `source` to `dest` (2, 5.4). To Everyone: when no role or screen has its own line and no layer is on, it is the
 * floor; otherwise a layer over the set-up that Lift takes off. To a role or a screen: its own line, keeping what it
 * had so pressing again goes back. A held line takes the new source and stays held (6.1: the line shows what waits).
 */
export function send(b: Board, dest: Dest, source: Shown, from?: string): Board {
  const n = clone(b);
  const to = landing(n, dest);
  const src = clone(source);
  const tag = from ? { from } : {};
  n.sent = { ...n.sent, [to]: (n.sent?.[to] ?? 0) + 1 };
  if (to === "everyone") {
    if (!n.over.length && !hasOwn(n)) {
      const was = n.lines.everyone;
      n.lines.everyone = { source: src, ...tag, ...(was?.held ? { held: was.held } : {}), before: was ? { source: was.source, ...(was.from ? { from: was.from } : {}) } : null };
    } else (n.over.push(src), (n.over_from ??= []).push(from ?? ""));
    return n;
  }
  const was = n.lines[to];
  const prior = was && !was.for_hold ? { source: was.source, ...(was.from ? { from: was.from } : {}), ...(was.before !== undefined ? { before: was.before } : {}) } : null;
  n.lines[to] = { source: src, ...tag, ...(was?.held ? { held: was.held } : {}), before: prior };
  return n;
}

/** How many whole-board presets deep "press again" goes back. */
const STAGED_MOST = 4;
/**
 * Set every screen at once (CN1): `lines` is what Everyone and each role show; a role left out goes with Everyone, and
 * layers and screens' own lines come off. The board it replaces is kept for `unstage`.
 */
export function stage(b: Board, lines: Partial<Record<Dest, Line>>, from: string): Board {
  const n = clone(b);
  const was = n.staged?.from === from && stagedUp(n, from) ? n.staged.before : before(n);
  const everyone = lines.everyone ?? n.lines.everyone;
  delete n.over_from;
  return { ...n, over: [], lines: { ...clone(lines), ...(everyone ? { everyone: clone(everyone) } : {}) }, sent: { ...n.sent, everyone: (n.sent?.everyone ?? 0) + 1 }, staged: { from, before: was } };
}
function before(b: Board): StagedBefore {
  const cut = (s: Board["staged"], depth: number): Board["staged"] => {
    if (!s || depth <= 0) return undefined;
    const deeper = cut(s.before.staged, depth - 1);
    const { staged: _s, ...rest } = s.before;
    return { from: s.from, before: { ...rest, ...(deeper ? { staged: deeper } : {}) } };
  };
  const staged = cut(b.staged, STAGED_MOST - 1);
  return { over: b.over, ...(b.over_from ? { over_from: b.over_from } : {}), lines: b.lines, ...(b.sent ? { sent: b.sent } : {}), ...(staged ? { staged } : {}) };
}
/** Is the board still as that preset set it: nothing sent, held or lifted since. */
export function stagedUp(b: Board, from: string): boolean {
  return b.staged?.from === from && !b.over.length && Object.values(b.lines).every((l) => !l || l.from === from);
}
/** Put back the board a whole-board preset replaced. */
export function unstage(b: Board): Board {
  if (!b.staged) return b;
  const { staged, over_from: _o, sent: _n, ...rest } = clone(b);
  return { ...rest, ...staged!.before };
}

/** Take the top Everyone layer off (5.4): every screen returns to what it had. */
export function lift(b: Board): Board {
  const n = clone(b);
  n.over.pop();
  n.over_from?.pop();
  return n;
}

/**
 * Go back one send on `dest` (a fired preset pressed again, or Back on a line card): it shows what it had before; a
 * line with nothing before it goes, and the destination follows its role or the table again.
 */
export function back(b: Board, dest: Dest): Board {
  const n = clone(b);
  const to = landing(n, dest);
  const line = n.lines[to];
  if (!line) return n;
  if (line.before) n.lines[to] = { ...line.before, ...(line.held ? { held: line.held } : {}) };
  else if (to !== "everyone") delete n.lines[to];
  return n;
}

/** Drop a screen's or a role's own line at once ("Back with Bridge", "Back with the table"). */
export function rejoin(b: Board, dest: Exclude<Dest, "everyone">): Board {
  const n = clone(b);
  delete n.lines[dest];
  return n;
}

/**
 * Hold `dest` (6.1): it shows `card` and nothing of its source. A destination with no line of its own is given one
 * holding what it showed, so releasing it gives that back.
 */
export function hold(b: Board, dest: Dest, card: HoldCard, seats: readonly string[] = []): Board {
  const n = clone(b);
  const to = landing(n, dest);
  const line = n.lines[to];
  if (line) line.held = card;
  else {
    const role = to.startsWith("role:") ? to.slice(5) : to.startsWith("screen:") ? (n.screens[to.slice(7)]?.role ?? seats[0] ?? "table") : null;
    const showing = role ? underneath(n, role, to.startsWith("screen:") ? to.slice(7) : undefined) : { off: true as const };
    n.lines[to] = { source: showing, held: card, before: null, for_hold: true };
  }
  return n;
}

/** Release `dest`: it shows its source again, the latest one, once (6.1). */
export function release(b: Board, dest: Dest): Board {
  const n = clone(b);
  const to = landing(n, dest);
  const line = n.lines[to];
  if (!line) return n;
  delete line.held;
  // A line made only to hold goes again: the destination follows its role or the table, as it did.
  if (to !== "everyone" && line.for_hold) delete n.lines[to];
  return n;
}

/** Hold everything (6.1, key H); Release all puts each line back as it was, lines held before staying held. */
export function holdAll(b: Board, card: HoldCard): Board {
  return { ...clone(b), all: card };
}
export function releaseAll(b: Board): Board {
  const n = clone(b);
  delete n.all;
  return n;
}

/** A screen says hello (section 11): known screens keep the role the GM gave them; new ones get the role they asked for. */
export function screenHello(b: Board, id: string, hello: { name: string; role: string; local?: boolean; output?: boolean }): Board {
  const n = clone(b);
  const had = n.screens[id];
  n.screens[id] = { name: hello.name || had?.name || "Screen", role: had?.role ?? hello.role, ...(hello.local ? { local: true } : {}), ...(hello.output ? { output: true } : {}) };
  return n;
}

/** Move a screen to another role (drag onto a role's heading). Its own line, if any, goes with it. */
export function moveScreen(b: Board, id: string, role: string): Board {
  const n = clone(b);
  const s = n.screens[id];
  if (s) s.role = role;
  return n;
}

/** Swap two screens' roles (drag one onto the other). */
export function swapScreens(b: Board, a: string, c: string): Board {
  const n = clone(b);
  const x = n.screens[a];
  const y = n.screens[c];
  if (x && y) [x.role, y.role] = [y.role, x.role];
  return n;
}

/** Redirect a role's sends to another role's screens tonight (5.5); null puts it back. */
export function redirect(b: Board, role: string, to: string | null): Board {
  const n = clone(b);
  if (to && to !== role) n.redirects[role] = to;
  else delete n.redirects[role];
  return n;
}

/** Turn a signal dial (7.1); 0 removes it. */
export function setSignal(b: Board, dest: Dest, level: number): Board {
  const n = clone(b);
  const v = Math.max(0, Math.min(1, level));
  if (v > 0) n.signal[dest] = v;
  else delete n.signal[dest];
  return n;
}

/** What a role (or one of its screens) shows beneath any hold: Everyone's top layer, its own line, its role's, the floor. */
function underneath(b: Board, role: string, screen?: string): Shown {
  const top = b.over[b.over.length - 1];
  if (top) return clone(top);
  const own = (screen ? b.lines[`screen:${screen}`] : undefined) ?? b.lines[`role:${role}`] ?? b.lines.everyone;
  return own ? clone(own.source) : { off: true };
}

/** What a destination shows, as the wire carries it: a hold wins over everything, then layers, lines and the floor. */
export interface Showing {
  shown: Shown;
  /** Held: the card to draw (the shown value is then `{off: true}`, so nothing of the source travels). */
  held?: HoldCard;
}

/**
 * What a role's screens show, or one screen when `screen` is given (5.1, 6.1). A hold never lets its source through:
 * the shown value is then `{off: true}` and the card travels beside it.
 */
export function resolve(b: Board, role: string, screen?: string): Showing {
  const held = b.all ?? (screen ? b.lines[`screen:${screen}`]?.held : undefined) ?? b.lines[`role:${role}`]?.held ?? b.lines.everyone?.held;
  if (held) return { shown: { off: true }, held };
  return { shown: underneath(b, role, screen) };
}

/** How much of a screen is the player's (PV1): its own stop, else its role's, else Everyone's; Adjust when none is set. */
export function freedomOf(b: Board, role: string, screen?: string): Freedom {
  return (screen ? b.freedom?.[`screen:${screen}`] : undefined) ?? (role ? b.freedom?.[`role:${role}`] : undefined) ?? b.freedom?.everyone ?? DEFAULT_FREEDOM;
}

/**
 * Set the dial on `dest`. A role's heading moves all its screens (their own stops go); Everyone moves every role and
 * screen. One screen may differ from its role. Turning a driven destination off Watch lets go of it.
 */
export function setFreedom(b: Board, dest: Dest, stop: Freedom): Board {
  const n = clone(b);
  const f: Partial<Record<Dest, Freedom>> = { ...(n.freedom ?? {}) };
  const under = (k: Dest) => dest === "everyone" || (dest.startsWith("role:") && k.startsWith("screen:") && n.screens[k.slice(7)]?.role === dest.slice(5));
  for (const k of Object.keys(f) as Dest[]) if (k !== dest && under(k)) delete f[k];
  delete f[dest];
  if (dest.startsWith("screen:")) {
    // Only a screen that differs from its role keeps a stop of its own.
    const role = n.screens[dest.slice(7)]?.role ?? "";
    if (freedomOf({ ...n, freedom: f }, role) !== stop) f[dest] = stop;
  } else if (dest === "everyone" ? stop !== DEFAULT_FREEDOM : freedomOf({ ...n, freedom: f }, "") !== stop) f[dest] = stop;
  n.freedom = f;
  if (n.driving && stop !== "watch" && (n.driving === dest || under(n.driving))) delete n.driving;
  return n;
}

/** Start driving a destination (it goes to Watch), or let go with null (it stays at Watch until the GM turns the dial). */
export function drive(b: Board, dest: Dest | null): Board {
  const n = dest ? setFreedom(b, dest, "watch") : clone(b);
  if (dest) n.driving = dest;
  else delete n.driving;
  return n;
}

/**
 * Where the GM is now goes to the driven destination (5.3): its line takes `live` without a new history step. On
 * Everyone it is the top layer when one is on, else the floor.
 */
export function driveTo(b: Board, live: Shown): Board {
  const dest = b.driving;
  if (!dest) return b;
  const n = clone(b);
  const src = clone(live);
  if (dest === "everyone" && n.over.length) n.over[n.over.length - 1] = src;
  else {
    const line = n.lines[dest];
    n.lines[dest] = line ? { ...line, source: src, from: "live" } : { source: src, from: "live", before: null };
  }
  return n;
}

/** The signal level a screen shows: its own dial, else its role's (7.1). */
export function signalOf(b: Board, role: string, screen?: string): number {
  return (screen ? b.signal[`screen:${screen}`] : undefined) ?? b.signal[`role:${role}`] ?? 0;
}

/**
 * The board's own undo history (5.4): tonight's changes to what screens show, not saved. Reveals are not on it (the
 * eye takes those back). `do` records the board before a change; Undo and Redo step through.
 */
export class BoardHistory {
  #past: Board[] = [];
  #future: Board[] = [];
  board: Board;
  readonly limit: number;
  constructor(board: Board, limit = 100) {
    this.board = board;
    this.limit = limit;
  }
  do(next: Board): Board {
    this.#past.push(this.board);
    if (this.#past.length > this.limit) this.#past.shift();
    this.#future = [];
    return (this.board = next);
  }
  get canUndo(): boolean {
    return this.#past.length > 0;
  }
  get canRedo(): boolean {
    return this.#future.length > 0;
  }
  undo(): Board {
    const prev = this.#past.pop();
    if (!prev) return this.board;
    this.#future.push(this.board);
    return (this.board = prev);
  }
  redo(): Board {
    const next = this.#future.pop();
    if (!next) return this.board;
    this.#past.push(this.board);
    return (this.board = next);
  }
}

/**
 * The words a holding card shows, with no pack to hand: the shell passes a `CardDeck` (holding.ts) built from the
 * stack's `sse.holding-cards/1` instead (PB5), so these fixed words are only the last resort.
 */
export function cardWords(card: HoldCard, pick: (kind: "plain" | "joke" | "quote") => string = () => "Stand by"): string {
  const text = holdText(card);
  if (text !== null) return text;
  const kind = holdKind(card)!;
  return kind === "blank" ? "" : pick(kind);
}

/** A held card's words as a deck gives them: the words, and who said them for a quote. */
export interface HeldWords {
  card: string;
  by?: string;
}

/**
 * What goes on the wire for the board (the host state's `shown`, each seat's `shown` and each known screen's own): the
 * same `Shown` players' screens already read. A held destination gets `{off: true, card}` and nothing of its source.
 * `words` turns a card into its words once per change, so every screen of a role shows the same joke. `ground` gives
 * a held card's picture for one role (PC5): the role's knowledge decides, so it is asked per role ("" is the table).
 */
export function boardWire(
  b: Board,
  roles: readonly string[],
  words: (card: HoldCard) => string | HeldWords = (c) => cardWords(c),
  ground?: (card: HoldCard, role: string) => HeldGround | null,
  audience: (role: string) => string = () => "everyone",
): { shown: Shown; roles: Record<string, Shown>; screens: Record<string, Shown> } {
  const said = new Map<string, HeldWords>();
  const grounds = new Map<string, HeldGround | null>();
  const wire = (r: Showing, stop: Freedom, role: string): Shown => {
    if (!r.held) {
      if (!("scope" in r.shown)) return r.shown;
      // The dial travels with the place; Adjust, the default, is left unsaid. A photograph goes only where it may (PV2).
      const { freedom: _sent, ...place } = r.shown;
      return photoFor(stop === DEFAULT_FREEDOM ? place : { ...place, freedom: stop }, audience(role));
    }
    const key = JSON.stringify(r.held);
    if (!said.has(key)) {
      const w = words(r.held);
      said.set(key, typeof w === "string" ? { card: w } : w);
    }
    const w = said.get(key)!;
    const kind = holdKind(r.held);
    let g: HeldGround | null = null;
    if (ground && holdGround(r.held) !== "none") {
      const gk = `${key}\u0000${role}`;
      if (!grounds.has(gk)) grounds.set(gk, ground(r.held, role));
      g = grounds.get(gk)!;
    }
    return { off: true, ...(w.card ? { card: w.card } : {}), ...(w.card && w.by ? { by: w.by } : {}), ...(w.card && (kind === "joke" || kind === "quote") ? { kind } : {}), ...(g ? { ground: g } : {}) };
  };
  const table = wire(resolve(b, ""), freedomOf(b, ""), "");
  const out: Record<string, Shown> = {};
  for (const role of roles) out[role] = wire(resolve(b, role), freedomOf(b, role), role);
  const screens: Record<string, Shown> = {};
  for (const [id, s] of Object.entries(b.screens)) screens[id] = wire(resolve(b, s.role, id), freedomOf(b, s.role, id), s.role);
  return { shown: table, roles: out, screens };
}

/**
 * The table as the Switchboard sees it (PB2): the board, the roles (seats), how many screens are connected, and the
 * ways to change it. The shell makes one from its share and puts it on the workspace (`Workspace.table`), so the
 * Switchboard view needs nothing else of the shell.
 */
export interface TablePort {
  readonly state: {
    board: Board;
    /** `audience` is the role's own, who a reveal to it is told to; `also` the other roles its screen plays (CN2), by id. */
    roles: readonly { id: string; label: string; sealed: boolean; audience?: string; also?: readonly string[] }[];
    /** Screens connected now (players' pages that said hello and have not gone). */
    players: number;
    /** The players' link once on air, else null. */
    link: string | null;
    can_undo: boolean;
    can_redo: boolean;
    /** Players' requests waiting for the GM. */
    waiting: number;
    /** By destination, why its screens get less than was sent, in words (players-see.ts `playersGet`); absent when all of it arrives. */
    gets?: Readonly<Record<string, string>>;
    /** By destination, the press that puts it right (players-see.ts `sendFix`), where there is one. */
    fixes?: Readonly<Record<string, import("./players-see.ts").SendFix>>;
    /** The holding cards on the stack (PB5, holding.ts), for the line card's choices. */
    cards?: readonly HoldingCard[];
    /** What the players' room would not pass, in words (p2p.ts HostState.problem); absent when all got through. */
    problem?: string;
    /** A travelogue on air waiting for Play (TL5): its name and a light per screen (travelogue.ts `readyLights`). */
    travel?: { title: string; lights: readonly import("./travelogue.ts").ReadyLight[] };
  };
  act(f: (b: Board) => Board): void;
  undo(): void;
  redo(): void;
  /** Go on air (share), showing the table the live view; returns the players' link. */
  start(): string;
  /** Join links for a role: one per screen document it opens. */
  links(role: string): { screen: string | null; href: string }[];
  /** The live source: where the GM is now, as the table would be sent it. */
  live(): Shown;
  /** How the live source goes to players, in words (PV2, players-reach.ts `reachWords`): live, a photograph, or not sent. */
  goes?(): string;
  /**
   * The GM's own view as a photograph in Live (PV2): an instrument that does not draw through See as yet, or a GM seen
   * as themselves. "held" goes to no player; the GM may let it go, warned that it may show what only the GM knows.
   */
  own?: { state(): "none" | "held" | "shown"; set(on: boolean): void };
  /** Play the travelogue on air (TL5): every screen starts it together. */
  play?(): void;
  /** The roles themselves, for the role card (PB7). Absent: the board can route but not change roles. */
  seats?: SeatPort;
  /** What waits on each console entry, by its id (console.ts): things its role has not been told of. */
  waits?(): Readonly<Record<string, readonly import("./console.ts").Waiting[]>>;
}

/** What the role card needs of the table (PB7): the seat plan and the ways to change it. */
export interface SeatPort {
  plan(): import("./seats.ts").SeatPlan;
  /** Fog of war is on offer only when the campaign's data views have one that shows nothing. */
  fog(): { starts_with: string; discovered_view: string } | null;
  add(o: Parameters<typeof import("./seats.ts").addSeat>[1]): Promise<string | null>;
  update(id: string, change: import("./seats.ts").SeatChange): void;
  remove(id: string): void;
  /** Quick overrides, live and never saved ("Hide labels"). */
  setLive(id: string, live: Record<string, boolean>): void;
  /** Mark a body discovered by a fog-of-war audience, or take it back. */
  discover(audience: string, address: string, known: boolean): Promise<string | null>;
  /** The addresses a fog-of-war audience has discovered, read from the kernel's scene for it. */
  discovered(audience: string): Promise<string[]>;
  /** The bodies a discovery can be marked on (the system in view). */
  bodies(): readonly { address: string; label: string }[];
  /** Players' requests waiting, by seat. */
  requests(): readonly { id: string; from: string; seat: string; words: string }[];
  answer(id: string, from: string, approve: boolean): Promise<void>;
}
