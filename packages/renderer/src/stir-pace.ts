// The giants' cloud pictures give way to the person and the page (PRESS3). They are built on the graphics card behind the
// view (stirred-folds-runner.ts, stirred-runner.ts), and the card is the page's too: on a small one a minute of them left
// every press unanswered (Alex, 31 Dec 2026: "no planet is clickable", then "downgrade the worst offenders").
//
// - After a press, a key or a drag the building waits for `HAND_MS` of quiet, on every device.
// - Where the page itself keeps drawing slowly while they are built, the device is taken as slow: the traced still, the
//   longest of them, is given up for the visit, and a giant keeps its folds.
//
// The still's own time does not tell the two apart: the RTX 4070 takes as long over one as a small laptop (6.7 and
// 15.5 s for Jupiter and Saturn against 6.7 and 14.8), so what is watched is the page's frames.

/** Quiet after the hand's last touch before building goes on, ms. */
export const HAND_MS = 700;
/** A page frame longer than this is a slow one, ms. */
export const SLOW_FRAME_MS = 100;
/** How long the page must have been slow, ms: a stall or two while a world is read is any device's. */
export const SLOW_FOR_MS = 4000;
/** Frames there must be to judge by: one long stall is not a pace. */
const LEAST_FRAMES = 6;

/** Whether the page has been drawing slowly: its middling frame over the last `SLOW_FOR_MS` is a slow one. Clock-free. */
export class FramePace {
  slow = false;
  #at: number | null = null;
  #gaps: number[] = [];
  #sum = 0;

  /** A page frame at `t` ms. */
  frame(t: number): void {
    const gap = this.#at === null ? 0 : t - this.#at;
    this.#at = t;
    if (!(gap > 0) || this.slow) return;
    this.#gaps.push(gap);
    this.#sum += gap;
    // The window: the newest frames that still span the time asked.
    while (this.#sum - this.#gaps[0]! >= SLOW_FOR_MS) this.#sum -= this.#gaps.shift()!;
    if (this.#sum < SLOW_FOR_MS || this.#gaps.length < LEAST_FRAMES) return;
    const mid = [...this.#gaps].sort((a, b) => a - b)[this.#gaps.length >> 1]!;
    this.slow = mid > SLOW_FRAME_MS;
  }
  /** The frames stopped (nothing being built, or the page out of sight): what came before is not judged with what follows. */
  rest(): void {
    this.#at = null;
    this.#gaps = [];
    this.#sum = 0;
  }
}

/** Why a still was given up. */
export class SlowDevice extends Error {
  constructor() {
    super("the page draws slowly on this device");
  }
}

const pace = new FramePace();
let handAt = Number.NEGATIVE_INFINITY;
let listening = false;
let building = 0;
let ticking = false;

function watch(): void {
  if (typeof document === "undefined" || typeof requestAnimationFrame !== "function") return;
  if (!listening) {
    listening = true;
    const hand = () => (handAt = performance.now());
    for (const e of ["pointerdown", "pointerup", "keydown", "wheel"]) addEventListener(e, hand, { passive: true, capture: true });
    addEventListener("pointermove", (e) => e.buttons && hand(), { passive: true, capture: true });
    document.addEventListener("visibilitychange", () => pace.rest());
  }
  // One watch, however soon one build follows another.
  if (ticking) return;
  ticking = true;
  const tick = (t: number) => {
    if (!building) return void ((ticking = false), pace.rest());
    pace.frame(t);
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

/** Whether this device was found slow (kept for the visit). */
export const deviceSlow = (): boolean => pace.slow;

/** Run a build with the page's frames watched beside it. */
export async function paced<T>(build: () => Promise<T>): Promise<T> {
  if (building++ === 0) watch();
  try {
    return await build();
  } finally {
    building--;
  }
}

/** Between two pieces of a build: waits while the hand is busy; true if it waited. */
export async function handFree(): Promise<boolean> {
  let waited = false;
  for (;;) {
    const left = handAt + HAND_MS - performance.now();
    if (!(left > 0)) return waited;
    waited = true;
    await new Promise((go) => setTimeout(go, left));
  }
}

/** The same for a build a slow device gives up: throws `SlowDevice` there. */
export async function handFreeOrGiveUp(): Promise<boolean> {
  if (pace.slow) throw new SlowDevice();
  return handFree();
}

/** The next band's rows from how long the last took: about half a frame's work to a whole one, never past `most`. */
export function nextRows(rows: number, took_ms: number, most: number): number {
  if (took_ms > 16) return Math.max(1, rows >> 1);
  return took_ms < 6 ? Math.min(most, rows * 2) : rows;
}
