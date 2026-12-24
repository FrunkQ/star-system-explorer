// One port on every view (world stage step E; drive API design section 4.5). What a view's camera is, putting it
// somewhere (at once or travelling), waiting for its picture, and drawing it off screen: the one door the grand zoom,
// bookmarks, postcards, scripts and Orac use, in place of the improvised routes before it (the workspace's `aim` and
// `camera`, the journey port nobody built, a postcard polling the page for marks).
//
// A view on the world stage gets its port from the stage (renderer stage/stage.ts `camera`); a view with no camera of
// its own offers a fixed one (`fixedPort`) or none. Each view answers for itself only: its own camera, its own
// pictures and the reads it asked for to draw them. Kernel reads in flight are the drive door's to combine.
// Presentation only: nothing here reaches the kernel or the state hash.
import type { Pose, Vec3 } from "./pose.ts";

/**
 * How settled a view is, from least to most:
 * - "rough": a first picture is on screen (a stand-in counts);
 * - "proper": the real picture, not a stand-in (settle.ts): the view's own reads in and drawn;
 * - "rest": proper, the camera still, and the picture sharpened at rest where the view sharpens.
 */
export type SettleLevel = "rough" | "proper" | "rest";
export const SETTLE_LEVELS: readonly SettleLevel[] = ["rough", "proper", "rest"];

/** Whether a camera could be put where asked; when not, why, in words a script can show. */
export type AimResult = { ok: true } | { ok: false; why: string };
export const AIMED: AimResult = { ok: true };
export const refused = (why: string): AimResult => ({ ok: false, why });

/** A picture drawn off screen. */
export interface PortStill {
  canvas: HTMLCanvasElement;
  backend: "webgpu" | "webgl2" | "canvas2d";
}

export interface ViewPort {
  /** The camera now; null before the view has one. */
  pose(): Pose | null;
  /**
   * Put the camera here, drawn on the next frame, with no travel of its own: cheap enough for a journey to call every
   * frame. Refused (with why) where this view cannot place `pose.about` now.
   */
  set(pose: Pose): AimResult;
  /**
   * Put the camera here, travelling `over_s` seconds (0 or absent: at once). Travel runs on the stage's frames, so a
   * stepped clock can step it. Resolves when it is there, or refused (with why); a later set, aim or hand stops it.
   * Where the view must first bring `pose.about` into the picture (a world centred), it does that first.
   */
  aim(pose: Pose, over_s?: number): Promise<AimResult>;
  /** Resolves once the view is at least this settled (see `SettleLevel`). */
  settled(level: SettleLevel): Promise<void>;
  /** Resolves once the next frame is on the canvas (frame by frame capture while travelling; no wait for rest). */
  drawn(): Promise<void>;
  /** The picture drawn again off screen at this size; null where the view cannot. */
  still(o: { width: number; height: number }): Promise<PortStill | null>;
  /** Told each change of camera (at most once a frame); returns the unsubscribe. */
  onpose(cb: (pose: Pose | null) => void): () => void;
  /** Where a thing is drawn, metres in the frame the camera is about now (`pose().about`, its centre the origin); null
   * where it is not drawn here. Lets a journey aim at a world from anywhere in its system (GZ3). Absent: the view does
   * not say. */
  where?(address: string): Vec3 | null;
  /** Where the line of sight meets the picture, as shares of its width and height from the top left: off the middle where
   * a card covers part of it (GZM1: a journey's mark goes there). Absent: the middle. */
  centre?(): readonly [number, number];
  /** The narrowest and widest picture the camera can show of what it is about, metres across (its nearest and
   * furthest distance through its field): a journey crosses widths outside them by a cross-fade (GZB1). Absent or null:
   * the view does not say. */
  widths?(): { narrowest_m: number; widest_m: number } | null;
  /** Whether the view has a camera now: true, false (it shows none now: a chart turned flat), or null while one is still
   * coming (a stage being made). The drive door's `settled` waits on a camera only where there is or will be one.
   * Absent: the view always has one. */
  hasCamera?(): boolean | null;
}

/** A view whose camera is fixed (a lineup, a gallery): it reports where it looks and refuses to be moved. */
export function fixedPort(pose: () => Pose | null, why = "this view's camera is fixed"): ViewPort {
  return {
    pose,
    set: () => refused(why),
    aim: async () => refused(why),
    settled: async () => undefined,
    drawn: async () => undefined,
    still: async () => null,
    onpose: () => () => undefined,
    hasCamera: () => true,
  };
}

/**
 * A port that exists before the view's camera does: a view hands out this at mount and attaches its stage's port when
 * the stage is made (and null when it goes, a chart turned flat). Until then it reports no camera, a `set` is refused,
 * and `aim` and `settled` wait (an aim made from a bookmark before the view has drawn is taken when it can be). A view
 * that shows no camera now (a chart turned flat) attaches null: the port says so (`hasCamera` false) and `settled` and
 * `drawn` answer at once, while an aim still waits for a camera.
 */
export function portHost(): { port: ViewPort; attach(inner: ViewPort | null): void } {
  let inner: ViewPort | null = null;
  // Told "no camera now" (attached null) as against not told yet.
  let none = false;
  let waiting: ((p: ViewPort) => void)[] = [];
  // Waits for a picture: answered by a camera, or by being told there is none.
  let picture: ((p: ViewPort | null) => void)[] = [];
  const listeners = new Set<(p: Pose | null) => void>();
  let unhook: (() => void) | null = null;
  const ready = () => (inner ? Promise.resolve(inner) : new Promise<ViewPort>((res) => waiting.push(res)));
  const shown = () => (inner || none ? Promise.resolve(inner) : new Promise<ViewPort | null>((res) => picture.push(res)));
  const port: ViewPort = {
    pose: () => inner?.pose() ?? null,
    set: (p) => (inner ? inner.set(p) : refused("the view has no camera yet")),
    aim: async (p, over_s) => (await ready()).aim(p, over_s),
    settled: async (level) => (await shown())?.settled(level),
    drawn: async () => (await shown())?.drawn(),
    still: async (o) => (await ready()).still(o),
    onpose(cb) {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    where: (a) => inner?.where?.(a) ?? null,
    centre: () => inner?.centre?.() ?? [0.5, 0.5],
    widths: () => inner?.widths?.() ?? null,
    hasCamera: () => (inner ? (inner.hasCamera?.() ?? true) : none ? false : null),
  };
  return {
    port,
    attach(next) {
      none = !next;
      const told = picture;
      picture = [];
      if (next !== inner) {
        unhook?.();
        unhook = null;
        inner = next;
        for (const cb of listeners) cb(inner?.pose() ?? null);
      }
      for (const res of told) res(inner);
      if (!inner || unhook) return;
      unhook = inner.onpose((p) => {
        for (const cb of listeners) cb(p);
      });
      const w = waiting;
      waiting = [];
      for (const res of w) res(inner);
    },
  };
}

/** What a view whose camera is its own state (not a stage camera: the Body globe's turn) tells `statePort`. */
export interface StatePortSpec {
  /** The camera now as a pose; null before it has one. */
  pose(): Pose | null;
  /** Put the camera where the pose says: null when done, else why not. */
  take(pose: Pose): string | null;
  /** Whether the view is at least this settled now. */
  settled(level: SettleLevel): boolean;
}

/**
 * A port for a view that keeps its camera as its own state and draws through a runtime of its own (the Body globe):
 * a pose is taken at once (no travel yet: `aim` jumps), `settled` and `drawn` wait on what the view says, and the
 * view calls `changed()` when its camera moved and `drew()` after each frame or status. No still of its own.
 */
export function statePort(spec: StatePortSpec): ViewPort & { changed(): void; drew(): void } {
  const listeners = new Set<(p: Pose | null) => void>();
  let sent = "";
  let drawnWaiters: (() => void)[] = [];
  let settleWaiters: { level: SettleLevel; res: () => void }[] = [];
  const check = () => {
    if (!settleWaiters.length) return;
    const keep: typeof settleWaiters = [];
    for (const w of settleWaiters) (spec.settled(w.level) ? w.res() : keep.push(w));
    settleWaiters = keep;
  };
  const take = (p: Pose): AimResult => {
    const why = spec.take(p);
    if (why) return refused(why);
    port.changed();
    return AIMED;
  };
  const port = {
    pose: () => spec.pose(),
    set: take,
    aim: async (p: Pose) => take(p),
    settled(level: SettleLevel) {
      if (spec.settled(level)) return Promise.resolve();
      return new Promise<void>((res) => settleWaiters.push({ level, res }));
    },
    drawn: () => new Promise<void>((res) => drawnWaiters.push(res)),
    still: async () => null,
    hasCamera: () => true,
    onpose(cb: (p: Pose | null) => void) {
      listeners.add(cb);
      return () => void listeners.delete(cb);
    },
    changed() {
      const p = spec.pose();
      const k = JSON.stringify(p);
      if (k !== sent) {
        sent = k;
        for (const cb of listeners) cb(p);
      }
      check();
    },
    drew() {
      const w = drawnWaiters;
      drawnWaiters = [];
      for (const res of w) res();
      check();
    },
  };
  return port;
}
