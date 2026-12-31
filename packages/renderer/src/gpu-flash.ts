// Lightning over the ground on the GPU (WX2): the channel of each flash, drawn from the shape the sound's thunder is
// made from too (ui-contract flash.ts), and the light it throws on cloud, drops and ground, handed to gpu-weather.ts as
// one short-lived lamp. In the diagram looks the channel is a line in the look's ink.
import { BufferGeometry, DoubleSide, InstancedInterleavedBuffer, InterleavedBufferAttribute, InstancedBufferGeometry, BufferAttribute, CustomBlending, DynamicDrawUsage, Mesh, OneFactor, OneMinusSrcAlphaFactor, Vector3 } from "three";
import { MeshBasicNodeMaterial, type Node } from "three/webgpu";
import { Fn, attribute, cross, float, length, max, mix, normalize, positionLocal, select, uniform, uv, varying, vec3, vec4 } from "three/tsl";
import { flashesBetween, flashGlow, flashShape, withinCap, type Flash, type FlashAsk } from "../../ui-contract/src/index.ts";
import { faceDepth } from "./corner.ts";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

/** Stretches the picture draws of one flash at most, and the shortest, m. */
const STRETCHES = 2400;
const STEP_M = 25;
/**
 * A stroke's light at its peak for each metre of channel, lumens (about 10¹² for a 6 km strike: a few hundred lux at
 * 10 km), and how wide the glowing core is, m; fudge register, WX2-flash.
 */
const LUMENS_A_METRE = 1.5e8;
const CORE_M = 0.06;
/** How long the eye takes over a flash, seconds: the flashes before this long ago are done with. */
const LOOK_BACK_S = 2;
/** The channel's gas is hotter than any star's face, near 28,000 K (Orville 1968, doi:10.1175/1520-0469(1968)025<0839:AHSTRS>2.0.CO;2). */
export const CHANNEL_K = 28000;

export interface FlashFrame {
  look: "true" | "3d" | "wireframe";
  eye: readonly [number, number, number];
  site_z: number;
  time_s: number;
  /** The drawing's unit of light in lux (the star's at the top of the air). */
  lux_per_unit: number;
  exposure: number;
  pixel: number;
  /** The channel's colour, linear, its brightest channel 1. */
  colour: readonly [number, number, number];
  /** Reduced motion: one slow glow, no channel. */
  calm: boolean;
}

/** The light a flash throws this frame. */
export interface FlashLight {
  /** Where it is, camera-relative (the middle of its channel in the cloud). */
  at: [number, number, number];
  /** Its light in the drawing's units times m²: over 4π d² it is what falls on a surface d away. */
  power: [number, number, number];
  /** How bright it is now against its brightest, 0 to 1. */
  share: number;
}

export interface FlashGpu {
  readonly mesh: Mesh;
  /** Null: no lightning here. Returns the light of the flash showing now, if one is. */
  set(ask: FlashAsk | null, f: FlashFrame, ink: Vector3): FlashLight | null;
  /** The channel shown this share as bright: what the eye is held to when the flash dazzles it (gpu-weather.ts). */
  hold(share: number): void;
  /** The flash showing now (for marks and tests). */
  showing(): Flash | null;
  dispose(): void;
}

/** `straight`: how much of a light's own light, from `dist` along `d`, comes straight through the cloud and drops between. */
export function createFlash(straight: (d: Node<"vec3">, dist: Node<"float">) => Node<"float"> = () => float(1)): FlashGpu {
  const uEye = uniform(new Vector3(0, 0, 0));
  const uAge = uniform(0);
  const uPixel = uniform(0.001);
  const uGlow = uniform(new Vector3(0, 0, 0)); // the core's radiance, exposed
  const uFlat = uniform(0);
  const data = new Float32Array(STRETCHES * 8);
  const buffer = new InstancedInterleavedBuffer(data, 8, 1);
  buffer.setUsage(DynamicDrawUsage);
  const g = new InstancedBufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0]), 3));
  g.setAttribute("uv", new BufferAttribute(new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]), 2));
  g.setAttribute("ends", new InterleavedBufferAttribute(buffer, 4, 0));
  g.setAttribute("more", new InterleavedBufferAttribute(buffer, 4, 4));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  g.instanceCount = 0;
  const mat = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: DoubleSide, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor });
  const seen = varying(float(0), "vFlashSeen") as N;
  const place = varying(vec3(0, 0, 0), "vFlashPlace") as N; // from the eye
  mat.positionNode = Fn(() => {
    const e: N = attribute("ends", "vec4");
    const m: N = attribute("more", "vec4");
    const a: N = vec3(e.x, e.y, e.z).sub(uEye);
    const b: N = vec3(e.w, m.x, m.y).sub(uEye);
    const p: N = mix(a, b, positionLocal.y);
    const dist = max(length(p), float(1));
    const side: N = normalize(cross(p as Node<"vec3">, b.sub(a) as Node<"vec3">));
    const thin = uPixel.mul(dist).mul(1.1);
    const wide = max(float(CORE_M / 2), thin);
    // No thinner than a pixel, so fainter by as much; a stretch lights when the channel has crept that far.
    seen.assign(mix(float(CORE_M / 2).div(wide), float(1), uFlat).mul(m.z).mul(select(uAge.greaterThanEqual(m.w), float(1), float(0))));
    const q = p.add(side.mul(positionLocal.x.mul(wide)));
    place.assign(q);
    return q;
  })();
  // Read on the stretch itself, as the ground's is: read off it, a stretch behind far ground came through in bright dots.
  mat.depthNode = faceDepth();
  mat.colorNode = Fn(() => {
    const x = uv().x.mul(2).sub(1);
    const core = float(1).sub(x.mul(x));
    // True: light, not paint. It only adds to what is behind it, so a stretch not lit yet, or fainter than the sky,
    // hides nothing. The diagrams draw it in ink, which covers.
    const on: N = core.mul(seen);
    // Through thick cloud only its glow comes, not its shape: a strike 17 km off stood sharp in the murk (RTX 4070, 30 Dec 2026).
    return vec4(uGlow.mul(on).mul(mix(straight(normalize(place) as N, length(place)), float(1), uFlat)), on.mul(uFlat));
  })();
  const mesh = new Mesh(g as BufferGeometry, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 1050;
  mesh.visible = false;

  let shaped = "";
  let middle: [number, number, number] = [0, 0, 0];
  let total = 0;
  let now: Flash | null = null;
  const lay = (f: Flash, ask: FlashAsk, site_z: number) => {
    const { stretches } = flashShape(f, ask.cloud_m, Math.max(STEP_M, f.size_m / (STRETCHES / 3)), STRETCHES);
    middle = [0, 0, 0];
    total = 0;
    stretches.forEach((s, i) => {
      data.set([s.a[0], s.a[1], s.a[2] + site_z, s.b[0], s.b[1], s.b[2] + site_z, s.weight, s.t], i * 8);
      const l = Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1], s.b[2] - s.a[2]) * s.weight;
      total += l;
      for (let k = 0; k < 3; k++) middle[k]! += s.b[k]! * l;
    });
    for (let k = 0; k < 3; k++) middle[k]! /= Math.max(1e-9, total);
    middle[2] += site_z;
    g.instanceCount = stretches.length;
    buffer.needsUpdate = true;
  };
  return {
    mesh,
    hold: (share) => void uGlow.value.multiplyScalar(share),
    showing: () => now,
    set(ask, f, ink) {
      mesh.visible = false;
      now = null;
      if (!ask) return null;
      const shown = withinCap(flashesBetween(ask, f.time_s - LOOK_BACK_S - 1, f.time_s + 1e-6)).filter((x) => f.time_s - x.at_s < LOOK_BACK_S);
      // The brightest showing: the last to come, once an earlier one's glow has fallen below it.
      let best = 0;
      for (const x of shown) {
        const v = flashGlow(x, f.time_s - x.at_s, f.calm);
        if (v > best) ((best = v), (now = x));
      }
      if (!now || best < 0.01) return ((now = null), null);
      const key = `${(now as Flash).key}|${f.site_z}`;
      if (key !== shaped) ((shaped = key), lay(now, ask, f.site_z));
      const lumens = LUMENS_A_METRE * total * best;
      const isTrue = f.look === "true";
      if (!isTrue || !f.calm) {
        mesh.visible = true;
        uEye.value.set(...f.eye);
        uAge.value = f.time_s - (now as Flash).at_s;
        uPixel.value = f.pixel;
        uFlat.value = isTrue ? 0 : 1;
        // A thin glowing thread's radiance: its lumens a metre over π² times its width.
        const L = isTrue ? ((LUMENS_A_METRE * best) / (Math.PI * Math.PI * CORE_M) / Math.max(1e-9, f.lux_per_unit)) * f.exposure : 1;
        if (isTrue) uGlow.value.set(f.colour[0] * L, f.colour[1] * L, f.colour[2] * L);
        else uGlow.value.copy(ink);
      }
      if (!isTrue || !(f.lux_per_unit > 0)) return null;
      const p = lumens / f.lux_per_unit;
      return { at: [middle[0] - f.eye[0], middle[1] - f.eye[1], middle[2] - f.eye[2]], power: [f.colour[0] * p, f.colour[1] * p, f.colour[2] * p], share: best };
    },
    dispose() {
      g.dispose();
      mat.dispose();
    },
  };
}
