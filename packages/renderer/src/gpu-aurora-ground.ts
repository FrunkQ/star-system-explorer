// The light an aurora throws down on the clouds and the ground (AU4): aurora.ts's `auroraOnGround` on the GPU. An oval is
// hundreds of kilometres wide and glows some hundred up, so each place is lit by the glow over it alone. The light at
// the site is in the picture's light on level ground already; this says how much more or less a place away from it has,
// so cloud tops are bright under the oval and dark beyond it.
import { Vector2, Vector3 } from "three";
import type { Node } from "three/webgpu";
import { If, acos, clamp, cos, dot, exp, float, Fn, length, max, normalize, sin, smoothstep, uniform, vec3 } from "three/tsl";
import { auroraOnGround, type AuroraSky } from "./aurora.ts";
import { FWHM, OVALS_MAX, midnightOf, ovalsOf, thrownDown } from "./aurora-curtains.ts";

type F = Node<"float">;
type V3 = Node<"vec3">;

export interface AuroraGround {
  /** The light on level ground at a point of the site's plane (metres) over the light at the site, in the sky's units. Below none where the site is the brighter. */
  lean(xy: Node<"vec2">): V3;
  /** The sky plan and the way to the star, the world's radius, and where on the plane their up stands: under an eye far along a flight, the site's middle unless given. */
  set(a: AuroraSky | null, sun: readonly [number, number, number], radius_m: number, from?: readonly [number, number]): void;
}

export function makeAuroraGround(): AuroraGround {
  const uOn = uniform(0);
  const uAxis = uniform(new Vector3(0, 0, 1));
  const uMid = uniform(new Vector3(0, 0, 0));
  const uSun = uniform(new Vector3(0, 0, 1));
  const uR = uniform(1e6);
  const uFrom = uniform(new Vector2(0, 0));
  const uHere = uniform(new Vector3(0, 0, 0));
  const O = Array.from({ length: OVALS_MAX }, () => ({ rgb: uniform(new Vector3(0, 0, 0)), diffuse: uniform(0), colat: uniform(0.3), sigma: uniform(0.1), shift: uniform(0), bias: uniform(0) }));
  const lean = (xy: Node<"vec2">): V3 =>
    Fn(() => {
      const out = vec3(0, 0, 0).toVar();
      If(uOn.greaterThan(0.5), () => {
        const p = normalize(vec3(xy.sub(uFrom).div(uR), float(1))).toVar();
        const night: F = smoothstep(float(0.05), float(-0.12), dot(p, uSun));
        const pa = dot(p, uAxis).toVar();
        const q = p.sub(vec3(uAxis).mul(pa)).toVar();
        const phi: F = dot(q, uMid).div(max(length(q), 1e-6)).toVar();
        const sum = vec3(0, 0, 0).toVar();
        for (const o of O) {
          const centre = vec3(uAxis).mul(cos(o.shift)).mul(pa.sign()).add(vec3(uMid).mul(sin(o.shift)));
          const t = acos(clamp(dot(p, centre), -1, 1)).sub(o.colat).div(o.sigma);
          const ring: F = exp(t.mul(t).mul(-0.5)).mul(o.bias.mul(phi).add(1));
          sum.addAssign(vec3(o.rgb).mul(max(ring, o.diffuse)));
        }
        out.assign(sum.mul(night).sub(uHere));
      });
      return out;
    })() as unknown as V3;
  return {
    lean,
    set(a, sun, radius_m, from = [0, 0]) {
      uOn.value = a?.layers.length ? 1 : 0;
      if (!a) return;
      uAxis.value.set(...a.axis);
      uMid.value.set(...(midnightOf(a.axis, sun) as [number, number, number]));
      uSun.value.set(...sun);
      uFrom.value.set(from[0], from[1]);
      uR.value = Math.max(1, radius_m);
      uHere.value.set(...auroraOnGround(a, sun));
      const { ovals } = ovalsOf(a.layers);
      O.forEach((u, i) => {
        const o = ovals[i];
        const [red, green, blue] = o ? thrownDown(o) : [0, 0, 0];
        u.rgb.value.set(red!, green!, blue!);
        u.diffuse.value = o?.diffuse ? 1 : 0;
        u.colat.value = o?.colatitude ?? 0;
        u.sigma.value = Math.max(1e-4, (o?.width ?? 1) / FWHM);
        u.shift.value = o?.shift ?? 0;
        u.bias.value = o?.bias ?? 0;
      });
    },
  };
}
