// Sharpen at rest (VP5, SSE4-visual-polish-design.md 8.4): people look far more than they fly. When a True view has
// not moved for half a second it keeps refining: frames drawn with the recipe's `still` passes (finer meshes, more
// samples) and shifted by a fraction of a pixel along a Halton sequence are averaged, which smooths edges and
// sampling noise. On any input it drops back at once. Under "reduce motion" the sharpened picture fades in once it is
// done instead of changing frame by frame. A phone thus shows close to the full picture a second or two after it stops,
// at no cost while moving.
//
// Two parts: `RestClock`, the pure schedule (when to start, which jitter, when to stop), clock-free so it is tested
// anywhere; and `RestLayer`, a 2D canvas laid over the live picture that keeps the running average. Views with the
// shared finish (finish.ts) average in its half-float picture instead and use only the clock.
import type { Tier } from "../../ui-contract/src/index.ts";

/** The k-th point of the Halton sequence in a base, in [0, 1). */
export function halton(k: number, base: number): number {
  let f = 1;
  let r = 0;
  for (let i = k; i > 0; i = Math.floor(i / base)) {
    f /= base;
    r += f * (i % base);
  }
  return r;
}

/** Still this long, ms, before refining starts. */
export const REST_AFTER_MS = 500;

/** Most frames averaged at rest, by the tier the view is drawn at (a canvas gets one supersampled frame). */
export const REST_FRAMES: Readonly<Record<Tier, number>> = { still: 32, "gpu-ultra": 32, "gpu-high": 16, "gpu-basic": 16, canvas: 1, text: 0 };

/**
 * A refining frame that takes longer than this, ms, is slow (several screen frames: a GPU in software); the next waits
 * as long as it took, so the page has as much time as the picture, as the moving picture leaves it (stage.ts).
 */
export const SLOW_REST_MS = 100;

/** Refining stops after this long even if frames remain, ms (the design's 0.5 to 3 s). */
export const REST_BUDGET_MS = 3000;

export type RestState = "moving" | "waiting" | "sharpening" | "sharp";

/** The jitter for frame k (k from 0): a sub-pixel offset in [-0.5, 0.5), the first frame unshifted. */
export function restJitter(k: number): [number, number] {
  return k === 0 ? [0, 0] : [halton(k, 2) - 0.5, halton(k, 3) - 0.5];
}

/**
 * The schedule. Call `moved(now)` on any change to the view, `next(now)` when the view could draw a refining frame:
 * it returns the frame's index and jitter, or null when nothing is due. `done(now, ms)` after each frame.
 */
export class RestClock {
  #since = 0;
  #k = 0;
  #started = -1;
  #slowest = 0;
  /** When the last refining frame was handed out (-1: none yet since the last move). */
  #lastStep = -1;
  /**
   * The device's real time for one refining frame, learned from the gap between two in a row, and kept across moves
   * (it is the device's, not the view's). Each frame is asked for only once the last has been drawn (the stage paces
   * them on the screen's frames), so the gap is the whole frame, the GPU's part included. `done`'s time is only the
   * processor's part: on CI's software GPU a frame handed over in 20 ms took 2 to 5 s to draw, and the page answered
   * nothing meanwhile (9 to 10 Dec 2026, run-through e2e at night with the lander's lamps).
   */
  #learned = 0;
  /** No frame time learned yet in this rest: the first one replaces the last rest's, later ones only raise it. */
  #fresh = true;
  /** The wait left after the last frame on purpose (its learned time when slow), not part of the next gap. */
  #planned = 0;
  #frames: number;
  #budget: number;
  state: RestState = "moving";

  constructor(o: { frames: number; budget_ms?: number }) {
    this.#frames = Math.max(0, Math.round(o.frames));
    this.#budget = o.budget_ms ?? REST_BUDGET_MS;
  }

  /** The device's real time for one refining frame, as last learned, ms (0: none yet). */
  get frame_ms(): number {
    return this.#learned;
  }

  /** Frames averaged so far. */
  get frames(): number {
    return this.#k;
  }

  /** Change how many frames to aim for (a new tier); restarts the wait. */
  aim(frames: number, now: number): void {
    this.#frames = Math.max(0, Math.round(frames));
    this.moved(now);
  }

  moved(now: number): void {
    this.#since = now;
    this.#k = 0;
    this.#started = -1;
    this.#slowest = 0;
    this.#lastStep = -1;
    this.#fresh = true;
    this.state = this.#frames > 0 ? "waiting" : "moving";
  }

  /**
   * The last frame handed out was not whole (its shaders are being built, stage/builds.ts): the mean starts again, at
   * once when next asked, and the time until then says nothing of the device.
   */
  held(): void {
    this.#since = -Infinity;
    this.#k = 0;
    this.#started = -1;
    this.#lastStep = -1;
    this.state = "waiting";
  }

  #learn(ms: number): void {
    this.#learned = this.#fresh ? ms : Math.max(this.#learned, ms);
    this.#fresh = false;
  }

  /** When the next refining frame becomes due, ms from `now` (Infinity when none will be). */
  dueIn(now: number): number {
    if (this.state === "waiting") return Math.max(0, this.#since + REST_AFTER_MS - now);
    if (this.state !== "sharpening") return Infinity;
    // Slow frames: the next waits as long as the last took, so the page answers between them.
    return this.#lastStep >= 0 && this.#planned > 0 ? Math.max(0, this.#lastStep + this.#planned - now) : 0;
  }

  next(now: number): { k: number; jitter: [number, number] } | null {
    if (this.state === "waiting" && now - this.#since >= REST_AFTER_MS) {
      this.state = "sharpening";
      this.#started = now;
      // Asked for late: the page was held past the wait, by the GPU drawing the last moving frame (a frame's cost shows
      // where the page next waits on the GPU, not in the frame's own time). That is the device's frame too.
      const late = now - this.#since - REST_AFTER_MS;
      if (late > SLOW_REST_MS && late <= 4 * this.#budget) this.#learn(late);
    }
    if (this.state !== "sharpening") return null;
    // A gap far past any frame (a hidden tab gets no screen frames) says nothing of the device.
    // Within one rest the slowest gap stands (a frame handed over at once can still be drawn later); a new rest starts
    // from the last one's.
    // The gap less the wait left on purpose after a slow frame (dueIn).
    const gap = now - this.#lastStep - this.#planned;
    if (this.#lastStep >= 0 && gap <= 4 * this.#budget) this.#learn(Math.max(0, gap));
    // Stop when the frames are made, or when the next would pass the budget: the slowest frame so far, or the device's
    // learned frame, as its guess. A device whose one frame passes the budget does not refine at all.
    const guess = Math.max(this.#slowest, this.#learned);
    if (this.#k >= this.#frames || ((this.#k > 0 || this.#learned > 0) && now - this.#started + guess > this.#budget)) {
      // Refused before its first frame: the guess halves, so a later rest tries one again and learns afresh.
      if (this.#k === 0) this.#learned /= 2;
      this.state = "sharp";
      return null;
    }
    this.#lastStep = now;
    this.#planned = this.#learned > SLOW_REST_MS ? this.#learned : 0;
    return { k: this.#k, jitter: restJitter(this.#k) };
  }

  done(now: number, ms: number): void {
    if (this.state !== "sharpening") return;
    // The first frame carries any shader compiling: later ones are timed on their own.
    if (this.#k > 0) this.#slowest = Math.max(this.#slowest, ms);
    this.#k++;
    if (this.#k >= this.#frames) this.state = "sharp";
  }
}

/**
 * The running average on a 2D canvas over the live one. `add(source, k)` mixes frame k in with weight 1/(k+1).
 * Shown at once (each frame sharper) or, under reduce motion, only when sharp, fading in.
 */
export class RestLayer {
  readonly canvas: HTMLCanvasElement;
  #g: CanvasRenderingContext2D;
  #reduced: boolean;

  constructor(host: HTMLElement, o: { reduced: boolean }) {
    this.#reduced = o.reduced;
    const c = document.createElement("canvas");
    c.setAttribute("aria-hidden", "true");
    c.dataset.rest = "moving";
    c.style.position = "absolute";
    c.style.pointerEvents = "none";
    c.style.opacity = "0";
    c.style.transition = this.#reduced ? "opacity 400ms ease" : "none";
    host.appendChild(c);
    this.canvas = c;
    this.#g = c.getContext("2d")!;
  }

  /** Place the layer exactly over the live canvas. */
  cover(live: HTMLCanvasElement): void {
    const c = this.canvas;
    c.style.left = `${live.offsetLeft}px`;
    c.style.top = `${live.offsetTop}px`;
    c.style.width = live.style.width || `${live.clientWidth}px`;
    c.style.height = live.style.height || `${live.clientHeight}px`;
  }

  add(source: CanvasImageSource, k: number, width: number, height: number): void {
    const c = this.canvas;
    if (k === 0 || c.width !== width || c.height !== height) {
      c.width = width;
      c.height = height;
    }
    this.#g.globalAlpha = 1 / (k + 1);
    this.#g.imageSmoothingEnabled = true;
    this.#g.imageSmoothingQuality = "high";
    this.#g.drawImage(source, 0, 0, width, height);
    this.#g.globalAlpha = 1;
    if (!this.#reduced && k >= 1) this.show("sharpening");
  }

  show(state: RestState): void {
    this.canvas.dataset.rest = state;
    this.canvas.style.opacity = state === "sharp" || (state === "sharpening" && !this.#reduced) ? "1" : "0";
  }

  hide(): void {
    this.canvas.dataset.rest = "moving";
    // Drop back at once, whatever the fade.
    this.canvas.style.transition = "none";
    this.canvas.style.opacity = "0";
    if (this.#reduced) requestAnimationFrame(() => (this.canvas.style.transition = "opacity 400ms ease"));
  }

  dispose(): void {
    this.canvas.remove();
  }
}
