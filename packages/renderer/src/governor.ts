// The frame-time governor (R1, SSE4-surfaces-and-rendering.md 6.3). Frame
// time is the only portable signal for load and thermal throttling, so the
// governor watches it and nothing else. It walks the recipe's degrade order
// one step down when the smoothed frame time stays over budget, and one step
// back up only after a long spell well under budget and only when the
// richer level is predicted to fit, so quality does not flicker. Each time a
// step up has to be taken back, it waits twice as long before trying again.
// Pure and clock-free: the runtime feeds it frame times.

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
}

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
  #overMs = 0;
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
    this.#o = { down_after: 10, up_after: 90, up_margin: 0.6, alpha: 0.2, settle: 4, ...o };
    this.budget_ms = o.budget_ms;
    this.#upAfter = this.#o.up_after;
  }

  /**
   * Feed one frame time. `predictUp(level)` estimates the frame time at a
   * richer level (scaled by what this device actually does); null means no
   * estimate, and the governor then trusts the margin alone.
   */
  sample(ms: number, predictUp?: (level: number) => number | null): GovernorMove {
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
      this.#over++;
      this.#overMs += ms;
      this.#under = 0;
    } else {
      this.#over = 0;
      this.#overMs = 0;
      this.#under = this.ewma < this.budget_ms * this.#o.up_margin ? this.#under + 1 : 0;
    }
    const longOver = this.#over >= 2 && this.#overMs >= this.#o.down_after * this.budget_ms;
    if ((this.#over >= this.#o.down_after || longOver) && this.level < this.max) {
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
    if (gap === null) return work;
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
