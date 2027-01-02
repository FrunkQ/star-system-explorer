// The aurora round a globe on the GPU (VP-AU5; curtains AU3): one shell just outside the highest line, whose every
// pixel looks through the glowing air under it (gpu-aurora-march.ts) from aurora.ts's plan: each line at its own
// heights, along the oval, gathered into curtains as the kernel says. Light is added, never covering, and daylight
// drowns it. The globe is unit-sized at the origin (rendering rule 3); the shell carries the globe's turn.
import { BackSide, CustomBlending, FrontSide, Group, Matrix3, Matrix4, Mesh, OneFactor, Quaternion, SphereGeometry, Vector3, ZeroFactor } from "three";
import { MeshBasicNodeMaterial } from "three/webgpu";
import { Fn, dFdx, dFdy, dot, float, length, max, mix, normalize, positionLocal, uniform, vec3, vec4 } from "three/tsl";
import type { AuroraDraw } from "./aurora.ts";
import { makeAuroraMarch } from "./gpu-aurora-march.ts";

export interface AuroraGpu {
  group: Group;
  /**
   * Set the aurora for this frame: the plan under its exposure, the light's direction and the globe's turn. `at`, for
   * a world drawn away from the origin in a perspective view (system True, camera at the origin): its centre, so the
   * looks run from the camera. Left out, the globe sits at the origin and is seen along z (the Body globe).
   */
  set(d: AuroraDraw | null, light: [number, number, number], turn: Matrix4, at?: [number, number, number]): void;
  dispose(): void;
}

/** Nearer the shell than this share of its radius, the camera looks from inside it (the near plane would cut the shell). */
const INSIDE = 1.03;

/**
 * Where a world stands and how it is turned, for `set`. By its own axes where it has them: the field leans toward a
 * longitude, so its ovals go round with the ground under them; else by its pole alone.
 */
export function auroraTurn(it: { rel: readonly number[]; radius: number; frame?: readonly (readonly number[])[] }, pole: readonly number[]): Matrix4 {
  const v = (a: readonly number[]) => new Vector3(a[0], a[1], a[2]);
  const q = new Quaternion();
  if (it.frame) q.setFromRotationMatrix(new Matrix4().makeBasis(v(it.frame[0]!), v(it.frame[1]!), v(it.frame[2]!)));
  else q.setFromUnitVectors(new Vector3(0, 0, 1), v(pole).normalize());
  return new Matrix4().compose(v(it.rel), q, new Vector3(it.radius, it.radius, it.radius));
}

export function makeAurora(): AuroraGpu {
  const group = new Group();
  group.renderOrder = 3;
  const march = makeAuroraMarch();
  // The camera in the globe's own frame, globe radii; the one look of a flat view; which of the two it is.
  const uEye = uniform(new Vector3(0, 0, 10));
  const uLook = uniform(new Vector3(0, 0, -1));
  const uPersp = uniform(0);
  const uIn = uniform(0);
  const mat = new MeshBasicNodeMaterial({ side: FrontSide, transparent: true, depthWrite: false });
  // Light added, and no cover: with plain additive blending the shell also wrote its alpha of 1, so on a clear
  // canvas (the Body globe) its whole disc hid the sky behind as a black ring round the world.
  mat.blending = CustomBlending;
  mat.blendSrc = OneFactor;
  mat.blendDst = OneFactor;
  mat.blendSrcAlpha = ZeroFactor;
  mat.blendDstAlpha = OneFactor;
  mat.colorNode = Fn(() => {
    const shell = vec3(normalize(positionLocal)).mul(march.uHigh).toVar();
    const d = normalize(mix(vec3(uLook), shell.sub(vec3(uEye)), float(uPersp))).toVar();
    // From outside a look starts where it meets the shell (a far camera's own place would lose its figures); from
    // inside or close by, at the camera.
    const p = mix(shell, vec3(uEye), float(uIn)).toVar();
    // A pixel's size: across the looks' own sheet from outside, by angle from inside.
    const across = shell.sub(d.mul(dot(shell, d)));
    const flat = max(length(dFdx(across)), length(dFdy(across))).toVar();
    const turn = max(length(dFdx(d)), length(dFdy(d))).toVar();
    return vec4(march.along(p, d, (s) => mix(flat, turn.mul(s), float(uIn))), 1);
  })();
  const geo = new SphereGeometry(1, 192, 96);
  const mesh = new Mesh(geo, mat);
  mesh.matrixAutoUpdate = false;
  mesh.visible = false;
  mesh.renderOrder = 3;
  mesh.frustumCulled = false;
  group.add(mesh);
  const inv = new Matrix4();
  return {
    group,
    set(d, light, turn, at) {
      mesh.visible = false;
      if (!d) return;
      // The light in the globe's frame: the turn's rotation undone (its columns carry the radius as scale).
      const r = new Matrix3().setFromMatrix4(turn);
      const e = r.elements;
      for (let k = 0; k < 3; k++) {
        const n = Math.hypot(e[k * 3]!, e[k * 3 + 1]!, e[k * 3 + 2]!) || 1;
        for (let j = 0; j < 3; j++) e[k * 3 + j] = e[k * 3 + j]! / n;
      }
      r.transpose();
      const sun = new Vector3(...light).applyMatrix3(r).normalize();
      if (!march.set(d.layers, d.axis, sun.toArray())) return;
      uPersp.value = at ? 1 : 0;
      uLook.value.set(0, 0, -1).applyMatrix3(r).normalize();
      if (at) uEye.value.set(0, 0, 0).applyMatrix4(inv.copy(turn).invert());
      const inside = !!at && uEye.value.length() < march.high() * INSIDE;
      uIn.value = inside ? 1 : 0;
      // From inside, the far wall is what there is to draw on, and the ground before it must not hide it: the looks
      // stop at the ground by themselves.
      if (mat.depthTest === inside) {
        mat.side = inside ? BackSide : FrontSide;
        mat.depthTest = !inside;
        mat.needsUpdate = true;
      }
      mesh.visible = true;
      mesh.matrix.copy(turn).multiply(new Matrix4().makeScale(march.high(), march.high(), march.high()));
      mesh.matrixWorldNeedsUpdate = true;
    },
    dispose() {
      geo.dispose();
      mat.dispose();
    },
  };
}
