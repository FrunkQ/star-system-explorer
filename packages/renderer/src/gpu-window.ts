// The window (WX7, the first step of the on-board view, one render engine design 24): the frame round what is seen from
// aboard, the glow of the entry streaming past the glass, and what falls running on it. One quad across the view, drawn
// over the scene in the scene's own light, so the exposure and the glare treat it like anything else. In the Wireframe
// looks it is the frame's line alone; the Chart has none. Presentation only: nothing here is read back.
import { CustomBlending, Mesh, OneFactor, OneMinusSrcAlphaFactor, PlaneGeometry, Vector2, Vector3, type Camera } from "three";
import { MeshBasicNodeMaterial, type Node } from "three/webgpu";
import { Fn, abs, atan, clamp, dot, exp, float, floor, fract, length, log, max, min, mix, select, sin, smoothstep, uniform, uv, vec2, vec3, vec4 } from "three/tsl";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

/** The window for a frame. Light is linear RGB in the surface's units, before the exposure. */
export interface WindowFrame {
  /** The entry's light on the glass and the frame (as the craft's sheath glows); zeros: dark. */
  glow: readonly [number, number, number];
  /** Daylight on level ground outside: what lights the frame and the drops. */
  daylight: readonly [number, number, number];
  /** How wet the glass is, 0 dry to 1 streaming. */
  wet: number;
  /** The air past the glass, m/s: under about 30 the drops run down it, above it they are blown back across it. */
  airspeed_m_s: number;
  t_s: number;
}

export interface WindowGpu {
  readonly mesh: Mesh;
  set(w: WindowFrame | null, camera: Camera & { fov: number; aspect: number; near: number }, look: "true" | "3d" | "wireframe", exposure: number): void;
  dispose(): void;
}

/** The frame's width at the picture's edges and its corners' radius, in the picture's height (fudge register, FILM-window). */
const FRAME = 0.075;
const CORNER = 0.2;
/** The painted frame's reflectance, and the share of the daylight that reaches it from inside the glass. */
const FRAME_ALBEDO = 0.12;
const FRAME_LIT = 0.25;
/** The brightest the entry's glow may fill the glass, exposed: a window full of fire still shows the world through it. */
const GLOW_CAP = 0.9;

export function createWindow(ink: N, ground: N): WindowGpu {
  const uAspect = uniform(1.6);
  const uGlow = uniform(new Vector3(0, 0, 0));
  const uDay = uniform(new Vector3(0, 0, 0));
  const uWet = uniform(0);
  const uRun = uniform(new Vector2(0, -1));
  const uBlown = uniform(0);
  const uT = uniform(0);
  const uSlip = uniform(0);

  const hash2 = (p: N): N => fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))).mul(43758.5453));
  /** Signed distance to the opening's edge, in the picture's height: under 0 is glass. */
  const edgeOf = (p: N): N => {
    const half = vec2(uAspect.mul(0.5).sub(FRAME), 0.5 - FRAME);
    const q = abs(p).sub(half).add(CORNER);
    return length(max(q, vec2(0, 0))).add(min(max(q.x, q.y), 0)).sub(CORNER);
  };
  /**
   * Drops on the glass on a grid of cells `size` across: how much of the pixel a drop covers, and where on it the pixel
   * is (−1 to 1, along the glass's height). Each cell's drop runs, thins and is laid again on its own beat.
   */
  const drops = (p: N, size: number, seed: number): N => {
    // Straight down the glass; or blown back, streaming out from its middle: cells round it in rings that widen as they
    // go (angle by the log of the distance), so all of a ring moves out together however long the flight has run.
    const blown = uBlown.greaterThan(0.5);
    const round = Math.max(8, Math.round(2 / size));
    const turn = round / (2 * Math.PI);
    const middle = max(length(p), float(1e-3));
    const out: N = select(blown, p.div(middle), uRun);
    const g: N = select(blown, vec2(atan(p.y, p.x).mul(turn), log(middle).sub(uSlip.mul(3)).mul(turn)), p.div(size).sub(uRun.mul(uSlip.div(size))));
    const cell: N = floor(g);
    const h: N = hash2(cell.add(seed));
    const beat: N = fract(uT.mul(h.x.mul(0.25).add(0.12)).add(h.y));
    // Its place in the cell and its size, kept so that the whole drop lies inside: a cell draws no drop but its own.
    const long: N = mix(float(1.5), float(6), uBlown);
    // Most are small and a few are not, and half the places have none.
    const h2: N = hash2(cell.add(seed + 41));
    const r: N = float(0.03).add(h2.x.mul(h2.x).mul(h2.x).mul(0.05)).mul(float(1).sub(beat.mul(0.5)));
    const room: N = select(blown, vec2(float(0.48).sub(r), float(0.48).sub(r.mul(long))), vec2(float(0.48).sub(r.mul(long)), float(0.48).sub(r.mul(long))));
    const inCell: N = fract(g).sub(0.5).sub(h.sub(0.5).mul(2).mul(room));
    const aside: N = vec2(out.y.negate(), out.x);
    const at: N = select(blown, aside.mul(inCell.x).add(out.mul(inCell.y)), inCell);
    const alongRun = dot(at, out);
    const across = at.sub(out.mul(alongRun));
    // A drop pulled out behind the way it runs.
    const d: N = length(across.add(out.mul(alongRun.div(long)))).div(r);
    const here = float(1).sub(smoothstep(float(0.75), float(1), d)).mul(smoothstep(float(0), float(0.06), beat)).mul(float(1).sub(smoothstep(float(0.8), float(1), beat)));
    const kept = smoothstep(h.x.mul(0.9), h.x.mul(0.9).add(0.1), uWet);
    return vec2(here.mul(kept).mul(smoothstep(float(0.45), float(0.55), h2.y)), clamp(at.y.div(r), -1, 1));
  };

  const mat = new MeshBasicNodeMaterial({ transparent: true, depthTest: false, depthWrite: false, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor });
  mat.colorNode = Fn(() => {
    const p: N = vec2(uv().x.sub(0.5).mul(uAspect), uv().y.sub(0.5));
    const e = edgeOf(p);
    const glass = float(1).sub(smoothstep(float(-0.0015), float(0.0015), e));
    // The drops: each a small lens, the world upside down in it, so dark ground above and bright sky below.
    const a = drops(p, 0.032, 3);
    const b = drops(p, 0.017, 17);
    const c = a.x.greaterThan(b.x).select(a, b) as N;
    // Drawn out by the wind it is a thin film: too flat to turn the world over, and it hides less than one that stands.
    const inDrop = mix(mix(float(0.85), float(0.16), smoothstep(float(-0.9), float(0.7), c.y)), float(0.75), uBlown.mul(0.7));
    const dropA = c.x.mul(mix(float(0.7), float(0.3), uBlown));
    const dropC = uDay.div(Math.PI).mul(inDrop).add(uGlow.mul(0.35));
    // The fire: streaming out from ahead, thickest at the edge of the glass.
    const r = length(p);
    const way = p.div(max(r, 1e-3));
    const tongues = sin(way.x.mul(9).add(way.y.mul(5)).add(uT.mul(7)))
      .mul(sin(way.y.mul(13).sub(way.x.mul(4)).sub(uT.mul(11)).add(r.mul(9))))
      .mul(sin(r.mul(23).sub(uT.mul(31)).add(way.x.mul(6))).mul(0.4).add(1))
      // Torn as it streams: where it comes from ahead every way out meets, and tongues told apart by theirs pinched to a star.
      .mul(smoothstep(0.02, 0.35, r));
    const near = exp(e.mul(7)).mul(tongues.mul(0.35).add(0.85));
    const fire = uGlow.mul(clamp(near.add(0.12), 0, 1.4));
    // The frame: dark paint, catching the light that comes in, brightest on the bevel at the glass.
    const bevel = exp(max(e, 0).mul(-60));
    const inside = uDay.div(Math.PI).mul(FRAME_ALBEDO * FRAME_LIT).mul(bevel.mul(1.6).add(0.35)).add(uGlow.mul(FRAME_ALBEDO).mul(bevel.mul(3).add(0.4)));
    const onGlass = vec4(dropC.mul(dropA).add(fire), dropA);
    return mix(vec4(inside, 1), onGlass, glass);
  })() as Node<"vec4">;
  const lineMat = new MeshBasicNodeMaterial({ transparent: true, depthTest: false, depthWrite: false, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor });
  lineMat.colorNode = Fn(() => {
    const p: N = vec2(uv().x.sub(0.5).mul(uAspect), uv().y.sub(0.5));
    const e = edgeOf(p);
    const frame = smoothstep(float(-0.001), float(0.001), e);
    const line = float(1).sub(smoothstep(float(0.0012), float(0.003), min(abs(e), abs(e.sub(0.03)))));
    return vec4(mix(vec3(ground), vec3(ink), line).mul(max(frame, line)), max(frame, line));
  })() as Node<"vec4">;

  const mesh = new Mesh(new PlaneGeometry(1, 1), mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 5000;
  mesh.visible = false;
  let last = 0;
  let slip = 0;
  return {
    mesh,
    set(w, camera, look, exposure) {
      mesh.visible = !!w && look !== "3d";
      if (!w) return;
      mesh.material = look === "true" ? mat : lineMat;
      // Across the view one metre off, a hair over its edges.
      const h = 2 * Math.tan((camera.fov * Math.PI) / 360) * 1.002;
      mesh.quaternion.copy(camera.quaternion);
      // Past where the picture's depths begin, which is far off from high up (gpu-surface.ts).
      const off = Math.max(1, 2 * camera.near);
      mesh.scale.set(off * h * camera.aspect, off * h, 1);
      mesh.position.set(0, 0, -off).applyQuaternion(camera.quaternion);
      uAspect.value = camera.aspect;
      const top = Math.max(...w.glow, 1e-12) * exposure;
      const k = exposure * Math.min(1, GLOW_CAP / top);
      uGlow.value.set(w.glow[0] * k, w.glow[1] * k, w.glow[2] * k);
      uDay.value.set(w.daylight[0] * exposure, w.daylight[1] * exposure, w.daylight[2] * exposure);
      uWet.value = Math.min(1, Math.max(0, w.wet));
      uBlown.value = Math.min(1, Math.max(0, (w.airspeed_m_s - 15) / 45));
      const dt = w.t_s > last && w.t_s - last < 1 ? w.t_s - last : 0;
      last = w.t_s;
      slip = (slip + dt * (0.03 + 0.012 * Math.min(60, w.airspeed_m_s))) % 100;
      uSlip.value = slip;
      uT.value = w.t_s % (200 * Math.PI);
    },
    dispose() {
      mesh.geometry.dispose();
      mat.dispose();
      lineMat.dispose();
    },
  };
}
