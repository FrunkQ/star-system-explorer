// The frame-time governor (R1, SSE4-surfaces-and-rendering.md 6.3). Frame
// time is the only portable signal for load and thermal throttling, so the
// governor watches it and nothing else. It walks the recipe's degrade order
// one step down when the smoothed frame time stays over budget, and one step
// back up only after a long spell well under budget and only when the
// richer level is predicted to fit, so quality does not flicker. Each time a
// step up has to be taken back, it waits twice as long before trying again.
// Pure and clock-free: the runtime feeds it frame times.

import type { Tier } from "../../ui-contract/src/index.ts";

export interface GovernorOptions {
  budget_ms: number;
  /** Frames over budget in a row before stepping down. */
  down_after?: number;
  /** Frames well under budget in a row before trying a step up. */
  up_after?: number;
  /** "Well under": below this share of the budget. */
  up_margin?: number;
  /** Smoothing of the frame time (exponential, 0 to 1; higher follows faster). */
  alpha?: number;
  /** Frames ignored after any change, while the new level settles. */
  settle?: number;
  /** This device was measured quick enough for what it draws: slow frames must keep coming (`SURE_FRAMES`, `SURE_MS`)
   * before a step down. Set by `sureOf`. */
  sure?: boolean;
}

/** On a device measured quick, a spell of slow frames is believed after this many frames and this long. While Earth's
 * ground was read, both of Alex's cards had runs of frames of 0.1 to 0.5 s between stalls, took five steps and were held
 * at Light within 14 s of landing, then ran at 60 a second for the rest of the visit (27 Dec 2026). */
const SURE_FRAMES = 24;
const SURE_MS = 1000;

/** Whether a placement at this tier says the device was measured quick: Light is also where slow and unmeasured devices
 * start, and those still give way after two long frames, so a press never waits on them. */
export const sureOf = (tier: Tier): boolean => tier === "gpu-high" || tier === "gpu-ultra";

export type GovernorMove = "down" | "up" | null;

export class Governor {
  readonly max: number;
  level: number;
  budget_ms: number;
  /** Smoothed frame time, ms (NaN until the first sample). */
  ewma = Number.NaN;
  /** The longest frame seen, for the badge. */
  peak = 0;
  /** The first frame since the average began again (null from the second on). */
  #first: number | null = null;
  #over = 0;
  /** Of those, the frames over budget themselves, and how many of them came one straight after another. */
  #slow = 0;
  #slowRun = 0;
  #overMs = 0;
  /** How long the average has been over budget, ms. */
  #spellMs = 0;
  #under = 0;
  #settle = 0;
  #settleMs = 0;
  #upAfter: number;
  #lastUp = -1;
  #frames = 0;
  readonly #o: Required<GovernorOptions>;

  constructor(max: number, o: GovernorOptions, start = 0) {
    this.max = max;
    this.level = Math.max(0, Math.min(max, start));
    this.#o = { down_after: 10, up_after: 90, up_margin: 0.6, alpha: 0.2, settle: 4, sure: false, ...o };
    this.budget_ms = o.budget_ms;
    this.#upAfter = this.#o.up_after;
  }

  /**
   * Feed one frame time. `predictUp(level)` estimates the frame time at a
   * richer level (scaled by what this device actually does); null means no
   * estimate, and the governor then trusts the margin alone. `held`: this time is the page's own work, the same at any
   * level, so a frame within the budget counts towards a step up though it is not well under it.
   */
  sample(ms: number, predictUp?: (level: number) => number | null, held = false): GovernorMove {
    this.#frames++;
    if (!(ms >= 0) || !Number.isFinite(ms)) return null;
    // Settling and stepping down are counted in frames, or in time where frames are slow: the same wall time as that
    // many frames at the budget (at least one frame to settle, two over). A frame of half a second (a GPU in software)
    // otherwise took fourteen frames, seven seconds, for every step, and the page waited on each (7 Dec 2026).
    if (this.#settle > 0) {
      this.#settle--;
      this.#settleMs -= ms;
      if (this.#settleMs <= 0) this.#settle = 0;
      return null;
    }
    const a = this.#o.alpha;
    // The average starts from the lesser of the first two frames: one slow frame just after a step (a texture sent, a
    // patch of ground baked) started it so high that the next step down followed whatever the frames after it took.
    if (Number.isNaN(this.ewma)) ((this.ewma = ms), (this.#first = ms));
    else {
      this.ewma = this.#first !== null ? Math.min(this.#first, ms) : this.ewma + a * (ms - this.ewma);
      this.#first = null;
    }
    this.peak = Math.max(this.peak, ms);
    if (this.ewma > this.budget_ms) {
      const slow = ms > this.budget_ms;
      this.#over++;
      this.#spellMs += ms;
      this.#slow += slow ? 1 : 0;
      this.#slowRun = slow ? this.#slowRun + 1 : 0;
      this.#overMs = slow ? this.#overMs + ms : 0;
      this.#under = 0;
    } else {
      this.#over = 0;
      this.#spellMs = 0;
      this.#slow = 0;
      this.#slowRun = 0;
      this.#overMs = 0;
      this.#under = held || this.ewma < this.budget_ms * this.#o.up_margin ? this.#under + 1 : 0;
    }
    // One long frame (ground baked, a base set down, a shader built) lifts the average over budget for a dozen frames that
    // are themselves quick. That is no slow device, so the frames themselves must be slow, not only their average.
    const { sure, down_after } = this.#o;
    const enough = sure ? SURE_FRAMES : down_after;
    const longOver = !sure && this.#slowRun >= 2 && this.#overMs >= down_after * this.budget_ms;
    // Half of the frames slow, or over a longer spell a quarter of them.
    const slowEnough = this.#slow * 2 >= this.#over || (this.#over >= 3 * enough && this.#slow * 4 >= this.#over);
    // Never on a quick frame: the spell is then over, though the average has yet to hear of it (27 Dec 2026, RTX 4070).
    const steady = ms > this.budget_ms && this.#over >= enough && slowEnough && (!sure || this.#spellMs >= SURE_MS);
    if ((steady || longOver) && this.level < this.max) {
      // A step up taken back soon after: be slower to try again.
      if (this.#lastUp >= 0 && this.#frames - this.#lastUp < this.#upAfter * 2) this.#upAfter = Math.min(this.#upAfter * 2, 3600);
      this.level++;
      this.#reset();
      return "down";
    }
    if (this.#under >= this.#upAfter && this.level > 0) {
      const p = predictUp?.(this.level - 1) ?? null;
      if (p === null || p < this.budget_ms * 0.85) {
        this.level--;
        this.#lastUp = this.#frames;
        this.#reset();
        return "up";
      }
      this.#under = 0;
    }
    return null;
  }

  /** Start again at a level (a new recipe, tier or size): history is forgotten, the backoff kept. */
  restart(level = 0) {
    this.level = Math.max(0, Math.min(this.max, level));
    this.ewma = Number.NaN;
    this.peak = 0;
    this.#reset();
  }

  #reset() {
    this.#over = 0;
    this.#spellMs = 0;
    this.#slow = 0;
    this.#slowRun = 0;
    this.#overMs = 0;
    this.#under = 0;
    this.#settle = this.#o.settle;
    this.#settleMs = this.#o.settle * this.budget_ms;
    // Carry the smoothed time forward: the next level is judged on its own frames from here.
    this.ewma = Number.NaN;
  }
}

/** A gap between two running frames this long or longer is one pause of the page, until another follows it. */
const PAUSE_MS = 250;
/** Another gap that long within this many frames: the frames themselves are that slow. */
const PAUSE_AGAIN = 10;

/**
 * How long a frame took, for the governor, from when frames came and the work the page did for each. While frames run on
 * the time between two is what the person sees, the GPU's share included; a lone frame has only its own work. One long
 * gap is a pause (a hidden tab, a busy page) and says nothing of the frame. Long gaps that keep coming are the frames:
 * counted as pauses, a GPU taking a second a frame was judged by the page's 10 ms of work, read as well within
 * budget, and never drew more simply (26 Dec 2026: 17 frames in 15 s on an emulated phone).
 */
export class FrameTimes {
  #last: number | null = null;
  #since = Number.POSITIVE_INFINITY;

  /** `follows`: the next frame is asked for straight after this one, so the time to it is its own. */
  took(now: number, work: number, follows: boolean): number {
    const gap = this.#last === null ? null : now - this.#last;
    this.#last = follows ? now : null;
    return gap === null ? work : this.pace(gap, work);
  }

  /** The same from a gap already measured (0: this frame did not follow straight on another). */
  pace(gap: number, work: number): number {
    if (!(gap > 0)) return work;
    this.#since++;
    if (gap >= PAUSE_MS) {
      const again = this.#since <= PAUSE_AGAIN;
      this.#since = 0;
      if (!again) return work;
    }
    return Math.max(work, gap);
  }
}

/** What the quality badge shows: nothing at full quality, else the reductions and why. */
export interface Badge {
  reduced: boolean;
  /** One line: the first reduction, or "Full quality". */
  short: string;
  /** Every reduction in force, then the measured reason. */
  detail: string[];
  /** What would lift it. */
  lift: string;
}

export function badge(o: { reductions: readonly string[]; ewma_ms: number; budget_ms: number; lift?: string; stood_in?: string; at_floor?: boolean }): Badge {
  const lines = [...(o.stood_in ? [o.stood_in] : []), ...o.reductions];
  const fps = (ms: number) => Math.max(1, Math.round(1000 / ms));
  // The edge, said plainly: every reduction is taken and frames are still over budget.
  const over = !!o.at_floor && Number.isFinite(o.ewma_ms) && o.ewma_ms > o.budget_ms * 1.15;
  if (!lines.length && !over) return { reduced: false, short: "Full quality", detail: [], lift: "" };
  const why = Number.isFinite(o.ewma_ms) && (o.reductions.length || over) ? [`This device was taking about ${Math.round(o.ewma_ms)} ms a frame against a budget of ${Math.round(o.budget_ms)} ms (${fps(o.budget_ms)} a second).`] : [];
  const floor = over ? [`Every reduction this recipe has is taken and frames are still slower than the budget, so motion will be jerky here. Words only, a simpler recipe, or a smaller view would help.`] : [];
  const short = over ? "Over budget at the plainest setting" : o.reductions.length ? `Reduced: ${o.reductions[o.reductions.length - 1]!.replace(/\.$/, "")}` : lines[0]!.replace(/\.$/, "");
  return { reduced: true, short, detail: [...lines, ...why, ...floor], lift: o.lift ?? "A faster device, or a smaller view, would lift it." };
}
