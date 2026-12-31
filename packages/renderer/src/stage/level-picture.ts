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
import { constant, type Level, type Vec3 } from "../../../ui-contract/src/index.ts";
import { quality } from "../device.ts";
import type { LightCloud } from "../gpu-light-cloud.ts";
import type { RecipeDoc } from "../recipe.ts";
import { turnedBy } from "../turned.ts";
import { bindCam, orbitCamEye, orbitCamLook, type CamControl, type OrbitCam } from "./control.ts";
import { createSharedPicture, type SharedPicture, type SharedSeat } from "./shared.ts";
import type { Stage, StageCameraSpec } from "./stage.ts";

const MPC_M = 1e6 * constant("pc");
const reduced = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

/** The levels one wheel turn goes through, widest first, and the picture's width (Mpc across what is looked at) where each
 * gives way to the next going in (`down`) and to the one before going out (`up`). The two are apart, so a hand resting at
 * the join does not flick between them (fudge UR4b-level-joins). */
export const LEVEL_WIDTHS: readonly { level: Level; down?: number; up?: number }[] = [
  { level: "web", down: 220 },
  { level: "filament", up: 330, down: 24 },
  { level: "nearby", up: 40, down: 0.2 },
  { level: "galaxy", up: 0.3 },
];
/** How long one level takes to go over to the next once it has drawn, ms. */
export const CROSS_MS = 600;
/** A level that never draws gives up its place on the screen, and an unused picture its memory, after this, ms. */
const GIVE_UP_MS = 30_000;
const LET_GO_MS = 20_000;

/** The camera as one place in space: where the eye is and what it looks at, Mpc from home in the galaxy's axes. */
export interface EyeAt {
  eye: Vec3;
  look: Vec3;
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

/** What a level's view tells the picture as it takes its place. */
export interface SitAt {
  level: Level;
  /** Its frame: where home is in it and metres a display unit, or null where it shows no home (another galaxy, another
   * time): then the wheel ends at its own limits. */
  frame(): { home: Vec3; m_per_unit: number } | null;
  /** What it looks at now, in its own units, where its camera's orbit does not say (the web, off its middle plane). */
  look?(): Vec3;
  /** The wheel brought the camera here from another level: put it so. */
  arrive(at: EyeAt): void;
}

export interface LevelPicture {
  /** A level's view takes its place: the picture goes into `el`, under whatever the view lays over it. */
  sit(el: HTMLElement, at: SitAt): SharedSeat;
  /** The view zoomed by its own buttons: as the hand's. */
  zoomed(): void;
  /** Another way out of the level than the wheel: the picture does not stay on. */
  drop(): void;
  dispose(): void;
}

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const scaled = (a: Vec3, k: number): Vec3 => [a[0] * k, a[1] * k, a[2] * k];

/** The level left behind on the screen: its last picture's light, seen from wherever the camera now is. */
interface Left {
  stage: Stage;
  camera: { forward: Vec3; up: Vec3; fovY: number };
  at: EyeAt;
}

export function createLevelPicture(o: {
  /** Where the picture stays between two views, over the place they fill. */
  between: HTMLElement;
  /** The one set of performance settings every level is drawn by. */
  recipe: RecipeDoc;
  /** The wheel has gone past a level's end: open this one. False: it cannot be now, and the wheel ends here. */
  oncross(to: Level, from: Level): boolean;
}): LevelPicture {
  const doc = o.between.ownerDocument;
  const host = doc.createElement("div");
  host.dataset.levelPicture = "";
  host.style.cssText = "position:absolute;inset:0;overflow:hidden";
  let picture: SharedPicture | null = null;
  let plain = false;
  let sitting: { at: SitAt; spec: StageCameraSpec | null; el: HTMLElement } | null = null;
  let left: Left | null = null;
  let leaving: Level | null = null;
  /** When the level that has come started to come up. */
  let since: number | null = null;
  /** Where the view left filled the page. */
  let box: DOMRect | null = null;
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
    // An orbit is told about its frame's plane; a look off it lifts the eye by as much.
    return { eye: scaled(sub([orbitCamEye(c)[0], orbitCamEye(c)[1], orbitCamEye(c)[2] + look[2] - flat[2]], f.home), k), look: scaled(sub(look, f.home), k) };
  }
  const widthOf = (at: EyeAt, fovY: number) => 2 * Math.hypot(...sub(at.eye, at.look)) * Math.tan(fovY / 2);

  /** After the hand: whether the picture is past the end of its level. */
  function watch() {
    const at = eyeNow();
    const from = sitting?.at.level ?? leaving;
    if (!at || !from || since !== null) return;
    const width = widthOf(at, sitting?.spec?.fovY() ?? left!.camera.fovY);
    const to = levelOfWidth(from, width);
    if (to === from) return;
    // Down to the galaxies about home and into our own only when it is home that is looked at.
    if (LEVEL_WIDTHS.findIndex((l) => l.level === to) > 1 && LEVEL_WIDTHS.findIndex((l) => l.level === from) < LEVEL_WIDTHS.findIndex((l) => l.level === to) && Math.hypot(...at.look) > 0.1 * width) return;
    const was = leaving;
    leaving = to;
    if (!keep(at) || !o.oncross(to, from)) return void ((leaving = was), !was && end());
    clearTimeout(giveUp);
    giveUp = setTimeout(() => !sitting && drop(), GIVE_UP_MS);
  }

  /** The picture on the screen as light that stays, to be seen from where the camera goes. */
  function keep(at: EyeAt): boolean {
    if (left) return true;
    const f = sitting?.at.frame();
    const last = sitting && picture?.stage.last();
    const clouds = last ? last.scene.lightClouds : undefined;
    if (!f || !last || !clouds?.length) return false;
    const per = MPC_M / f.m_per_unit;
    const { scene } = last;
    const camera = { forward: [...last.camera.forward] as Vec3, up: [...last.camera.up] as Vec3, fovY: last.camera.fovY };
    const from = at.eye;
    // A cloud that a view writes afresh each frame is kept as it was.
    const its = clouds.map((c): LightCloud => (c.live ? { ...c, at: c.at.slice(), sigma: c.sigma.slice(), rgb: c.rgb.slice(), ...(c.shape ? { shape: c.shape.slice() } : {}), key: `${c.key}:left` } : c));
    const stage = picture!.join(
      {
        host,
        frame: () => {
          const by = scaled(sub(left!.at.eye, from), per);
          const lightClouds = its.map((c) => {
            const b = c.turn ? turnedBy(by, -c.turn) : by;
            return { ...c, origin: [c.origin[0] + b[0], c.origin[1] + b[1], c.origin[2] + b[2]] as Vec3 };
          });
          return { scene: { look: "true", items: [], rings: [], lightClouds, space: true, ground: scene.ground, ...(scene.finish ? { finish: scene.finish } : {}) }, camera: left!.camera };
        },
      },
      { share: () => ({ light: since === null ? 1 : 1 - up(), order: 0 }) },
    );
    left = { stage, camera, at };
    // Read now: by the time its view is told to go, its place on the page has gone.
    box = sitting!.el.getBoundingClientRect();
    return true;
  }

  const up = () => {
    if (since === null) return left ? 0 : 1;
    const u = Math.min(1, (performance.now() - since) / (reduced() ? 1 : CROSS_MS));
    if (u >= 1) queueMicrotask(end);
    return u * u * (3 - 2 * u);
  };
  /** The crossing is over: one level on the screen again. */
  function end() {
    clearTimeout(giveUp);
    since = null;
    leaving = null;
    left?.stage.dispose();
    left = null;
    // A hand that went on past the next join meanwhile.
    if (sitting) queueMicrotask(watch);
  }

  function follow(at: EyeAt) {
    if (!left) return;
    left.at = at;
    const d = sub(at.look, at.eye);
    const n = Math.hypot(...d) || 1;
    left.camera = { ...left.camera, forward: scaled(d, 1 / n), ...(Math.abs(d[2]) / n < 0.998 ? { up: [0, 0, 1] as Vec3 } : {}) };
    left.stage.moved();
  }

  /** The distance off at which a level gives way going in, Mpc. */
  const endOf = (level: Level | null, fovY: number) => (LEVEL_WIDTHS.find((l) => l.level === level)?.down ?? 0) / 2 / Math.tan(fovY / 2);

  /** Between two views the hand is on the picture itself. */
  function holdBetween() {
    const cam = (): OrbitCam => {
      const d = sub(left!.at.eye, left!.at.look);
      const r = Math.hypot(...d) || 1;
      return { yaw: Math.atan2(d[1], d[0]), pitch: Math.asin(Math.max(-1, Math.min(1, d[2] / r))), dist: r, pan: [0, 0] };
    };
    hand?.detach();
    hand = bindCam(o.between, {
      get: cam,
      set: (c) => {
        const l = left!.at.look;
        const e = orbitCamEye({ ...c, held: null, pan: [0, 0] });
        const k = c.dist < cam().dist ? closingIn(l, cam().dist, c.dist, endOf(leaving, left!.camera.fovY)) : l;
        follow({ eye: [e[0] + k[0], e[1] + k[1], e[2] + k[2]], look: k });
        watch();
      },
      // The last level's own nearest, and the first's furthest.
      limits: () => ({ pitch: 1.5, near: 2e-3, far: 5000 }),
      height: () => host.clientHeight,
      fovY: () => left!.camera.fovY,
    });
  }

  function takeBack() {
    const to = o.between;
    const room = (to.offsetParent ?? to.parentElement ?? to).getBoundingClientRect();
    if (box) Object.assign(to.style, { left: `${box.left - room.left}px`, top: `${box.top - room.top}px`, width: `${box.width}px`, height: `${box.height}px` });
    to.hidden = false;
    to.append(host);
    holdBetween();
  }
  function drop() {
    hand?.detach();
    hand = null;
    o.between.hidden = true;
    if (!sitting) host.remove();
    end();
  }

  return {
    sit(el, at) {
      clearTimeout(letGo);
      hand?.detach();
      hand = null;
      const p = made();
      el.prepend(host);
      o.between.hidden = true;
      // Another level than the one asked for: nothing to go over to.
      if (left && leaving !== at.level) end();
      const mine = { at, spec: null as StageCameraSpec | null, el };
      sitting = mine;
      return {
        picture: { ...p, get parts() { return p.parts; }, join(so, seat) {
          const st = p.join(so, seat);
          if (left) {
            at.arrive(left.at);
            // Up once it is drawn whole, its shaders and what it reads for its first picture included.
            void st.port.settled("proper").then(() => {
              if (sitting !== mine || !left || since !== null) return;
              since = performance.now();
              p.invalidate();
            });
          }
          return { ...st, get backend() { return st.backend; }, get control() { return st.control; }, moved: () => (st.moved(), moved()), dispose() {
            // Where the picture goes when its view does: on, between the two, or away.
            if (sitting === mine) {
              if (left && since === null) (takeBack(), (sitting = null));
              else {
                sitting = null;
                end();
                host.remove();
                letGo = setTimeout(() => (picture?.dispose(), (picture = null), host.replaceChildren()), LET_GO_MS);
              }
            }
            st.dispose();
          } };
          function moved() {
            if (sitting !== mine || !left) return;
            const now = eyeNow();
            if (now) follow(now);
          }
        } },
        share: () => ({ light: left ? up() : 1, order: 1 }),
        front(c) {
          return (mine.spec = { ...c, onhand: () => (c.onhand?.(), watch()) });
        },
      };
    },
    zoomed: watch,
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
