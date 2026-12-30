// What flies from a ship that breaks up, on the GPU (DS1): the small debris glinting as it turns, the ice its spilled
// liquids freeze to, and the flash. In a vacuum there is no fireball: hot gas is gone in a blink, and what hangs there
// after is ice in sunlight. How much of each, and how fast it goes, are the kernel's (sse-nav `breakup` `cloud`).
import { AdditiveBlending, BufferAttribute, DoubleSide, Group, InstancedBufferAttribute, InstancedBufferGeometry, Matrix4, Mesh, NormalBlending, Vector3, type BufferGeometry, type PerspectiveCamera } from "three";
import { MeshBasicNodeMaterial } from "three/webgpu";
import { Fn, abs, attribute, cos, exp, float, length, max, min, mix, mx_fractal_noise_float, positionLocal, sin, uniform, uv, varying, vec2, vec3, vec4 } from "three/tsl";
import type { BrokenDrawn } from "./space-broken.ts";
import type { V3 } from "./space-stand.ts";
import { STAR_LIGHT } from "./star-light.ts";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

/** The most bits drawn: of the pieces over a centimetre, the largest. */
const BITS = 2600;
/** Grains that catch the light one by one, of the many that make the haze. */
const GRAINS = 2200;
/** Fudge rows F-DS1-ice and F-DS1-flash: a kilogram of hail half a centimetre in radius covers 3/(4 ρ a) m²; how long the eye takes over the flash, and how big it looks for its energy. */
const ICE_M2_KG = 0.16;
const FLASH_S = 0.09;
const FLASH_M = 0.5;
const FLASH_BRIGHT = 60;

/** The same numbers every time, one after another (a small generator; presentation only). */
function numbers(seed: string): () => number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  return () => {
    h = (h + 0x6d2b79f5) | 0;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface BreakupCloud {
  readonly group: Group;
  /** `stand` puts the build's frame before the camera; `star`, the share of its star it sees and `sun` the way to it. */
  set(b: BrokenDrawn, stand: Matrix4, camera: PerspectiveCamera, px_per_rad: number, star: number, sun: V3): void;
  dispose(): void;
}

function quads(count: number): InstancedBufferGeometry {
  const g = new InstancedBufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
  g.setAttribute("uv", new BufferAttribute(new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]), 2));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  g.instanceCount = count;
  return g;
}

export function breakupCloud(b: BrokenDrawn): BreakupCloud {
  const group = new Group();
  group.matrixAutoUpdate = false;
  const rnd = numbers(b.key);
  const gauss = () => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd());
  const way = (): [number, number, number] => {
    const z = 2 * rnd() - 1;
    const a = 2 * Math.PI * rnd();
    const r = Math.sqrt(1 - z * z);
    return [r * Math.cos(a), r * Math.sin(a), z];
  };
  const c = b.cloud;
  const spread = Math.log(Math.max(1.01, c.fast_m_s / Math.max(1e-3, c.middle_m_s)));
  const bits = Math.min(BITS, Math.round(c.over_1cm));
  const grains = c.ice_kg > 1 ? GRAINS : 0;
  const n = bits + grains;

  const [uAfter, uPixel, uStar, eye] = [uniform(0), uniform(0.001), uniform(1), uniform(new Vector3())];
  const [uRight, uUp] = [uniform(new Vector3(1, 0, 0)), uniform(new Vector3(0, 1, 0))];
  const own: { geometry: BufferGeometry; material: MeshBasicNodeMaterial }[] = [];
  const add = (geometry: BufferGeometry, material: MeshBasicNodeMaterial, order: number) => {
    const m = new Mesh(geometry, material);
    m.frustumCulled = false;
    m.renderOrder = order;
    group.add(m);
    own.push({ geometry, material });
    return m;
  };

  if (n > 0) {
    const g = quads(n);
    const [from, goes, look] = [new Float32Array(n * 3), new Float32Array(n * 3), new Float32Array(n * 4)];
    for (let i = 0; i < n; i++) {
      const ice = i >= bits;
      const at = ice ? (b.spills[Math.floor(rnd() * b.spills.length)]!.at) : b.from[Math.floor(rnd() * b.from.length)]!;
      const d = way();
      const v = ice ? c.middle_m_s * Math.abs(gauss()) : c.middle_m_s * Math.exp(spread * gauss());
      from.set([at[0] + 1.5 * gauss(), at[1] + 1.5 * gauss(), at[2] + 1.5 * gauss()], i * 3);
      goes.set([d[0] * v, d[1] * v, d[2] * v], i * 3);
      // The kernel's count goes as the size to −1.6, so of all of them the k-th largest is this big, metres.
      const size = ice ? 0.02 + 0.03 * rnd() : Math.min(1.2, 0.01 * (c.over_1cm / (i + 1)) ** (1 / 1.6));
      look.set([size / 2, rnd(), ice ? 0.5 + 2 * rnd() : 0.2 + 4 * rnd(), ice ? 1 : 0], i * 4);
    }
    g.setAttribute("goes_from", new InstancedBufferAttribute(from, 3));
    g.setAttribute("goes", new InstancedBufferAttribute(goes, 3));
    g.setAttribute("look", new InstancedBufferAttribute(look, 4));
    const mat = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: DoubleSide });
    const seen = varying(float(0), "vBitSeen") as N;
    const kind = varying(float(0), "vBitIce") as N;
    mat.positionNode = Fn(() => {
      const l: N = attribute("look", "vec4");
      const at: N = (attribute("goes_from", "vec3") as N).add((attribute("goes", "vec3") as N).mul(uAfter));
      // The group stands the build before the camera; these are turned to face it there.
      const glint = abs(cos(uAfter.mul(l.z).add(l.y).mul(6.2832)) as N) as N;
      const dist = max(length(at.sub(eye)), float(1e-6));
      const least = uPixel.mul(dist).mul(0.75);
      const r = max(l.x, least);
      // No smaller than a pixel, so fainter by as much; a face turned to the light is seen from further.
      seen.assign(min(l.x.div(r).mul(l.x.div(r)).mul(6), float(1)).mul(glint.mul(0.85).add(0.15)));
      kind.assign(l.w);
      // A torn plate turning: long and thin by its own numbers, narrower as it comes edge on. A grain is round.
      const turn: N = l.y.mul(40);
      const wide: N = mix(glint.mul(0.8).add(0.2).mul(l.y.mul(0.6).add(0.4)), float(1), l.w);
      const [x, y]: N[] = [positionLocal.x.mul(max(r.mul(wide), least)), positionLocal.y.mul(r)];
      const [px, py]: N[] = [x.mul(cos(turn)).sub(y.mul(sin(turn))), x.mul(sin(turn)).add(y.mul(cos(turn)))];
      return at.add(uRight.mul(px)).add(uUp.mul(py));
    })();
    mat.colorNode = Fn(() => {
      const q: N = uv().mul(2).sub(1);
      const round: N = mix(float(1.5).sub(abs(q.x).add(abs(q.y).mul(0.9)) as N), float(1).sub(q.dot(q)), kind).clamp(0, 1);
      const lit = (mix(vec3(0.62, 0.63, 0.66), vec3(0.95, 0.97, 1), kind) as N).mul(uStar.mul(STAR_LIGHT / Math.PI).add(0.004));
      return vec4(lit, seen.mul(round.mul(3).min(1)));
    })();
    add(g, mat, 1040);
  }

  // One soft ball seen from anywhere, its middle and its size given; `inner` works its colour out from how far off the middle a pixel is.
  const ball = (blend: typeof AdditiveBlending | typeof NormalBlending, order: number, inner: (r2: N, x: { a: N; b: N }) => N) => {
    const [place, size, a, bb] = [uniform(new Vector3()), uniform(1), uniform(0), uniform(0)];
    const mat = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: DoubleSide });
    mat.blending = blend;
    mat.positionNode = place.add(uRight.mul(positionLocal.x.mul(size))).add(uUp.mul(positionLocal.y.mul(size)));
    mat.colorNode = Fn(() => {
      const q: N = vec2(uv()).mul(2).sub(1);
      return inner(q.dot(q), { a, b: bb });
    })();
    const mesh = add(quads(1), mat, order);
    return { mesh, place, size, a, b: bb };
  };
  const uSun = uniform(new Vector3(0, 0, 1));
  const uEye = uniform(new Vector3(0, 0, 1));
  const hazes = (c.ice_kg > 1 ? b.spills : []).map((x) => ({
    x,
    ball: ball(NormalBlending, 1035, (r2, u) => {
      // The way out of the ball where it is seen: thick with ice, it is lit as a cloud is, on the side of its star, and lumpy.
      const q: N = vec2(uv()).mul(2).sub(1);
      const out: N = uRight.mul(q.x).add(uUp.mul(q.y)).add(uEye.mul(float(1).sub(r2).max(0).sqrt()));
      const lumps: N = mx_fractal_noise_float(out.mul(2.6).add(u.b), 4);
      const deep: N = u.a.mul(exp(r2.mul(-4.5).add(lumps.mul(3.2)) as N) as N);
      const lit: N = out.dot(uSun).add(lumps.mul(0.9)).mul(0.62).add(0.34).clamp(0.06, 1);
      const light: N = mix(float(0.6), lit, deep.div(deep.add(1))) as N;
      return vec4(vec3(0.9, 0.93, 1).mul(uStar.mul(STAR_LIGHT / Math.PI)).mul(light), float(1).sub(exp(deep.negate() as N) as N).mul(float(1).sub(r2).mul(3).clamp(0, 1)));
    }),
  }));
  // A hot middle and the glare round it.
  const flashes = b.flashes.map((x) => ({ x, ball: ball(AdditiveBlending, 1060, (r2, u) => vec4((mix(vec3(1, 0.82, 0.58), vec3(0.85, 0.92, 1), u.b) as N).mul(u.a), (exp(r2.mul(-60) as N) as N).add((exp(r2.sqrt().mul(-7) as N) as N).mul(0.03)).mul(float(1).sub(r2).clamp(0, 1)))) }));

  const inv = new Matrix4();
  return {
    group,
    set(now, stand, camera, px_per_rad, star, sun) {
      group.matrix.copy(stand);
      group.matrixWorldNeedsUpdate = true;
      // The camera is at the origin; everything here is in the build's metres.
      inv.copy(stand).invert();
      eye.value.set(0, 0, 0).applyMatrix4(inv);
      const e = camera.matrixWorld.elements;
      uRight.value.set(e[0]!, e[1]!, e[2]!).transformDirection(inv);
      uUp.value.set(e[4]!, e[5]!, e[6]!).transformDirection(inv);
      uSun.value.set(...sun).transformDirection(inv);
      uAfter.value = now.after_s;
      uPixel.value = 1 / px_per_rad;
      uStar.value = star;
      uEye.value.copy(eye.value).normalize();
      const grown = now.after_s * now.cloud.middle_m_s;
      for (const { x, ball: h } of hazes) {
        // A round cloud, thickest in the middle: what stands along a line through it is its ice over 2π σ².
        const sigma = 2 + 0.6 * grown;
        h.place.value.set(...x.at);
        h.size.value = 3 * sigma;
        h.a.value = (ICE_M2_KG * now.cloud.ice_kg * x.share) / (2 * Math.PI * sigma * sigma);
        h.b.value = b.spills.indexOf(x) * 7.3;
        h.mesh.visible = h.a.value > 1e-4;
      }
      for (const { x, ball: f } of flashes) {
        const t = now.after_s - x.after_s;
        const lasts = now.calm ? 6 * FLASH_S : FLASH_S;
        const bright = t < 0 ? 0 : now.calm ? (t / lasts) * Math.exp(1 - t / lasts) * 0.05 : Math.exp(-t / lasts);
        f.mesh.visible = bright > 1e-3;
        if (!f.mesh.visible) continue;
        f.place.value.set(...x.at);
        f.size.value = Math.max(2, FLASH_M * Math.cbrt(x.energy_j / 1e6)) * 6 * (1 + 1 * Math.min(1, t / lasts));
        f.a.value = FLASH_BRIGHT * bright;
        // The hotter, the bluer: a chemical flash is a warm white, antimatter's is not.
        f.b.value = Math.min(1, Math.max(0, (Math.log10(Math.max(1, x.energy_j)) - 11) / 3));
      }
    },
    dispose() {
      group.clear();
      for (const x of own) (x.geometry.dispose(), x.material.dispose());
    },
  };
}
