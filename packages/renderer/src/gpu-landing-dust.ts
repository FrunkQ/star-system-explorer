// The dust a landing raises, drawn (LB1, landing-dust.ts): with no air a few thin cones hugging the ground, streaming
// straight out in rays; with air a ring of soft clouds that roll outward and up. Each cloud's place is worked out in its
// own vertex from a hash and the time, as the rain's streaks are (gpu-weather.ts), so nothing is simulated or sent.
import { BufferAttribute, BufferGeometry, DoubleSide, Group, InstancedBufferGeometry, Mesh, Vector3 } from "three";
import { MeshBasicNodeMaterial, type Node } from "three/webgpu";
import { Fn, abs, clamp, cos, dot, exp, float, floor, fract, hash, instanceIndex, length, max, mix, mx_noise_float, normalize, positionLocal, sin, smoothstep, sqrt, uniform, uv, varying, vec2, vec3, vec4 } from "three/tsl";
import { cloudHigh, SHEET_RISE, type LandingDust } from "./landing-dust.ts";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

/** The sheet with no air: this many cones between the ground and its top, drawn out to this many times where dust is lifted. */
const CONES = 4;
const SHEET_OUT = 12;
/** Rays round it. */
const RAYS = 26;
/** The clouds drawn with air, how long each lives, s, and its size over the cloud's height as it is born and as it dies. */
const PUFFS = 220;
const PUFF_S = 3.2;

export interface DustLight {
  eye: readonly [number, number, number];
  exposure: number;
  /** The light on level ground here (the drawing's units), the way to the sun, and the ground's own colour. */
  daylight: readonly [number, number, number];
  sun: readonly [number, number, number];
  albedo: readonly [number, number, number];
  time_s: number;
}

export interface DustGpu {
  readonly group: Group;
  set(d: LandingDust | null, f: DustLight): void;
  dispose(): void;
}

export function createLandingDust(): DustGpu {
  const group = new Group();
  group.visible = false;
  const uAt = uniform(new Vector3());
  const uLight = uniform(new Vector3());
  const uSun = uniform(new Vector3(0, 0, 1));
  const uTime = uniform(0);
  const uOut = uniform(1);
  const uDepth = uniform(0);
  const uSpeed = uniform(1);
  const uRolled = uniform(1);
  const uHigh = uniform(1);

  // ── No air: cones of rays ───────────────────────────────────────────────────────────────────────────
  const cone = new BufferGeometry();
  {
    const [round, steps] = [72, 14];
    const p: number[] = [];
    const ix: number[] = [];
    for (let c = 0; c < CONES; c++)
      for (let s = 0; s <= steps; s++)
        for (let a = 0; a <= round; a++) p.push(a / round, s / steps, (c + 0.5) / CONES);
    const row = round + 1;
    for (let c = 0; c < CONES; c++)
      for (let s = 0; s < steps; s++)
        for (let a = 0; a < round; a++) {
          const q = (c * (steps + 1) + s) * row + a;
          ix.push(q, q + 1, q + row, q + 1, q + row + 1, q + row);
        }
    cone.setAttribute("position", new BufferAttribute(new Float32Array(p), 3));
    cone.setIndex(ix);
  }
  const sheet = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: DoubleSide });
  const vWhere = varying(vec4(0), "vDustWhere") as N;
  const vLook = varying(vec3(0), "vDustLook") as N;
  sheet.positionNode = Fn(() => {
    const q: N = positionLocal;
    const a: N = q.x.mul(2 * Math.PI);
    // Close together near the engines, where it is thickest.
    const r: N = uOut.mul(float(0.25).add(q.y.mul(q.y).mul(SHEET_OUT)));
    const rise: N = q.z.mul(Math.tan(SHEET_RISE) * 1.6);
    vWhere.assign(vec4(q.x, r.div(uOut), q.z, q.y));
    const at: N = uAt.add(vec3(cos(a).mul(r) as N, sin(a).mul(r) as N, r.mul(rise).add(0.04)));
    vLook.assign(at);
    return at;
  })();
  sheet.colorNode = Fn(() => {
    const far = vWhere.y;
    const a = vWhere.x.mul(2 * Math.PI);
    // Rays: how much the ground gave in each direction, broken as it streams out faster than the eye can follow.
    const way: N = vec2(cos(a), sin(a)).mul(RAYS / (2 * Math.PI));
    const ray: N = mx_noise_float(vec3(way.x, way.y, vWhere.z.mul(5)) as Node<"vec3">);
    const fine: N = mx_noise_float(vec3(way.x.mul(5), way.y.mul(5), far.mul(1.5).sub(uTime.mul(uSpeed).div(uOut).mul(0.08))) as Node<"vec3">);
    const rays = clamp(float(0.75).add(ray.mul(1.1)).add(fine.mul(0.6)), 0.05, 2);
    // The same dust over a wider and wider ring. Looked along, a flat sheet is seen through its length.
    const thin = float(1).div(max(far, float(0.4)));
    const flat = abs((normalize(vLook) as N).z).add(0.045);
    const depth = uDepth.div(CONES).mul(thin).mul(rays).div(flat);
    const ends = smoothstep(float(0.22), float(0.6), far).mul(float(1).sub(smoothstep(float(0.55), float(1), vWhere.w)));
    // Thicker rays stand a little higher and shade the thinner ones between, so a thick sheet still shows its streaks.
    return vec4((uLight as N).mul(rays.mul(0.5).add(0.55)), float(1).sub(exp(depth.negate())).mul(ends));
  })();
  const sheetMesh = new Mesh(cone, sheet);

  // ── Air: clouds that roll out ───────────────────────────────────────────────────────────────────────
  const puff = new InstancedBufferGeometry();
  puff.setAttribute("position", new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
  puff.setAttribute("uv", new BufferAttribute(new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]), 2));
  puff.setIndex([0, 1, 2, 0, 2, 3]);
  puff.instanceCount = PUFFS;
  const cloud = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: DoubleSide });
  const vOwn = varying(vec4(0), "vPuffOwn") as N;
  const vSide = varying(vec3(0), "vPuffSide") as N;
  const vRise = varying(vec3(0), "vPuffRise") as N;
  const vUp = varying(float(0), "vPuffUp") as N;
  cloud.positionNode = Fn(() => {
    const i: N = float(instanceIndex);
    const turn: N = uTime.div(PUFF_S).add(hash(i.add(11)));
    const age = fract(turn);
    const own = i.add(floor(turn).mod(64).mul(PUFFS));
    const a = hash(own).mul(2 * Math.PI);
    // Born where the ground is lifted, carried to the front.
    const from = uOut.mul(float(0.35).add(hash(own.add(3)).mul(0.65)));
    const r = mix(from, max(uRolled, from), sqrt(age));
    const size = uHigh.mul(mix(float(0.35), float(1), age)).mul(float(0.7).add(hash(own.add(5)).mul(0.6)));
    const c: N = uAt.add(vec3(cos(a).mul(r), sin(a).mul(r), size.mul(float(0.35).add(age.mul(hash(own.add(7))).mul(0.8)))));
    const look: N = normalize(c);
    const side: N = normalize(vec3(look.y, look.x.negate(), 0.0001));
    const rise: N = vec3(side.y.mul(look.z).sub(side.z.mul(look.y)), side.z.mul(look.x).sub(side.x.mul(look.z)), side.x.mul(look.y).sub(side.y.mul(look.x)));
    vSide.assign(side);
    vRise.assign(rise);
    vOwn.assign(vec4(hash(own.add(13)).mul(50), smoothstep(float(0), float(0.12), age).mul(float(1).sub(smoothstep(float(0.5), float(1), age))), size, age));
    const p: N = c.add(side.mul(positionLocal.x.mul(size))).add(rise.mul(positionLocal.y.mul(size)));
    vUp.assign(p.z.sub(uAt.z).div(size));
    return p;
  })();
  cloud.colorNode = Fn(() => {
    const q: N = uv().mul(2).sub(1);
    const roll: N = mx_noise_float(vec3(q.x.mul(1.6).add(vOwn.x), q.y.mul(1.6), vOwn.x.add(vOwn.w.mul(1.5))) as Node<"vec3">);
    const fine: N = mx_noise_float(vec3(q.x.mul(4.5).add(vOwn.x), q.y.mul(4.5), vOwn.x.sub(vOwn.w.mul(3))) as Node<"vec3">);
    const r2 = dot(q, q);
    const deep = clamp(float(1).sub(r2).add(roll.mul(0.7)).add(fine.mul(0.3)), 0, 1).mul(float(1).sub(smoothstep(float(0.7), float(1), r2)));
    // Its own roundness catches the sun on one side.
    const out: N = normalize(vSide.mul(q.x.add(fine.mul(0.5))).add(vRise.mul(q.y.add(roll.mul(0.5)))).add(vec3(0, 0, 0.35)));
    const lit = float(0.62).add(dot(out, uSun).mul(0.45)).add(roll.mul(0.12));
    // Soft where it meets the ground.
    const foot = smoothstep(float(0), float(0.45), vUp);
    const depth = uDepth.mul(deep).mul(vOwn.y).mul(1.6);
    return vec4(uLight.mul(max(lit, float(0.15))) as N, float(1).sub(exp(depth.negate())).mul(foot).mul(0.9));
  })();
  const cloudMesh = new Mesh(puff as BufferGeometry, cloud);
  for (const m of [sheetMesh, cloudMesh]) ((m.frustumCulled = false), (m.renderOrder = 1035), group.add(m));
  return {
    group,
    set(d, f) {
      group.visible = !!d && d.depth > 1e-4;
      if (!d || !group.visible) return;
      sheetMesh.visible = !d.air;
      cloudMesh.visible = d.air;
      uAt.value.set(d.at[0] - f.eye[0], d.at[1] - f.eye[1], d.at[2] - f.eye[2]);
      const lit = (c: 0 | 1 | 2) => ((f.daylight[c] * f.albedo[c]) / Math.PI) * f.exposure;
      uLight.value.set(lit(0), lit(1), lit(2));
      uSun.value.set(...f.sun);
      uTime.value = f.time_s % 4096;
      uOut.value = d.out_m;
      uDepth.value = d.depth;
      uSpeed.value = d.speed_m_s;
      uRolled.value = Math.max(d.rolled_m, d.out_m);
      uHigh.value = Math.max(0.5, cloudHigh(Math.max(d.rolled_m, d.out_m)));
    },
    dispose() {
      cone.dispose();
      puff.dispose();
      sheet.dispose();
      cloud.dispose();
    },
  };
}
