// The sun's shadows from things standing on the ground (track LT, LT2; one light system): rocks, the lander and in
// time built things cast onto the ground, onto each other and onto themselves. The ground's own hills already shade
// it by the horizon march (gpu-ground.ts); what stands on the ground is too small and too many for that march, so a
// shadow map round the eye holds it: the casters drawn once from the sun's side into a picture whose every texel keeps
// how far toward the sun the highest caster over it reaches. A point is in a caster's shadow where something there
// reaches farther toward the sun than the point does; the edge is softened by the sun's own disc (the penumbra grows
// with the gap between caster and ground, as a real shadow's does).
//
// The picture is drawn only when something moves: the eye by an eighth of its reach, the sun by a twentieth of a
// degree, or the casters themselves. The highest reach wins by the depth test, on a depth each caster writes from its
// own reach (the stage draws with a logarithmic depth buffer, which an orthographic camera does not suit; and float
// pictures blend only where a device has the extension for it).
//
// Positions are camera-relative (rendering rule 3: the eye at the origin).
import { Color, DoubleSide, FloatType, NoBlending, OrthographicCamera, RenderTarget, Vector3, NearestFilter, type Object3D, type Scene } from "three";
import { MeshBasicNodeMaterial, type Node, type WebGPURenderer } from "three/webgpu";
import { Fn, clamp, dot, float, max, min, positionWorld, smoothstep, texture, uniform, vec2, vec4 } from "three/tsl";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

/** The layer casters are drawn on for the shadow picture (three.js layers 0 to 31; 0 is every camera's). */
export const CASTER_LAYER = 3;

/** The shadow picture's side, texels, and its reach round the eye, m (half the side): about 9 cm texels. */
export const SHADOW_SIZE = 1024;
export const SHADOW_REACH_M = 48;

export interface SunShadow {
  /**
   * How much of the sun reaches camera-relative point p (0 to 1): 1 outside the picture's reach. `n` (unit normal)
   * sets the bias that keeps a sunlit face from shading itself.
   */
  sunVis(p: Node<"vec3">, n: Node<"vec3">): Node<"float">;
  /** Each frame: draw the picture again if the eye, the sun or the casters moved (`casters`, a key the caller keeps). */
  update(renderer: WebGPURenderer, scene: Scene, eye: readonly [number, number, number], sun: readonly [number, number, number], sun_radius: number, casters: string): boolean;
  dispose(): void;
}

/** Put an object and everything under it on the casters' layer too (it is still drawn by every other camera). */
export function castShadows(o: Object3D): void {
  o.traverse((c) => c.layers.enable(CASTER_LAYER));
}

export function createSunShadow(size = SHADOW_SIZE, reach_m = SHADOW_REACH_M): SunShadow {
  const rt = new RenderTarget(size, size, { type: FloatType, depthBuffer: true, magFilter: NearestFilter, minFilter: NearestFilter });
  const cam = new OrthographicCamera(-reach_m, reach_m, reach_m, -reach_m, 0, 4 * reach_m + 2000);
  cam.layers.set(CASTER_LAYER);
  // The picture's frame: its centre (camera-relative, set every frame from the centre in the site's frame, so the
  // picture stays on the ground while the eye moves between drawings), the sun, and two axes across it. Reaches are
  // measured from the centre, so they mean the same however far the eye has gone.
  const uC = uniform(new Vector3());
  const uS = uniform(new Vector3(0, 0, 1));
  const uE1 = uniform(new Vector3(1, 0, 0));
  const uE2 = uniform(new Vector3(0, 1, 0));
  const uOn = uniform(0);
  const uSunR = uniform(0.0047);
  const texel = (2 * reach_m) / size;

  // What the casters write: how far toward the sun the point reaches, past a floor (cleared texels read below it).
  const FLOOR = -1e4;
  const reachMat = new MeshBasicNodeMaterial();
  const SPAN = 2 * reach_m + 1000;
  const reachOf = Fn(() => dot(positionWorld.sub(uC), uS));
  reachMat.colorNode = Fn(() => vec4(reachOf().sub(FLOOR), 0, 0, 1))();
  // Nearest the sun nearest the camera: depth falls as the reach grows.
  reachMat.depthNode = Fn(() => clamp(float(0.5).sub(reachOf().div(2 * SPAN)), 0, 1))();
  reachMat.blending = NoBlending;
  reachMat.depthTest = true;
  reachMat.depthWrite = true;
  reachMat.side = DoubleSide; // a shape's far side reaches as far as its near side

  const map = texture(rt.texture);
  // Where a point falls in the picture: three.js reads a drawn picture with v = 0 at its top (the camera's +up), on
  // WebGPU and WebGL alike (TextureNode flips render targets on WebGL), so v runs against the up axis.
  const uvOf = (q: N): N => vec2(dot(q, uE1), dot(q, uE2).negate()).div(2 * reach_m).add(0.5);
  const visFn = Fn(([p, n]: [N, N]) => {
    const q = p.sub(uC);
    const uv = uvOf(q);
    const inside = max(uv.x.sub(1), uv.y.sub(1)).lessThan(0).and(min(uv.x, uv.y).greaterThan(0));
    const d = dot(q, uS);
    // A sunlit face's own reach is the picture's: a bias of a texel and a half, more where the sun grazes the face.
    const mu = max(dot(n, uS), float(0.05));
    const bias = float(texel * 1.5).div(mu).add(0.02);
    // The penumbra: the sun's disc seen past a caster a distance g above the point spreads its edge by g times the
    // sun's angular diameter. Five reads across it (the middle and four round it), each a smooth step.
    const mid = map.sample(uv).x.add(FLOOR);
    const gap = max(mid.sub(d), float(0));
    const spread = max(gap.mul(uSunR).mul(2), float(texel)).div(2 * reach_m);
    let lit: N = float(0);
    const taps: [number, number][] = [
      [0, 0],
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ];
    for (const [a, b] of taps) {
      const r = map.sample(uv.add(vec2(a, b).mul(spread))).x.add(FLOOR);
      lit = lit.add(float(1).sub(smoothstep(d.add(bias), d.add(bias).add(texel * 2), r)));
    }
    const vis = lit.div(taps.length);
    return inside.and(uOn.greaterThan(0)).select(vis, float(1));
  });

  let key = "";
  // The centre in the site's frame (m), where the picture was last drawn.
  const at = new Vector3();
  const clearWas = new Color();
  return {
    sunVis: (p, n) => visFn(p, n) as Node<"float">,
    update(renderer, scene, eye, sun, sun_radius, casters) {
      if (!(sun[2] > -0.05)) {
        uOn.value = 0;
        return false;
      }
      // The centre snaps to the picture's texels in the site's frame (so a step does not crawl the shadow's edge)
      // and moves only when the eye has gone an eighth of the reach.
      const step = reach_m / 8;
      const cx = Math.round(eye[0] / step) * step;
      const cy = Math.round(eye[1] / step) * step;
      const sq = sun.map((x) => Math.round(x / 8.7e-4) * 8.7e-4);
      const k = [cx, cy, ...sq, casters].join("|");
      uSunR.value = sun_radius;
      if (k === key) {
        uC.value.set(at.x - eye[0], at.y - eye[1], at.z - eye[2]);
        return false;
      }
      key = k;
      at.set(cx, cy, Math.round(eye[2]));
      const s = new Vector3(sun[0], sun[1], sun[2]).normalize();
      const e1 = new Vector3(0, 0, 1).cross(s);
      if (e1.lengthSq() < 1e-8) e1.set(1, 0, 0);
      e1.normalize();
      const e2 = new Vector3().crossVectors(s, e1).normalize();
      // Camera-relative centre: the snapped point at about the eye's height.
      const c = new Vector3(at.x - eye[0], at.y - eye[1], at.z - eye[2]);
      uC.value.copy(c);
      uS.value.copy(s);
      uE1.value.copy(e1);
      uE2.value.copy(e2);
      cam.position.copy(c).addScaledVector(s, 2 * reach_m + 1000);
      cam.up.copy(e2);
      cam.lookAt(c);
      cam.updateMatrixWorld();
      cam.updateProjectionMatrix();
      const was = renderer.getRenderTarget();
      const over = scene.overrideMaterial;
      const bg = scene.background;
      scene.overrideMaterial = reachMat;
      scene.background = null;
      renderer.setRenderTarget(rt);
      renderer.getClearColor(clearWas);
      const alpha = renderer.getClearAlpha();
      renderer.setClearColor(0x000000, 0);
      renderer.clear();
      renderer.render(scene, cam);
      renderer.setClearColor(clearWas, alpha);
      renderer.setRenderTarget(was);
      scene.overrideMaterial = over;
      scene.background = bg;
      uOn.value = 1;
      return true;
    },
    dispose() {
      rt.dispose();
      reachMat.dispose();
    },
  };
}
