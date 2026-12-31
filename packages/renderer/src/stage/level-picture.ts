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
import { constant, type Level, type Vec3 } from "../../../ui-contract/src/index.ts";
import { quality } from "../device.ts";
import type { LightCloud } from "../gpu-light-cloud.ts";
import type { RecipeDoc } from "../recipe.ts";
import { turnedBy } from "../turned.ts";
import { bindCam, orbitCamEye, orbitCamLook, zoomCam, type CamControl, type CamInput, type OrbitCam } from "./control.ts";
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
  /** A level's chart page takes its place: the hand on `el` zooms and slides it, and goes on to the next level. */
  page(el: HTMLElement, at: PageAt): { dispose(): void };
  /** The view zoomed by its own buttons: as the hand's. */
  zoomed(): void;
  /** Another way out of the level than the wheel: the picture does not stay on. */
  drop(): void;
  dispose(): void;
}

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const scaled = (a: Vec3, k: number): Vec3 => [a[0] * k, a[1] * k, a[2] * k];

/** The level left behind on the screen, seen from wherever the camera now is. */
interface Left {
  /** Its last picture in the one stage, or a still of its page. */
  stage: Stage | null;
  still: HTMLElement | null;
  /** Light that goes over to the next level's; else it is changed for it at once. */
  light: boolean;
  camera: { forward: Vec3; up: Vec3; fovY: number };
  at: EyeAt;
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
  let sitting: { at: SitAt; spec: Pick<StageCameraSpec, "get" | "fovY"> | null; el: HTMLElement; page?: boolean } | null = null;
  let left: Left | null = null;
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
    if (!f) return false;
    // Read now: by the time its view is told to go, its place on the page has gone.
    box = sitting!.el.getBoundingClientRect();
    if (sitting!.page) {
      const d = sub(at.look, at.eye);
      const n = Math.hypot(...d) || 1;
      const still = stillOf(sitting!.el);
      left = { stage: null, still, light: false, camera: { forward: scaled(d, 1 / n), up: [0, 1, 0], fovY: sitting!.spec!.fovY() }, at };
      const w0 = widthOf(at, left.camera.fovY);
      stillAt = () => {
        const w = widthOf(left!.at, left!.camera.fovY);
        const per = Math.min(box!.width, box!.height) / w;
        const by = sub(left!.at.look, at.look);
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
    const camera = { forward: [...last.camera.forward] as Vec3, up: [...last.camera.up] as Vec3, fovY: last.camera.fovY };
    const from = at.eye;
    // A cloud that a view writes afresh each frame is kept as it was.
    const light = last.scene.look === "true" && !!clouds?.length;
    const w0 = widthOf(at, camera.fovY);
    const its = (light ? clouds! : []).map((c): LightCloud => (c.live ? { ...c, at: c.at.slice(), sigma: c.sigma.slice(), rgb: c.rgb.slice(), ...(c.shape ? { shape: c.shape.slice() } : {}), key: `${c.key}:left` } : c));
    const stage = picture!.join(
      {
        host,
        frame: () => {
          // Lines are told from where the eye was: the picture is made larger as the eye comes in.
          if (!light) return { scene, camera: { ...last.camera, fovY: 2 * Math.atan(Math.tan(camera.fovY / 2) * (widthOf(left!.at, camera.fovY) / w0)) } };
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
    left = { stage, still: null, light, camera, at };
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
    left?.stage?.dispose();
    left?.still?.remove();
    left = null;
    if (sitting) o.between.hidden = true;
    if (sitting?.page) stow();
    // A hand that went on past the next join meanwhile.
    if (sitting) queueMicrotask(watch);
  }

  function follow(at: EyeAt) {
    if (!left) return;
    left.at = at;
    const d = sub(at.look, at.eye);
    const n = Math.hypot(...d) || 1;
    left.camera = { ...left.camera, forward: scaled(d, 1 / n), ...(Math.abs(d[2]) / n < 0.998 ? { up: [0, 0, 1] as Vec3 } : {}) };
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
      // Another level than the one asked for: nothing to go over to.
      if (left && leaving !== at.level) end();
      const mine = { at, spec: null as StageCameraSpec | null, el };
      sitting = mine;
      if (left?.still) overViews();
      else o.between.hidden = true;
      return {
        picture: { ...p, get parts() { return p.parts; }, join(so, seat) {
          const st = p.join(so, seat);
          if (left) {
            at.arrive(left.at);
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
            if (sitting !== mine || !left) return;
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
        at.arrive(left.at);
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
