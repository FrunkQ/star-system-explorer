// The screen's own refresh interval, for the frame-time governor (governor.ts, true-run.ts).
//
// The governor is fed the time between drawn frames. Frames are paced by the display, so that time can never fall
// below one refresh: on a 55 Hz panel every frame is 18.2 ms apart however little work it took, and a fixed 16.7 ms
// budget then reads every moving frame as over budget and steps the picture down while the GPU idles. The budget's
// meaning is "keep up with the screen"; on a screen slower than the budget, keeping up is one frame a refresh. So the
// governor judges against the larger of the budget and the measured refresh (with its measured jitter), and never
// against a looser number than the screen itself sets.
//
// Measured once a session, on a short chain of empty animation frames (no drawing of its own). Frames slowed by other
// work at that moment are longer, never shorter, so the lower quartile is the refresh and the spread to the upper
// quartile is the jitter.

export interface DisplayRefresh {
  /** One refresh, ms. */
  interval_ms: number;
  /** How far an on-time frame wanders past it, ms. */
  jitter_ms: number;
}

/** Animation frames measured. */
const PROBE_FRAMES = 40;
/** Jitter allowed at least (a timer's own grain) and at most (beyond this it is work, not jitter), ms. */
const JITTER_MIN_MS = 0.3;
const JITTER_MAX_MS = 2;

/** The refresh from a run of animation-frame intervals (ms); null when there are too few to judge. */
export function refreshFrom(intervals: readonly number[]): DisplayRefresh | null {
  const v = intervals.filter((x) => Number.isFinite(x) && x > 0).sort((a, b) => a - b);
  if (v.length < 8) return null;
  const at = (q: number) => v[Math.min(v.length - 1, Math.floor(q * (v.length - 1)))]!;
  const lo = at(0.25);
  const hi = at(0.75);
  return { interval_ms: lo, jitter_ms: Math.max(JITTER_MIN_MS, Math.min(JITTER_MAX_MS, hi - lo)) };
}

/**
 * The budget a governor judges frame times against: the tier's own, or one refresh plus its jitter where the screen is
 * slower than that (a frame can never come sooner than the screen shows it). Never below the tier's budget.
 */
export function judgedBudget(budget_ms: number, refresh: DisplayRefresh | null): number {
  return refresh ? Math.max(budget_ms, refresh.interval_ms + refresh.jitter_ms) : budget_ms;
}

let measured: DisplayRefresh | null = null;
let started = false;

/** The screen's refresh, once measured (null until then, and where there are no animation frames). Starts measuring on first call. */
export function displayRefresh(): DisplayRefresh | null {
  if (!started && typeof requestAnimationFrame === "function") {
    started = true;
    const times: number[] = [];
    const tick = (t: number) => {
      times.push(t);
      if (times.length <= PROBE_FRAMES) requestAnimationFrame(tick);
      else measured = refreshFrom(times.slice(1).map((x, i) => x - times[i]!));
    };
    requestAnimationFrame(tick);
  }
  return measured;
}
