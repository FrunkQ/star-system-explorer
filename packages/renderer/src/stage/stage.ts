// The one world stage (architecture review row 1; design `handover/design/SSE4-world-stage-design.md`). Every view
// that draws worlds, stars, galaxies or the web hands the stage, each frame, only its scene and its camera; the stage
// owns everything else that each view used to write for itself: the canvas and its size at the device's pixel ratio,
// one try of the GPU (WebGPU, else WebGL2) and the plain 2D picture when there is none, one frame loop that draws on
// demand and runs on while the picture clock runs (CLK1), quality placement and the governor (TrueRun), sharpening at
// rest through the shared finish, projecting points for labels, picking what a press lands on, and stills.
//
// It draws through the world layer (gpu.ts), the one world renderer, so a look added there shows in every view.
// Scenes with a three.js graph of their own (a ship, a station, the builder, the ground at eye height, the light path
// round a black hole) are layer stages (step D): the stage makes the canvas's renderer (stage/device.ts) and hands it
// to the scene through `setLayer`, and calls `drawLayer` each frame; the canvas, size, loop, governor, rest and plain
// picture stay the stage's. three.js loads only when a stage starts its GPU. Presentation only: nothing here reaches
// the kernel.
import { clockAt, pageFrame, pictureFrame, pictureNow, pictureTime, type PictureClock } from "../../../ui-contract/src/index.ts";
import type { Pose, Vec3 } from "../../../ui-contract/src/index.ts";
import { AIMED, refused, type AimResult, type SettleLevel, type ViewPort } from "../../../ui-contract/src/index.ts";
import { betweenCams, bindCam, type CamControl, type CamInput, type OrbitCam } from "./control.ts";
import type { Gpu, GpuDraw } from "../gpu.ts";
import type { Builds } from "./builds.ts";
import type { Device, DeviceAsk } from "./device.ts";
import type { RecipeDoc } from "../recipe.ts";
import { MOST_PX, ratioSteps, restRatio, sharpest } from "./sharp.ts";
import { REST_AFTER_MS, REST_FRAMES, RestClock, RestLayer, type RestState } from "../still.ts";
import { FrameTimes } from "../governor.ts";
import { cardClock, type CardClock } from "../card-time.ts";
import { TrueRun, type TrueSettings, type TrueStatus } from "../true-run.ts";
import { quality as qualityChoice } from "../device.ts";
import { LIBRARY } from "../passes.ts";
import { paintScene } from "./paint2d.ts";
import { pickItem, projectPoint, type StageCamera } from "./project.ts";
import { drawStill, type Still, type StillOptions } from "./stills.ts";
import type { SharedSeat } from "./shared.ts";

export type { StageCamera } from "./project.ts";

/**
 * What a level hands the stage each frame: the world layer's scene (gpu.ts `GpuDraw` without camera, size and
 * jitter) and its look. True draws through the finish; "shaded" is the chart's 3D style and "lines" Wireframe.
 */
export type StageScene = Omit<GpuDraw, "forward" | "up" | "fovY" | "width" | "height" | "ortho" | "near" | "far" | "jitter" | "centre"> & {
  look: "true" | "shaded" | "lines";
};

export type StageBackend = "webgpu" | "webgl2" | "canvas2d";

/** A frame sharpening at rest: its index in the running mean and its sub-pixel shift (still.ts `restJitter`). */
export interface RestStep {
  k: number;
  jitter: [number, number];
}

/** What a layer stage hands its scene: the canvas's renderer, sized by the stage before each `drawLayer`. */
export type StageDevice = Device;

/** What the level's `frame` is told. */
export interface StageFrame {
  /** The picture time at this frame (ui-contract picture-time.ts, CLK4): the page's time while running, the stepped
   * time while held. Anything that moves reads this, never the page's clock. */
  now: number;
  /** The picture clock's seconds since the campaign's epoch (CLK1), null with no clock. */
  clock_s: number | null;
  /** The picture in drawing pixels, and in CSS pixels with the ratio between. */
  width: number;
  height: number;
  css_w: number;
  css_h: number;
  dpr: number;
  backend: StageBackend;
  /** The quality controller's settings for this frame (its tier, render scale and pass parameters), when the stage has one. */
  quality: TrueSettings | null;
  /** True for a frame drawn to sharpen the picture at rest (the controller's still passes). */
  atRest: boolean;
  /** How far in from each side something lies over the picture (the side card), CSS pixels: the view's camera puts
   * the line of sight through the middle of the rest (project.ts `clearCentre`) and frames for its shape. */
  covered: Insets;
}

/** Distances in from a picture's sides, CSS pixels. */
export interface Insets {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface StageStatus {
  backend: StageBackend | "starting" | "none";
  /** Why this backend: "WebGPU", "WebGL2 (no WebGPU here)", "no GPU path on this device", "canvas tier chosen". */
  reason: string;
  frames: number;
  rest: RestState;
  rest_frames: number;
  /** The last frame's own drawing time, ms. */
  work_ms: number;
  quality: TrueStatus | null;
}

/**
 * A view's camera on the stage (step E, one view port): the one controller on the host (drag, wheel, keys, look
 * around, fly) and the port every caller drives it through. The view keeps the camera where it likes (its own state);
 * the stage reads and writes it here, redraws on each change and says so to the port's listeners.
 */
export interface StageCameraSpec extends Omit<CamInput, "height"> {
  /** The camera as a pose (ui-contract pose.ts), in metres about what it is about; null where it has none to report. */
  toPose(c: OrbitCam): Pose | null;
  /** The camera for a pose, or why it cannot be (words a script can show). */
  fromPose(p: Pose, now: OrbitCam): OrbitCam | string;
  /** Bring `p.about` into the picture first (a world centred): resolves null when `fromPose` can answer, else why. */
  place?(p: Pose): Promise<string | null>;
  /** Where a thing is drawn, metres about the camera's `about` (the port's `where`); null where it is not drawn. */
  where?(address: string): Vec3 | null;
  /** The hand has just moved it (a drag, the wheel, a key), as against a travel or the port. */
  onhand?(): void;
  /** False: the stage attaches no controller (the view drives the camera only through the port). */
  controls?: boolean;
  /** The element the controller listens on (the view's focusable box, for the keys); absent, the host. */
  target?: HTMLElement;
}

export interface StageOptions {
  /** The element the stage lives in: its size is the picture's unless `size` says otherwise. */
  host: HTMLElement;
  /** The level's own GPU canvas (classes and data attributes kept); absent, the stage makes one in `host`. */
  canvas?: HTMLCanvasElement;
  /** The level's own 2D canvas for the no-GPU picture; absent, the stage makes one beside the GPU canvas. */
  canvas2d?: HTMLCanvasElement;
  /** The scene and camera for this frame; null draws nothing (the level has nothing to show yet). Absent: a layer stage. */
  frame?(f: StageFrame): { scene: StageScene; camera: StageCamera } | null;
  /**
   * A layer stage (step D): what its renderer must be made with (stage/device.ts; `clear` gives it alpha). The scene
   * arrives through `setLayer`, and `drawLayer` draws each frame on the renderer the stage has sized.
   */
  layer?: Omit<DeviceAsk, "alpha" | "timing">;
  /** A stage of scenes whose picture is a layer's just now (the ground, UR7): that layer, to be drawn in place of `frame`'s
   * scene on the same renderer. Its scene comes through `setLayer` too. */
  layerNow?(): LayerPart | null;
  /** A layer stage: its picture has thin built parts (a tower's struts, a mast), so its edges are smoothed where the
   * device can (`quality.samples`). Asked before each frame; best kept the same, as a change builds its shaders again. */
  smooths?(): boolean;
  /** A layer stage: the frame just drawn also made things kept for later (the ground baked as it is read). The card's time
   * for it says nothing of the frames to come, so it is not told to the governor. */
  keeping?(): boolean;
  /** A layer stage's frame: draw on the renderer (already sized to `f`); `rest` set while sharpening. False: nothing
   * drawn; "part" and "held" as `Gpu.draw`'s: the frame waits on shaders, and is asked for again as they are ready. */
  drawLayer?(f: StageFrame, rest: RestStep | null): boolean | "part" | "held";
  /** A layer stage with no GPU: the plain picture (the ground's lines). Absent, `fallback` "paint" draws nothing. */
  paintPlain?(g: CanvasRenderingContext2D, f: StageFrame): void;
  /** A layer stage: this picture sharpens at rest through its own finish (`drawLayer` gets each rest step). */
  sharpens?(): boolean;
  /** The picture's size in CSS pixels; absent, the host's, followed as it resizes. */
  size?: () => { width: number; height: number };
  /** Drawing pixels per CSS pixel; absent, the device's ratio up to 2 (and within the GPU's largest picture). "rest": the
   * shared rule (sharp.ts), one while moving and the screen's own at rest, or always at a chosen Full. */
  pixelRatio?: ((css_w: number, css_h: number) => number) | "rest";
  /** The picture clock: frames run on while its rate is above zero. */
  clock?: () => PictureClock | null | undefined;
  /** Other continuous motion (a spin, a fly-in): frames run on while it says so. */
  animate?: () => boolean;
  /** Place the view by the device's speed and walk the recipe's degrade order (TrueRun); absent, drawn plain. */
  quality?: { recipe: RecipeDoc; source: string; tier?: TrueSettings["tier"] };
  /** Frames averaged at rest through the finish; absent, the tier's (16 on the GPU), 0 for none. */
  rest?: number | (() => number | undefined);
  /** "canvas2d" forces the plain picture (the person's tier choice); "auto" tries the GPU first. */
  backend?: "auto" | "canvas2d";
  /** With no GPU: "paint" draws the plain picture (the level's `paint2d`, else the generic one); "none" tells `onnogpu` and stops. */
  fallback?: "paint" | "none";
  paint2d?(g: CanvasRenderingContext2D, f: StageFrame, scene: StageScene, camera: StageCamera): void;
  onnogpu?(): void;
  /**
   * Also sharpen at rest what is drawn without the finish (a chart's look, the 2D picture): jittered frames averaged
   * on a layer over the live canvas (still.ts `RestLayer`, its `data-rest` the state), the 2D picture once at twice
   * the size. Absent: only a scene with the finish sharpens (in the finish's own running mean).
   */
  restLayer?: boolean;
  /** The canvas can be clear where nothing is drawn, for scenes that ask (`clear`): a globe over its card. */
  clear?: boolean;
  /** What lies over the picture, as insets from its sides (the screen's side card): handed to each frame as `covered`.
   * A property of the screen, not of the shot (a pose's `keep` is fitted inside what is left). Absent: nothing. */
  covered?: () => Insets | null | undefined;
  /** Ask the GPU for frame timing (the governor's signal, where the device has timestamp queries). */
  timing?: boolean;
  onstatus?(s: StageStatus): void;
  /** Each frame drawn, after it is on the canvas (a level that reads its own picture back, or times itself). */
  ondrawn?(f: StageFrame, ms: number): void;
  /** The view's camera (step E): the controller and the port. Absent: the port reports no camera and refuses aims. */
  camera?: StageCameraSpec;
  /** True while the view still waits on reads it asked for to draw its proper picture (port `settled("proper")`). */
  busy?(): boolean;
  /** Draw into one picture shared with other views (shared.ts) in place of a canvas and a renderer of its own. */
  shared?: SharedSeat | null;
}

/** What a stage asks of a layer to draw it. */
export type LayerPart = Pick<StageOptions, "layer" | "drawLayer" | "paintPlain" | "smooths" | "keeping" | "sharpens">;
/** With a layer's picture up, the worlds' own memory is given back after this, ms. */
const WORLDS_KEPT_MS = 20_000;

export interface Stage {
  readonly backend: StageStatus["backend"];
  /** Something the scene reads changed: draw again, and wait for rest again. */
  invalidate(): void;
  /** A camera-relative point on the picture in CSS pixels, from the last frame's camera; null behind it or before a frame. */
  project(rel: readonly [number, number, number]): { x: number; y: number; depth: number } | null;
  /** The item a press lands on, in CSS pixels from the picture's top left: its drawn disc, or `reach_px` round it. */
  pick(x: number, y: number, reach_px?: number): string | null;
  /** The last frame's scene and camera (for a postcard of exactly what is shown). */
  last(): { scene: StageScene; camera: StageCamera; css_w: number; css_h: number } | null;
  /** What is on the screen now, drawn again and copied: to lay over the page while another picture comes. */
  copy(): HTMLCanvasElement | null;
  /** This stage's picture drawn off screen at another size (a postcard): its last scene, or the one given. */
  still(o: StillOptions & { scene?: StageScene; camera?: StageCamera }): Promise<Still | null>;
  /** Turn the quality controller on (a recipe) or off (null): a view that switches into and out of True. */
  setQuality(q: StageOptions["quality"] | null): void;
  /** Hold drawing (a still being drawn has the device to itself); released, it draws again. */
  hold(on: boolean): void;
  /**
   * A layer stage's scene: made on the stage's renderer once the GPU is known (null where there is none), replacing
   * and disposing the one before; null clears it. The stage disposes the last one with itself.
   */
  setLayer<L extends { dispose(): void }>(make: ((d: StageDevice) => L | null | Promise<L | null>) | null, layer?: LayerPart): Promise<L | null>;
  /** The view's port (ui-contract view-port.ts): pose, set, aim, settled, drawn, still. */
  readonly port: ViewPort;
  /** The camera controller on the host (the view's stick and window keys reach it here); null with no camera. */
  readonly control: CamControl | null;
  /** Hand the one controller and the port to another view's camera (null: to none; only from `from`, where given): the picture goes on (shared.ts). */
  carry(to: StageCameraSpec | null, from?: StageCameraSpec): void;
  /** The camera changed outside the controller and the port (a framing step, a press that frames): redraw and tell. */
  moved(): void;
  dispose(): void;
}

/** A travel's easing: slow out, slow in. */
const ease = (u: number) => (u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u));
/** While anyone waits for the view to settle, how often the stage looks again without a frame, ms. */
const SETTLE_POLL_MS = 200;

const reducedMotion = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Start a stage. It draws its first frame as soon as its backend is ready and its level has a scene. */
/** The live camera without the screen's offset centre: what a still of the shot is drawn with. */
function shotCamera(c: StageCamera): StageCamera {
  if (!c.centre) return c;
  const { centre: _centre, ...rest } = c;
  return rest;
}

export function createStage(o: StageOptions): Stage {
  if (o.shared) return o.shared.picture.join(o, o.shared);
  let disposed = false;
  let held = false;
  let gpu: Gpu | null = null;
  // The last frame waits on shaders being built in the background (builds.ts): it is drawn again as each is ready, and
  // the picture is not at rest until it is whole.
  let late = false;
  // It lacks only its worlds' clouds and air (`Gpu.draw` "bare"): it comes to rest and sharpens without them, for they can
  // be a minute in the building, and is drawn afresh once nothing is left to build. It is not settled until then.
  let bare = false;
  // It was a frame at rest: the same rest frame is drawn again. Taken as a move instead, the picture would leave rest,
  // draw at the moving tier, come to rest and wait on the still tier's shaders once more, without end.
  let lateRest = false;
  const onBuilt = () => {
    if (disposed) return;
    if (bare && !late && !builds?.pending) return invalidate();
    if (!late) return;
    if (!lateRest) return invalidate();
    if (restFrame || restTimer) return;
    restFrame = pageFrame(restStep);
  };
  // A stage of a layer alone (step D), or one whose picture is a layer's just now (UR7).
  const alone = !o.frame;
  const layerIs = (): LayerPart | null => (alone ? o : (o.layerNow?.() ?? null));
  /** The picture on the screen is a layer's. */
  let onLayer: LayerPart | null = alone ? o : null;
  let device: Device | null = null;
  let builds: Builds | null = null;
  let layerClock: CardClock | null = null;
  // The worlds' scene on the device, made when one is first drawn and given back once a layer has long been up.
  let makeWorlds: (() => Gpu) | null = null;
  let worldsTurn: (() => void) | null = null;
  let layerTurn: (() => void) | null = null;
  let turnFor: ((ask: Pick<DeviceAsk, "logDepth">) => () => void) | null = null;
  let worldsGo: ReturnType<typeof setTimeout> | undefined;
  /** The card's own time for the last frames, where the view asked for timing and the device can say. */
  const cardMs = () => layerClock?.ms ?? null;
  let scene: { dispose(): void } | null = null;
  let sceneGen = 0;
  let deviceReady: (d: Device | null) => void = () => undefined;
  const deviceKnown = new Promise<Device | null>((res) => (deviceReady = res));
  let backend: StageStatus["backend"] = "starting";
  let reason = "";
  // The next frame asked of the picture time (CLK4): a cancel, or null when none is asked.
  let raf: (() => void) | null = null;
  // The picture time of the last frame drawn: rest frames sharpen that same moment.
  let lastNow: number | null = null;
  let restTimer: ReturnType<typeof setTimeout> | null = null;
  // The next rest frame (a cancel), on the screen's frame in page time, not picture time: a held picture still sharpens.
  let restFrame: (() => void) | null = null;
  let frames = 0;
  let workMs = 0;
  /** The last moving frame's own work, ms. */
  let restMs = 0;
  let lastFrame: { scene: StageScene; camera: StageCamera; css_w: number; css_h: number } | null = null;
  let run: TrueRun | null = null;
  // A film's first picture may be of a view with nothing moving, which no frame would draw again: the hold itself does.
  const offHeld = pictureTime.onchange((t) => void (t.held() && run?.filmed()));
  let runPixels = 0;
  let runTop = 1;
  const ownRest = new RestClock({ frames: 0 });
  let layer: RestLayer | null = null;
  const rest = () => (run && !layerMode() ? run.rest : ownRest);
  const doc = o.host.ownerDocument;

  // The camera (step E): the view's, driven by the one controller and the port.
  let cam = o.camera ?? null;
  type Travel = { from: OrbitCam; to: OrbitCam; t0: number | null; over_ms: number; done: (r: AimResult) => void };
  let travel: Travel | null = null;
  let poseDirty = false;
  const poseListeners = new Set<(p: Pose | null) => void>();
  let drawnWaiters: (() => void)[] = [];
  let settleWaiters: { level: SettleLevel; res: () => void }[] = [];
  let settlePoll: ReturnType<typeof setTimeout> | null = null;
  const stopTravel = (why: string) => {
    const t = travel;
    travel = null;
    t?.done(refused(why));
  };
  const camMoved = () => {
    poseDirty = true;
    invalidate();
  };
  const bind = (c: StageCameraSpec | null): CamControl | null =>
    c && c.controls !== false
      ? bindCam(c.target ?? o.host, {
          ...c,
          set: (to) => {
            stopTravel("the hand moved the camera");
            c.set(to);
            camMoved();
            c.onhand?.();
          },
          height: () => cssSize().height,
        })
      : null;
  let control = bind(cam);

  // Canvases: the level's, or the stage's own.
  let canvas = o.canvas ?? null;
  let canvas2d = o.canvas2d ?? null;
  const made: HTMLCanvasElement[] = [];
  const makeCanvas = (role: "gpu" | "2d") => {
    const c = doc.createElement("canvas");
    c.setAttribute("aria-hidden", "true");
    c.dataset.stage = role;
    c.style.display = "block";
    o.host.appendChild(c);
    made.push(c);
    return c;
  };

  // Size: the host's, followed, unless the level says.
  let hostW = o.host.clientWidth;
  let hostH = o.host.clientHeight;
  const ro =
    !o.size && typeof ResizeObserver === "function"
      ? new ResizeObserver(() => {
          if (o.host.clientWidth === hostW && o.host.clientHeight === hostH) return;
          hostW = o.host.clientWidth;
          hostH = o.host.clientHeight;
          invalidate();
        })
      : null;
  ro?.observe(o.host);
  const cssSize = () => (o.size ? o.size() : { width: hostW, height: hostH });
  // The shared rule's state: the picture on the canvas is drawn at its ratio at rest, and no frame has moved since.
  let sharp = false;
  let firstMove = false;
  /** Moving frames left whose time is not theirs: the card's time comes a few frames late, and a larger picture's would
   * be taken for the moving one's. */
  let notTimed = 0;
  // A still taken off screen (a wide or 4K saved picture) says how many pixels a point it is drawn at on its host, so
  // stars, lines and names keep the size they have on the page; the shared rule and its limits are for live views.
  const stillAt = Number(o.host.closest?.("[data-still-ratio]")?.getAttribute("data-still-ratio")) || 0;
  const screenRatio = () => (typeof devicePixelRatio === "number" && devicePixelRatio > 0 ? devicePixelRatio : 1);
  const top = (w: number, h: number) => (!stillAt && o.pixelRatio === "rest" && (backend === "webgpu" || backend === "webgl2") ? sharpest(w, h, screenRatio(), backend, pictureTime.held()) : 1);
  const ratio = (w: number, h: number, atRest = sharp) => {
    if (stillAt) return Math.min(stillAt, MOST_PX / Math.max(1, w), MOST_PX / Math.max(1, h));
    if (o.pixelRatio === "rest") {
      if (run) return run.ratio(atRest);
      if (!atRest) return 1;
      return restRatio(ratioSteps(top(w, h)), 1, cardMs() ?? restMs);
    }
    if (o.pixelRatio) return o.pixelRatio(w, h);
    const screen = screenRatio();
    return Math.min(2, screen, MOST_PX / Math.max(1, w), MOST_PX / Math.max(1, h));
  };

  let lastStatus = "";
  let lastEmit = -1e9;
  /** Where rest stands, as told: never "sharp" while a world still waits on its clouds. */
  const restState = () => (bare && rest().state === "sharp" ? "sharpening" : rest().state);

  const tell = (force = false) => {
    if (!o.onstatus) return;
    const r = rest();
    const q = run?.status() ?? null;
    const s: StageStatus = { backend, reason, frames, rest: restState(), rest_frames: r.frames, work_ms: workMs, quality: q };
    const sig = `${backend}|${s.rest}|${r.frames}|${q?.tier}|${q?.level}|${q?.badge.short ?? ""}`;
    const now = performance.now();
    // At most four times a second while frames run on, at once when anything but the frame count changed.
    if (!force && sig === lastStatus && now - lastEmit < 250) return;
    lastStatus = sig;
    lastEmit = now;
    o.onstatus(s);
  };

  const running = () => {
    const c = o.clock?.();
    return (!!c && c.rate > 0 && !reducedMotion()) || !!o.animate?.() || !!travel;
  };

  /** A travel's step for this frame (its time from the frames, so a stepped clock steps it). */
  function travelStep(now: number) {
    const t = travel;
    if (!t || !cam) return;
    t.t0 ??= now;
    const u = t.over_ms > 0 ? (now - t.t0) / t.over_ms : 1;
    cam.set(betweenCams(t.from, t.to, ease(u)));
    poseDirty = true;
    if (u >= 1) {
      travel = null;
      t.done(AIMED);
    }
  }

  /** After a frame is on the canvas: the port's waiters and listeners. */
  function afterDraw() {
    const w = drawnWaiters;
    drawnWaiters = [];
    for (const res of w) res();
    if (poseDirty && cam) {
      poseDirty = false;
      const p = cam.toPose(cam.get());
      for (const cb of poseListeners) cb(p);
    }
    checkSettled();
  }

  const isSettled = (level: SettleLevel): boolean => {
    if (disposed) return true;
    if (frames === 0) return false;
    if (level === "rough") return true;
    if (late || bare || o.busy?.()) return false;
    if (level === "proper") return true;
    if (travel || running()) return false;
    // At rest: sharpened where the picture sharpens, else drawn and still.
    if (!(scene_has_finish() || layerMode())) return !sharpens();
    return restFramesWanted() <= 0 || rest().state === "sharp";
  };
  function checkSettled() {
    if (!settleWaiters.length) return;
    const left: typeof settleWaiters = [];
    for (const w of settleWaiters) (isSettled(w.level) ? w.res() : left.push(w));
    settleWaiters = left;
    if (settlePoll) (clearTimeout(settlePoll), (settlePoll = null));
    if (left.length && !disposed) settlePoll = setTimeout(checkSettled, SETTLE_POLL_MS);
  }

  function frameInfo(now: number, atRest: boolean): StageFrame | null {
    const { width: css_w, height: css_h } = cssSize();
    if (!(css_w > 0) || !(css_h > 0)) return null;
    const dpr = ratio(css_w, css_h);
    const c = o.clock?.();
    return {
      now,
      clock_s: c ? clockAt(c, now) : null,
      width: Math.max(1, Math.round(css_w * dpr)),
      height: Math.max(1, Math.round(css_h * dpr)),
      css_w,
      css_h,
      dpr,
      backend: backend === "webgpu" || backend === "webgl2" ? backend : "canvas2d",
      quality: run ? run.settings(atRest) : null,
      atRest,
      covered: o.covered?.() ?? { left: 0, top: 0, right: 0, bottom: 0 },
    };
  }

  /** The picture would be drawn larger at rest than it is now. */
  const sharpens = () => {
    if (o.pixelRatio !== "rest" || sharp) return false;
    // Wireframe looks, and a ground with no finish, are lines one drawn pixel wide: larger, they would only turn thinner.
    if (onLayer ? !scene_has_finish() : !!lastFrame?.scene.wire) return false;
    const { width, height } = cssSize();
    return ratio(width, height, true) > ratio(width, height, false);
  };

  /** Choose the picture's size for this frame: larger once at rest, smaller again from the second frame that moves. The
   * first may be a lone change (a reading landing) with nothing moving, and never while a part of the picture still
   * waits on its shaders: a new size clears the canvas, and a frame then held back would leave it empty. */
  function setSharp(atRest: boolean) {
    if (o.pixelRatio !== "rest") return;
    if (atRest) (sharp = true), (firstMove = true);
    else if (firstMove) firstMove = false;
    else if (!late && !bare) sharp = false;
    if (!sharp) return;
    const { width, height } = cssSize();
    if (ratio(width, height, true) > ratio(width, height, false) || resized()) notTimed = 4;
  }

  /** At rest the quality draws more of the canvas's own pixels than it does moving. */
  const resized = () => !!run && run.settings(true).render_scale !== run.settings().render_scale;

  /** Draw one frame: `step` is the rest frame (its index in the running mean and its jitter), or null while moving. */
  function drawOne(now: number, step: RestStep | null, big2d?: HTMLCanvasElement, atRest = step !== null): boolean {
    if (step === null) travelStep(now);
    setSharp(atRest);
    lastNow = now;
    const k = step?.k ?? null;
    const jitter = step?.jitter;
    const its = layerIs();
    // Another kind of picture: what was learnt of the last one's size on the canvas says nothing of it.
    if (!alone && !!its !== !!onLayer) (late = false), (bare = false), (lastFrame = null);
    onLayer = its;
    if (run) run.timed = !!its && !!layerClock?.timed;
    if (its && run) run.smooths = !!its.smooths?.();
    // The first frame at rest is drawn as the moving ones, unless the rest is of another size: a mean of two sizes is none.
    const f0 = frameInfo(now, k !== null && (k > 0 || resized()));
    if (!f0) return false;
    // The 2D picture's rest frame: drawn once at twice the size off screen, then laid on the rest layer.
    const f = big2d ? { ...f0, width: f0.width * 2, height: f0.height * 2, dpr: f0.dpr * 2 } : f0;
    // The controller places by the view's pixels: a resize places it again.
    if (run) {
      const size = runSize(f);
      if (size.pixels !== runPixels || size.sharpest !== runTop) run.update({ pixels: (runPixels = size.pixels), sharpest: (runTop = size.sharpest) });
    }
    if (its) return drawLayer(its, f, step);
    const got = o.frame!(f);
    if (!got) return false;
    const { scene, camera } = got;
    lastFrame = { scene, camera, css_w: f.css_w, css_h: f.css_h };
    const t0 = performance.now();
    if (device && makeWorlds && canvas) {
      clearTimeout(worldsGo);
      worldsGo = undefined;
      worldsTurn?.();
      gpu ??= makeWorlds();
      if (canvas.style.width !== `${f.css_w}px`) canvas.style.width = `${f.css_w}px`;
      if (canvas.style.height !== `${f.css_h}px`) canvas.style.height = `${f.css_h}px`;
      if (run) run.smooths = !!scene.builts?.things.length;
      const finish = scene.finish ? { ...scene.finish, ...(run?.plainEdges ? { plain_edges: true } : {}), ...(!layerMode() ? { accumulate: k ?? 0 } : {}) } : undefined;
      const came = gpu.draw({
        ...scene,
        forward: camera.forward,
        up: camera.up,
        fovY: camera.fovY,
        width: f.width,
        height: f.height,
        ratio: f.dpr,
        ...(camera.ortho ? { ortho: camera.ortho } : {}),
        ...(camera.near !== undefined ? { near: camera.near } : {}),
        ...(camera.far !== undefined ? { far: camera.far } : {}),
        ...(camera.centre ? { centre: camera.centre } : {}),
        ...(finish ? { finish } : {}),
        ...(jitter && (jitter[0] !== 0 || jitter[1] !== 0) ? { jitter } : {}),
      }, "stand-in");
      late = came === "held" || came === "part";
      bare = came === "bare";
      if (came === "held") return false;
    } else if (backend === "canvas2d" && (canvas2d || big2d)) {
      const into = big2d ?? canvas2d!;
      if (into.width !== f.width) into.width = f.width;
      if (into.height !== f.height) into.height = f.height;
      if (!big2d) {
        into.style.width = `${f.css_w}px`;
        into.style.height = `${f.css_h}px`;
      }
      const g = into.getContext("2d");
      if (!g) return false;
      if (o.paint2d) o.paint2d(g, f, scene, camera);
      else paintScene(g, scene, camera, f.width, f.height);
    } else return false;
    workMs = performance.now() - t0;
    frames++;
    o.ondrawn?.(f, workMs);
    afterDraw();
    return true;
  }

  /** A layer stage's frame: the renderer sized (only when it changes) and the canvas laid out, then the scene's own draw. */
  function drawLayer(its: LayerPart, f: StageFrame, step: RestStep | null): boolean {
    const t0 = performance.now();
    if (device && canvas) {
      if (canvas.width !== f.width || canvas.height !== f.height) {
        device.renderer.setPixelRatio(1);
        device.renderer.setSize(f.width, f.height, false);
      }
      if (gpu) worldsGo ??= setTimeout(() => (gpu?.dispose(), (gpu = null), (worldsGo = undefined)), WORLDS_KEPT_MS);
      if (canvas.style.width !== `${f.css_w}px`) canvas.style.width = `${f.css_w}px`;
      if (canvas.style.height !== `${f.css_h}px`) canvas.style.height = `${f.css_h}px`;
      if (!scene) return false;
      layerTurn?.();
      const came = its.drawLayer?.(f, step) ?? false;
      late = came === "held" || came === "part";
      if (came !== false) layerClock?.drawn(!!its.keeping?.());
      if (came === false || came === "held") return false;
    } else if (backend === "canvas2d" && canvas2d && its.paintPlain) {
      if (canvas2d.width !== f.width) canvas2d.width = f.width;
      if (canvas2d.height !== f.height) canvas2d.height = f.height;
      canvas2d.style.width = `${f.css_w}px`;
      canvas2d.style.height = `${f.css_h}px`;
      const g = canvas2d.getContext("2d");
      if (!g) return false;
      its.paintPlain(g, f);
    } else return false;
    workMs = performance.now() - t0;
    frames++;
    o.ondrawn?.(f, workMs);
    afterDraw();
    return true;
  }

  // The last frame drawn while moving that asked for the next one straight away: the time to the next is the frame's
  // whole period as the person sees it, GPU included.
  let runningSince: number | null = null;
  const pauses = new FrameTimes();
  // Time left idle on purpose before the next moving frame (below), not part of the frame's period.
  let rested = 0;
  let slowTimer: ReturnType<typeof setTimeout> | null = null;
  /** One frame at the picture time's `now` (CLK4): the screen's frame while running, the step's while held. The
   * frame's period, the governor and the rest clock are timed on the page's own clock (`wall`). */
  function tick(now: number) {
    raf = null;
    if (disposed || held) return;
    const was = running();
    // After an idle wait the period says nothing of the frame; only a frame that followed straight on is measured.
    const afterRest = rested > 0;
    const wall = performance.now();
    // Held, frames come at the pace of the steps (a film being captured), which says nothing of the frame itself.
    const period = runningSince === null || afterRest || pictureTime.held() ? 0 : wall - runningSince;
    runningSince = null;
    rested = 0;
    lateRest = false;
    const filmed = pictureTime.held() && !!run?.filmed();
    const drew = drawOne(now, null);
    // A view may start moving with the very frame just drawn (a ship told to change its state): it runs on from here.
    // Left to the rest clock to notice, a slow GPU never drew the second frame (HM1: the Hail Mary's 44 parts).
    const moving = was || running();
    if (drew) {
      // A frame drawn while moving: the governor learns its time, and the wait for rest starts again. Its time is the
      // GPU's where the device can say (timestamp queries), else the work handed to it; but where frames come far
      // slower than the budget allows (twice over it), the period is what the person sees and is what the governor
      // learns. Without it a GPU that works in software (no timestamps, and every frame read back to the page) held
      // the land view's moving sea at its richest at 0.7 s a frame, and every press on the page waited on it (surface
      // e2e: 14 s to open the Show chip, 7 Dec 2026).
      restMs = workMs;
      if (run && (afterRest || notTimed > 0 || filmed)) {
        run.moved(wall);
        if (notTimed > 0) notTimed--;
      }
      else if (run && !(late && run.standsIn(wall))) {
        // A layer's own card time says how sharp it may be, not what it may leave out: the ground's quality is set by what
        // the page can keep up with (GOV3). Told the card's 28 to 38 ms, an AMD 890M that kept a German wood's trees
        // went down to Light and lost them (29 Dec 2026).
        const took = (onLayer ? null : layerClock?.ms) ?? workMs;
        // One long gap is a pause of the page (ground being read, a base set down); gaps that keep coming are the frames.
        const pace = pauses.pace(period, took);
        run.frame(pace > 2 * run.budget_ms ? Math.max(took, pace) : took, wall, cardMs());
      }
      ownRest.moved(wall);
      stopRest();
      layer?.hide();
      markRest();
      if (!moving) scheduleRest();
    }
    tell();
    if (moving) {
      if (drew) runningSince = wall;
      // Steer, never stop: where even the lowest level takes far longer than a frame (a GPU in software), the moving
      // picture is drawn for about half the time and the other half is left for presses and the rest of the page; it
      // still moves, and a change (invalidate) still draws at once. Two frames straight on (the second measured), then
      // an idle wait of two of their periods. The wait has no ceiling: the second frame is still being drawn and read
      // back during the first of those periods, so a wait held to 1.5 s left the page no time at all once a frame took
      // longer than that (Earth's sea in True behind the ground map, 2 to 5 s a frame on CI's software GPU: a press on the
      // map waited 30 s, surface-map e2e, red on main 20 Dec 2026).
      // Never while held: a stepped picture draws on each step, and a wait would miss one.
      const wait = drew && !afterRest && period > 0 && run?.floorSlow && !pictureTime.held() ? 2 * period : 0;
      if (wait > 0) {
        rested = wait;
        if (slowTimer) clearTimeout(slowTimer);
        slowTimer = setTimeout(() => ((slowTimer = null), kick()), wait);
      } else kick();
    }
  }

  const scene_has_finish = () => (onLayer ? !!device && !!onLayer.sharpens?.() : !!lastFrame?.scene.finish);
  /** This picture sharpens on the rest layer (no finish on it, or the 2D picture), not in the finish's mean. */
  const layerMode = () => !onLayer && !!o.restLayer && (backend === "canvas2d" || !scene_has_finish());
  const restAsked = () => (typeof o.rest === "function" ? o.rest() : o.rest);
  const restFramesWanted = () =>
    backend === "canvas2d" ? (o.restLayer ? (restAsked() ?? REST_FRAMES.canvas) : 0) : (restAsked() ?? REST_FRAMES[run?.settings().tier ?? "gpu-basic"]);
  /** The live canvas says where rest stands (`data-rest`), whichever way it sharpens. */
  const markRest = () => {
    const live = backend === "canvas2d" ? canvas2d : canvas;
    if (live) live.dataset.rest = restState();
  };

  function stopRest() {
    if (restTimer) (clearTimeout(restTimer), (restTimer = null));
    if (restFrame) (restFrame(), (restFrame = null));
  }

  function scheduleRest() {
    stopRest();
    if (disposed || held || late) return;
    if (!(scene_has_finish() || layerMode())) {
      // Nothing to average (a chart, Wireframe): drawn once more at the screen's own ratio.
      if (sharpens()) restTimer = setTimeout(sharpenOnce, REST_AFTER_MS);
      return;
    }
    const r = rest();
    if (!run || layerMode()) {
      const want = restFramesWanted();
      if (want <= 0) return;
      // The stage's own clock aims at the level's count; TrueRun's aims at its tier's.
      if (r.state === "moving" || r.frames === 0) ownRest.aim(want, performance.now());
    }
    const due = r.dueIn(performance.now());
    if (Number.isFinite(due)) restTimer = setTimeout(restStep, Math.max(1, due));
  }

  function sharpenOnce() {
    restTimer = null;
    if (disposed || held || running()) return;
    drawOne(lastNow ?? pictureNow(), null, undefined, true);
    tell(true);
  }

  function restStep() {
    restTimer = null;
    restFrame = null;
    if (disposed || held || running()) return;
    const r = rest();
    const now = performance.now();
    const step = r.next(now);
    if (!step) {
      if (r.state === "waiting") return void (restTimer = setTimeout(restStep, Math.max(1, r.dueIn(performance.now()))));
      // A device too slow to refine rests on the live picture: with no frame averaged in this rest, the layer still holds
      // the last rest's picture, and showing it put the old look back (Today's weather went on and never showed).
      if (r.state === "sharp" && r.frames > 0 && layerMode()) layer?.show("sharp");
      markRest();
      tell(true);
      checkSettled();
      return;
    }
    lateRest = false;
    const t0 = performance.now();
    if (layerMode()) {
      // On the rest layer: a jittered frame on the GPU, or the 2D picture at twice the size, averaged over the live one.
      const live = backend === "canvas2d" ? canvas2d : canvas;
      if (!live) return;
      const big = backend === "canvas2d" ? doc.createElement("canvas") : undefined;
      if (!drawOne(lastNow ?? pictureNow(), backend === "canvas2d" ? { k: step.k, jitter: [0, 0] } : step, big)) return;
      const host = live.parentElement ?? o.host;
      if (!layer) {
        if (getComputedStyle(host).position === "static") host.style.position = "relative";
        layer = new RestLayer(host, { reduced: reducedMotion() });
      }
      layer.cover(live);
      layer.add(big ?? live, step.k, live.width, live.height);
    } else {
      const drew = drawOne(lastNow ?? pictureNow(), step);
      if (late) {
        lateRest = true;
        r.held();
        return;
      }
      if (!drew) return;
    }
    r.done(performance.now(), performance.now() - t0);
    // Its own frames say it could be sharper than it was thought to be: the mean begins again at that size.
    if (run && r === run.rest && run.rested(cardMs())) {
      r.held();
      markRest();
      tell();
      restFrame = pageFrame(restStep);
      return;
    }
    if (r.state === "sharp" && layerMode()) layer?.show("sharp");
    markRest();
    tell();
    // The next rest frame waits for the screen's next frame, not a bare timer. The browser gives the next frame only once
    // the GPU has taken the last, so rest frames go at the speed the GPU really draws them. On a timer, the processor's
    // share of each frame (a few milliseconds) set the pace: on CI's software GPU, 16 rest frames were handed over in a
    // quarter of a second. The GPU then spent about 7 s drawing them, and the page answered nothing meanwhile
    // (9 Dec 2026: the run-through test's first night frame on the Moon).
    // A slow frame (a GPU in software): the next also waits as long as the last took, so the page answers between them.
    if (r.state === "sharpening") {
      const wait = r.dueIn(performance.now());
      if (wait > 0) restTimer = setTimeout(() => ((restTimer = null), (restFrame = pageFrame(restStep))), wait);
      else restFrame = pageFrame(restStep);
    } else (tell(true), checkSettled());
  }

  function kick() {
    if (!raf && !disposed && !held) raf = pictureFrame(tick);
  }

  function invalidate() {
    if (disposed) return;
    stopRest();
    kick();
  }

  // The quality controller (TrueRun): placed by the device once the GPU is known, dropped when the view leaves True.
  /** What it places by: the picture as it moves, one pixel a point under the shared rule. */
  const runSize = (f: Pick<StageFrame, "width" | "height" | "css_w" | "css_h">) =>
    o.pixelRatio === "rest" ? { pixels: Math.round(f.css_w) * Math.round(f.css_h), sharpest: top(f.css_w, f.css_h) } : { pixels: f.width * f.height, sharpest: 1 };
  let quality = o.quality ?? null;
  let qualityGen = 0;
  async function startQuality() {
    const gen = ++qualityGen;
    run?.dispose();
    run = null;
    const g = device;
    if (!quality || !g) return;
    const q = quality;
    if (disposed || gen !== qualityGen) return;
    const { width, height } = cssSize();
    const dpr = ratio(width, height);
    const size = runSize({ width: Math.round(width * dpr), height: Math.round(height * dpr), css_w: width, css_h: height });
    runPixels = Math.max(1, size.pixels);
    runTop = size.sharpest;
    run = new TrueRun({ recipe: q.recipe, library: LIBRARY, pixels: runPixels, sharpest: runTop, backend: g.backend, source: q.source, ...(q.tier ? { tier: q.tier } : {}), onChange: () => invalidate() });
    void run.place();
  }

  // The backend: the GPU unless the person chose the plain picture or the device has none.
  const useCanvas = (why: string, chosen = false) => {
    // `fallback: "none"` is for a device with no GPU; the plain picture the person chose is always painted.
    if (o.fallback === "none" && !chosen) {
      backend = "none";
      reason = why;
      tell(true);
      deviceReady(null);
      o.onnogpu?.();
      return;
    }
    backend = "canvas2d";
    reason = why;
    deviceReady(null);
    canvas2d ??= makeCanvas("2d");
    canvas2d.style.display = "";
    if (canvas) canvas.style.display = "none";
    tell(true);
    invalidate();
  };
  if (o.backend === "canvas2d") useCanvas("canvas tier chosen", true);
  // The person chose 2D canvas in Performance: every stage draws its plain picture, and a view with none (fallback
  // "none") is told so and draws its own flat form, as on a device with no GPU.
  else if (qualityChoice() === "canvas") useCanvas("2D canvas chosen in Performance");
  else {
    canvas ??= makeCanvas("gpu");
    if (canvas2d) canvas2d.style.display = "none";
    const c = canvas;
    void Promise.all([import("./device.ts"), import("./builds.ts"), alone ? null : import("../gpu.ts")])
      .then(async ([{ openDevice, sceneTurn }, { buildsOf }, worlds]) => {
        const d = await openDevice(c, { ...o.layer, alpha: !!o.clear, timing: !!o.timing });
        if (disposed) return void d?.renderer.dispose();
        if (!d) return useCanvas("no GPU path on this device");
        device = d;
        builds = buildsOf(d.renderer);
        builds.onready(onBuilt);
        const card = (layerClock = cardClock(d.renderer));
        // A stage of one kind of scene has its renderer to itself.
        if (worlds) makeWorlds = () => worlds.worldsOn(d, card);
        if (worlds && o.layerNow) (turnFor = (ask) => sceneTurn(d.renderer, ask)), (worldsTurn = turnFor({}));
        backend = d.backend;
        reason = d.backend === "webgpu" ? "WebGPU" : "WebGL2 (no WebGPU here)";
        deviceReady(d);
        await startQuality();
        if (disposed) return;
        tell(true);
        invalidate();
      })
      .catch(() => useCanvas("no GPU path on this device"));
  }

  const port: ViewPort = {
    pose: () => (cam ? cam.toPose(cam.get()) : null),
    set(p) {
      if (!cam) return refused("this view has no camera");
      const c = cam.fromPose(p, cam.get());
      if (typeof c === "string") return refused(c);
      stopTravel("a new camera was set");
      cam.set(c);
      camMoved();
      return AIMED;
    },
    async aim(p, over_s = 0) {
      if (!cam) return refused("this view has no camera");
      if (cam.place) {
        const why = await cam.place(p);
        if (why) return refused(why);
      }
      if (disposed) return refused("the view has closed");
      const now = cam;
      const c = now.fromPose(p, now.get());
      if (typeof c === "string") return refused(c);
      stopTravel("a new camera was aimed");
      if (!(over_s > 0) || reducedMotion() || typeof requestAnimationFrame !== "function") {
        cam.set(c);
        camMoved();
        return AIMED;
      }
      return new Promise<AimResult>((done) => {
        travel = { from: now.get(), to: c, t0: null, over_ms: over_s * 1000, done };
        camMoved();
      });
    },
    settled(level) {
      if (isSettled(level)) return Promise.resolve();
      return new Promise<void>((res) => {
        settleWaiters.push({ level, res });
        checkSettled();
      });
    },
    drawn() {
      return new Promise<void>((res) => {
        drawnWaiters.push(res);
        invalidate();
      });
    },
    async still(s) {
      const scene = lastFrame?.scene;
      const camera = lastFrame?.camera;
      if (!scene || !camera) return null;
      // A still is the shot, not the screen: the side card is not over it, so it is drawn centred (no `centre`).
      const got = await drawStill(scene, shotCamera(camera), { width: s.width, height: s.height });
      return got ? { canvas: got.canvas, backend: got.backend } : null;
    },
    onpose(cb) {
      poseListeners.add(cb);
      return () => poseListeners.delete(cb);
    },
    where: (a) => cam?.where?.(a) ?? null,
    centre: () => lastFrame?.camera.centre ?? [0.5, 0.5],
    widths() {
      // The camera at its nearest and its furthest, looking at what it is about, as picture widths (GZB1).
      if (!cam) return null;
      const its = cam;
      const lim = its.limits();
      const now = its.get();
      const across = (dist: number) => {
        const p = its.toPose({ ...now, dist, pan: [0, 0], held: null });
        return p && p.eye_m > 0 ? 2 * p.eye_m * Math.tan((p.fov_deg * Math.PI) / 360) : null;
      };
      const narrowest_m = across(lim.near);
      const widest_m = across(lim.far);
      return narrowest_m && widest_m ? { narrowest_m, widest_m } : null;
    },
  };

  return {
    get backend() {
      return backend;
    },
    port,
    get control() {
      return control;
    },
    carry(to, from) {
      if (to === cam || (from && from !== cam)) return;
      control?.detach();
      stopTravel("another view has the camera");
      cam = to;
      control = bind(to);
      camMoved();
    },
    moved: camMoved,
    invalidate,
    project(rel) {
      return lastFrame ? projectPoint(lastFrame.camera, lastFrame.css_w, lastFrame.css_h, rel) : null;
    },
    pick(x, y, reach_px) {
      return lastFrame ? pickItem(lastFrame.camera, lastFrame.css_w, lastFrame.css_h, lastFrame.scene.items, x, y, reach_px) : null;
    },
    last: () => lastFrame,
    copy() {
      const from = backend === "canvas2d" ? canvas2d : canvas;
      if (!from || frames === 0 || disposed) return null;
      // A graphics canvas holds its picture only in the task that drew it.
      if (backend !== "canvas2d" && !drawOne(lastNow ?? pictureNow(), null, undefined, sharp)) return null;
      const c = doc.createElement("canvas");
      c.width = from.width;
      c.height = from.height;
      c.getContext("2d")?.drawImage(from, 0, 0);
      return c;
    },
    still(s) {
      const scene = s.scene ?? lastFrame?.scene;
      const camera = s.camera ?? (lastFrame ? shotCamera(lastFrame.camera) : undefined);
      if (!scene || !camera) return Promise.resolve(null);
      return drawStill(scene, camera, s);
    },
    setQuality(q) {
      if (q === quality || (q && quality && q.recipe === quality.recipe && q.source === quality.source && q.tier === quality.tier)) return;
      quality = q ?? null;
      void startQuality().then(() => (tell(true), invalidate()));
    },
    hold(on) {
      if (held === on) return;
      held = on;
      if (on) return void stopRest();
      invalidate();
    },
    async setLayer(make, layer = o) {
      const gen = ++sceneGen;
      scene?.dispose();
      scene = null;
      layerTurn = null;
      if (!make) return null;
      const d = await deviceKnown;
      if (!d || disposed || gen !== sceneGen) return null;
      layerTurn = turnFor?.(layer.layer ?? {}) ?? null;
      layerTurn?.();
      const made = await make(d);
      if (disposed || gen !== sceneGen) {
        made?.dispose();
        return null;
      }
      scene = made;
      invalidate();
      return made;
    },
    dispose() {
      disposed = true;
      control?.detach();
      stopTravel("the view has closed");
      poseListeners.clear();
      for (const res of drawnWaiters) res();
      drawnWaiters = [];
      for (const w of settleWaiters) w.res();
      settleWaiters = [];
      if (settlePoll) clearTimeout(settlePoll);
      raf?.();
      raf = null;
      if (slowTimer) clearTimeout(slowTimer);
      clearTimeout(worldsGo);
      stopRest();
      offHeld();
      ro?.disconnect();
      run?.dispose();
      gpu?.dispose();
      sceneGen++;
      scene?.dispose();
      scene = null;
      device?.renderer.dispose();
      layer?.dispose();
      for (const c of made) c.remove();
    },
  };
}
