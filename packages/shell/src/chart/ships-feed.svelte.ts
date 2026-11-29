// Ships on the chart, fed (TV5): the shell asks the kernel's `ships_at` for the system shown at the date shown, one
// call at a time with only the latest date waiting (as it asks `orbits_at`), and each wanted ship's `flight_track`
// once per voyage. With the spaceflight history pack in the stack and the Solar System shown, the logs of the craft
// flying around the date are read from the pack (its `logs/index.json` says which) and held beside the record for
// drawing (`hold_flights`, never in the record). Every position is the kernel's; nothing here places a ship.
import { constant, logsAlive, trackCovers, tracksWanted, type Json, type ShipsAt, type Track, type ViewSession } from "../../../ui-contract/src/index.ts";

/** A pack's files by path (its held files, or a folder on a server). */
export type PackRead = (path: string) => Promise<Json | null>;

/** Logs read around the date shown, either side: a flight starting or ending just off the ruler is ready to draw. */
const ALIVE_MARGIN_S = 60 * constant("day");
/** Logs fetched per round, so a jump across decades does not ask for a thousand files at once. */
const FETCH_ROUND = 48;

type IndexRow = { construct: string; path: string; from_s: number | null; to_s: number | null };
type Want = { s: ViewSession; system: string; at_s: number; followed: string | null };

export class ShipsFeed {
  now = $state.raw<ShipsAt | null>(null);
  at_s = $state(0);
  tracks = $state.raw<ReadonlyMap<string, Track>>(new Map());
  /** Why the history pack's flights are not drawn, when they cannot be. */
  heldNote = $state<string | null>(null);

  #system = "";
  #busy = false;
  #want: Want | null = null;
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

  /** What the views read (ViewContext `ships`). */
  view(): { now: ShipsAt; at_s: number; tracks: ReadonlyMap<string, Track> } | null {
    return this.now ? { now: this.now, at_s: this.at_s, tracks: this.tracks } : null;
  }

  /**
   * The system and date shown, and the ship followed. `held` names the history pack to draw from (only for the
   * system its logs are written for), or null. A system the kernel does not hold (a fixture scene) draws no ships.
   */
  want(s: ViewSession, system: string | null, at_s: number, followed: string | null, held: { key: string; read: PackRead } | null): void {
    if (!s.shipsAt || !system) {
      this.#system = "";
      this.now = null;
      return;
    }
    if (system !== this.#system) {
      this.#system = system;
      this.now = null;
      this.tracks = new Map();
    }
    this.#holdFrom(s, system, held, at_s);
    this.#want = { s, system, at_s, followed };
    this.#pump();
  }

  #pump(): void {
    if (this.#busy || !this.#want) return;
    const w = this.#want;
    this.#want = null;
    this.#busy = true;
    void w.s.shipsAt!({ at_s: w.at_s, system: w.system }).then((r) => {
      this.#busy = false;
      if (w.system === this.#system && r.ok) {
        this.now = r.ships;
        this.at_s = w.at_s;
        this.#askTracks(w, r.ships);
      }
      this.#pump();
    });
  }

  #askTracks(w: Want, now: ShipsAt): void {
    if (!w.s.flightTrack) return;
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
      void held.read("logs/index.json").then((ix) => {
        if (this.#heldKey !== key) return;
        const rows = (ix as { logs?: unknown } | null)?.logs;
        if (!Array.isArray(rows)) {
          this.heldNote = "This copy of the history pack has no index of its flight logs, so its flights are not drawn on the chart.";
          return;
        }
        this.#rows = rows as IndexRow[];
        this.#holdFrom(s, system, held, at_s);
      });
      return;
    }
    if (!this.#rows || !this.#read || this.#holding) return;
    const need = logsAlive(this.#rows, at_s, ALIVE_MARGIN_S)
      .filter((r) => !this.#fetched.has(r.construct) && !this.#missing.has(r.construct))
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
      const r = await s.holdFlights!({ source: "history", system, logs: [...this.#fetched.values()] });
      this.#holding = false;
      if (this.#heldKey !== key) return;
      if (r.ok) this.#held = r.held;
      // Draw what arrived, and fetch the next round if the date still needs more.
      const w = this.#want ?? (this.now ? { s, system, at_s: this.at_s, followed: null } : null);
      if (w) {
        this.#want = w;
        this.#pump();
      }
      this.#holdFrom(s, system, held, at_s);
    });
  }
}
