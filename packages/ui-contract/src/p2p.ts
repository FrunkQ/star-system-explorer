// Peer-to-peer play (V4, H9.2). The GM is the single writer. Over a hub (one
// room: same-browser BroadcastChannel, or WebRTC data channels joined through
// the v4 Worker) the GM sends the run manifest (universe, opening packs,
// kernel and app versions), every authored event as it happens (the intent it
// applied, its event id and the state hash after it), the session clock, the
// data views the players' screens may use, and a heartbeat with the state
// hash. Players run the same kernel (Class A, bit-exact) and replay each
// intent locally, so their state hash matches the GM's at every step. A
// player whose versions differ is told to reload; one whose hash differs asks
// for a snapshot and rebuilds; when the GM goes quiet, the player's views go
// read-only on the last state with a banner.
//
// Nothing here measures wall-clock time itself: the host passes `now()`.
import { APPLIED, GRANT_VIEWS, REOPENED, REPLAY, type Session } from "./session.ts";
import { checkIntent, type Intent } from "./intent.ts";
import { audienceOf, type Seat, type Shown } from "./seat.ts";
import type { PlayerScene } from "./player-scene.ts";
import type { Json } from "./json.ts";
import { readOldScreens, type OldScreens } from "./tube.ts";
import { publicExport } from "./campaign.ts";
import { EVERYONE, audienceList, sees } from "./access.ts";
import { gunzipText, gzipText } from "./zip.ts";
import { fromBase64, toBase64 } from "./chronicle-pack.ts";

export const P2P_PROTOCOL = "sse.p2p/1";
/** The shortest gap between two manifests to one screen (GmHost), so asking again cannot keep the GM busy. */
export const MANIFEST_GAP_MS = 1000;
/** Requests one screen may have waiting for the GM at once; more are declined, said, until some are answered. */
export const MAX_WAITING_PER_SCREEN = 20;

/**
 * The GM's peer id in every room. Players take the universe's changes (manifest, events, state, beats, answers) only
 * from it; the relay stamps `from` from the socket (worker/index.js), and every hub here stamps it too.
 */
export const GM_PEER = "gm";

/** One authored event as it travels: the intent the GM applied and what the kernel said. */
export interface LogEntry {
  seq: number;
  /** Absent when `withheld`. */
  intent?: Intent;
  event_id: string;
  state_hash: string;
  /**
   * A change this screen's seat may not see (a GM note, or a note, holding or link for another audience: the one
   * permission check, access.ts `sees`). It sits in the campaign record, outside the universe's state hash, so the
   * screen skips it and the hash still agrees.
   */
  withheld?: true;
}

export type { Shown } from "./seat.ts";

export interface Manifest {
  protocol: typeof P2P_PROTOCOL;
  /** One GM session; a new id means a new run (players start again). */
  run: string;
  /** The GM's kernel build id (the wasm's SHA-256; `kernelVersion`): a player's kernel must be the same build. */
  kernel: string;
  /** The GM kernel's generator epoch (which universe a seed makes); absent from a kernel older than epochs. */
  epoch?: number;
  app: string;
  universe: { id: string; seed: string };
  /** The packs the GM opened with, bottom to top (later stack changes travel as events). */
  packs: unknown[];
  /**
   * A kept campaign the GM reopened before recording began (kernel
   * `export_chronicle`): a player's screen imports it first, then replays the
   * log. Ordinary seats only; a sealed seat never gets the manifest. The GM
   * campaign record is stripped (publicExport): it never goes on the manifest.
   */
  opening_export?: Json;
  log: LogEntry[];
  /** State hash after the last entry (or after opening, with no entries). */
  state_hash: string;
  clock_yr: number;
  /** The campaign's date in its own calendar, worded on the GM's machine (UF5): players read it, and never move it. */
  clock_words?: string;
  /** The campaign's date in seconds and how fast it runs (clock.ts), so a screen's own kernel places ships and worlds by it. */
  clock?: import("./clock.ts").TableClock;
  data_views: string[];
  /** The seats this screen may know of: its own (V5: what it may ask for; the table is "table"). */
  seats: Seat[];
  /** The seat the GM's machine joined this screen as (its link's seat when the link's key held, else the table). */
  you?: string;
  /** What the table is shown; absent on a session from before it (the screen's own scope then). */
  shown?: Shown;
  /** The party's ship and where it is (travel's `PartyShip`): the table always knows it. */
  party?: Json;
  /** What each screen alone is shown (Switchboard), by the screen's own id; absent: its seat's, else the table's. */
  screens?: Record<string, Shown>;
  /** The layouts the GM made (PB13): screen documents a seat or a send may name by id; absent: only the shipped ones. */
  layouts?: Json[];
  /** How the campaign's old screens look (tube.ts); absent: the usual green and red. */
  old_screens?: OldScreens;
}

export type Wire =
  /** `screen` (Switchboard, PB1): the screen's own id kept on its device, its name, and the role (seat) it would like. */
  /** A screen's hello goes to the GM's machine only (`to`): it carries the seat's key, which no other screen may read. */
  | { t: "hello"; from: string; to?: string; protocol: string; seat?: string; screen?: ScreenHello; key?: string }
  | { t: "manifest"; to: string; manifest: Manifest }
  | { t: "event"; run: string; to?: string; entry: LogEntry }
  /** Session state for screens: the clock, the data views granted, and (V10) the seats when the GM changes them. */
  | { t: "state"; run: string; to?: string; clock_yr: number; clock_words?: string; clock?: import("./clock.ts").TableClock; data_views: string[]; seats?: Seat[]; shown?: Shown; party?: Json | null; screens?: Record<string, Shown>; layouts?: Json[]; old_screens?: OldScreens }
  | { t: "beat"; run: string; seq: number; state_hash: string }
  | { t: "snapshot"; from: string; to?: string }
  | { t: "bye"; run: string }
  /** V5: a player's request, by seat; it becomes an event only if the GM approves it. */
  | { t: "request"; run: string; from: string; to?: string; seat: string; id: string; intent: Intent }
  | { t: "answer"; run: string; to: string; id: string; status: "approved" | "declined"; reason?: string; event_id?: string }
  /** V10 sealed seat: what joining gives, with no seed, packs or log. */
  | { t: "sealed"; to: string; sealed: SealedManifest }
  /** V10 sealed seat: a finished, filtered scene built on the GM's machine. */
  | { t: "scene"; run: string; seq: number; scene: PlayerScene; scene_hash: string; clock_yr: number; held?: string; old_screens?: OldScreens }
  /** A screen's word on a travelogue it was sent (TL5): getting its levels ready, ready, or could not; `key` names the send (`travelKey`). To the GM's machine only. */
  | { t: "ready"; from: string; to?: string; screen: string; key: string; state: "getting" | "ready" | "failed" }
  /** The room would not pass a message this screen sent (worker/index.js says why): never dropped in silence. */
  | { t: "refused"; reason: string }
  /** A message split into parts (`splitWire`) arrived incomplete: the receiver asks again rather than wait for ever. */
  | { t: "broken"; reason: string };

/**
 * The relay room passes one message of at most four million characters (worker/index.js `MAX_BYTES`), and an opening
 * handover is bigger as soon as a large pack is stacked (Sol today alone is 5.4 million: the room dropped it and the
 * player was never told, 6 Dec 2026). So the relay sends any longer message as parts of PART_CHARS, in order on its one
 * socket, and the receiver joins them again (`partJoiner`). Each part keeps the message's `to`, so the room still sends
 * an addressed message to its one peer.
 */
export const PART_CHARS = 256 * 1024;
/**
 * A part is at most this long on the wire: its slice of text is written inside a JSON string, where a quote or a
 * backslash takes two characters. Half a mebibyte, well inside the room's four million and Cloudflare's own limit.
 */
export const PART_WIRE_MAX = 2 * PART_CHARS + 256;
/** Parts a receiver holds for one message before giving it up: 1024 parts, a message of 256 million characters. */
export const MAX_PARTS = 1024;

interface Part {
  t: "part";
  id: string;
  i: number;
  n: number;
  to?: string;
  /** The joined data is the message gzipped, as base64 (`wireOut`). */
  z?: true;
  data: string;
}

/**
 * One message's text as it goes to the room: itself when it fits, else its parts, each a message of its own. With
 * `zipped`, `data` is the gzipped message as base64 and `to` is given by the caller: it always goes as parts, marked.
 */
export function splitWire(text: string, id: string, zipped?: { to?: string }): string[] {
  if (!zipped && text.length <= PART_CHARS) return [text];
  const n = Math.max(1, Math.ceil(text.length / PART_CHARS));
  if (n > MAX_PARTS) throw new Error(`a message of ${text.length} characters is past what the room carries (${MAX_PARTS * PART_CHARS})`);
  const to = zipped ? zipped.to : (JSON.parse(text) as { to?: unknown }).to;
  const out: string[] = [];
  for (let i = 0; i < n; i++) out.push(JSON.stringify({ t: "part", id, i, n, ...(typeof to === "string" ? { to } : {}), ...(zipped ? { z: true as const } : {}), data: text.slice(i * PART_CHARS, (i + 1) * PART_CHARS) } satisfies Part));
  return out;
}

/**
 * A message as it goes to the room, zipped when it is long (save size, 6 Dec 2026: packs and saves travel zipped). A
 * message past ZIP_ABOVE characters is gzipped and sent as marked parts of its base64; a pack's text zips about ten to
 * one, so the opening handover with Sol today stacked goes as three parts, not twenty-two. Shorter messages go as
 * they are: zipping a heartbeat costs more than it saves.
 */
export const ZIP_ABOVE = 64 * 1024;
export async function wireOut(m: Wire, id: string): Promise<string[]> {
  const text = JSON.stringify(m);
  if (text.length <= ZIP_ABOVE) return splitWire(text, id);
  const to = (m as { to?: unknown }).to;
  return splitWire(toBase64(await gzipText(text)), id, typeof to === "string" ? { to } : {});
}

/**
 * Joins parts back into messages, per sender. Hand it every message as it arrives: a whole message comes back as its
 * text, a part that completes one comes back as the joined text, a part in the middle as null, and parts that cannot
 * make a message (one missing, out of order, too many) as a `broken` reason.
 */
export function partJoiner(): (m: { t?: unknown; from?: unknown }, raw: string) => { text: string; z?: true } | { broken: string } | null {
  const open = new Map<string, { id: string; n: number; z: boolean; parts: string[] }>();
  return (m, raw) => {
    if (m.t !== "part") return { text: raw };
    const p = m as unknown as Part & { from?: string };
    const key = String(p.from ?? "");
    const have = open.get(key);
    if (p.i === 0) {
      if (!Number.isInteger(p.n) || p.n < 1 || p.n > MAX_PARTS) return { broken: `a message in ${String(p.n)} parts is past what the room carries` };
      if (have) open.delete(key);
      open.set(key, { id: p.id, n: p.n, z: p.z === true, parts: [p.data] });
    } else if (!have || have.id !== p.id || have.parts.length !== p.i) {
      open.delete(key);
      return { broken: `part ${p.i + 1} of a message arrived without the parts before it` };
    } else have.parts.push(p.data);
    const cur = open.get(key)!;
    if (cur.parts.length < cur.n) return have && p.i === 0 ? { broken: "a message was cut off by the next" } : null;
    open.delete(key);
    return cur.z ? { text: cur.parts.join(""), z: true } : { text: cur.parts.join("") };
  };
}

/** A screen saying hello (Switchboard, PB1): kept on its device, so it comes back as the same screen. */
export interface ScreenHello {
  id: string;
  name: string;
  /** The seat (role) its link named, or the one it had last time. */
  role: string;
  /** A clean output (PB8, `?clean=1`): no controls, fixed 16:9, for a stream. Marked "Output" on the board. */
  output?: boolean;
  /** A window the GM opened on one of their own displays (PB9, `?local=1`). Marked "this computer" on the board. */
  local?: boolean;
}

/** What a sealed seat's screen receives on joining: never the seed, the packs or the event log. */
export interface SealedManifest {
  protocol: string;
  run: string;
  app: string;
  seat: Seat;
  /** Data views the seat's screens may name (the GM still builds every scene). */
  data_views: string[];
  seq: number;
  scene: PlayerScene;
  scene_hash: string;
  clock_yr: number;
  /** Held (Switchboard): the card's words ("" for blank); the scene is then empty, so nothing of a place is on the device. */
  held?: string;
  /** How the campaign's old screens look (tube.ts). */
  old_screens?: OldScreens;
}

/** A player's request as the GM sees it. */
export interface PlayerRequest {
  id: string;
  from: string;
  seat: string;
  intent: Intent;
}

/** A player's own request as that player sees it. */
export interface OwnRequest {
  id: string;
  intent: Intent;
  status: "waiting" | "approved" | "declined";
  reason?: string;
}

/** A room: every member hears every message (messages may name one recipient with `to`). */
export interface Hub {
  readonly id: string;
  send(m: Wire): void;
  onMessage(cb: (m: Wire) => void): () => void;
  /** Peers seen in the room (players); the GM host uses it for its count. */
  close(): void;
}

/** Two or more hubs wired together in memory (tests). */
export function memoryRoom(): { hub(id: string): Hub; drop(id: string): void; undrop(id: string): void } {
  const members = new Map<string, ((m: Wire) => void)[]>();
  const dropped = new Set<string>();
  const deliver = (from: string, m: Wire) => {
    if (dropped.has(from)) return;
    // As the relay does: `from` is stamped from the sender, and a message naming `to` reaches that one member.
    const copy = { ...(JSON.parse(JSON.stringify(m)) as object), from } as Wire;
    const to = (m as { to?: unknown }).to;
    for (const [id, cbs] of [...members.entries()]) if (id !== from && !dropped.has(id) && (typeof to !== "string" || to === id)) queueMicrotask(() => cbs.forEach((cb) => cb(copy)));
  };
  return {
    hub(id: string): Hub {
      members.set(id, []);
      return {
        id,
        send: (m) => deliver(id, m),
        onMessage(cb) {
          members.get(id)!.push(cb);
          return () => members.set(id, (members.get(id) ?? []).filter((x) => x !== cb));
        },
        close: () => void members.delete(id),
      };
    },
    drop: (id) => void dropped.add(id),
    undrop: (id) => void dropped.delete(id),
  };
}

/** Every window and screen of this browser in one room (multiscreen, role stations, tests). */
export function broadcastHub(room: string, id: string): Hub {
  const ch = new BroadcastChannel(`sse4.room.${room}`);
  return {
    id,
    // As the relay does: `from` is the sender's id, and a message naming `to` is for that one screen.
    send: (m) => ch.postMessage({ ...m, from: id }),
    onMessage(cb) {
      const f = (e: MessageEvent) => {
        const to = (e.data as { to?: unknown } | null)?.to;
        if (typeof to !== "string" || to === id) cb(e.data as Wire);
      };
      ch.addEventListener("message", f);
      return () => ch.removeEventListener("message", f);
    },
    close: () => ch.close(),
  };
}

/**
 * A room through the site's signalling Worker (worker/index.js): a WebSocket
 * to /signal/v1/<room> (the relay's version is in its path), relayed by the room's Durable Object, which stores
 * nothing. Reconnects with backoff; messages sent while closed wait.
 * `opened` settles true on the first connection, false if none within
 * `timeoutMs` (the caller may then use a same-browser room instead).
 */
/**
 * A fresh key for one screen's place in a relay room: the room keeps its hash, and refuses any other screen that
 * joins under the same id (the GM's `gm`, or a player screen's id, which the room's messages show to all).
 */
export function gmRoomKey(): string {
  const b = crypto.getRandomValues(new Uint8Array(24));
  return Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
}

export function relayHub(site: string, room: string, id: string, opts: { timeoutMs?: number; key?: string } = {}): Hub & { opened: Promise<boolean> } {
  const url = new URL(`signal/v1/${room}?peer=${encodeURIComponent(id)}`, site);
  // Every screen joins with a key of its own, kept for its reconnects (worker/index.js).
  url.searchParams.set("key", opts.key ?? gmRoomKey());
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
  const cbs: ((m: Wire) => void)[] = [];
  const waiting: string[] = [];
  const join = partJoiner();
  let sent = 0;
  // Zipping and unzipping take a moment and are asynchronous: each side keeps its own order in one chain, so messages
  // still go out, and are heard, in the order they were sent.
  let outgoing: Promise<void> = Promise.resolve();
  let incoming: Promise<void> = Promise.resolve();
  let ws: WebSocket | null = null;
  let closed = false;
  let delay = 500;
  let settle: (ok: boolean) => void = () => {};
  const opened = new Promise<boolean>((r) => (settle = r));
  const timer = setTimeout(() => settle(false), opts.timeoutMs ?? 4000);
  const connect = () => {
    if (closed) return;
    const s = new WebSocket(url);
    ws = s;
    s.onopen = () => {
      delay = 500;
      clearTimeout(timer);
      settle(true);
      for (const m of waiting.splice(0)) s.send(m);
    };
    s.onmessage = (e) => {
      let got: ReturnType<ReturnType<typeof partJoiner>>;
      let stamp: string | undefined;
      try {
        const raw = String(e.data);
        const outer = JSON.parse(raw) as { t?: unknown; from?: unknown };
        // Only the room itself may say a message was refused; the room stamps every screen's own messages with that
        // screen's id, so a screen cannot pass one off as the room's.
        if (outer.t === "refused" && outer.from !== "room") return;
        got = join(outer, raw);
        stamp = typeof outer.from === "string" ? outer.from : undefined;
      } catch {
        return; // not ours
      }
      if (!got) return;
      const g = got;
      const from = stamp;
      incoming = incoming.then(async () => {
        let m: Wire & { from?: string };
        try {
          m = ("broken" in g ? { t: "broken", reason: g.broken } : JSON.parse(g.z ? await gunzipText(fromBase64(g.text)) : g.text)) as Wire & { from?: string };
        } catch {
          m = { t: "broken", reason: "a zipped message could not be unzipped" };
        }
        // The room stamps `from` on what it passes; a message rejoined from parts takes its parts' stamp.
        if (from !== undefined && m && typeof m === "object") m.from = from;
        if (m && typeof m === "object" && typeof m.t === "string") cbs.forEach((cb) => cb(m));
      });
    };
    s.onclose = () => {
      ws = null;
      if (!closed) setTimeout(connect, (delay = Math.min(delay * 2, 15000)));
    };
  };
  connect();
  return {
    id,
    opened,
    send(m) {
      const at = `${id}.${++sent}`;
      outgoing = outgoing.then(async () => {
        let texts: string[];
        try {
          texts = await wireOut(m, at);
        } catch (e) {
          // Past even what parts carry: said, never dropped in silence.
          return cbs.forEach((cb) => cb({ t: "refused", reason: (e as Error).message }));
        }
        for (const text of texts) {
          if (ws && ws.readyState === 1) ws.send(text);
          else waiting.push(text);
        }
      });
    },
    onMessage(cb) {
      cbs.push(cb);
      return () => cbs.splice(cbs.indexOf(cb), 1);
    },
    close() {
      closed = true;
      clearTimeout(timer);
      ws?.close();
    },
  };
}

/** Several rooms as one (the GM serves this browser's screens and the relay at once). */
export function multiHub(id: string, hubs: Hub[]): Hub {
  return {
    id,
    send: (m) => hubs.forEach((h) => h.send(m)),
    onMessage(cb) {
      const offs = hubs.map((h) => h.onMessage(cb));
      return () => offs.forEach((f) => f());
    },
    close: () => hubs.forEach((h) => h.close()),
  };
}

/** Ops whose write carries an audience: a note, a holding, a link. Only these are ever withheld from a screen. */
const AUDIENCE_WRITES = ["add_note", "hold", "set_link"];

/**
 * May a screen that sees as `audience` be sent this log entry? Everything is, except a note, holding or link whose
 * audience it is not in (access.ts `sees`; the kernel writes one with no audience as the GM's). Those live in the
 * campaign record, outside the universe's state hash, so a screen that skips them stays in step.
 */
export function entryShown(e: LogEntry, audience: string): boolean {
  const i = e.intent as { kind?: string; op?: string; ask?: { audience?: unknown } } | undefined;
  if (!i || i.kind !== "write" || !AUDIENCE_WRITES.includes(String(i.op))) return true;
  return sees(audience, audienceList(i.ask?.audience ?? "gm"));
}

export interface HostState {
  run: string;
  seq: number;
  state_hash: string;
  players: number;
  requests: number;
  /** The last thing the room would not pass for the GM, in words (absent when all got through). */
  problem?: string;
}

/**
 * The GM side: records every intent the GM's session applies from the moment
 * it is made (make it right after opening, before entering any facts), and
 * serves players once a room is attached. `beat()` is called on a timer.
 */
export class GmHost {
  readonly #session: Session;
  /** Requests being judged in the kernel just now (from, id), so a repeat is not judged twice. */
  readonly #judging = new Set<string>();
  #hub: Hub | null = null;
  #base: Omit<Manifest, "log" | "state_hash" | "clock_yr" | "clock_words" | "clock" | "data_views" | "seats" | "shown" | "party" | "screens" | "layouts" | "old_screens">;
  /** How many times the GM reopened a kept campaign since this host began (each starts a new run). */
  #reopenings = 0;
  #screens: Record<string, Shown> = {};
  #layouts: Json[] = [];
  #oldScreens: OldScreens | undefined;
  #shown: Shown | undefined;
  #party: Json | undefined;
  readonly #log: LogEntry[] = [];
  #opening_hash: string;
  #clock: number;
  #clockWords = "";
  #clockTold: import("./clock.ts").TableClock | undefined;
  #views: string[];
  /** Each screen in the room and the seat the GM's machine joined it as (never what a later message names). */
  readonly #players = new Map<string, string>();
  /** Each seat's join key: a seat's link carries it, and a hello without it joins as the table. */
  readonly #keys = new Map<string, string>();
  readonly #off: (() => void)[] = [];
  readonly #seats: Seat[];
  readonly #requests: PlayerRequest[] = [];
  /** How to answer each request: through the room it came from (a sealed seat has its own). */
  readonly #replies = new Map<string, (w: Wire) => void>();
  #problem: string | undefined;
  onChange: (s: HostState) => void = () => {};
  /** A screen said hello with its id, name and wanted role (Switchboard). */
  onScreen: (s: ScreenHello) => void = () => {};
  /** A screen said how ready it is for the travelogue it was sent (TL5): the Switchboard's lights. */
  onReady: (r: { screen: string; key: string; state: "getting" | "ready" | "failed" }) => void = () => {};

  constructor(session: Session, hub: Hub | null, base: { run: string; kernel: string; epoch?: number; app: string; universe: { id: string; seed: string }; packs: unknown[]; opening_export?: Json; opening_hash: string; clock_yr?: number; data_views?: string[]; seats?: Seat[]; shown?: Shown }) {
    this.#session = session;
    this.#shown = base.shown ? structuredClone(base.shown) : undefined;
    this.#seats = structuredClone(base.seats ?? []);
    this.#hub = hub;
    this.#base = { protocol: P2P_PROTOCOL, run: base.run, kernel: base.kernel, ...(typeof base.epoch === "number" ? { epoch: base.epoch } : {}), app: base.app, universe: base.universe, packs: base.packs, ...(base.opening_export !== undefined ? { opening_export: publicExport(base.opening_export) } : {}) };
    this.#opening_hash = base.opening_hash;
    this.#clock = base.clock_yr ?? 0;
    this.#views = [...(base.data_views ?? [])];
    this.#off.push(
      session[APPLIED]((intent, r) => {
        const entry: LogEntry = { seq: this.#log.length + 1, intent: structuredClone(intent), event_id: r.event_id, state_hash: r.state_hash };
        this.#log.push(entry);
        this.#sendEntry(entry);
        this.#changed();
      }),
      // The GM put a kept campaign in place of the universe: a new run from it. Every player is sent the new manifest
      // (its own copy of the campaign and the stack in force now), so nobody keeps replaying onto the old universe.
      session[REOPENED]((doc) => void this.#reopen(doc)),
    );
    if (hub) this.attach(hub);
  }

  async #reopen(doc: Json) {
    const st = this.#session.stack();
    const packs = [...st.base, ...(st.campaign ? [st.campaign] : [])] as unknown[];
    this.#base = { ...this.#base, run: `${this.#base.run.replace(/~\d+$/, "")}~${++this.#reopenings}`, packs, opening_export: publicExport(doc) };
    this.#log.length = 0;
    this.#opening_hash = await this.#session.stateHash();
    for (const p of this.#players.keys()) this.#hub?.send({ t: "manifest", to: p, manifest: this.manifest(p) });
    this.#changed();
  }

  /** Start serving players in a room (more than one room may be attached in turn; the last one serves). */
  attach(hub: Hub) {
    this.#hub = hub;
    this.#off.push(
      hub.onMessage((m) => {
        if (m.t === "hello" || m.t === "snapshot") {
          // A sealed seat never gets the manifest (seed, packs, log), even if it finds the shared room.
          if (m.t === "hello" && m.seat && this.#seats.find((x) => x.id === m.seat)?.sealed) return;
          if (typeof m.from !== "string" || m.from === GM_PEER) return;
          // The seat this screen is, decided here once: its link's seat when the link's key holds, else the table.
          if (m.t === "hello" || !this.#players.has(m.from)) this.#players.set(m.from, m.t === "hello" ? this.#joinAs(m.seat, m.key) : "table");
          if (m.t === "hello" && m.screen && typeof m.screen.id === "string") this.onScreen({ id: m.screen.id, name: String(m.screen.name ?? ""), role: String(m.screen.role ?? m.seat ?? "table"), ...(m.screen.output === true ? { output: true } : {}), ...(m.screen.local === true ? { local: true } : {}) });
          this.#sendManifest(hub, m.from);
          this.#changed();
        } else if (m.t === "request" && m.run === this.#base.run) void this.#request(m);
        else if (m.t === "ready" && typeof m.screen === "string" && typeof m.key === "string" && (m.state === "getting" || m.state === "ready" || m.state === "failed")) this.onReady({ screen: m.screen, key: m.key, state: m.state });
        else if (m.t === "refused") {
          this.#problem = `The players' room would not pass a message: ${m.reason}`;
          this.#changed();
        }
      }),
    );
  }

  #changed() {
    this.onChange(this.state());
  }

  // A hello or snapshot makes the GM zip and send the whole manifest: one screen asking again and again could keep
  // the GM's machine busy. At most one manifest a second goes to a screen; asks in between are met by one more.
  readonly #manifestAt = new Map<string, number>();
  readonly #manifestDue = new Set<string>();
  #sendManifest(hub: Hub, to: string) {
    const wait = (this.#manifestAt.get(to) ?? -Infinity) + MANIFEST_GAP_MS - Date.now();
    if (wait <= 0) {
      this.#manifestAt.set(to, Date.now());
      return hub.send({ t: "manifest", to, manifest: this.manifest(to) });
    }
    if (this.#manifestDue.has(to)) return;
    this.#manifestDue.add(to);
    setTimeout(() => {
      this.#manifestDue.delete(to);
      if (this.#hub === hub) this.#sendManifest(hub, to);
    }, wait);
  }

  #answer(r: PlayerRequest, status: "approved" | "declined", extra: { reason?: string; event_id?: string } = {}) {
    const key = `${r.from}\u0000${r.id}`;
    const reply = this.#replies.get(key);
    this.#replies.delete(key);
    if (reply) return reply({ t: "answer", run: this.#base.run, to: r.from, id: r.id, status, ...extra });
    this.#hub?.send({ t: "answer", run: this.#base.run, to: r.from, id: r.id, status, ...extra });
  }

  /** A sealed room hands its requests here; answers go back through `reply`. */
  takeRequest(m: Extract<Wire, { t: "request" }>, reply: (w: Wire) => void) {
    if (m.run !== this.#base.run) return;
    if (!this.#requests.some((x) => x.from === m.from && x.id === m.id)) this.#replies.set(`${m.from}\u0000${m.id}`, reply);
    void this.#request(m, true);
  }

  /** The run id (a sealed room checks requests against it). */
  get run(): string {
    return this.#base.run;
  }

  /**
   * A player's request: checked against the seat the GM's machine joined that screen as (never the seat the request
   * names), then queued for the GM (never applied here). A sealed room hands over requests it has checked itself.
   */
  async #request(m: Extract<Wire, { t: "request" }>, sealed = false) {
    const joined = sealed ? m.seat : this.#players.get(m.from);
    if (!joined || joined !== m.seat) return this.#answer({ id: m.id, from: m.from, seat: m.seat, intent: m.intent }, "declined", { reason: joined ? `this screen joined as ${joined}, not ${m.seat}` : "this screen has not joined the session" });
    const r: PlayerRequest = { id: m.id, from: m.from, seat: joined, intent: m.intent };
    if (this.#requests.some((x) => x.from === r.from && x.id === r.id) || this.#judging.has(`${r.from}\n${r.id}`)) return;
    if (this.#requests.filter((x) => x.from === r.from).length >= MAX_WAITING_PER_SCREEN) return this.#answer(r, "declined", { reason: `this screen already has ${MAX_WAITING_PER_SCREEN} requests waiting for the game master` });
    const seat = this.#seats.find((x) => x.id === joined);
    if (!seat) return this.#answer(r, "declined", { reason: `no seat ${m.seat} in this session` });
    // The one intent rule, in the GM's kernel, for the seat this screen was bound to (never the one it names).
    this.#judging.add(`${r.from}\n${r.id}`);
    const d = await this.#session.judge(m.intent, seat).finally(() => this.#judging.delete(`${r.from}\n${r.id}`));
    if (d.action === "refuse") return this.#answer(r, "declined", { reason: d.reason });
    this.#requests.push(r);
    // V10: what the seat's auto-approve scopes cover is applied at once, through the GM's own session.
    if (d.action === "apply") return void this.approve(r.id, r.from);
    this.#changed();
  }

  /** Requests waiting for the GM, oldest first. */
  requests(): readonly PlayerRequest[] {
    return structuredClone(this.#requests);
  }

  /** The GM approves: the intent is applied through the GM's own session (and so travels to every player as an event). */
  async approve(id: string, from: string): Promise<void> {
    const i = this.#requests.findIndex((x) => x.id === id && x.from === from);
    if (i < 0) return;
    const [r] = this.#requests.splice(i, 1);
    const res = await this.#session.send(r!.intent);
    if (res.status === "applied") this.#answer(r!, "approved", { event_id: res.event_id });
    else this.#answer(r!, "declined", { reason: res.status === "refused" ? res.reason : res.status === "error" ? res.message : "the GM's session could not apply it" });
    this.#changed();
  }

  decline(id: string, from: string, reason = "The game master declined."): void {
    const i = this.#requests.findIndex((x) => x.id === id && x.from === from);
    if (i < 0) return;
    const [r] = this.#requests.splice(i, 1);
    this.#answer(r!, "declined", { reason });
    this.#changed();
  }

  state(): HostState {
    return { run: this.#base.run, seq: this.#log.length, state_hash: this.#hash(), players: this.#players.size, requests: this.#requests.length, ...(this.#problem ? { problem: this.#problem } : {}) };
  }

  #hash(): string {
    return this.#log.length ? this.#log[this.#log.length - 1]!.state_hash : this.#opening_hash;
  }

  /**
   * What joining gives one screen (`peer`; absent: the GM's own full copy): the log with what its seat may not see
   * withheld, and only its own seat. Every other seat's set-up (audiences, auto-approve, tabletops) stays here.
   */
  manifest(peer?: string): Manifest {
    const you = peer === undefined ? undefined : (this.#players.get(peer) ?? "table");
    const log = you === undefined ? structuredClone(this.#log) : this.#log.map((e) => this.#entryFor(e, you));
    return { ...structuredClone(this.#base), log, state_hash: this.#hash(), clock_yr: this.#clock, ...(this.#clockWords ? { clock_words: this.#clockWords } : {}), ...(this.#clockTold ? { clock: { ...this.#clockTold } } : {}), data_views: [...this.#views], seats: this.#seatsFor(you), ...(you !== undefined ? { you } : {}), ...(this.#shown ? { shown: structuredClone(this.#shown) } : {}), ...(this.#party !== undefined ? { party: structuredClone(this.#party) } : {}), ...(Object.keys(this.#screens).length ? { screens: structuredClone(this.#screens) } : {}), ...(this.#layouts.length ? { layouts: structuredClone(this.#layouts) } : {}), ...(this.#oldScreens ? { old_screens: { ...this.#oldScreens } } : {}) };
  }

  /** How the campaign's old screens look, as last set. */
  get oldScreens(): OldScreens {
    return readOldScreens(this.#oldScreens);
  }

  /** The session clock, the data views players' screens may use, (V10) the seats and what the table is shown. */
  setState(s: { clock_yr?: number; clock_words?: string; clock?: import("./clock.ts").TableClock; data_views?: string[]; seats?: Seat[]; shown?: Shown; party?: Json | null; screens?: Record<string, Shown>; layouts?: Json[]; old_screens?: OldScreens }) {
    if (s.screens) this.#screens = structuredClone(s.screens);
    if (s.layouts) this.#layouts = structuredClone(s.layouts);
    if (s.old_screens) this.#oldScreens = { ...s.old_screens };
    if (s.clock_yr !== undefined) this.#clock = s.clock_yr;
    if (s.clock_words !== undefined) this.#clockWords = s.clock_words;
    if (s.clock) this.#clockTold = { ...s.clock };
    if (s.data_views) this.#views = [...s.data_views];
    if (s.seats) this.#seats.splice(0, this.#seats.length, ...structuredClone(s.seats));
    if (s.shown) this.#shown = structuredClone(s.shown);
    if (s.party !== undefined) this.#party = s.party === null ? undefined : structuredClone(s.party);
    const state = (seats?: Seat[], to?: string): Wire => ({ t: "state", run: this.#base.run, ...(to ? { to } : {}), clock_yr: this.#clock, ...(this.#clockWords ? { clock_words: this.#clockWords } : {}), ...(this.#clockTold ? { clock: { ...this.#clockTold } } : {}), data_views: [...this.#views], ...(seats ? { seats } : {}), ...(this.#shown ? { shown: structuredClone(this.#shown) } : {}), ...(s.party !== undefined ? { party: s.party === null ? null : structuredClone(s.party) } : {}), ...(s.screens ? { screens: structuredClone(this.#screens) } : {}), ...(s.layouts ? { layouts: structuredClone(this.#layouts) } : {}), ...(s.old_screens ? { old_screens: { ...s.old_screens } } : {}) });
    // New seats go to each screen as its own seat only; anything else goes to the room at once.
    if (!s.seats) return this.#hub?.send(state());
    for (const [peer, seat] of this.#players) this.#hub?.send(state(this.#seatsFor(seat), peer));
  }

  /** The seats one screen may know of (`you`; absent: the GM, every seat). */
  #seatsFor(you: string | undefined): Seat[] {
    if (you === undefined) return structuredClone(this.#seats);
    return structuredClone(this.#seats.filter((x) => x.id === you));
  }

  /**
   * The seat a hello joins as: the seat it names when that seat exists, is not sealed and the key is its own; else the
   * table. A role with full control (GM authority) joins the same way: what it may see and do comes from its seat's
   * authority, never from being this machine. Only the GM's own seat (`gm`, this machine) is never joined.
   */
  #joinAs(seat: string | undefined, key: string | undefined): string {
    if (!seat || seat === "table" || seat === "gm") return "table";
    const s = this.#seats.find((x) => x.id === seat);
    return s && !s.sealed && key !== undefined && key === this.#keys.get(seat) ? seat : "table";
  }

  /** A seat's join key, made on first ask: its join link carries it (seats.ts `joinLink`). The table needs none. */
  seatKey(seat: string): string {
    let k = this.#keys.get(seat);
    if (!k) {
      const b = new Uint8Array(12);
      crypto.getRandomValues(b);
      k = [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
      this.#keys.set(seat, k);
    }
    return k;
  }

  /** One log entry as a screen joined as `seat` gets it: whole, or withheld when its seat may not see it. */
  #entryFor(e: LogEntry, seat: string): LogEntry {
    const audience = audienceOf(this.#seats.find((x) => x.id === seat) ?? { authority: "player", audience: EVERYONE });
    return entryShown(e, audience) ? structuredClone(e) : { seq: e.seq, event_id: "", state_hash: e.state_hash, withheld: true };
  }

  /** A new entry to every screen: once to the room when all may see it, else to each screen as its seat gets it. */
  #sendEntry(e: LogEntry) {
    const run = this.#base.run;
    const all = [...this.#players.values()].every((seat) => !this.#entryFor(e, seat).withheld);
    if (all && entryShown(e, EVERYONE)) return this.#hub?.send({ t: "event", run, entry: e });
    for (const [peer, seat] of this.#players) this.#hub?.send({ t: "event", run, to: peer, entry: this.#entryFor(e, seat) });
  }

  /** What the table is shown now. */
  shown(): Shown | undefined {
    return this.#shown ? structuredClone(this.#shown) : undefined;
  }

  seats(): readonly Seat[] {
    return structuredClone(this.#seats);
  }

  beat() {
    this.#hub?.send({ t: "beat", run: this.#base.run, seq: this.#log.length, state_hash: this.#hash() });
  }

  close() {
    this.#hub?.send({ t: "bye", run: this.#base.run });
    this.#off.forEach((f) => f());
  }
}

/**
 * One log entry on a player's kernel: replayed, giving the state hash after it; or, withheld (a change this seat may
 * not see, in the campaign record and outside the hash), skipped, the hash unchanged from `before`.
 */
async function replayEntry(s: Session, e: LogEntry, before: string): Promise<string> {
  if (e.withheld || !e.intent) return before;
  const r = await s[REPLAY](e.intent);
  return r.status === "applied" ? r.state_hash : "";
}

export type ReplicaStatus =
  /** Waiting for the GM's manifest. */
  | { state: "joining" }
  /** In step with the GM. */
  | { state: "live"; seq: number; state_hash: string; clock_yr: number }
  /** Rebuilding from a snapshot after a mismatch or a gap. */
  | { state: "resync"; reason: string }
  /** The GM has gone quiet: read-only on the last state. */
  | { state: "offline"; seq: number; state_hash: string; since: number }
  /** This app or kernel differs from the GM's: reload, never drift. */
  | { state: "reload"; reason: string };

/**
 * The player side. `open(manifest)` starts a fresh kernel session with the
 * manifest's universe and packs (a player seat); the replica replays the log
 * through it and keeps it in step.
 */
export class PlayerReplica {
  readonly #hub: Hub;
  readonly #open: (m: Manifest) => Promise<Session>;
  readonly #versions: { kernel: string; app: string };
  readonly #now: () => number;
  readonly #offlineAfter: number;
  #session: Session | null = null;
  #run = "";
  #seq = 0;
  #hash = "";
  #clock = 0;
  #clockTold: import("./clock.ts").TableClock | undefined;
  #clockWords = "";
  #lastHeard = 0;
  #status: ReplicaStatus = { state: "joining" };
  #queue: Promise<void> = Promise.resolve();
  readonly #off: () => void;
  readonly #own: OwnRequest[] = [];
  #seats: Seat[] = [];
  /** The data views the game master's machine grants, as last told. */
  dataViews: readonly string[] = [];
  #shown: Shown | undefined;
  #party: Json | undefined;
  #screens: Record<string, Shown> = {};
  #layouts: Json[] = [];
  #oldScreens: OldScreens | undefined;
  #nextId = 1;
  onStatus: (s: ReplicaStatus) => void = () => {};
  /** The player's own requests changed (sent, approved, declined). */
  onRequests: (r: readonly OwnRequest[]) => void = () => {};
  /** A new session was built (on join or after a resync): views should rebind to it. */
  onSession: (s: Session) => void = () => {};
  /** The state moved (an event or the clock): views should refresh. */
  onUpdate: () => void = () => {};

  /** The campaign's date as the GM's machine words it; empty when it has not said. */
  /** The campaign's date in seconds and its rate, as last told (null from a GM who does not say). */
  clockTold(): import("./clock.ts").TableClock | null {
    return this.#clockTold ?? null;
  }
  clockWords(): string {
    return this.#clockWords;
  }

  constructor(hub: Hub, open: (m: Manifest) => Promise<Session>, opts: { kernel: string; app: string; now: () => number; offlineAfterMs?: number }) {
    this.#hub = hub;
    this.#open = open;
    this.#versions = { kernel: opts.kernel, app: opts.app };
    this.#now = opts.now;
    this.#offlineAfter = opts.offlineAfterMs ?? 6000;
    this.#off = hub.onMessage((m) => this.#serial(() => this.#receive(m)));
  }

  get status(): ReplicaStatus {
    return this.#status;
  }
  get session(): Session | null {
    return this.#session;
  }

  /**
   * Say hello; with `screen`, as that screen (its id kept on the device, its name, the seat it would like), and with
   * `key`, the seat's join key from its link: without the key the GM's machine joins this screen as the table.
   */
  join(screen?: ScreenHello, key?: string) {
    this.#hello = { t: "hello", from: this.#hub.id, to: GM_PEER, protocol: P2P_PROTOCOL, ...(screen ? { seat: screen.role, screen } : {}), ...(key ? { key } : {}) };
    this.#hub.send(this.#hello);
  }
  #hello: Wire | null = null;

  /** Tell the GM's machine how ready this screen is for the travelogue it was sent (TL5, design 6.3). */
  ready(screen: string, key: string, state: "getting" | "ready" | "failed") {
    this.#hub.send({ t: "ready", from: this.#hub.id, to: GM_PEER, screen, key, state });
  }

  /**
   * Ask the GM for a change (V5). The seat decides locally first: what it may
   * never send is refused here; what needs the GM goes to the GM, and becomes
   * an event (replayed like any other) only if the GM approves. Not while the
   * GM is away: the queue is disabled then.
   */
  async request(intent: Intent): Promise<{ ok: true; id: string } | { ok: false; reason: string }> {
    if (this.#status.state !== "live" || !this.#session) return { ok: false, reason: "The game master is not connected; requests wait until they are." };
    // The seat judges first, in this screen's own kernel by the one intent rule; even what its auto-approve covers is
    // applied by the GM (the single writer), never here.
    const d = await this.#session.judge(intent);
    if (d.action === "refuse") return { ok: false, reason: d.reason };
    if (this.#status.state !== "live" || !this.#session) return { ok: false, reason: "The game master is not connected; requests wait until they are." };
    const id = `${this.#hub.id}-${this.#nextId++}`;
    this.#own.push({ id, intent: structuredClone(intent), status: "waiting" });
    this.#hub.send({ t: "request", run: this.#run, from: this.#hub.id, to: GM_PEER, seat: this.#session.seat.id, id, intent });
    this.onRequests(structuredClone(this.#own));
    return { ok: true, id };
  }

  requests(): readonly OwnRequest[] {
    return structuredClone(this.#own);
  }

  /** The session's seats as the GM last sent them (V10). */
  seats(): readonly Seat[] {
    return structuredClone(this.#seats);
  }

  /** The party's ship and where it is, as the GM last sent it. */
  party(): Json | undefined {
    return this.#party === undefined ? undefined : structuredClone(this.#party);
  }

  /**
   * What one screen shows (Switchboard, PB1): its own line if the GM gave it one, else its seat's, else the table's.
   * On a held line this is `{off: true, card}` and nothing of the place.
   */
  /** How the campaign's old screens look. */
  get oldScreens(): OldScreens {
    return readOldScreens(this.#oldScreens);
  }
  /** The layouts the GM made (PB13), as screen documents; a seat or a send names one by id. */
  get layouts(): readonly Json[] {
    return this.#layouts;
  }
  shownFor(seat: string, screen?: string): Shown | undefined {
    const own = (screen ? this.#screens[screen] : undefined) ?? this.#seats.find((x) => x.id === seat)?.shown ?? this.#shown;
    return own ? structuredClone(own) : undefined;
  }

  /** What the GM last sent the table: a place, or screens off. */
  shown(): Shown | undefined {
    return this.#shown ? structuredClone(this.#shown) : undefined;
  }

  /** Called by the host on a timer: notices a GM that has gone quiet. */
  tick() {
    const s = this.#status;
    if (s.state === "live" && this.#now() - this.#lastHeard > this.#offlineAfter) this.#set({ state: "offline", seq: this.#seq, state_hash: this.#hash, since: this.#lastHeard });
  }

  close() {
    this.#off();
  }

  #serial(f: () => Promise<void>) {
    this.#queue = this.#queue.then(f, f).catch(() => undefined);
  }

  #set(s: ReplicaStatus) {
    this.#status = s;
    this.onStatus(s);
  }

  #live() {
    this.#set({ state: "live", seq: this.#seq, state_hash: this.#hash, clock_yr: this.#clock });
  }

  #heard() {
    this.#lastHeard = this.#now();
    if (this.#status.state === "offline") this.#live();
  }

  #resync(reason: string) {
    this.#set({ state: "resync", reason });
    this.#hub.send({ t: "snapshot", from: this.#hub.id, to: GM_PEER });
  }

  async #receive(m: Wire) {
    if (this.#status.state === "reload") return;
    // The universe's changes come from the GM's machine only: another screen in the room cannot feed this one events,
    // seats, data views or what it is shown (the relay and every hub stamp `from`).
    if (m.t !== "broken" && (m as { from?: unknown }).from !== GM_PEER) return;
    if ("to" in m && typeof m.to === "string" && m.to !== this.#hub.id) return;
    // A message from the GM came in parts and one went missing (a dropped connection, say): ask again, never wait on it.
    if (m.t === "broken") return this.#session ? this.#resync(m.reason) : void (this.#hello && this.#hub.send(this.#hello));
    if (m.t === "manifest") {
      if (m.to !== this.#hub.id) return;
      // A joining screen asks again until it is live, so a slow one is sent several manifests while it loads the first.
      // One it is already in step with is not loaded again: each load opens the whole universe, and what the GM did
      // next (a hold, 22 Dec 2026) waited over a minute behind them. A resync still loads what it asked for.
      if (this.#session && m.manifest.run === this.#run && m.manifest.log.length <= this.#seq && this.#status.state !== "resync") return this.#heard();
      return this.#load(m.manifest);
    }
    if (!("run" in m) || m.run !== this.#run || !this.#session) return;
    if (m.t === "answer") {
      if (m.to !== this.#hub.id) return;
      const r = this.#own.find((x) => x.id === m.id);
      if (r) {
        r.status = m.status;
        if (m.reason) r.reason = m.reason;
        this.onRequests(structuredClone(this.#own));
      }
      return;
    }
    if (m.t === "request") return;
    if (m.t === "bye") return this.#set({ state: "offline", seq: this.#seq, state_hash: this.#hash, since: this.#now() });
    this.#heard();
    if (this.#status.state === "resync") return;
    if (m.t === "event") {
      const e = m.entry;
      if (e.seq <= this.#seq) return;
      if (e.seq !== this.#seq + 1) return this.#resync(`missed events ${this.#seq + 1} to ${e.seq - 1}`);
      const got = await replayEntry(this.#session, e, this.#hash);
      if (got !== e.state_hash) return this.#resync(`state hash after event ${e.seq} differs from the GM's`);
      this.#seq = e.seq;
      this.#hash = got;
      this.#live();
      this.onUpdate();
    } else if (m.t === "state") {
      this.#clock = m.clock_yr;
      this.#clockWords = m.clock_words ?? "";
      if (m.clock) this.#clockTold = { ...m.clock };
      this.#session[GRANT_VIEWS](m.data_views);
      this.dataViews = [...m.data_views];
      if (m.seats) this.#seats = structuredClone(m.seats);
      if (m.shown) this.#shown = structuredClone(m.shown);
      if (m.party !== undefined) this.#party = m.party === null ? undefined : structuredClone(m.party);
      if (m.screens) this.#screens = structuredClone(m.screens);
      if (m.layouts) this.#layouts = structuredClone(m.layouts);
      if (m.old_screens) this.#oldScreens = { ...m.old_screens };
      this.#live();
      this.onUpdate();
    } else if (m.t === "beat") {
      if (m.seq > this.#seq) return this.#resync(`behind the GM (${this.#seq} of ${m.seq} events)`);
      if (m.seq === this.#seq && m.state_hash !== this.#hash) return this.#resync("state hash differs from the GM's");
      if (this.#status.state !== "live") this.#live();
    }
  }

  async #load(man: Manifest) {
    // The kernel is named by its build id (the wasm's hash, launch review 3.1): two different builds never pass as one.
    const short = (k: string) => (/^[0-9a-f]{64}$/.test(k) ? k.slice(0, 12) : k);
    const mismatch = (kernel: string) =>
      this.#set({ state: "reload", reason: `The game master runs ${man.app} (kernel ${short(man.kernel)}); this screen has ${this.#versions.app} (kernel ${short(kernel)}). Reload to match.` });
    // An empty kernel version means "not known until a kernel starts": checked right after opening.
    if (man.protocol !== P2P_PROTOCOL || man.app !== this.#versions.app || (this.#versions.kernel && man.kernel !== this.#versions.kernel)) return mismatch(this.#versions.kernel || "unknown");
    const s = await this.#open(man);
    if (!this.#versions.kernel) {
      const k = await s.kernelVersion();
      if (k !== man.kernel) return mismatch(k);
    }
    if (man.opening_export !== undefined) {
      const im = await s.importChronicle(man.opening_export);
      if (!im.ok) return this.#set({ state: "reload", reason: `This screen could not open the game master's saved campaign (${im.message}). Reload to try again.` });
    }
    let at = man.log.length ? await s.stateHash() : "";
    for (const e of man.log) {
      at = await replayEntry(s, e, at);
      if (at !== e.state_hash) {
        return this.#set({ state: "reload", reason: `Replaying the game master's event ${e.seq} gave a different state. Reload to try again.` });
      }
    }
    s[GRANT_VIEWS](man.data_views);
    this.dataViews = [...man.data_views];
    const hash = man.log.length ? man.log[man.log.length - 1]!.state_hash : await s.stateHash();
    if (hash !== man.state_hash) return this.#set({ state: "reload", reason: "This screen's kernel opened the universe differently from the game master's. Reload to match." });
    this.#session = s;
    this.#run = man.run;
    this.#seq = man.log.length;
    this.#hash = hash;
    this.#clock = man.clock_yr;
    this.#clockWords = man.clock_words ?? "";
    this.#clockTold = man.clock ? { ...man.clock } : undefined;
    this.#seats = structuredClone(man.seats);
    this.#shown = man.shown ? structuredClone(man.shown) : undefined;
    this.#party = man.party === undefined ? undefined : structuredClone(man.party);
    this.#screens = man.screens ? structuredClone(man.screens) : {};
    this.#layouts = man.layouts ? structuredClone(man.layouts) : [];
    this.#oldScreens = man.old_screens;
    this.#lastHeard = this.#now();
    this.onSession(s);
    this.#live();
    this.onUpdate();
  }
}

/**
 * A sealed seat (V10 part 2, H8.7): its own room, served only finished,
 * filtered scenes built on the GM's machine for the seat's audience (through
 * its lens). Its screens never receive the seed, the packs, the event log or
 * any fact the audience has not been shown, so peeking at the device shows
 * nothing more than the screen. It needs the GM online; requests still go to
 * the GM's queue and are checked against the seat.
 */
export class SealedHost {
  readonly #session: Session;
  readonly #host: GmHost;
  readonly #hub: Hub;
  readonly #seat: Seat;
  #scope: string;
  readonly #app: string;
  #views: string[];
  #clock: number;
  #seq = 0;
  #last: { scene: PlayerScene; hash: string } | null = null;
  /** Held (Switchboard): the card's words, "" for blank; null when the seat is shown its place. */
  #held: string | null = null;
  #queue: Promise<void> = Promise.resolve();
  readonly #off: (() => void)[] = [];

  constructor(session: Session, host: GmHost, hub: Hub, o: { seat: Seat; scope: string; app: string; clock_yr: number; data_views: string[] }) {
    if (!o.seat.sealed) throw new Error(`seat ${o.seat.label} is not sealed`);
    this.#session = session;
    this.#host = host;
    this.#hub = hub;
    this.#seat = structuredClone(o.seat);
    this.#scope = o.scope;
    this.#app = o.app;
    this.#clock = o.clock_yr;
    this.#views = [...o.data_views];
    this.#off.push(session[APPLIED](() => this.refresh()));
    this.#off.push(
      hub.onMessage((m) => {
        if (m.t === "hello" && m.protocol === P2P_PROTOCOL) this.#serial(() => this.#welcome(m.from));
        else if (m.t === "request" && m.seat === this.#seat.id) this.#host.takeRequest(m, (w) => hub.send(w));
      }),
    );
  }

  #serial(f: () => Promise<void>) {
    this.#queue = this.#queue.then(f, f).catch(() => undefined);
  }

  async #build(): Promise<{ scene: PlayerScene; hash: string }> {
    // A held seat is never built a scene: nothing of the place leaves the GM's machine while the card is up.
    if (this.#held !== null) return { scene: { audience: audienceOf(this.#seat), scope: "", subjects: [] }, hash: `held:${this.#held}` };
    const r = await this.#session.scene(this.#scope, { audience: audienceOf(this.#seat), ...(this.#seat.lens ? { data_view: this.#seat.lens } : {}) });
    if (!r.ok) throw new Error(r.message);
    return { scene: r.scene, hash: r.hash };
  }

  async #welcome(to: string) {
    this.#last ??= await this.#build();
    const sealed: SealedManifest = { protocol: P2P_PROTOCOL, run: this.#host.run, app: this.#app, seat: structuredClone(this.#seat), data_views: [...this.#views], seq: this.#seq, scene: this.#last.scene, scene_hash: this.#last.hash, clock_yr: this.#clock, ...(this.#held !== null ? { held: this.#held } : {}) };
    sealed.old_screens = this.#host.oldScreens;
    this.#hub.send({ t: "sealed", to, sealed });
  }

  /** Rebuild the seat's scene and send it if it changed, or if the campaign's old screens did (`restyled`) (called after every applied intent, and by the host when the clock moves). */
  refresh(restyled = false): Promise<void> {
    this.#serial(async () => {
      const next = await this.#build();
      if (this.#last && next.hash === this.#last.hash && !restyled) return;
      this.#last = next;
      this.#seq += 1;
      this.#hub.send({ t: "scene", run: this.#host.run, seq: this.#seq, scene: next.scene, scene_hash: next.hash, clock_yr: this.#clock, ...(this.#held !== null ? { held: this.#held } : {}), old_screens: this.#host.oldScreens });
    });
    return this.#queue;
  }

  setClock(yr: number) {
    this.#clock = yr;
  }

  /** The GM sent the table another place: this seat's scene is built there from now on. */
  setScope(scope: string): Promise<void> {
    if (scope === this.#scope) return this.#queue;
    this.#scope = scope;
    return this.refresh();
  }

  /**
   * What this seat is shown (Switchboard, PB1): a place builds its scene there; `{off}` holds it, with the card's words,
   * and sends an empty scene so nothing of the place stays on the device.
   */
  setShown(s: Shown): Promise<void> {
    const held = "off" in s ? (s.card ?? "") : null;
    const scope = "scope" in s ? s.scope : this.#scope;
    if (held === this.#held && scope === this.#scope) return this.#queue;
    this.#held = held;
    this.#scope = scope;
    return this.refresh();
  }

  beat() {
    this.#hub.send({ t: "beat", run: this.#host.run, seq: this.#seq, state_hash: this.#last?.hash ?? "" });
  }

  close() {
    this.#hub.send({ t: "bye", run: this.#host.run });
    this.#off.forEach((f) => f());
  }
}

/**
 * The sealed seat's screen: no kernel, no seed. It shows the scenes the GM
 * sends, goes read-only on the last one when the GM goes quiet, and sends
 * requests the seat may make for the GM to decide.
 */
export class SealedReplica {
  readonly #hub: Hub;
  readonly #seatId: string;
  readonly #app: string;
  readonly #now: () => number;
  readonly #offlineAfter: number;
  #run = "";
  #seq = 0;
  #hash = "";
  #clock = 0;
  #lastHeard = 0;
  #seat: Seat | null = null;
  #scene: PlayerScene | null = null;
  #held: string | null = null;
  #oldScreens: OldScreens | undefined;
  #views: string[] = [];
  #status: ReplicaStatus = { state: "joining" };
  readonly #own: OwnRequest[] = [];
  #nextId = 1;
  readonly #off: () => void;
  onStatus: (s: ReplicaStatus) => void = () => {};
  onScene: (scene: PlayerScene, hash: string) => void = () => {};
  onRequests: (r: readonly OwnRequest[]) => void = () => {};

  constructor(hub: Hub, seat: string, opts: { app: string; now: () => number; offlineAfterMs?: number }) {
    this.#hub = hub;
    this.#seatId = seat;
    this.#app = opts.app;
    this.#now = opts.now;
    this.#offlineAfter = opts.offlineAfterMs ?? 6000;
    this.#off = hub.onMessage((m) => this.#receive(m));
  }

  get status(): ReplicaStatus {
    return this.#status;
  }
  get seat(): Seat | null {
    return this.#seat;
  }
  get scene(): PlayerScene | null {
    return this.#scene;
  }
  /** Held by the GM (Switchboard): the card's words ("" for blank), or null. */
  get held(): string | null {
    return this.#held;
  }
  /** How the campaign's old screens look. */
  get oldScreens(): OldScreens {
    return readOldScreens(this.#oldScreens);
  }
  get dataViews(): readonly string[] {
    return this.#views;
  }

  join() {
    this.#hub.send({ t: "hello", from: this.#hub.id, to: GM_PEER, protocol: P2P_PROTOCOL, seat: this.#seatId });
  }

  async request(intent: Intent): Promise<{ ok: true; id: string } | { ok: false; reason: string }> {
    if (this.#status.state !== "live" || !this.#seat) return { ok: false, reason: "The game master is not connected; requests wait until they are." };
    // A sealed screen holds no universe and no kernel: it checks the intent is well formed and the GM's machine judges
    // it (the one intent rule); a refusal comes back as declined.
    const bad = checkIntent(intent);
    if (bad) return { ok: false, reason: bad };
    const id = `${this.#hub.id}-${this.#nextId++}`;
    this.#own.push({ id, intent: structuredClone(intent), status: "waiting" });
    this.#hub.send({ t: "request", run: this.#run, from: this.#hub.id, to: GM_PEER, seat: this.#seatId, id, intent });
    this.onRequests(structuredClone(this.#own));
    return { ok: true, id };
  }

  requests(): readonly OwnRequest[] {
    return structuredClone(this.#own);
  }

  tick() {
    const s = this.#status;
    if (s.state === "live" && this.#now() - this.#lastHeard > this.#offlineAfter) this.#set({ state: "offline", seq: this.#seq, state_hash: this.#hash, since: this.#lastHeard });
  }

  close() {
    this.#off();
  }

  #set(s: ReplicaStatus) {
    this.#status = s;
    this.onStatus(s);
  }

  #live() {
    this.#set({ state: "live", seq: this.#seq, state_hash: this.#hash, clock_yr: this.#clock });
  }

  #show(scene: PlayerScene, hash: string, seq: number, clock: number) {
    this.#scene = scene;
    this.#hash = hash;
    this.#seq = seq;
    this.#clock = clock;
    this.#lastHeard = this.#now();
    this.#live();
    this.onScene(scene, hash);
  }

  #receive(m: Wire) {
    if (this.#status.state === "reload") return;
    if (m.t === "sealed") {
      if (m.to !== this.#hub.id) return;
      const man = m.sealed;
      if (man.protocol !== P2P_PROTOCOL || man.app !== this.#app) return this.#set({ state: "reload", reason: `The game master runs ${man.app}; this screen has ${this.#app}. Reload to match.` });
      this.#run = man.run;
      this.#seat = structuredClone(man.seat);
      this.#views = [...man.data_views];
      this.#held = man.held ?? null;
      this.#oldScreens = man.old_screens;
      return this.#show(man.scene, man.scene_hash, man.seq, man.clock_yr);
    }
    if (!("run" in m) || m.run !== this.#run) return;
    if (m.t === "scene") {
      if (m.seq <= this.#seq) return;
      this.#held = m.held ?? null;
      if (m.old_screens) this.#oldScreens = m.old_screens;
      return this.#show(m.scene, m.scene_hash, m.seq, m.clock_yr);
    }
    if (m.t === "answer") {
      if (m.to !== this.#hub.id) return;
      const r = this.#own.find((x) => x.id === m.id);
      if (r) {
        r.status = m.status;
        if (m.reason) r.reason = m.reason;
        this.onRequests(structuredClone(this.#own));
      }
      return;
    }
    if (m.t === "bye") return this.#set({ state: "offline", seq: this.#seq, state_hash: this.#hash, since: this.#now() });
    if (m.t === "beat") {
      this.#lastHeard = this.#now();
      // Missed a scene: ask again (the GM answers with the current one).
      if (m.seq > this.#seq) return this.join();
      if (this.#status.state !== "live") this.#live();
    }
  }
}
