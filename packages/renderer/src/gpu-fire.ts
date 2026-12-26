// Fire over ground whose plants have just died of heat (GD2): flames standing on the plants of the kernel's own ground,
// as bright beside the day as a flame of their heat is. A picture only: which plant burns when, and how long it lasts,
// is not worked out (it is over long before a look ahead's next date), so nothing of it is kept or reported.
import { BufferAttribute, BufferGeometry, DoubleSide, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, Vector3 } from "three";
import { MeshBasicNodeMaterial, type Node } from "three/webgpu";
import { Fn, attribute, clamp, float, length, max, mix, mx_noise_float, positionLocal, smoothstep, uniform, uv, varying, vec2, vec3, vec4 } from "three/tsl";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

/** A flame: where its foot stands (site's axes, m) and how tall it is, m. */
export interface Flame {
  at: readonly [number, number, number];
  tall_m: number;
}

/** The flames of burning plants: how hot they glow, K (fudge register, GD2-fire). */
export const PLANT_FIRE_K = 1400;
/** The most flames drawn at once. */
const MOST = 900;
/** How far out ground is looked at for burning plants, m, and how far apart it is looked at close by, m. */
const REACH_M = 4000;
const APART_M = 9;

/** A number from 0 to 1 for a pair of whole numbers, the same every time. */
const pick = (a: number, b: number, c: number): number => {
  let h = (Math.imul(a, 374761393) ^ Math.imul(b, 668265263) ^ Math.imul(c, 2147483629)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 2 ** 32;
};

/**
 * Where the flames stand round a point: on ground with plants on it (`plants` gives the share of the ground they hide,
 * `ground` its height), in fronts, wider apart the further off they are, so the same number fills the view at any range.
 */
export function flamesOver(plants: (x: number, y: number) => number, ground: (x: number, y: number) => number, tall_m: number): Flame[] {
  const out: Flame[] = [];
  for (let ring = 0, r = 30; r < REACH_M && out.length < MOST; ring++) {
    const apart = Math.max(APART_M, 0.045 * r);
    const n = Math.floor((2 * Math.PI * r) / apart);
    for (let i = 0; i < n && out.length < MOST; i++) {
      const a = ((i + pick(ring, i, 1)) / n) * 2 * Math.PI;
      const d = r + (pick(ring, i, 2) - 0.5) * apart;
      const [x, y] = [d * Math.cos(a), d * Math.sin(a)];
      // Fronts: long wandering lines, a few tens of metres deep.
      const front = Math.abs(Math.sin(x / 95 + 2.1 * Math.sin(y / 140)) + 0.5 * Math.sin(y / 60 + x / 210));
      const share = plants(x, y);
      if (!(share > 0.15) || front > 0.4 || pick(ring, i, 3) > share) continue;
      out.push({ at: [x, y, ground(x, y)], tall_m: tall_m * (0.5 + pick(ring, i, 4)) });
    }
    r += apart;
  }
  return out;
}

export interface FireGpu {
  readonly mesh: Mesh;
  /** `light`: the flames' own light in the drawing's units, before exposure. Null: nothing burns. */
  set(fire: { flames: readonly Flame[]; light: readonly [number, number, number] } | null, f: { eye: readonly [number, number, number]; exposure: number; time_s: number }): void;
  dispose(): void;
}

export function createFire(): FireGpu {
  const uEye = uniform(new Vector3());
  const uGlow = uniform(new Vector3());
  const uTime = uniform(0);
  const g = new InstancedBufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0]), 3));
  g.setAttribute("uv", new BufferAttribute(new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]), 2));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  const foot = new InstancedBufferAttribute(new Float32Array(MOST * 4), 4);
  g.setAttribute("foot", foot);
  g.instanceCount = 0;
  const mat = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: DoubleSide });
  const own = varying(float(0), "vFlameOwn") as N;
  mat.positionNode = Fn(() => {
    const at: N = attribute("foot", "vec4");
    const p: N = vec3(at.x, at.y, at.z).sub(uEye);
    const flat = max(length(vec2(p.x, p.y) as Node<"vec2">), float(0.1));
    const side: N = vec3(p.y.div(flat), p.x.negate().div(flat), float(0));
    own.assign(at.x.mul(0.37).add(at.y.mul(0.61)));
    const up: N = positionLocal.y.mul(at.w);
    return p.add(side.mul(positionLocal.x.mul(at.w).mul(0.8))).add(vec3(0, 0, up));
  })();
  mat.colorNode = Fn(() => {
    const q: N = uv();
    // Tongues that rise: noise carried upward, pinching the flame in as it climbs.
    const rise = uTime.mul(1.6);
    const lick: N = mx_noise_float(vec3(q.x.mul(3.2).add(own), q.y.mul(2.2).sub(rise), own) as Node<"vec3">);
    const fine: N = mx_noise_float(vec3(q.x.mul(9).add(own), q.y.mul(6).sub(rise.mul(1.7)), own) as Node<"vec3">);
    const x = q.x.mul(2).sub(1).add(lick.mul(0.5).mul(q.y));
    const wide = float(0.85).mul(float(1).sub(q.y)).add(lick.mul(0.35)).add(fine.mul(0.2));
    const deep: N = smoothstep(float(0), float(0.9), wide.sub(x.abs()));
    // Brightest where the flame is deepest, down its middle; thin, dull and red at its edges and its tips.
    const strong: N = deep.mul(float(1).add(fine.mul(1.2))).mul(float(1).sub(q.y.mul(0.7)));
    const tone: N = mix(vec3(0.35, 0.12, 0.03), vec3(1.6, 1.9, 0.6), clamp(strong, float(0), float(1)));
    return vec4(uGlow.mul(tone), clamp(deep.mul(1.8), float(0), float(1)).mul(smoothstep(float(0), float(0.12), q.y)));
  })();
  const mesh = new Mesh(g as BufferGeometry, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 1040;
  mesh.visible = false;
  let laid: readonly Flame[] | null = null;
  return {
    mesh,
    set(fire, f) {
      mesh.visible = !!fire?.flames.length;
      if (!fire || !mesh.visible) return;
      if (laid !== fire.flames) {
        laid = fire.flames;
        fire.flames.slice(0, MOST).forEach((x, i) => foot.setXYZW(i, x.at[0], x.at[1], x.at[2], x.tall_m));
        foot.needsUpdate = true;
        g.instanceCount = Math.min(MOST, fire.flames.length);
      }
      uEye.value.set(...f.eye);
      uTime.value = f.time_s % 4096;
      uGlow.value.set(fire.light[0] * f.exposure, fire.light[1] * f.exposure, fire.light[2] * f.exposure);
    },
    dispose() {
      g.dispose();
      mat.dispose();
    },
  };
}
