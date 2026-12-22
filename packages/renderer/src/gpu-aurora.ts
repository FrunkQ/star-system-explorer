// Aurora shells on the GPU (VP-AU5 part 1): each line of each driver as a thin glowing shell at its own height over
// the globe, from aurora.ts's plan. The glow rings the magnetic poles at the oval's colatitude with its full width as
// the half-peak width, or covers the whole night side for a diffuse glow. Emission is light added, never covering:
// each surface of a shell gives the radiance of its half of the layer, and a line of sight through a thin shell is
// longer by 1 / cos of its angle to the shell, up to the chord at the limb, so the colours stack and brighten at the
// edge of the world as real aurorae do from orbit. Daylight drowns them: a shell point in sunlight adds nothing.
// The globe is unit-sized at the origin (rendering rule 3); shells carry the globe's turn.
import { CustomBlending, DoubleSide, Group, Matrix3, Matrix4, Mesh, OneFactor, SphereGeometry, Vector3, ZeroFactor } from "three";
import { MeshBasicNodeMaterial } from "three/webgpu";
import { abs, acos, clamp, cos, dot, exp, float, length, max, min, mix, normalize, positionLocal, positionWorld, select, sin, smoothstep, uniform, vec3, vec4 } from "three/tsl";
import type { AuroraDraw } from "./aurora.ts";

/** Most shells drawn at once (two hemispheres share one shell). */
export const AURORA_SHELLS_MAX = 8;

export interface AuroraGpu {
  group: Group;
  /**
   * Set the shells for this frame: the plan under its exposure, the light's direction and the globe's turn. `at`, for
   * a world drawn away from the origin in a perspective view (system True, camera at the origin): its centre, so the
   * day side and the path through the shell are worked out from it and toward the camera. Left out, the globe sits
   * at the origin and is seen along z (the Body globe).
   */
  set(d: AuroraDraw | null, light: [number, number, number], turn: Matrix4, at?: [number, number, number]): void;
  dispose(): void;
}

export function makeAurora(): AuroraGpu {
  const group = new Group();
  group.renderOrder = 3;
  const geo = new SphereGeometry(1, 192, 96);
  const shells: { mesh: Mesh; mat: MeshBasicNodeMaterial; set(l: AuroraDraw["layers"][number], axis: AuroraDraw["axis"]): void }[] = [];
  const uL = uniform(new Vector3(0, 0, 1));
  const uCentre = uniform(new Vector3(0, 0, 0));
  const uPersp = uniform(0);
  // The star's direction in the globe's own frame (the shells' local frame), for the oval's night side.
  const uSunLocal = uniform(new Vector3(0, 0, 1));
  for (let i = 0; i < AURORA_SHELLS_MAX; i++) {
    const uAxis = uniform(new Vector3(0, 0, 1));
    const uColat = uniform(0.3);
    const uWidth = uniform(0.08);
    const uDiffuse = uniform(0);
    const uRgb = uniform(new Vector3(0, 0, 0));
    const uChord = uniform(30);
    const uShift = uniform(0);
    const uBias = uniform(0);
    const mat = new MeshBasicNodeMaterial({ side: DoubleSide, transparent: true, depthWrite: false });
    // Light added, and no cover: with plain additive blending each shell also wrote its alpha of 1, so on a clear
    // canvas (the Body globe) its whole disc hid the sky behind as a black ring round the world.
    mat.blending = CustomBlending;
    mat.blendSrc = OneFactor;
    mat.blendDst = OneFactor;
    mat.blendSrcAlpha = ZeroFactor;
    mat.blendDstAlpha = OneFactor;
    const p = normalize(positionLocal);
    // Midnight: away from the star, across the magnetic axis (aurora.ts `ringShare` is the processor twin).
    const sa = dot(uSunLocal, uAxis);
    const mRaw = vec3(uSunLocal).sub(vec3(uAxis).mul(sa)).negate();
    const mLen = length(mRaw);
    const mid = mRaw.div(max(mLen, float(1e-6))).mul(select(mLen.greaterThan(1e-6), float(1), float(0)));
    // Each ring is a circle round its magnetic pole with its centre moved toward midnight; the nearer one counts.
    const cN = acos(clamp(dot(p, vec3(uAxis).mul(cos(uShift)).add(mid.mul(sin(uShift)))), -1, 1));
    const cS = acos(clamp(dot(p, vec3(uAxis).mul(cos(uShift).negate()).add(mid.mul(sin(uShift)))), -1, 1));
    const c = min(cN, cS);
    const sigma = uWidth.div(2.3548);
    const t = c.sub(uColat).div(sigma);
    // Light by magnetic local time: 1 + b cos φ, φ from midnight, which keeps the oval's power.
    const q = p.sub(vec3(uAxis).mul(dot(p, uAxis)));
    const cosPhi = dot(q.div(max(length(q), float(1e-6))), mid);
    const ring = select(uDiffuse.greaterThan(0.5), float(1), exp(t.mul(t).mul(-0.5)).mul(float(1).add(uBias.mul(cosPhi))));
    // Daylight: the shell point's sun, faded over a few degrees of the terminator.
    const nW = normalize(positionWorld.sub(uCentre));
    const night = smoothstep(float(0.05), float(-0.12), dot(nW, uL));
    // Path through the layer: 1 / cos of the view angle (toward the camera; along z for the Body globe), capped at the limb's chord.
    const view = mix(vec3(0, 0, 1), normalize(positionWorld.negate()), uPersp);
    const cosv = max(abs(dot(nW, view)), float(1e-4));
    const path = min(float(1).div(cosv), uChord);
    // Each of the two surfaces gives its half of the layer's column.
    const k = ring.mul(night).mul(path).mul(0.5);
    mat.colorNode = vec4(vec3(uRgb).mul(k), 1);
    const mesh = new Mesh(geo, mat);
    mesh.matrixAutoUpdate = false;
    mesh.visible = false;
    mesh.renderOrder = 3;
    group.add(mesh);
    shells.push({
      mesh,
      mat,
      set(l, axis) {
        uAxis.value.set(axis[0], axis[1], axis[2]);
        uColat.value = l.colatitude_rad;
        uWidth.value = l.width_rad;
        uDiffuse.value = l.diffuse ? 1 : 0;
        uRgb.value.set(l.rgb[0], l.rgb[1], l.rgb[2]);
        uShift.value = l.night_shift_rad ?? 0;
        uBias.value = l.midnight_bias ?? 0;
        // Tangent chord through a shell of thickness t at radius r over t, per surface: √(2r/t).
        uChord.value = Math.sqrt((2 * l.radius) / l.thickness);
      },
    });
  }
  return {
    group,
    set(d, light, turn, at) {
      uL.value.set(light[0], light[1], light[2]);
      // The light in the globe's frame: the turn's rotation undone (its columns carry the radius as scale).
      const r = new Matrix3().setFromMatrix4(turn);
      const e = r.elements;
      for (let k = 0; k < 3; k++) {
        const n = Math.hypot(e[k * 3]!, e[k * 3 + 1]!, e[k * 3 + 2]!) || 1;
        for (let j = 0; j < 3; j++) e[k * 3 + j] = e[k * 3 + j]! / n;
      }
      uSunLocal.value.set(light[0], light[1], light[2]).applyMatrix3(r.transpose()).normalize();
      uCentre.value.set(at?.[0] ?? 0, at?.[1] ?? 0, at?.[2] ?? 0);
      uPersp.value = at ? 1 : 0;
      shells.forEach((s, i) => {
        const l = d?.layers[i];
        s.mesh.visible = !!l;
        if (!l || !d) return;
        s.set(l, d.axis);
        s.mesh.matrix.copy(turn).multiply(new Matrix4().makeScale(l.radius, l.radius, l.radius));
        s.mesh.matrixWorldNeedsUpdate = true;
      });
    },
    dispose() {
      geo.dispose();
      for (const s of shells) s.mat.dispose();
    },
  };
}
