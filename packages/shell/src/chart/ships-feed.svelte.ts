// Ships on the chart, fed (TV5): the shell asks the kernel's `ships_at` for the system shown at the date shown, one
// call at a time with only the latest date waiting (as it asks `orbits_at`), and each wanted ship's `flight_track`
// once per voyage. With the spaceflight history pack in the stack and the Solar System shown, the logs of the craft
// flying around the date are read from the pack (its `logs/index.json` says which) and held beside the record for
// drawing (`hold_flights`, never in the record). Every position is the kernel's; nothing here places a ship.
import { constant, logsAlive, trackCovers, tracksWanted, type FlightFiguresRead, type Json, type ShipsAt, type Track, type ViewSession } from "../../../ui-contract/src/index.ts";

/** A pack's files by path (its held files, or a folder on a server). */
export type PackRead = (path: string) => Promise<Json | null>;

/** Logs read around the date shown, either side: a flight starting or ending just off the ruler is ready to draw. */
const ALIVE_MARGIN_S = 60 * constant("day");
/** How long after the date shown a craft under way is read again, to move it between whole seconds: the shortest the kernel tells apart. */
const NEXT_S = 1;
/** Logs fetched per round, so a jump across decades does not ask for a thousand files at once. */
const FETCH_ROUND = 48;

// Dates here (the index's, the date shown) are seconds from the universe's present, as the flight door gives them.
type IndexRow = { construct: string; name?: string; path: string; from_s: number | null; to_s: number | null };
type Want = { s: ViewSession; system: string; at_s: number; followed: string | null; ship?: unknown };

/** Where each construct's light delay is measured to, kept on this device (ship flight design 9.1). */
const LIGHT_KEY = "sse4.light-to";
function readLightTo(): Record<string, string> {
  try {
    const v = JSON.parse(globalThis.localStorage?.getItem(LIGHT_KEY) ?? "{}") as unknown;
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, string>) : {};
  } catch {
    return {};
  }
}

export class ShipsFeed {
  /** Whether tracks are read: they run on past the date shown, so a player's screen, which is told no plans, asks for none. */
  readonly #tracked: boolean;
  constructor(o: { tracks: boolean } = { tracks: true }) {
    this.#tracked = o.tracks;
  }

  now = $state.raw<ShipsAt | null>(null);
  /** The same `NEXT_S` later, while a craft of the campaign's own is on its way. */
  next = $state.raw<ShipsAt | null>(null);
  at_s = $state(0);
  tracks = $state.raw<ReadonlyMap<string, Track>>(new Map());
  /** Why the history pack's flights are not drawn, when they cannot be. */
  heldNote = $state<string | null>(null);
  /** The followed ship's Flight HUD figures and light delay (TV6), at the date shown. */
  figures = $state.raw<FlightFiguresRead | null>(null);
  #lightTo = $state<Record<string, string>>(readLightTo());
  #figBusy = false;
  #figWant: Want | null = null;

  #system = "";
  #busy = false;
  #want: Want | null = null;
  /** The last view asked for: a round of held logs arriving later redraws it, the ship followed kept. */
  #asked: Want | null = null;
  #asking = new Set<string>();
  #wanted: string[] = [];
  // The history pack's logs: the reader, its index rows, what has been fetched, and what the kernel holds.
  #heldKey: string | null = null;
  #read: PackRead | null = null;
  #rows: IndexRow[] | null = null;
  #fetched = new Map<string, Json>();
  #missing = new Set<string>();
  #held = 0;
  #holding = false;

  /** What the history pack calls a craft in its logs; the id itself where it has none of that id. */
  heldName(construct: string): string {
    return this.#rows?.find((r) => r.construct === construct)?.name ?? construct;
  }

  /** What the views read (ViewContext `ships`). */
  view(): { now: ShipsAt; next: ShipsAt | null; at_s: number; tracks: ReadonlyMap<string, Track>; figures: FlightFiguresRead | null; lightTo: (construct: string, to: string | null) => void } | null {
    return this.now ? { now: this.now, next: this.next, at_s: this.at_s, tracks: this.tracks, figures: this.figures, lightTo: (c, to) => this.setLightTo(c, to) } : null;
  }

  /** Measure a construct's light delay to `to`, or back to its home (null); kept on this device. */
  setLightTo(construct: string, to: string | null): void {
    const next = { ...this.#lightTo };
    if (to) next[construct] = to;
    else delete next[construct];
    this.#lightTo = next;
    try {
      globalThis.localStorage?.setItem(LIGHT_KEY, JSON.stringify(next));
    } catch {
      // A private window keeps the choice for the visit only.
    }
    // Ask again for the same ship at the same date, with the new target.
    if (this.#lastFig?.followed === construct) {
      this.#figWant = this.#lastFig;
      this.#pumpFigures();
    }
  }
  #lastFig: Want | null = null;

  /** The followed ship's figures, one call at a time with only the latest date waiting. */
  #pumpFigures(): void {
    if (this.#figBusy || !this.#figWant) return;
    const w = this.#figWant;
    this.#figWant = null;
    if (!w.followed || !w.s.flightFigures) return void (this.figures = null);
    this.#figBusy = true;
    this.#lastFig = w;
    const lt = this.#lightTo[w.followed];
    void w.s.flightFigures({ construct: w.followed, at_s: w.at_s, system: w.system, ...(w.ship !== undefined ? { ship: w.ship } : {}), ...(lt ? { light_to: lt } : {}) }).then((r) => {
      this.#figBusy = false;
      if (w.system === this.#system) this.figures = r.ok ? r.figures : null;
      this.#pumpFigures();
    });
  }

  /**
   * The system and date shown, and the ship followed. `held` names the history pack to draw from (only for the
   * system its logs are written for), or null. A system the kernel does not hold (a fixture scene) draws no ships.
   */
  want(s: ViewSession, system: string | null, at_s: number, followed: string | null, held: { key: string; read: PackRead } | null, ship?: unknown): void {
    if (!s.shipsAt || !system) {
      this.#system = "";
      this.now = null;
      this.next = null;
      this.figures = null;
      return;
    }
    if (system !== this.#system) {
      this.#system = system;
      this.now = null;
      this.next = null;
      this.tracks = new Map();
    }
    this.#holdFrom(s, system, held, at_s);
    this.#want = { s, system, at_s, followed, ...(ship !== undefined ? { ship } : {}) };
    this.#asked = this.#want;
    this.#pump();
  }

  #pump(): void {
    if (this.#busy || !this.#want) return;
    const w = this.#want;
    this.#want = null;
    this.#busy = true;
    void this.#readPair(w).then(([r, next]) => {
      this.#busy = false;
      if (w.system === this.#system && r.ok) {
        // Both at once: a craft given one without the other would step back to going straight on.
        this.now = r.ships;
        this.next = next;
        this.at_s = w.at_s;
        this.#askTracks(w, r.ships);
        // The Flight HUD's figures (TV6) for the followed ship, when it is one of the ships here and keeps a log of its own.
        const own = r.ships.ships.find((x) => x.construct === w.followed);
        if (own && own.source === "record") {
          this.#figWant = w;
          this.#pumpFigures();
        } else if (this.figures) this.figures = null;
      }
      this.#pump();
    });
  }

  /** Every ship at the date asked and, where one is on its way then, `NEXT_S` later. */
  async #readPair(w: Want): Promise<[Awaited<ReturnType<NonNullable<ViewSession["shipsAt"]>>>, ShipsAt | null]> {
    // A craft of the history pack's going round a world is one of a count there, unless it is the one followed.
    const ask = { system: w.system, ...(w.followed && this.#rows?.some((x) => x.construct === w.followed) ? { follow: w.followed } : {}) };
    const r = await w.s.shipsAt!({ ...ask, at_s: w.at_s });
    if (!r.ok || !(r.ships.ships.some((x) => (x.source === "record" || x.construct === w.followed) && x.kind === "course" && x.near) || r.ships.elsewhere.some((x) => x.near))) return [r, null];
    const n = await w.s.shipsAt!({ ...ask, at_s: w.at_s + NEXT_S });
    return [r, n.ok ? n.ships : null];
  }

  #askTracks(w: Want, now: ShipsAt): void {
    if (!this.#tracked || !w.s.flightTrack) return;
    const wanted = tracksWanted(now.ships, w.followed);
    this.#wanted = wanted;
    // Tracks no longer wanted (the crowd grew past a few, or the ship followed changed) are let go, not drawn.
    if ([...this.tracks.keys()].some((c) => !wanted.includes(c))) this.tracks = new Map([...this.tracks].filter(([c]) => wanted.includes(c)));
    for (const c of wanted) {
      if (this.#asking.has(c) || trackCovers(this.tracks.get(c), w.at_s)) continue;
      this.#asking.add(c);
      void w.s.flightTrack({ construct: c, at_s: w.at_s, system: w.system, points: 48 }).then((r) => {
        this.#asking.delete(c);
        if (w.system !== this.#system || !r.ok || !this.#wanted.includes(c)) return;
        const next = new Map(this.tracks);
        next.set(c, r.track);
        this.tracks = next;
      });
    }
  }

  /** Read the history pack's logs flying around the date and hold them, a round at a time. */
  #holdFrom(s: ViewSession, system: string, held: { key: string; read: PackRead } | null, at_s: number): void {
    if (!s.holdFlights) return;
    // A read takes a moment, and the date may have moved on by the time it lands: what is needed next is for the date then.
    const dateNow = () => (this.#asked?.system === system ? this.#asked.at_s : at_s);
    const key = held ? `${held.key}|${system}` : null;
    if (key !== this.#heldKey) {
      this.#heldKey = key;
      this.#read = held?.read ?? null;
      this.#rows = null;
      this.#fetched = new Map();
      this.#missing = new Set();
      this.heldNote = null;
      if (this.#held > 0 || !held) void s.holdFlights({ source: "history", logs: [] });
      this.#held = 0;
      if (!held) return;
      void Promise.all([held.read("pack.json"), held.read("logs/index.json")]).then(([doc, ix]) => {
        if (this.#heldKey !== key) return;
        // The pack's dates count from the universe's present (TP2); a copy counting another way is not drawn.
        if ((doc as { provides?: { other?: { dates?: { count_from?: unknown } } } } | null)?.provides?.other?.dates?.count_from !== "present") {
          this.heldNote = "This copy of the history pack counts its dates the old way, so its flights are not drawn on the chart. Version 0.3.0 or later counts them from the present.";
          return;
        }
        const rows = (ix as { logs?: unknown } | null)?.logs;
        if (!Array.isArray(rows)) {
          this.heldNote = "This copy of the history pack has no index of its flight logs, so its flights are not drawn on the chart.";
          return;
        }
        this.#rows = rows as IndexRow[];
        this.#holdFrom(s, system, held, dateNow());
      });
      return;
    }
    if (!this.#rows || !this.#read || this.#holding) return;
    const need = logsAlive(this.#rows, at_s, ALIVE_MARGIN_S)
      .filter((r) => !this.#fetched.has(r.construct) && !this.#missing.has(r.construct))
      .sort((a, b) => Number(b.construct === this.#asked?.followed) - Number(a.construct === this.#asked?.followed))
      .slice(0, FETCH_ROUND);
    if (!need.length) return;
    this.#holding = true;
    const read = this.#read;
    void Promise.all(need.map((r) => read(`logs/${r.path}`).then((doc) => [r.construct, doc] as const))).then(async (got) => {
      if (this.#heldKey !== key) return void (this.#holding = false);
      for (const [c, doc] of got) {
        if (doc && typeof doc === "object" && !Array.isArray(doc) && "pieces" in doc) this.#fetched.set(c, doc);
        else this.#missing.add(c);
      }
      const r = await s.holdFlights!({ source: "history", system, logs: [...this.#fetched.values()], count_from: "present" });
      this.#holding = false;
      if (this.#heldKey !== key) return;
      if (r.ok) this.#held = r.held;
      // Draw what arrived, and fetch the next round if the date still needs more. The ship followed stays followed:
      // dropping it let its track go whenever a later round of logs landed after it was chosen.
      // Asked again also while the first answer is still on its way: that one was asked before these logs were held.
      const w = this.#want ?? (this.#system === system && this.#asked?.system === system ? this.#asked : null);
      if (w) {
        this.#want = w;
        this.#pump();
      }
      this.#holdFrom(s, system, held, dateNow());
    });
  }
}
