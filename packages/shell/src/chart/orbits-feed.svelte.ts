// Where every body is on the date shown (U11 part 2), fed: the shell asks the kernel's `orbits_at` (two-body Kepler,
// local to each host) for the system shown, and the answer goes onto the scene, so the chart, the 3D view and the sound
// move together. The game master's page and a player's screen each hold one. Every position is the kernel's.
import { MOTION_STEP_S, axesFrom, motionWord, motionsFrom, notKept, orbitBodies, periodsFrom, phasesFrom, placesFrom, withPhases, type SystemScene, type ViewSession } from "../../../ui-contract/src/index.ts";

type V3 = [number, number, number];
interface Read {
  phases: Map<string, number>;
  /** Where each is in three dimensions, for shadows and eclipses in True (renderer eclipse.ts). */
  places: Map<string, V3>;
  /** How fast each moves (the same reply, a minute apart): a shadow's caster is read where the light passed it. */
  motions: Map<string, V3>;
  /** The clock time those phases are for and each body's period, so the pictures run the bodies on between answers (CLK1). */
  motion: { at_s: number; periods: Map<string, number> };
  /** Which way each world with a spin model faces (RW17 part 3): the drawn Earth turns by its real spin. */
  spins: Map<string, [V3, V3]>;
  /** Where the bodies were placed from (RW17): "as measured" inside a published motion series, "plausible" outside it. */
  say: ReturnType<typeof motionWord>;
}

export class OrbitsFeed {
  #read = $state.raw<Read | null>(null);
  #for = "";
  #busy = false;
  // Play asks ten times a second: one call at a time, and only the latest time waits.
  #want: { s: ViewSession; sc: SystemScene; at: bigint; at_s: number; epoch: bigint; key: string } | null = null;

  get say(): Read["say"] {
    return this.#read?.say ?? null;
  }

  /** The scene shown and its date, with the calendar's start (universe seconds). */
  want(s: ViewSession, sc: SystemScene, at: bigint, epoch: bigint): void {
    const key = `${sc.system}|${sc.fixture ? "f" : "k"}`;
    if (key !== this.#for) ((this.#for = key), (this.#read = null));
    this.#want = { s, sc, at, at_s: Number(at - epoch), epoch, key };
    this.#pump();
  }

  /** The scene with each body where it was last placed. */
  on(sc: SystemScene): SystemScene {
    const r = this.#read;
    return r ? withPhases(sc, r.phases, r.places, r.motions, r.motion, r.spins) : sc;
  }

  #pump(): void {
    if (this.#busy || !this.#want) return;
    const w = this.#want;
    this.#want = null;
    this.#busy = true;
    void w.s.orbitsAt(w.sc.system, [w.at, w.at - BigInt(MOTION_STEP_S)], orbitBodies(w.sc, w.epoch), notKept(w.sc)).then((r) => {
      this.#busy = false;
      if (r.ok && this.#for === w.key) this.#read = { phases: phasesFrom(r.bodies), places: placesFrom(r.bodies), motions: motionsFrom(r.bodies), motion: { at_s: w.at_s, periods: periodsFrom(r.bodies) }, spins: axesFrom(r.bodies), say: motionWord(r.bodies) };
      this.#pump();
    });
  }
}
