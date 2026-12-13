// Picture time (CLK4): the one clock every motion on screen reads, and the one that can be held and stepped.
// Coordinator, 7 Dec 2026, with Alex's yes: "make picture time one clock on the stage that can be stepped, so the Grand
// Zoom and films can be captured frame-exact". CLK1's picture clock (picture-clock.ts) says what campaign time a
// picture shows at a given moment; this says what that moment is. Running, it is the page's own time
// (performance.now's milliseconds); held, it stands still until `step` moves it on by an exact amount, and every
// motion waiting for its next frame (the stage's frames, a travel, the ruler's play, a fly-in) gets exactly one frame
// at the stepped time. A film is then `hold()`, then `step(1000 / fps)` and a capture, again and again.
//
// What reads it: anything that moves by itself (camera travel, the campaign clock and everything on it, the flown
// descent, a script's moves). What does not: work budgets and timings (how long a draw took, when to sharpen at rest,
// a menu's glide), which stay on the page's own time, so a held picture still settles and sharpens.

type FrameFn = (now_ms: number) => void;

const pageNow = () => (typeof performance !== "undefined" ? performance.now() : 0);

export interface PictureTime {
  /** The picture's time now, milliseconds on the page's scale. Running, the page's time (shifted by any hold). */
  now(): number;
  /** True while held: time stands still between steps. */
  held(): boolean;
  /** Hold time where it is now (or at `at_ms`). Motions waiting for a frame wait for the next step. */
  hold(at_ms?: number): void;
  /** Held only: move time on by `ms` (0 redraws at the same time) and run one frame of everything waiting; resolves
   * once those frames have run (a stage has drawn by then). Running, it holds first. */
  step(ms: number): Promise<number>;
  /** Run again from the held time (no jump: the page's time is shifted to meet it). */
  release(): void;
  /** Called on hold, step and release (a view's note, a script). Returns the unsubscribe. */
  onchange(fn: (t: PictureTime) => void): () => void;
}

/** The next frame of a motion: on the screen's next frame while running, on the next step while held. Returns a cancel. */
export type PictureFrame = (fn: FrameFn) => () => void;

/** A picture time of its own (tests, a second page); the app uses the one `pictureTime`. `page` is the page's clock. */
export function makePictureTime(page: () => number = pageNow): PictureTime & { frame: PictureFrame } {
  // Running: now = page() + shift. Held: now = at.
  let shift = 0;
  let at: number | null = null;
  const waiting = new Set<FrameFn>();
  const listeners = new Set<(t: PictureTime) => void>();
  const tell = () => {
    for (const l of [...listeners]) l(api);
  };
  const api: PictureTime & { frame: PictureFrame } = {
    now: () => (at !== null ? at : page() + shift),
    held: () => at !== null,
    hold(at_ms) {
      at = at_ms ?? api.now();
      tell();
    },
    async step(ms) {
      if (at === null) at = api.now();
      at += Math.max(0, ms);
      // One frame of each motion that was waiting; a frame asking for another waits for the next step.
      const due = [...waiting];
      waiting.clear();
      for (const fn of due) fn(at);
      tell();
      return at;
    },
    release() {
      if (at === null) return;
      shift = at - page();
      at = null;
      // Motions waiting for a step go back to the screen's frames.
      const due = [...waiting];
      waiting.clear();
      for (const fn of due) api.frame(fn);
      tell();
    },
    onchange(fn) {
      listeners.add(fn);
      return () => void listeners.delete(fn);
    },
    frame(fn) {
      if (at !== null || typeof requestAnimationFrame !== "function") {
        waiting.add(fn);
        return () => void waiting.delete(fn);
      }
      let live = true;
      const id = requestAnimationFrame(() => {
        if (!live) return;
        live = false;
        // Held between asking and the frame: wait for the step instead.
        if (at !== null) waiting.add(fn);
        else fn(api.now());
      });
      return () => {
        live = false;
        waiting.delete(fn);
        if (typeof cancelAnimationFrame === "function") cancelAnimationFrame(id);
      };
    },
  };
  return api;
}

const one = makePictureTime();

/** The page's one picture time. */
export const pictureTime: PictureTime = one;

/** The next frame of a motion on the one picture time (in place of requestAnimationFrame for anything that moves). */
export const pictureFrame: PictureFrame = one.frame;

/** The one picture time's now, milliseconds. */
export const pictureNow = (): number => one.now();

/**
 * The screen's next frame on the page's own time, for work that is not a motion and that a hold must not stop (a
 * picture sharpening at rest). The browser gives the next frame only once the GPU has taken the last, so work paced on
 * it goes at the GPU's real speed. With no screen frames (a test), the next task. Returns a cancel.
 */
export function pageFrame(fn: () => void): () => void {
  if (typeof requestAnimationFrame !== "function") {
    const t = setTimeout(fn, 0);
    return () => clearTimeout(t);
  }
  const id = requestAnimationFrame(() => fn());
  return () => cancelAnimationFrame(id);
}
