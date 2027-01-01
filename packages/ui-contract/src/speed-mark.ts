// The speed mark: what a film says in its corner while it runs faster than life ("×5"). Alex, 31 Dec 2026: "when we do
// fast forward we should have a x2 etc in the corner", on every film, and the game master can turn it off. One rule for
// all of them, worked out from the picture's own clock and never from a film's list of shots. Pure: no clock, no DOM.
// Drawn by SpeedMark.svelte (chart-grammar), or on a finished film by the project's speed-mark.py, which rounds alike.
import { sayNumber } from "./figures.ts";
import { spanWords } from "./span.ts";

/** Slower than this against life counts as true speed and says nothing. */
export const TRUE_SPEED_BELOW = 1.25;
/** A figure stays up at least this long within a shot, so a film that slows all the time doesn't flicker. */
export const SPEED_HOLDS_S = 0.7;
/** Past this a multiple means nothing to anyone: it is said as time gone by in a second. */
const SAID_AS_TIME = 1000;
/** A film that speeds up within a shot has done so this long before it is said: the film's speed is read a fifth of a
 * second ahead, so the last pictures before a cut have the next shot's. */
const SPEEDS_UP_S = 0.3;
const STEPS = [1, 1.5, 2, 3, 4, 5, 6, 8, 10];

/** The step nearest a speed: 1.5, 2, 3, 4, 5, 6, 8, 10, 15, 20, 30... 1 is true speed (or stopped). */
export function speedStep(rate: number): number {
  if (!Number.isFinite(rate) || rate < TRUE_SPEED_BELOW) return 1;
  const ten = 10 ** Math.floor(Math.log10(rate));
  const near = (s: number) => Math.abs(Math.log(rate / (s * ten)));
  return STEPS.reduce((a, b) => (near(b) < near(a) ? b : a)) * ten;
}

/** What the mark says: "×5", "×180", "12 min a second", "243 days a second"; null at true speed. */
export function speedMarkWords(rate: number): string | null {
  if (!Number.isFinite(rate) || rate < TRUE_SPEED_BELOW) return null;
  if (rate < SAID_AS_TIME) return `×${sayNumber(rate, 2)}`;
  return `${spanWords(rate)} a second`;
}

/** The figure up now: which step, since when (the picture's own seconds), and in which shot. */
export interface SpeedShown {
  rate: number;
  since_s: number;
  shot: string;
  /** When a film at true speed began to run faster, until that is said. */
  asks_s?: number;
}
export const NO_SPEED: SpeedShown = { rate: 1, since_s: 0, shot: "" };

/**
 * The figure to show, from the one that was up and the film's speed now. A cut changes it at once; within a shot each
 * figure is held long enough to read, but it goes at once when the film is down to true speed or stops. The same
 * object comes back while nothing changes. `now_s` is the picture's time, so a film drawn frame by frame reads the same.
 */
export function speedShown(was: SpeedShown, rate: number, now_s: number, shot: string): SpeedShown {
  const step = speedStep(rate);
  if (step === was.rate && shot === was.shot && was.asks_s === undefined) return was;
  if (step === 1) return { rate: 1, since_s: now_s, shot };
  if (shot === was.shot && was.rate === 1 && (was.asks_s === undefined || (now_s >= was.asks_s && now_s - was.asks_s < SPEEDS_UP_S))) return was.asks_s === undefined ? { ...was, asks_s: now_s } : was;
  const held = shot === was.shot && was.rate > 1 && step > 1 && now_s >= was.since_s && now_s - was.since_s < SPEED_HOLDS_S;
  return held ? was : { rate: step, since_s: now_s, shot };
}
