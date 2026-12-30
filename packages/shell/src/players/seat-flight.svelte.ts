// The party's ship for its own display (RG2) on a player's screen: its figures and its path at the campaign's date, and the
// worlds it passes, all read from this screen's own kernel. Only what the crew would have: the party's own ship, and names
// only for the places this audience's charts hold. Read only while a screen shows the display.
import { chartedOnly, clockTold, sincePresent, systemOf, trackCovers, type PartyShip, type ShipOnDisplay, type SystemScene, type TableClock, type Track, type ViewSession } from "../../../ui-contract/src/index.ts";

type V3 = [number, number, number];
/** Points on a world's ring (the kernel's most in one ask), and how many worlds are given one: enough for a picture. */
const RING = 64;
const MOST = 12;

interface Ask {
  s: ViewSession;
  party: PartyShip;
  scene: SystemScene | null;
  at_s: number;
  now: bigint;
}

export class SeatFlight {
  #figures = $state.raw<ShipOnDisplay["read"] | null>(null);
  #craft = $state("");
  #track = $state.raw<Track | undefined>();
  #scene = $state.raw<SystemScene | null>(null);
  #rings = $state.raw<ReadonlyMap<string, V3[]>>(new Map());
  #ship = "";
  #ringsFor = "";
  /** Which flight the kept path is of: leaving changes the path at the very date it was read for. */
  #trackFor = "";
  #busy = false;
  #want: Ask | null = null;

  readonly view = $derived.by<ShipOnDisplay | null>(() => {
    const f = this.#figures;
    if (!f) return null;
    const sc = this.#scene;
    const subjects = sc?.subjects ?? [];
    const known = new Set([...subjects.map((s) => s.address), ...(sc ? [sc.system] : [])]);
    // A place outside the system on screen is known by the star map, which this display does not read: its name is the
    // kernel's, and only a place inside this system can be one the charts here leave out.
    const read = chartedOnly(f, (a) => !sc || known.has(a) || systemOf(a) !== sc.system);
    const worlds = subjects.flatMap((s) => {
      const [at, ring] = [s.orbit?.r_m, this.#rings.get(s.address)];
      return at && ring ? [{ id: s.address, name: s.label, at: [at[0], at[1], at[2]] as V3, ring }] : [];
    });
    return { craft: this.#craft, read, ...(this.#track ? { track: this.#track } : {}), worlds, star: subjects.find((s) => s.kind === "star")?.label ?? "" };
  });

  /** The screen's placed scene, the party's ship and the campaign's date, whenever any changes. */
  follow(s: ViewSession, scene: SystemScene | null, party: PartyShip | null, told: TableClock | null): void {
    const c = clockTold(told);
    if (!party || !c) return void ((this.#figures = null), (this.#want = null));
    const system = systemOf(party.at) ?? systemOf(party.flight?.legs[0]?.from ?? "") ?? systemOf(party.ship);
    this.#scene = scene && scene.system === system ? scene : null;
    if (party.ship !== this.#ship) (this.#ship = party.ship), (this.#figures = null), (this.#track = undefined);
    this.#craft = party.name;
    this.#want = { s, party, scene: this.#scene, at_s: sincePresent(c.now_s), now: c.now_s };
    this.#pump();
  }

  /** One read at a time, and only the latest date waits: the table's clock can run faster than a kernel answers. */
  #pump(): void {
    const w = this.#want;
    if (this.#busy || !w) return;
    this.#want = null;
    this.#busy = true;
    void this.#read(w).finally(() => {
      this.#busy = false;
      this.#pump();
    });
  }

  async #read(w: Ask): Promise<void> {
    const system = systemOf(w.party.at) ?? systemOf(w.party.flight?.legs[0]?.from ?? "") ?? systemOf(w.party.ship) ?? undefined;
    const ask = { construct: w.party.ship, at_s: w.at_s, ...(system ? { system } : {}) };
    const f = await w.s.flightFigures?.({ ...ask, ship: w.party.nav });
    const flight = JSON.stringify([w.party.ship, w.party.at, f?.ok ? [f.figures.voyage, f.figures.target?.id, f.figures.figures.some((x) => x.id === "range_target")] : null]);
    const t = flight === this.#trackFor && trackCovers(this.#track, w.at_s) ? null : await w.s.flightTrack?.({ ...ask, points: 160 });
    if (w.party.ship !== this.#ship) return;
    if (t) (this.#track = t.ok ? t.track : undefined), (this.#trackFor = flight);
    // One that has never flown has no log to read: it is simply where it stands, said by name where the charts here have it.
    const at = w.scene?.subjects.find((s) => s.address === w.party.at)?.label;
    this.#figures = f?.ok ? f.figures : { construct: w.party.ship, at_s: w.at_s, figures: [], words: at ? `At ${at}` : "Standing by", notes: [] };
    if (w.scene) await this.#ringed(w, w.scene);
  }

  /** Each world's ring, asked of the kernel once a system: its own places over one turn. */
  async #ringed(w: Ask, sc: SystemScene): Promise<void> {
    if (this.#ringsFor === sc.system || sc.fixture) return;
    const mine = sc.subjects.filter((x) => x.orbit?.r_m && (x.orbit.period_s ?? 0) > 0 && !sc.subjects.some((p) => p.address === x.parent && p.orbit)).slice(0, MOST);
    if (!mine.length) return;
    this.#ringsFor = sc.system;
    const rings = new Map<string, V3[]>();
    for (const x of mine) {
      const step = x.orbit!.period_s! / RING;
      const r = await w.s.orbitsAt(sc.system, Array.from({ length: RING }, (_, i) => w.now + BigInt(Math.round(i * step))));
      const at = r.ok ? r.bodies.find((b) => b.address === x.address)?.at : undefined;
      if (at) rings.set(x.address, at.map((p) => [p.r_m[0], p.r_m[1], p.r_m[2]]));
    }
    this.#rings = rings;
  }
}
