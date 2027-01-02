// The one picture behind the levels a person looks at (UR4b; one render engine design section 0, Alex, 31 Dec 2026:
// "We should never have more than 1 copy of a susyem", "the mouse wheel to zoom from gaactic thread to pebble is teh
// dream"). The shell keeps one of these. Each level's view takes a place in it as it opens (`sit`) and gives it back as
// it closes, so going from one level to the next keeps the renderer, its settings, the one hand on the camera and what
// is on the screen: the picture's own element is carried from view to view.
//
// The wheel goes across levels. Each level says where home is in its own frame, so the camera is known as one place in
// space (megaparsecs from home, in the galaxy's own axes) whichever level is drawn. Zoomed past a level's end, the shell
// is asked for the next (`oncross`); the level left stays on the screen as it was, still zooming under the hand, until
// the next has drawn, and then goes over to it. Nothing waits for the next level's reads.
//
// The three styles cross by the same hand (UR4e). True goes over as light. Wireframe and a turned chart keep the camera
// and change at once. A chart page (a map drawn on the page, no stage) zooms on the page and then turns to the next one
// (`page`; design 18.2): a still of the page left stays over the new one, still zooming, until that is drawn.
import { constant, skyToGalaxy, turnBy, type Level, type Vec3 } from "../../../ui-contract/src/index.ts";
import { quality } from "../device.ts";
import type { LightCloud } from "../gpu-light-cloud.ts";
import type { RecipeDoc } from "../recipe.ts";
import { turnedBy } from "../turned.ts";
import { ABOVE, movedOff, PAGE_YAW, tipCamera, TIP_MS } from "./chart-tip.ts";
import { bindCam, orbitCamEye, orbitCamLook, zoomCam, type CamControl, type CamInput, type OrbitCam } from "./control.ts";
import { createSharedPicture, type SharedPicture, type SharedSeat } from "./shared.ts";
import type { Stage, StageCameraSpec, StageOptions } from "./stage.ts";

const MPC_M = 1e6 * constant("pc");
const reduced = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

/** The levels one wheel turn goes through, widest first, and the picture's width (Mpc across what is looked at) where each
 * gives way to the next going in (`down`) and to the one before going out (`up`). The two are apart, so a hand resting at
 * the join does not flick between them (fudge UR4b-level-joins). */
export const LEVEL_WIDTHS: readonly { level: Level; down?: number; up?: number }[] = [
  { level: "web", down: 220 },
  { level: "filament", up: 330, down: 24 },
  { level: "nearby", up: 40, down: 0.2 },
  { level: "galaxy", up: 0.3, down: 3e-4 },
  { level: "local", up: 4.5e-4, down: 2e-8 },
  { level: "system", up: 3e-8 },
];
/** Our galaxy's gas and glow are gone from behind the stars near home once the picture is this wide, Mpc (fudge UR5b-behind). */
const BEHIND_TO = 2.5e-5;
/** How long one level takes to go over to the next once it has drawn, ms. */
export const CROSS_MS = 600;
/** A level that never draws gives up its place on the screen, and an unused picture its memory, after this, ms. */
const GIVE_UP_MS = 30_000;
/** The longest the view waits for a picture of itself to leave behind before it goes without, ms. */
const HOLD_WAIT_MS = 4000;
const LET_GO_MS = 20_000;

/** The camera as one place in space: where the eye is and what it looks at, Mpc from home in the galaxy's axes. */
export interface EyeAt {
  eye: Vec3;
  look: Vec3;
  /** As a level is come to: what the wheel was closing on, and the system that is, where it is one. */
  goal?: Vec3;
  system?: string;
}

/** The level a picture `width` Mpc across belongs to, coming from `level`. */
export function levelOfWidth(level: Level, width_mpc: number): Level {
  let i = LEVEL_WIDTHS.findIndex((l) => l.level === level);
  if (i < 0 || !(width_mpc > 0)) return level;
  while (LEVEL_WIDTHS[i]!.down !== undefined && width_mpc < LEVEL_WIDTHS[i]!.down!) i++;
  while (LEVEL_WIDTHS[i]!.up !== undefined && width_mpc > LEVEL_WIDTHS[i]!.up!) i--;
  return LEVEL_WIDTHS[i]!.level;
}

/** Zooming in on home: what is looked at closes on home as the picture closes on `end`, and is home when it gets there.
 * `off`: how far off home it is looking now; `from` and `to`: the distances before and after. */
export function closingIn(off: Vec3, from: number, to: number, end: number): Vec3 {
  if (to >= from) return off;
  const k = Math.max(0, Math.min(1, (to - end) / Math.max(1e-12, from - end)));
  return [off[0] * k, off[1] * k, off[2] * k];
}

/** A level's own frame: where home is in it, metres a display unit, and, where its axes are not the galaxy's own, the turn
 * from them to those, as three rows. */
export interface LevelFrame {
  home: Vec3;
  m_per_unit: number;
  axes?: readonly (readonly number[])[];
}
/** A direction in the galaxy's axes as one in a level's own, and back. */
const toOwn = (f: LevelFrame, v: Vec3): Vec3 => (f.axes ? turnBy([0, 1, 2].map((i) => [0, 1, 2].map((j) => f.axes![j]![i]!)), v) : v);
const fromOwn = (f: LevelFrame, v: Vec3): Vec3 => (f.axes ? turnBy(f.axes, v) : v);

/** The frame of a map of the stars about a place in our galaxy (`pc` from its centre), which stands at `at` on it: its axes
 * are the sky's there. `units` of the map to a parsec. */
export function starMapFrame(pc: Vec3, units = 1, at: Vec3 = [0, 0, 0]): LevelFrame {
  return placeFrame(pc, skyToGalaxy(pc), constant("pc") / units, at);
}
/** The frame of a place in our galaxy (`pc` from its centre) told in axes of its own, standing at `at` in it. */
export function placeFrame(pc: Vec3, axes: NonNullable<LevelFrame["axes"]>, m_per_unit: number, at: Vec3 = [0, 0, 0]): LevelFrame {
  const c = toOwn({ home: at, m_per_unit, axes }, pc);
  const units = constant("pc") / m_per_unit;
  return { home: [at[0] - c[0] * units, at[1] - c[1] * units, at[2] - c[2] * units], m_per_unit, axes };
}
/** Which way is up on the star maps (the sky's north), in a frame's own axes. */
export const skyUpIn = (f: LevelFrame): Vec3 => toOwn(f, [0, 0, -1]);
/** How far off a level's outer end is, by this lens, in its own units, and a little past it. */
export const outEnd = (level: Level, f: LevelFrame, fovY: number) => (((1.1 * LEVEL_WIDTHS.find((l) => l.level === level)!.up!) / 2 / Math.tan(fovY / 2)) * MPC_M) / f.m_per_unit;
/** A camera told in space as one in a level's own frame: its orbit, and how far off that frame's plane what it looks at is. */
export function orbitIn(f: LevelFrame, at: EyeAt): { cam: OrbitCam; lift: number } {
  const k = MPC_M / f.m_per_unit;
  const own = (v: Vec3): Vec3 => toOwn(f, v).map((x, i) => x * k + f.home[i]!) as Vec3;
  const [e, l] = [own(at.eye), own(at.look)];
  const d = sub(e, l);
  const r = Math.hypot(...d) || 1;
  return { cam: { yaw: Math.atan2(d[1], d[0]), pitch: Math.asin(Math.max(-1, Math.min(1, d[2] / r))), dist: r, pan: [l[0], l[1]] }, lift: l[2] };
}

/** What a level's view tells the picture as it takes its place. */
export interface SitAt {
  /** "ground": a world's, which no width of the picture goes in to: the way there and back is the world's own (`hold`). */
  level: Level | "ground";
  /** Its frame: where home is in it and metres a display unit, or null where it shows no home (another galaxy, another
   * time): then the wheel ends at its own limits. */
  frame(): LevelFrame | null;
  /** What the wheel closes on going in, in its own units; null: it does not go in from here. Left out: home. */
  goal?(): Vec3 | null;
  /** The system at its goal: the one the wheel goes in to, or is in. */
  system?(): string | null;
  /** Where its line of sight meets the picture, shares of its width and height, where that is not the middle. */
  centre?(): readonly [number, number];
  /** What it looks at now, in its own units, where its camera's orbit does not say (the web, off its middle plane). */
  look?(): Vec3;
  /** This is its chart, turned (Chart 3D): it opens from straight above and tips over, when it is its flat page that was turned. */
  tips?(): boolean;
  /** Where a camera straight above sees what its flat page shows, for a level whose page keeps no camera (the system's);
   * null or left out: wherever it is looking from. */
  above?(): Pick<OrbitCam, "dist" | "pan"> | null;
  /** The wheel brought the camera here from another level: put it so. The eye is as far off as shows as much by this one's own
   * lens. */
  arrive(at: EyeAt): void;
}

export interface LevelPicture {
  /** A level's view takes its place: the picture goes into `el`, under whatever the view lays over it. */
  sit(el: HTMLElement, at: SitAt): SharedSeat;
  /** A level's chart page takes its place: the hand on `el` zooms and slides it, and goes on to the next level. */
  page(el: HTMLElement, at: PageAt): { dispose(): void };
  /** The view zoomed by its own buttons: as the hand's. */
  zoomed(): void;
  /** `go` is called once the picture is held: at once, or when one can be taken. The view here gives way to the ground under it, or the ground to the world from above: what is on the screen stays, as
   * it is, over the one that comes until that is drawn, and fades into it. The ground says so itself (`reached`), rough
   * as it first is. */
  hold(to: Held, go: () => void): void;
  reached(): void;
  /** What the picture held is waiting for. */
  readonly held: Held | null;
  /** The wheel is bringing the next level here: the one left is still on the screen. */
  readonly crossing: boolean;
  /** The chart here is about to be turned (Chart 2D to Chart 3D): the next view of this level opens where the page is now, from
   * straight above, and tips over to how it is framed. */
  turn(): void;
  /** The turned chart here is about to be laid flat: it tips up to straight above, and `then` is called to change it for its
   * page, which opens where it stood. At once, where there is nothing to tip. */
  lay(then: () => void): void;
  /** Another way out of the level than the wheel: the picture does not stay on. */
  drop(): void;
  dispose(): void;
}

export type Held = "ground" | "system";

/** Space itself: megaparsecs from home. */
const SPACE: LevelFrame = { home: [0, 0, 0], m_per_unit: MPC_M };
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const scaled = (a: Vec3, k: number): Vec3 => [a[0] * k, a[1] * k, a[2] * k];

/** The level left behind on the screen, seen from wherever the camera now is. */
interface Left {
  /** Its last picture in the one stage, or a still of its page. */
  stage: Stage | null;
  still: HTMLElement | null;
  /** Light that goes over to the next level's; else it is changed for it at once. */
  light: boolean;
  /** In the galaxy's axes. */
  camera: { forward: Vec3; up: Vec3; fovY: number; centre?: readonly [number, number]; /** Those its own scene is told in. */ axes?: LevelFrame["axes"] };
  at: EyeAt;
  /** What the wheel was closing on, as `at` is told, and the system there. */
  goal: Vec3;
  system?: string;
  /** It stays behind the next level's own. */
  stays?: boolean;
  /** It stands as it was, and no hand moves it, until this is drawn. */
  held?: Held;
}

/** A page that is a map from above: its hand, as an orbit looking straight down (`page`). */
export interface PageAt extends SitAt {
  hand: Omit<CamInput, "height">;
  /** Its picture is on the page (what it reads is in). */
  drawn(): Promise<void>;
}

/** A flat page's lens: one its distance off across, so the hand's distance is the page's width. */
const PAGE_FOV = 2 * Math.atan(0.5);
/** The hand on a page that is a map from straight above, north up: `width` across its shorter side, `at` in the middle. */
export function pageHand(o: { width(): number; at(): [number, number]; put(width: number, at: [number, number]): void; least(): number; widest(): number; /** Where the wheel closes on, and the width it is there by; null: it stays where it is. */ home?(): { at: [number, number]; by: number } | null }): PageAt["hand"] {
  const limits = () => ({ pitch: 1.5, near: o.least(), far: o.widest() });
  return {
    get: () => ({ yaw: -Math.PI / 2, pitch: Math.PI / 2, dist: o.width(), pan: o.at() }),
    set: (c) => o.put(c.dist, [c.pan[0], c.pan[1]]),
    limits,
    fovY: () => PAGE_FOV,
    flat: () => true,
    zoom(c, by) {
      const to = zoomCam(c, by, limits());
      const h = o.home?.();
      if (!h) return to;
      const off = closingIn([c.pan[0] - h.at[0], c.pan[1] - h.at[1], 0], c.dist, to.dist, h.by);
      return { ...to, pan: [h.at[0] + off[0], h.at[1] + off[1]] };
    },
  };
}

/** An element as it looks now, to stay on the page after its view has gone: drawings copied, names and hooks taken off. */
function stillOf(el: HTMLElement): HTMLElement {
  const c = el.cloneNode(true) as HTMLElement;
  const from = el.querySelectorAll("canvas");
  for (const [i, to] of [...c.querySelectorAll("canvas")].entries()) if (from[i]!.width && from[i]!.height) to.getContext("2d")?.drawImage(from[i]!, 0, 0);
  for (const x of [c, ...c.querySelectorAll("*")]) for (const a of [...x.attributes]) if (a.name === "id" || a.name === "tabindex" || a.name === "role" || a.name.startsWith("data-") || a.name.startsWith("aria-")) x.removeAttribute(a.name);
  const { color, font } = getComputedStyle(el);
  Object.assign(c.style, { position: "absolute", inset: "0", width: "100%", height: "100%", margin: "0", overflow: "hidden", color, font });
  return c;
}

/** The longest a turned chart waits for its first whole picture before it tips over. */
const TIP_WAIT_MS = 1200;

export function createLevelPicture(o: {
  /** Where the picture stays between two views, over the place they fill. */
  between: HTMLElement;
  /** The one set of performance settings every level is drawn by. */
  recipe: RecipeDoc;
  /** The wheel has gone past a level's end: open this one. False: it cannot be now, and the wheel ends here. */
  oncross(to: Level, from: Level, system?: string): boolean;
}): LevelPicture {
  const doc = o.between.ownerDocument;
  const host = doc.createElement("div");
  host.dataset.levelPicture = "";
  host.style.cssText = "position:absolute;inset:0;overflow:hidden";
  let picture: SharedPicture | null = null;
  let plain = false;
  let sitting: { at: SitAt; spec: Pick<StageCameraSpec, "get" | "set" | "fovY"> | null; el: HTMLElement; page?: boolean; redraw?(): void } | null = null;
  /** The chart's other face is coming: where the one left stood, by the other's own lens (null: nowhere to say). */
  let facing: { level: Level | null; page: boolean; at: EyeAt | null; fovY: number; /** How much taller the place is than the page's shorter side. */ tall: number } | null = null;
  let stopTip = () => {};
  let left: Left | null = null;
  /** Our galaxy, still behind the stars near home as the camera goes in among them, fading as it does (UR5b). */
  let behind: Left | null = null;
  let leaving: Level | null = null;
  /** When the level that has come started to come up. */
  let since: number | null = null;
  /** Where the view left filled the page. */
  let box: DOMRect | null = null;
  let stillAt = () => {};
  let hand: CamControl | null = null;
  let giveUp: ReturnType<typeof setTimeout> | undefined;
  let letGo: ReturnType<typeof setTimeout> | undefined;

  function made(): SharedPicture {
    // The person's choice of 2D canvas may have changed since it was made.
    if (picture && !left && plain !== (quality() === "canvas")) (picture.dispose(), (picture = null), host.replaceChildren());
    if (picture) return picture;
    plain = quality() === "canvas";
    const canvas = (kind: string) => {
      const c = doc.createElement("canvas");
      c.className = kind;
      c.setAttribute("aria-hidden", "true");
      c.style.cssText = "position:absolute;inset:0;width:100%;height:100%";
      host.append(c);
      return c;
    };
    return (picture = createSharedPicture({ host, canvases: { gpu: canvas("gpu"), plain: canvas("c2d") }, quality: { recipe: o.recipe, source: "render.levels" }, animate: () => since !== null }));
  }

  /** The camera of the view here now, or of the one left. */
  function eyeNow(): EyeAt | null {
    if (!sitting?.spec) return left?.at ?? null;
    const f = sitting.at.frame();
    if (!f) return null;
    const c = sitting.spec.get();
    const k = f.m_per_unit / MPC_M;
    const flat = orbitCamLook(c);
    const look = sitting.at.look?.() ?? flat;
    // An orbit is told about its frame's plane; a look off it carries the eye by as much.
    const o = orbitCamEye(c);
    const off = sub(look, flat);
    return { eye: scaled(fromOwn(f, sub([o[0] + off[0], o[1] + off[1], o[2] + off[2]], f.home)), k), look: scaled(fromOwn(f, sub(look, f.home)), k) };
  }
  /** Where the chart here stands, for its other face. A camera over a page is told a hair off straight down, north up. */
  function face(page: boolean) {
    stopTip();
    const on = sitting;
    if (left) return void (facing = null);
    // A flat chart that keeps no page here (the system's) has no camera to tell: its turned one says where it stands (`above`).
    if (!on) return void (facing = { level: null, page, at: null, fovY: PAGE_FOV, tall: 1 });
    const { clientWidth: w, clientHeight: h } = on.el;
    facing = { level: on.at.level, page, at: on.spec && eyeNow(), fovY: on.spec?.fovY() ?? PAGE_FOV, tall: w > 0 && h > w ? h / w : 1 };
  }
  /** The other face of the chart takes its place where the first one stood. True: it is the one that was waited for. */
  function faced(at: SitAt, page: boolean, fovY: number | undefined): boolean {
    const was = facing;
    facing = null;
    if (!was || left || (was.level ?? at.level) !== at.level || was.page !== page || (!page && !at.tips?.())) return false;
    const f = at.frame();
    if (!was.at || !f) return true;
    const k = (Math.tan(was.fovY / 2) / Math.tan((fovY ?? was.fovY) / 2)) * (page ? 1 / was.tall : was.tall);
    const d = Math.hypot(...sub(was.at.eye, was.at.look)) * k;
    const from = fromOwn(f, orbitCamEye({ yaw: PAGE_YAW, pitch: ABOVE, dist: d, pan: [0, 0] }));
    at.arrive({ look: was.at.look, eye: [was.at.look[0] + from[0], was.at.look[1] + from[1], was.at.look[2] + from[2]] });
    return true;
  }
  /** Tip the picture here to another camera; the element says so while it does. */
  function tip(on: NonNullable<typeof sitting>, to: OrbitCam, done: (there: boolean) => void = () => {}) {
    const spec = on.spec!;
    stopTip();
    on.el.dataset.tipping = "";
    const over = () => void (delete on.el.dataset.tipping, (stopTip = () => {}));
    const stop = tipCamera({ get: () => spec.get(), set: (c) => (spec.set(c), on.redraw?.()), to, ms: reduced() ? 0 : TIP_MS, done: (there) => (over(), done(there)) });
    stopTip = () => (stop(), over());
  }
  /** The turned chart opens as its flat page stood, from straight above, and tips over to how it is framed once its first picture
   * is there to see it. */
  function tipIn(mine: NonNullable<typeof sitting>, st: Stage) {
    const spec = mine.spec;
    const framed = spec?.get();
    if (!spec || !framed || !faced(mine.at, false, spec.fovY())) return;
    // From straight above, as the page was, over to how it is framed: once its first picture is there to see tip.
    const now = spec.get();
    const over = mine.at.above?.();
    spec.set({ ...now, ...over, yaw: PAGE_YAW, pitch: ABOVE });
    const from = spec.get();
    mine.el.dataset.tipping = "";
    let first = true;
    const go = () => {
      if (!first) return;
      first = false;
      if (sitting !== mine || movedOff(spec.get(), from)) return void delete mine.el.dataset.tipping;
      tip(mine, { ...from, ...(mine.at.above ? { dist: framed.dist, pan: framed.pan } : {}), yaw: framed.yaw, pitch: framed.pitch, ...(framed.roll !== undefined ? { roll: framed.roll } : {}) });
    };
    stopTip = () => void ((first = false), delete mine.el.dataset.tipping);
    void st.port.settled("proper").then(go);
    setTimeout(go, TIP_WAIT_MS);
  }
  /** What the wheel closes on from here, as the camera is told; null: nowhere. */
  function goalNow(): Vec3 | null {
    if (!sitting) return left?.goal ?? null;
    const f = sitting.at.frame();
    const g = sitting.at.goal ? sitting.at.goal() : (f?.home ?? null);
    return f && g ? scaled(fromOwn(f, sub(g, f.home)), f.m_per_unit / MPC_M) : null;
  }
  const rank = (level: Level) => LEVEL_WIDTHS.findIndex((l) => l.level === level);
  const widthOf = (at: EyeAt, fovY: number) => 2 * Math.hypot(...sub(at.eye, at.look)) * Math.tan(fovY / 2);

  /** After the hand: whether the picture is past the end of its level. */
  function watch() {
    const at = eyeNow();
    const from = sitting?.at.level ?? leaving;
    if (!at || !from || from === "ground" || left?.held || since !== null) return;
    const width = widthOf(at, sitting?.spec?.fovY() ?? left!.camera.fovY);
    const to = levelOfWidth(from, width);
    if (to === from) return;
    // Down to the galaxies about home, into our own and in among its stars only when it is home that is looked at.
    const goal = goalNow();
    const inward = rank(from) < rank(to);
    if (inward && rank(to) > 1 && (!goal || Math.hypot(...sub(at.look, goal)) > 0.1 * width)) return;
    // Among the stars only from a level that says where among them.
    if (inward && to === "local" && from !== "galaxy") return;
    // Into a system only from among the stars, and one of the campaign's.
    const system = left ? left.system : (sitting?.at.system?.() ?? undefined);
    if (inward && to === "system" && (from !== "local" || !system)) return;
    const was = leaving;
    leaving = to;
    if (!keep(at) || !o.oncross(to, from, system)) return void ((leaving = was), !was && end());
    clearTimeout(giveUp);
    giveUp = setTimeout(() => !sitting && drop(), GIVE_UP_MS);
  }

  /** The picture on the screen as light that stays, to be seen from where the camera goes. */
  function keep(at: EyeAt): boolean {
    if (left) return true;
    const f = sitting?.at.frame();
    if (!f) return false;
    // Read now: by the time its view is told to go, its place on the page has gone.
    box = sitting!.el.getBoundingClientRect();
    const goal = goalNow() ?? at.look;
    const named = sitting!.at.system?.();
    const system = named ? { system: named } : {};
    if (sitting!.page) {
      const d = sub(at.look, at.eye);
      const n = Math.hypot(...d) || 1;
      const still = stillOf(sitting!.el);
      const from = scaled(d, 1 / n);
      left = { stage: null, still, light: false, camera: { forward: from, up: fromOwn(f, Math.abs(from[2]) > 0.998 ? [0, 1, 0] : [0, 0, 1]), fovY: sitting!.spec!.fovY() }, at, goal, ...system };
      const w0 = widthOf(at, left.camera.fovY);
      stillAt = () => {
        const w = widthOf(left!.at, left!.camera.fovY);
        const per = Math.min(box!.width, box!.height) / w;
        const by = toOwn(f, sub(left!.at.look, at.look));
        still.style.transform = `translate(${-by[0] * per}px, ${by[1] * per}px) scale(${w0 / w})`;
        // Blown up past what it shows, it thins to the page behind, which says what is being read.
        still.style.opacity = String(Math.max(0, Math.min(1, 2 - Math.log2(w0 / w) / 2)));
      };
      return true;
    }
    const last = sitting && picture?.stage.last();
    const clouds = last ? last.scene.lightClouds : undefined;
    if (!last) return false;
    const per = MPC_M / f.m_per_unit;
    const { scene } = last;
    const camera: Left["camera"] = { ...(f.axes ? { axes: f.axes } : {}), forward: fromOwn(f, [...last.camera.forward] as Vec3), up: fromOwn(f, [...last.camera.up] as Vec3), fovY: last.camera.fovY, ...(last.camera.centre ? { centre: last.camera.centre } : {}) };
    const from = at.eye;
    // A cloud that a view writes afresh each frame is kept as it was.
    const light = last.scene.look === "true" && (!!clouds?.length || !!scene.stars);
    const w0 = widthOf(at, camera.fovY);
    const its = (light ? (clouds ?? []) : []).map((c): LightCloud => (c.live ? { ...c, at: c.at.slice(), sigma: c.sigma.slice(), rgb: c.rgb.slice(), ...(c.shape ? { shape: c.shape.slice() } : {}), key: `${c.key}:left` } : c));
    // Our galaxy's own stars are the next level's too: its gas and glow are what stays behind them.
    const stays = light && sitting!.at.level === "galaxy" && leaving === "local";
    let me: Left | null = null;
    const gone = () => (me === behind ? 1 : since === null ? 0 : up());
    const stage = picture!.join(
      {
        host,
        frame: () => {
          // Lines are told from where the eye was: the picture is made larger as the eye comes in.
          if (!light) return { scene, camera: { ...last.camera, fovY: 2 * Math.atan(Math.tan(camera.fovY / 2) * (widthOf(me!.at, camera.fovY) / w0)) } };
          const by = scaled(toOwn(f, sub(me!.at.eye, from)), per);
          const seen = { ...me!.camera, forward: toOwn(f, me!.camera.forward), up: toOwn(f, me!.camera.up) };
          const lightClouds = its.filter((c) => !stays || !c.points || gone() < 1).map((c) => {
            const b = c.turn ? turnedBy(by, -c.turn) : by;
            return { ...c, origin: [c.origin[0] + b[0], c.origin[1] + b[1], c.origin[2] + b[2]] as Vec3, ...(stays && c.points ? { alpha: (c.alpha ?? 1) * (1 - gone()) } : {}) };
          });
          // A system left is its star alone by now: on the screen until the same one comes up among the others.
          const items = gone() < 0.5 ? scene.items.map((i) => ({ ...i, rel: sub(i.rel as Vec3, by) })) : [];
          return { scene: { look: "true", items, rings: [], ...(scene.light ? { light: scene.light } : {}), lightClouds, ...(scene.stars ? { stars: scene.stars } : {}), space: true, ground: scene.ground, ...(scene.finish ? { finish: scene.finish } : {}) }, camera: seen };
        },
      },
      { share: () => (me === behind ? { light: behindLight() * (leaving === "galaxy" && since !== null ? 1 - up() : 1), order: -1 } : { light: stays ? behindLight(me) : 1 - (since === null ? 0 : up()), order: 0 }) },
    );
    left = me = { stage, still: null, light, camera, at, goal, stays, ...system };
    return true;
  }

  const up = () => {
    if (since === null) return left ? 0 : 1;
    const u = Math.min(1, (performance.now() - since) / (reduced() || !left?.light ? 1 : CROSS_MS));
    if (u >= 1) queueMicrotask(end);
    return u * u * (3 - 2 * u);
  };
  /** The crossing is over: one level on the screen again. */
  function end() {
    clearTimeout(giveUp);
    since = null;
    leaving = null;
    // Home's stars are up: our galaxy stays behind them. Any other way, it has gone.
    if (left?.stays && sitting?.at.level === "local") behind = left;
    else {
      left?.stage?.dispose();
      if (sitting?.at.level !== "local") noneBehind();
    }
    left?.still?.remove();
    if (left?.held) Object.assign(o.between.style, { transition: "", opacity: "" });
    left = null;
    if (sitting) o.between.hidden = true;
    if (sitting?.page) stow();
    // A hand that went on past the next join meanwhile.
    if (sitting) queueMicrotask(watch);
  }

  function noneBehind() {
    behind?.stage?.dispose();
    behind = null;
  }
  /** How much of our galaxy is still shown behind the stars near home: all of it at the join, none well in among them. */
  function behindLight(of: Left | null = behind): number {
    if (!of) return 0;
    const [from, to] = [LEVEL_WIDTHS.find((l) => l.level === "galaxy")!.down!, BEHIND_TO];
    const u = Math.max(0, Math.min(1, Math.log(widthOf(of.at, of.camera.fovY) / to) / Math.log(from / to)));
    return u * u * (3 - 2 * u);
  }

  /** The camera as it was left, for a level seen by this lens. */
  function arriving(fovY: number | undefined): EyeAt {
    const { at, camera, goal, system } = left!;
    const k = fovY ? Math.tan(camera.fovY / 2) / Math.tan(fovY / 2) : 1;
    const d = sub(at.eye, at.look);
    return { goal, ...(system ? { system } : {}), look: at.look, eye: [at.look[0] + d[0] * k, at.look[1] + d[1] * k, at.look[2] + d[2] * k] };
  }
  function follow(at: EyeAt) {
    if (left) see(left, at);
    if (behind) see(behind, at);
  }
  function see(left: Left, at: EyeAt) {
    if (left.held) return;
    left.at = at;
    const d = sub(at.look, at.eye);
    const n = Math.hypot(...d) || 1;
    left.camera = { ...left.camera, forward: scaled(d, 1 / n), ...(Math.abs(d[2]) / n < 0.998 && Math.abs(left.camera.up[2]) > 1e-9 ? { up: [0, 0, Math.sign(left.camera.up[2])] as Vec3 } : {}), ...(sitting && !sitting.page ? { centre: sitting.at.centre?.() ?? [0.5, 0.5] } : {}) };
    left.stage?.moved();
    if (left.still) stillAt();
  }
  /** The one picture off the page, and its memory given back unless a level soon wants it. */
  function stow() {
    host.remove();
    clearTimeout(letGo);
    letGo = setTimeout(() => (picture?.dispose(), (picture = null), host.replaceChildren()), LET_GO_MS);
  }

  /** The distance off at which a level gives way going in, Mpc. */
  const endOf = (level: Level | null, fovY: number) => (LEVEL_WIDTHS.find((l) => l.level === level)?.down ?? 0) / 2 / Math.tan(fovY / 2);

  /** Between two views the hand is on the picture itself. */
  function holdBetween() {
    const cam = (): OrbitCam => {
      const { cam } = orbitIn(SPACE, left!.at);
      return { ...cam, pan: [0, 0] };
    };
    hand?.detach();
    hand = bindCam(o.between, {
      get: cam,
      set: (c) => {
        const l = left!.at.look;
        const e = orbitCamEye({ ...c, held: null, pan: [0, 0] });
        const g = left!.goal;
        const o = c.dist < cam().dist ? closingIn(sub(l, g), cam().dist, c.dist, endOf(leaving, left!.camera.fovY)) : sub(l, g);
        const k: Vec3 = [o[0] + g[0], o[1] + g[1], o[2] + g[2]];
        follow({ eye: [e[0] + k[0], e[1] + k[1], e[2] + k[2]], look: k });
        watch();
      },
      // The last level's own nearest, and the first's furthest.
      limits: () => ({ pitch: 1.5, near: leaving === "system" ? 1e-9 : leaving === "local" ? 1e-6 : 3e-4, far: 5000 }),
      height: () => host.clientHeight,
      fovY: () => left!.camera.fovY,
    });
  }

  /** What was left goes over the place the views fill, until the next is drawn. */
  function overViews() {
    const to = o.between;
    const room = (to.offsetParent ?? to.parentElement ?? to).getBoundingClientRect();
    if (box) Object.assign(to.style, { left: `${box.left - room.left}px`, top: `${box.top - room.top}px`, width: `${box.width}px`, height: `${box.height}px` });
    to.hidden = false;
    to.style.pointerEvents = sitting ? "none" : "";
    to.append(left!.still ?? host);
    if (left!.still) stillAt();
  }
  function takeBack() {
    sitting = null;
    overViews();
    if (!left!.held) return holdBetween();
    o.between.style.pointerEvents = "none";
    stow();
  }
  /** Asked to hold, and waiting for a picture to hold. */
  let holding = false;
  function hold(to: Held, go: () => void) {
    if (holding) return;
    const from = sitting;
    const until = performance.now() + HOLD_WAIT_MS;
    // While a shader the view has just come to need is being built, no whole picture can be drawn to be taken (on WebGPU the
    // first way up from the ground was a cut): the last one is still on the screen, so the view stays until one can.
    const take = () => {
      holding = false;
      if (sitting !== from) return;
      if (holdStill(to) || performance.now() > until) return go();
      holding = true;
      setTimeout(take, 30);
    };
    take();
  }
  /** False: there is a picture to hold, and it can't be had yet. */
  function holdStill(to: Held): boolean {
    if (left || !picture || !sitting || sitting.page) return true;
    const still = picture.stage.copy();
    if (!still) return false;
    still.style.cssText = "position:absolute;inset:0;width:100%;height:100%";
    still.setAttribute("aria-hidden", "true");
    still.dataset.levelHeld = to;
    box = sitting.el.getBoundingClientRect();
    stillAt = () => {};
    const here: Vec3 = [0, 0, 0];
    left = { stage: null, still, light: false, camera: { forward: [1, 0, 0], up: [0, 0, 1], fovY: 1 }, at: { eye: here, look: here }, goal: here, held: to };
    overViews();
    o.between.style.pointerEvents = "none";
    clearTimeout(giveUp);
    giveUp = setTimeout(drop, GIVE_UP_MS);
    return true;
  }
  /** The view that comes may be wider than the one held: what is held goes on past its own edges, turned about them, so the
   * page is covered to the new edges and no line stands where the old ones were. */
  function cover(to: DOMRect) {
    const [b, still] = [box, left?.still as HTMLCanvasElement | null | undefined];
    // A view not laid out yet (the ground, until its site is read) has no edges to go to.
    if (!b || !still || !(b.width > 0 && b.height > 0 && to.width > 0 && to.height > 0)) return;
    const [x0, y0, x1, y1] = [Math.min(b.left, to.left), Math.min(b.top, to.top), Math.max(b.right, to.right), Math.max(b.bottom, to.bottom)];
    if (x1 - x0 < b.width + 1 && y1 - y0 < b.height + 1) return;
    const [kx, ky] = [still.width / b.width, still.height / b.height];
    const wide = still.ownerDocument.createElement("canvas");
    [wide.width, wide.height] = [Math.round((x1 - x0) * kx), Math.round((y1 - y0) * ky)];
    const g = wide.getContext("2d");
    if (!g) return;
    for (const i of [-1, 0, 1]) {
      for (const j of [-1, 0, 1]) {
        g.setTransform(i ? -1 : 1, 0, 0, j ? -1 : 1, (b.left - x0) * kx + (i + (i ? 1 : 0)) * still.width, (b.top - y0) * ky + (j + (j ? 1 : 0)) * still.height);
        g.drawImage(still, 0, 0);
      }
    }
    wide.style.cssText = still.style.cssText;
    wide.setAttribute("aria-hidden", "true");
    wide.dataset.levelHeld = still.dataset.levelHeld;
    still.replaceWith(wide);
    left!.still = wide;
    box = new DOMRect(x0, y0, x1 - x0, y1 - y0);
  }
  function reached() {
    const mine = left;
    if (!mine?.held || o.between.style.opacity === "0") return;
    const ms = reduced() ? 0 : CROSS_MS;
    Object.assign(o.between.style, { transition: `opacity ${ms}ms`, opacity: "0" });
    setTimeout(() => left === mine && end(), ms);
  }
  function drop() {
    facing = null;
    stopTip();
    hand?.detach();
    hand = null;
    o.between.hidden = true;
    if (!sitting) host.remove();
    end();
    if (sitting?.at.level !== "local") noneBehind();
  }

  return {
    sit(el, at) {
      clearTimeout(letGo);
      hand?.detach();
      hand = null;
      const p = made();
      el.prepend(host);
      // Another level than the one asked for: nothing to go over to.
      if (left && (left.held ?? leaving) !== at.level) end();
      const mine = { at, spec: null as StageCameraSpec | null, el, redraw: () => {} };
      stopTip();
      sitting = mine;
      if (left?.still) {
        if (left.held) cover(el.getBoundingClientRect());
        overViews();
      } else o.between.hidden = true;
      return {
        picture: { ...p, get parts() { return p.parts; }, join(so, seat) {
          // Its axes go with its camera, for another level's light beside it.
          const told: StageOptions["frame"] = (f) => {
            const got = so.frame!(f);
            const axes = got && at.frame()?.axes;
            return axes ? { ...got, camera: { ...got.camera, axes } } : got;
          };
          const st = p.join(so.frame ? { ...so, frame: told } : so, seat);
          mine.redraw = () => st.moved();
          // Not while the view is still being set up: what is read then would set it up again each time it changed.
          if (facing) queueMicrotask(() => sitting === mine && tipIn(mine, st));
          if (left?.held === "system") void st.port.settled("proper").then(() => sitting === mine && reached());
          else if (left && !left.held) {
            at.arrive(arriving(mine.spec?.fovY()));
            // Up once it is drawn whole, its shaders and what it reads for its first picture included.
            void st.port.settled("proper").then(() => {
              if (sitting !== mine || !left || since !== null) return;
              if (left.still) return end();
              since = performance.now();
              p.invalidate();
            });
          }
          return { ...st, get backend() { return st.backend; }, get control() { return st.control; }, moved: () => (st.moved(), moved()), dispose() {
            // Where the picture goes when its view does: on, between the two, or away.
            if (sitting === mine) {
              stopTip();
              if (left && since === null) takeBack();
              else {
                sitting = null;
                end();
                stow();
              }
            }
            st.dispose();
          } };
          function moved() {
            if (sitting !== mine || (!left && !behind)) return;
            const now = eyeNow();
            if (now) follow(now);
          }
        } },
        share: () => ({ light: left?.stage ? up() : 1, order: 1 }),
        front(c) {
          return (mine.spec = { ...c, onhand: () => (c.onhand?.(), watch()) });
        },
      };
    },
    page(el, at) {
      clearTimeout(letGo);
      hand?.detach();
      hand = null;
      if (left && leaving !== at.level) end();
      const spec = at.hand;
      const mine = { at, spec, el, page: true };
      stopTip();
      faced(at, true, spec.fovY());
      sitting = mine;
      const moved = () => {
        if (sitting !== mine) return;
        const now = left && eyeNow();
        if (now) follow(now);
        watch();
      };
      el.dataset.levelPage = at.level;
      const its = bindCam(el, { ...spec, set: (c) => (spec.set(c), moved()), height: () => Math.min(el.clientWidth, el.clientHeight) });
      if (left) {
        at.arrive(arriving(spec.fovY()));
        overViews();
        void at.drawn().then(() => sitting === mine && left && end());
      } else {
        o.between.hidden = true;
        stow();
      }
      return {
        dispose() {
          its.detach();
          delete el.dataset.levelPage;
          if (sitting !== mine) return;
          if (left) return takeBack();
          sitting = null;
          end();
        },
      };
    },
    zoomed: watch,
    turn: () => face(false),
    lay(then) {
      const on = sitting;
      if (!on || on.page || !on.spec || left || !on.at.tips?.()) return then();
      const now = on.spec.get();
      let laid = false;
      tip(on, { ...now, ...on.at.above?.(), held: null, yaw: PAGE_YAW, pitch: ABOVE, ...(now.roll ? { roll: 0 } : {}) }, () => ((laid = true), sitting === on && face(true), then()));
      // Its view set up again on the way (or gone) ends the tip, and the page asked for still comes.
      if (laid) return;
      const stop = stopTip;
      stopTip = () => (stop(), queueMicrotask(then));
    },
    hold,
    reached,
    get held() {
      return left?.held ?? null;
    },
    get crossing() {
      return !!left && !left.held;
    },
    drop,
    dispose() {
      clearTimeout(letGo);
      drop();
      sitting = null;
      picture?.dispose();
      picture = null;
      host.remove();
    },
  };
}
