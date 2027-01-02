// The comets near their star at the date shown (R4), fed: the shell asks the kernel's `comets_near` for the system in
// view, and those nobody has named yet go onto the scene beside its bodies, so the chart, the 3D view and the cards have
// them without knowing. Asked again as the date moves on, when one is named, and when the system's record changes.
import { constant, cometSubjects, type CometsNear, type SystemScene, type ViewSession } from "../../../ui-contract/src/index.ts";

/** How far ahead of the date shown a comet still to come counts, seconds, and how many of each kind are asked for (the map shows
 * the brightest unless every one is ticked). */
const AHEAD_S = constant("yr_julian");
const MOST = 5;
/** The date moves this far before they are asked for again. */
const AGAIN_S = AHEAD_S / 12;

export class CometsFeed {
  #near = $state.raw<CometsNear | null>(null);
  #for = "";
  #busy = false;
  #want: { s: ViewSession; system: string; at: bigint; revision: number } | null = null;
  #read: { system: string; at: bigint; revision: number } | null = null;

  get near(): CometsNear | null {
    return this.#near;
  }

  /** The system shown (one the universe holds) and the date, universe seconds; `revision` moves with its record. */
  want(s: ViewSession, sc: SystemScene, at: bigint, revision: number): void {
    const system = sc.fixture || s.seat.authority !== "gm" ? "" : sc.system;
    if (system !== this.#for) ((this.#for = system), (this.#near = null), (this.#read = null));
    if (!system) return;
    const r = this.#read;
    if (r && r.revision === revision && Math.abs(Number(at - r.at)) < AGAIN_S) return;
    this.#want = { s, system, at, revision };
    this.#pump();
  }

  /** The scene with the comets that are near. */
  on(sc: SystemScene): SystemScene {
    if (!this.#near || sc.system !== this.#for) return sc;
    const more = cometSubjects(this.#near, sc);
    return more.length ? { ...sc, subjects: [...sc.subjects, ...more] } : sc;
  }

  #pump(): void {
    if (this.#busy || !this.#want) return;
    const w = this.#want;
    this.#want = null;
    this.#busy = true;
    void w.s.cometsNear({ system: w.system, at_s: w.at, ahead_s: AHEAD_S, most: MOST }).then((r) => {
      this.#busy = false;
      if (this.#for === w.system) ((this.#read = { system: w.system, at: w.at, revision: w.revision }), (this.#near = r.ok ? r.near : null));
      this.#pump();
    });
  }
}
