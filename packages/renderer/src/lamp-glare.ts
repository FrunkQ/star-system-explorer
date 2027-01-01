// The lamps of a ship in the builder's view: each a small glare that faces the eye, as big on the screen as
// its light at the eye makes it, so a lamp is the same lamp on a boat and on a ship a kilometre long. It is drawn off the hull toward the viewer so the hull behind it does not cut it.
import { CanvasTexture, type Camera, Group, type Matrix4, type PerspectiveCamera, Sprite, SpriteMaterial, SRGBColorSpace, Vector3 } from "three";
import { lampRgb } from "./lights.ts";
import { beatAt, shownFrom, type ShipLamp } from "./running-lights.ts";

/** How wide the glare of a 2,000 lumen lamp is, as a share of the view's height, in a view this many metres tall at the lamp (fudge register, MS3-glare). */
const GLARE = 0.034;
const VIEW_M = 25;
/** The widest a glare gets, and the least it is drawn: its bright middle is an eighth of it, a dot or two of a 1080 line picture. */
const WIDEST = 0.05;
const LEAST = 0.013;
/** How far off the hull a glare is drawn, toward the eye, as a share of the view's height there: the same however small it is, or the hull cuts it. */
const CLEAR = 0.019;
/** The furthest a glare is drawn off a hull that slopes away toward the eye, in the same share: further, and it would show through what stands before it. */
const CLEAR_MOST = 0.12;
/** Where its own width is less than this it is dimmer than a dot at full: a 2,000 lumen lamp in a view 2.7 km tall. */
const FAINT = 0.0015;
/**
 * A lamp's glare in a view `tall_m` metres tall where the lamp is: its width as a share of the view's height, and how much of its
 * light is drawn. The light scattered in an eye falls as the cube of the angle from its source (Stiles and Holladay's glare, CIE
 * 146:2002, close in), so where it falls to a given faintness goes as the cube root of the light arriving, itself as the lamp's
 * light over its distance squared. Too far off to draw smaller it is a pinpoint, and further still it dims.
 */
export function glareOf(flux_lm: number, tall_m: number): { share: number; light: number } {
  const share = GLARE * Math.cbrt((flux_lm / 2000) * (VIEW_M / Math.max(tall_m, 1e-3)) ** 2);
  return { share: Math.min(WIDEST, Math.max(LEAST, share)), light: Math.min(1, (share / FAINT) ** 3) };
}

/**
 * How far toward the eye a glare `share` wide is drawn, as a share of the view's height, off a hull whose face there makes
 * `facing` (a cosine) with the line to the eye. The glare is in the eye, not on the hull, so a hull that comes nearer below the
 * lamp must not cut it: over half the glare's width the hull comes nearer by the slope of its face.
 */
export function clearOf(share: number, facing: number): number {
  if (!(facing > 0)) return CLEAR;
  return Math.max(CLEAR, Math.min(CLEAR_MOST, (share / 2) * (Math.sqrt(Math.max(0, 1 - facing * facing)) / facing)));
}

/** A hull that faces this far from the eye (a cosine) hides the lamp on it. */
const AWAY = -0.2;

const css = (c: readonly number[], white: number, alpha: number) => {
  const top = Math.max(...c, 1e-6);
  const v = c.map((x) => Math.round(255 * ((x / top) * (1 - white) + white) ** (1 / 2.2)));
  return `rgba(${v.join(",")},${alpha})`;
};
/** A lamp's glare as a picture, its light fading out to the edge. */
export function glarePicture(rgb: readonly number[]): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const x = c.getContext("2d")!;
  const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, css(rgb, 0.75, 1));
  g.addColorStop(0.12, css(rgb, 0.45, 1));
  g.addColorStop(0.22, css(rgb, 0, 0.75));
  g.addColorStop(0.45, css(rgb, 0, 0.22));
  g.addColorStop(1, css(rgb, 0, 0));
  x.fillStyle = g;
  x.fillRect(0, 0, 64, 64);
  return c;
}
function glareTexture(rgb: readonly number[]): CanvasTexture {
  const t = new CanvasTexture(glarePicture(rgb));
  t.colorSpace = SRGBColorSpace;
  return t;
}

export interface LampGlares {
  readonly group: Group;
  set(lamps: readonly ShipLamp[]): void;
  /** Light those lit at this moment (null: all, steadily), and say how long until one changes, s (Infinity: never). */
  beat(t_s: number | null): number;
  /** Put them where the ship stands: `stand` gives a part's place now, null once it is let go. */
  place(cam: PerspectiveCamera, stand: (key: string) => Matrix4 | null): void;
  dispose(): void;
}

export function lampGlares(): LampGlares {
  const group = new Group();
  const mats = new Map<string, SpriteMaterial>();
  let all: { l: ShipLamp; s: Sprite; on: boolean }[] = [];
  // One for each kind of lamp: those of a kind dim together, which they only do once the whole ship is far off.
  const materialOf = (l: ShipLamp) => {
    const id = `${l.colour_nm ?? ""}|${l.colour_k ?? ""}|${l.flux_lm}`;
    let m = mats.get(id);
    if (!m) mats.set(id, (m = new SpriteMaterial({ map: glareTexture(lampRgb(l.colour_k, l.colour_nm)), transparent: true, depthWrite: false })));
    return m;
  };
  const [at, to, face] = [new Vector3(), new Vector3(), new Vector3()];
  return {
    group,
    set(lamps) {
      group.clear();
      all = lamps.map((l) => {
        const s = new Sprite(materialOf(l));
        group.add(s);
        return { l, s, on: true };
      });
    },
    beat(t_s) {
      let left = Infinity;
      for (const a of all) {
        const b = beatAt(a.l, t_s);
        a.on = b.on;
        left = Math.min(left, b.left_s);
      }
      return left;
    },
    place(cam, stand) {
      const tall = 2 * Math.tan((cam.fov * Math.PI) / 360);
      for (const m of mats.values()) m.opacity = 0;
      for (const { l, s, on } of all) {
        const m = stand(l.key);
        s.visible = on && !!m;
        if (!m) continue;
        at.set(...l.at).applyMatrix4(m);
        to.copy((cam as Camera).position).sub(at);
        const far = to.length();
        // The stand's scale is how many of the view's own lengths go to a metre: space is not drawn in metres.
        const { share, light } = glareOf(l.flux_lm, (far * tall) / m.getMaxScaleOnAxis());
        let size = far * tall * share;
        s.material.opacity = Math.max(s.material.opacity, light);
        // Its arc is round the ship as it stands: the eye along the ship's own axes.
        if (l.arc) {
          const seen = shownFrom(l, [face.set(1, 0, 0).transformDirection(m).dot(to), face.set(0, 1, 0).transformDirection(m).dot(to)]);
          s.visible = seen > 0;
          if (!s.visible) continue;
          size *= Math.cbrt(seen);
        }
        const facing = l.out ? face.set(...l.out).transformDirection(m).dot(to) / far : 1;
        // On a wall that faces away it is behind that wall, however thin: seen from inside an open hangar, say.
        if (facing < AWAY) s.visible = false;
        const nearer = Math.min(0.5, clearOf(share, facing) * tall);
        s.position.copy(at).addScaledVector(to, nearer);
        // Drawn nearer, it must be smaller to look the same.
        s.scale.setScalar(size * (1 - nearer));
      }
    },
    dispose() {
      group.clear();
      all = [];
      for (const m of mats.values()) m.map?.dispose(), m.dispose();
      mats.clear();
    },
  };
}
