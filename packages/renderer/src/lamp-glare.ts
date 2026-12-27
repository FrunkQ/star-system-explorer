// The lamps of a ship in the builder's view: each a small glare that faces the eye, as big on the screen near or far as
// a point of light is to the eye, drawn off the hull toward the viewer so the hull behind it does not cut it.
import { CanvasTexture, type Camera, Group, type Matrix4, type PerspectiveCamera, Sprite, SpriteMaterial, SRGBColorSpace, Vector3 } from "three";
import { lampRgb } from "./lights.ts";
import { beatAt, type ShipLamp } from "./running-lights.ts";

/** How wide the glare of a 2,000 lumen lamp is, as a share of the view's height, and how that goes with its light (fudge register, MS3-glare). */
const GLARE = 0.034;
export const glareOf = (flux_lm: number) => GLARE * Math.min(1.5, Math.max(0.4, (flux_lm / 2000) ** 0.25));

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
  const materialOf = (l: ShipLamp) => {
    const id = `${l.colour_nm ?? ""}|${l.colour_k ?? ""}`;
    let m = mats.get(id);
    if (!m) mats.set(id, (m = new SpriteMaterial({ map: glareTexture(lampRgb(l.colour_k, l.colour_nm)), transparent: true, depthWrite: false })));
    return m;
  };
  const [at, to] = [new Vector3(), new Vector3()];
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
      for (const { l, s, on } of all) {
        const m = stand(l.key);
        s.visible = on && !!m;
        if (!m) continue;
        at.set(...l.at).applyMatrix4(m);
        to.copy((cam as Camera).position).sub(at);
        const far = to.length();
        const size = far * tall * glareOf(l.flux_lm);
        s.position.copy(at).addScaledVector(to, Math.min(0.5, (0.55 * size) / far));
        s.scale.set(size, size, 1);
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
