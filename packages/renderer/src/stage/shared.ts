// One picture several views draw into (UR4; one render engine design section 0: "One time axis. One space axis. All
// driving one render engine"). Each view hands its scene to the one stage, so there is one renderer, one frame loop,
// one governor and one meter for the page however many levels show. Before it each level opened a renderer of its own
// and the levels were laid over one another as canvases by the page's styles.
//
// A level joins with `createStage({ ..., shared })` and gets the same `Stage` back: its own camera port, the picture's
// backend, frames and quality. Every level's light is in its own unit about its own eye (light-cloud `origin`), so a
// web told in megaparsecs and a galaxy in kiloparsecs lie in one picture as long as the eyes look the same way through
// the same lens: whoever carries the camera sees to that. Their light is added before the finish, so a level coming up
// over another is a sum of light and nothing hides anything.
import { AIMED, refused, type AimResult, type Pose, type SettleLevel, type Vec3, type ViewPort } from "../../../ui-contract/src/index.ts";
import type { LightCloud } from "../gpu-light-cloud.ts";
import type { RecipeDoc } from "../recipe.ts";
import { turnedBy } from "../turned.ts";
import { createStage, type Stage, type StageCameraSpec, type StageFrame, type StageOptions, type StageScene, type StageStatus } from "./stage.ts";
import { pickItem, projectPoint, type StageCamera } from "./project.ts";

/** How a level stands in the picture this frame. */
export interface Share {
  /** 0 to 1: how much of its light is shown. At 0 it is drawn once, unseen, so its shaders are ready when it comes up. */
  light: number;
  /** The levels are put together in this order, the lowest first; the last of those shown gives the camera. */
  order: number;
}

/** What a view is handed to draw into the shared picture. */
export interface SharedSeat {
  picture: SharedPicture;
  share(): Share;
  /** This view is the one in front, not one of a journey's: the hand, the port and the quality are its own while it is
   * here. What it says of its camera goes through this first (level-picture.ts watches the hand there). */
  front?(c: StageCameraSpec): StageCameraSpec;
}

export interface SharedPicture {
  join(o: StageOptions, seat: Pick<SharedSeat, "share" | "front">): Stage;
  /** A share changed: draw again. */
  invalidate(): void;
  /** How many views have joined. */
  readonly parts: number;
  readonly stage: Stage;
  dispose(): void;
}

interface Drawn {
  scene: StageScene;
  camera: StageCamera;
  light: number;
}

type Finish = NonNullable<StageScene["finish"]>;

/** Their prints as one: a stretch holds back what is brighter than it, so what is averaged is how hard each holds back
 * (one over it; none is nothing held back), and the picture is such a print as far as the levels printed so are up. */
export function sharedFinish(parts: readonly { finish?: Finish; light: number }[]): Finish | undefined {
  const with_ = parts.filter((p) => p.finish);
  const front = with_.at(-1)?.finish;
  if (!front) return undefined;
  let all = 0;
  let held = 0;
  let prints = 0;
  for (const p of with_) {
    all += p.light;
    if (!p.finish!.stretch) continue;
    held += p.light / p.finish!.stretch;
    prints += p.light;
  }
  const { stretch: _own, ...rest } = front;
  return { ...rest, exposure: 1, ...(all > 0 && held > 0 ? { stretch: all / held, print: Math.max(prints / all, Math.min(1, prints)) } : all > 0 || !front.stretch ? {} : { stretch: front.stretch }) };
}

/** The turn from one level's axes to another's, as three rows; null where they are the same. */
export function turnBetween(from: StageCamera["axes"], to: StageCamera["axes"]): [Vec3, Vec3, Vec3] | null {
  if (from === to) return null;
  const at = (m: StageCamera["axes"], i: number, j: number) => (m ? m[i]![j]! : i === j ? 1 : 0);
  const t = [0, 1, 2].map((i) => [0, 1, 2].map((j) => at(to, 0, i) * at(from, 0, j) + at(to, 1, i) * at(from, 1, j) + at(to, 2, i) * at(from, 2, j))) as [Vec3, Vec3, Vec3];
  return t[0][0] + t[1][1] + t[2][2] > 3 - 1e-12 ? null : t;
}

/** The levels' scenes as one: their light added by their shares, the camera the front one's. */
export function togetherAs(parts: readonly Drawn[]): { scene: StageScene; camera: StageCamera } | null {
  const front = parts.filter((p) => p.light > 0).at(-1) ?? parts.at(-1);
  if (!front) return null;
  // One by itself is its own picture, whatever its style.
  if (parts.length === 1 && front.light >= 1) return { scene: front.scene, camera: front.camera };
  const finish = sharedFinish(parts.map((p) => ({ light: p.light, ...(p.scene.finish ? { finish: p.scene.finish } : {}) })));
  // The front one's clouds first: those with dust among them are put in order by their place in the list.
  // A wider level's, with no dust of its own, is all behind the front one's: its dust dims them.
  // Its galaxies, points at the exposure of its own faint glow, outshone the disc they lay behind: over the disc they are
  // seen at the disc's.
  const disc = front.scene.lightClouds?.find((c) => c.disc);
  const veilOf = (own: number, lies: readonly (readonly number[])[] | null): LightCloud["veil"] => {
    const taken = disc ? (disc.scale * (front.scene.finish?.exposure ?? 1)) / own : 1;
    if (!disc || !(taken < 1)) return null;
    // The disc stands still and is turned under the eye; the eye from its middle, in the front one's axes and then this one's.
    const inIts = (v: Vec3): Vec3 => (lies ? ([0, 1, 2].map((i) => lies[0]![i]! * v[0] + lies[1]![i]! * v[1] + lies[2]![i]! * v[2]) as Vec3) : v);
    return { eye: inIts(turnedBy(disc.origin, disc.turn ?? 0)), normal: inIts([0, 0, 1]), radius: disc.disc!, to: taken ** front.light };
  };
  const lightClouds = [...parts].reverse().flatMap((part) => {
    const { scene, light, camera } = part;
    const behind = part !== front && !scene.lightClouds?.some((c) => c.dust);
    const lies = turnBetween(camera.axes, front.camera.axes);
    // The camera's compensation is each level's own until they share one lens bar: in the light, as the finish has one.
    const ev = scene.finish?.exposure ?? 1;
    return (scene.lightClouds ?? []).map((c) => ({ ...c, scale: c.scale * ev, ...(behind && c.points ? { veil: veilOf(c.scale * ev, lies) } : {}), alpha: (c.alpha ?? 1) * light, ...(lies ? { lies } : {}), ...(behind ? { behind } : {}) }));
  });
  const shown = parts.filter((p) => p.light > 0);
  const { finish: _own, lightClouds: _its, stars: _sky, ...base } = front.scene;
  // The sky behind, of whichever has one, as far up as its level is.
  const sky = [...shown].reverse().find((p) => p.scene.stars);
  const skyLies = sky && turnBetween(sky.camera.axes, front.camera.axes);
  return {
    scene: {
      ...base,
      items: shown.flatMap((p) => p.scene.items),
      rings: shown.flatMap((p) => p.scene.rings ?? []),
      ...(shown.some((p) => p.scene.washes) ? { washes: shown.flatMap((p) => p.scene.washes ?? []) } : {}),
      dots: shown.flatMap((p) => (p.scene.dots ?? []).map((d) => (d.glow === undefined || p.light >= 1 ? d : { ...d, glow: d.glow * p.light }))),
      ...(lightClouds.length ? { lightClouds } : {}),
      ...(sky ? { stars: { ...sky.scene.stars!, gain: (sky.scene.stars!.gain ?? 1) * sky.light, dome_weight: (sky.scene.stars!.dome_weight ?? 1) * (sky.scene.stars!.dome_gain === undefined ? 1 : sky.light), ...(skyLies ? { lies: skyLies } : {}) } } : {}),
      ...(finish ? { finish } : {}),
    },
    // Nothing of a level's light hides anything, so the depths only have to hold every level's.
    camera: { ...front.camera, near: Math.min(...parts.map((p) => p.camera.near ?? 1e-3)), far: Math.max(1e7, ...parts.map((p) => p.camera.far ?? 0)) },
  };
}

interface Part {
  o: StageOptions;
  share(): Share;
  /** Drawn whole since it last changed. */
  ready: boolean;
  stamp: number;
  checking: boolean;
  inFrame: boolean;
  last: { scene: StageScene; camera: StageCamera; css_w: number; css_h: number } | null;
  /** A picture of it has been drawn. */
  shown: boolean;
  waiting: (() => void)[];
  drawn: (() => void)[];
  posed: Set<(p: Pose | null) => void>;
  moved: boolean;
}

/** A level's picture has been drawn whole as it was at `stamp`: those who asked before it are told. Where nothing has
 * changed since, so is whoever asked while it was being looked at: no further picture comes of a level that is ready. */
export function drawnWhole(p: Pick<Part, "stamp" | "ready" | "waiting">, stamp: number, asked: readonly (() => void)[]): void {
  if (p.stamp === stamp) p.ready = true;
  for (const res of [...asked, ...(p.ready ? p.waiting.splice(0) : [])]) res();
}

export function createSharedPicture(o: { host: HTMLElement; quality: { recipe: RecipeDoc; source: string }; /** The page's own canvases (classes kept); absent, the stage makes them. */ canvases?: { gpu: HTMLCanvasElement; plain: HTMLCanvasElement }; /** Frames run on (a level coming up). */ animate?(): boolean; /** Where the line of sight meets the picture (`StageCamera.centre`), whichever level is in front. */ centre?(): readonly [number, number] | undefined; onstatus?(s: StageStatus): void }): SharedPicture {
  const parts: Part[] = [];
  let front: Part | null = null;
  let status: StageStatus | null = null;
  let disposed = false;

  /** The levels in this frame: those with light in it, and any not yet drawn whole. */
  function partsNow(f: StageFrame): (Drawn & { part: Part })[] {
    const out: (Drawn & { part: Part; order: number })[] = [];
    for (const part of parts) {
      const { light, order } = part.share();
      part.inFrame = false;
      if (!(light > 0) && part.ready) continue;
      const got = part.o.frame?.(f);
      if (!got) continue;
      part.inFrame = true;
      part.last = { ...got, css_w: f.css_w, css_h: f.css_h };
      out.push({ ...got, light: Math.max(0, Math.min(1, light)), part, order });
    }
    return out.sort((a, b) => a.order - b.order);
  }
  let now: ReturnType<typeof partsNow> = [];

  const stage = createStage({
    host: o.host,
    ...(o.canvases ? { canvas: o.canvases.gpu, canvas2d: o.canvases.plain } : {}),
    pixelRatio: "rest",
    // The card's own time: the work handed to it does not show what soft clouds cost to fill.
    timing: true,
    // The level in front says whether its picture is averaged at rest, what its clock is and what lies over it.
    rest: () => (front ? front.o.rest as number | undefined : 0),
    clock: () => front?.o.clock?.(),
    covered: () => front?.o.covered?.(),
    quality: o.quality,
    animate: () => !!o.animate?.() || parts.some((p) => p.share().light > 0 && !!p.o.animate?.()),
    busy: () => parts.some((p) => (p.share().light > 0 || !p.ready) && !!p.o.busy?.()),
    // A layer in front (the ground) is the whole picture: nothing of another level is drawn with it.
    layerNow() {
      const its = front && !front.o.frame && front.share().light > 0 ? front : null;
      if (its) for (const p of parts) p.inFrame = p === its;
      return its?.o ?? null;
    },
    frame(f) {
      const got = togetherAs((now = partsNow(f)));
      const centre = o.centre?.();
      return got && centre ? { ...got, camera: { ...got.camera, centre } } : got;
    },
    paint2d(g, f) {
      if (now.length === 1 && now[0]!.light >= 1) return now[0]!.part.o.paint2d?.(g, f, now[0]!.scene, now[0]!.camera);
      // No GPU: each level paints its own plain picture, and they are added together.
      const c = g.canvas;
      c.width = f.width;
      c.height = f.height;
      g.fillStyle = "#000";
      g.fillRect(0, 0, c.width, c.height);
      for (const p of now) {
        if (!(p.light > 0) || !p.part.o.paint2d) continue;
        const off = c.ownerDocument.createElement("canvas");
        const own = off.getContext("2d");
        if (!own) continue;
        off.width = f.width;
        off.height = f.height;
        p.part.o.paint2d(own, f, p.scene, p.camera);
        g.globalCompositeOperation = "lighter";
        g.globalAlpha = p.light;
        g.drawImage(off, 0, 0, c.width, c.height);
        g.globalAlpha = 1;
        g.globalCompositeOperation = "source-over";
      }
    },
    onstatus(s) {
      status = s;
      o.onstatus?.(s);
      for (const p of parts) p.o.onstatus?.(s);
    },
    ondrawn(f, ms) {
      for (const p of parts) {
        if (!p.inFrame) continue;
        p.shown = true;
        p.o.ondrawn?.(f, ms);
        for (const res of p.drawn.splice(0)) res();
        if (p.moved && p.o.camera) {
          p.moved = false;
          const at = p.o.camera.toPose(p.o.camera.get());
          for (const cb of p.posed) cb(at);
        }
        if (p.ready || p.checking) continue;
        p.checking = true;
        const stamp = p.stamp;
        // Who asked before this frame is answered by it, whatever changes after: a level that keeps changing would
        // otherwise never be ready.
        const asked = p.waiting.splice(0);
        void stage.port.settled("proper").then(() => {
          p.checking = false;
          if (disposed) return asked.forEach((res) => res());
          drawnWhole(p, stamp, asked);
          if (!p.ready || p.waiting.length) stage.invalidate();
        });
      }
    },
  });

  function join(po: StageOptions, { share, front: asFront }: Pick<SharedSeat, "share" | "front">): Stage {
    if (!po.frame && !(po.drawLayer && asFront)) throw new Error("only a view that hands its scene over, or a layer in front, can join a shared picture");
    const layer = !po.frame;
    const held = asFront && po.camera ? asFront(po.camera) : null;
    const p: Part = { o: po, share, ready: false, stamp: 0, checking: false, inFrame: false, last: null, shown: false, waiting: [], drawn: [], posed: new Set(), moved: false };
    parts.push(p);
    if (held) front = p;
    // Told on the next turn, as a stage of its own would: the view is still being set up.
    if (status) queueMicrotask(() => parts.includes(p) && status && po.onstatus?.(status));
    const cam: StageCameraSpec | null = po.camera ?? null;
    const invalidate = () => {
      p.stamp++;
      p.ready = false;
      stage.invalidate();
    };
    const moved = () => {
      p.moved = true;
      stage.invalidate();
    };
    const port: ViewPort = {
      ...stage.port,
      pose: () => (cam ? cam.toPose(cam.get()) : null),
      set(pose): AimResult {
        if (!cam) return refused("this view has no camera");
        const c = cam.fromPose(pose, cam.get());
        if (typeof c === "string") return refused(c);
        cam.set(c);
        moved();
        return AIMED;
      },
      // The one camera is carried by whoever holds the picture: a level is put where it is told, with no travel of its own.
      aim: async (pose) => port.set(pose),
      settled(level: SettleLevel) {
        const whole = p.ready || !parts.includes(p) ? Promise.resolve() : new Promise<void>((res) => (p.waiting.push(res), stage.invalidate()));
        return level === "rough" ? (p.shown ? Promise.resolve() : port.drawn()) : level === "proper" ? whole : whole.then(() => stage.port.settled(level));
      },
      drawn: () => new Promise<void>((res) => (parts.includes(p) ? (p.drawn.push(res), invalidate()) : res())),
      onpose(cb) {
        p.posed.add(cb);
        return () => p.posed.delete(cb);
      },
      where: (a) => cam?.where?.(a) ?? null,
      centre: () => p.last?.camera.centre ?? [0.5, 0.5],
      widths: () => null,
    };
    if (held) stage.carry(held);
    // The one in front has the stage's own port, once a picture of it has been drawn: it travels, and says its widths.
    const unhook: (() => void)[] = [];
    const seen = () => (p.shown || !parts.includes(p) ? Promise.resolve() : new Promise<void>((res) => (p.drawn.push(res), stage.invalidate())));
    const mine = <A extends unknown[], R>(f: (...a: A) => R, gone: R) => (...a: A): R => (parts.includes(p) ? f(...a) : gone);
    const left = refused("the view has closed");
    const own: ViewPort = {
      ...stage.port,
      pose: mine(stage.port.pose, null),
      set: mine(stage.port.set, left),
      aim: mine(stage.port.aim, Promise.resolve(left)),
      settled: (level) => seen().then(() => (level === "rough" || !parts.includes(p) ? undefined : port.settled("proper").then(() => (level === "rest" && parts.includes(p) ? stage.port.settled(level) : undefined)))),
      drawn: port.drawn,
      onpose(cb) {
        const off = stage.port.onpose(cb);
        unhook.push(off);
        return off;
      },
    };
    // A layer is left out of by its own recipe: what there is to leave out of the ground is not what there is in space.
    if (layer) stage.setQuality(po.quality ?? null);
    stage.invalidate();
    return {
      ...stage,
      get backend() {
        return stage.backend;
      },
      port: held ? own : port,
      get control() {
        return held ? stage.control : null;
      },
      carry: () => undefined,
      invalidate,
      moved: held ? () => (invalidate(), stage.moved()) : moved,
      project: (rel) => (p.last ? projectPoint(p.last.camera, p.last.css_w, p.last.css_h, rel) : null),
      pick: (x, y, reach_px) => (p.last ? pickItem(p.last.camera, p.last.css_w, p.last.css_h, p.last.scene.items, x, y, reach_px) : null),
      last: () => p.last,
      // One recipe for the picture, whatever each level would have asked for by itself; the one in front says whether it is True.
      setQuality: (q) => (held ? stage.setQuality(q ? o.quality : null) : undefined),
      setLayer: (make) => (layer && parts.includes(p) ? stage.setLayer(make, po) : Promise.resolve(null)),
      dispose() {
        const i = parts.indexOf(p);
        if (i >= 0) parts.splice(i, 1);
        if (front === p) front = null;
        if (layer) void stage.setLayer(null), stage.setQuality(o.quality);
        for (const res of [...p.waiting.splice(0), ...p.drawn.splice(0)]) res();
        p.posed.clear();
        for (const off of unhook) off();
        if (held) stage.carry(null, held);
        if (!disposed) stage.invalidate();
      },
    };
  }

  return {
    join,
    invalidate: () => stage.invalidate(),
    get parts() {
      return parts.length;
    },
    stage,
    dispose() {
      disposed = true;
      for (const p of parts.splice(0)) for (const res of [...p.waiting, ...p.drawn]) res();
      stage.dispose();
    },
  };
}
