// The aurora from the ground (VP-AU7; curtains AU3): the same aurora as the globe's, looked at from under it on a dome
// round the eye. Each direction is followed out through the glowing air (gpu-aurora-march.ts, in globe radii, the
// ground at 1, the site at the top of the world, z up), dimmed by the air between (the Land screen's own air mass) and
// drowned where the glowing place is in sunlight. So an oval far poleward shows as an arc low over the poleward
// horizon, one overhead hangs its curtains across the sky with their rays meeting along the field, and nothing shows
// where the oval is below the horizon. Light is in the Land screen's units (per unit of the star's light at the top of
// the air), times its exposure.
import { AdditiveBlending, BackSide, Mesh, SphereGeometry, Vector3 } from "three";
import { MeshBasicNodeMaterial, type Node } from "three/webgpu";
import { Fn, abs, dFdx, dFdy, exp, float, length, max, normalize, positionWorld, select, sqrt, uniform, vec3, vec4 } from "three/tsl";
import type { AuroraSky } from "./aurora.ts";
import { SKY_STEPS } from "./aurora-curtains.ts";
import { makeAuroraMarch } from "./gpu-aurora-march.ts";
import type { WeatherGpu } from "./gpu-weather.ts";

export interface AuroraSkyGpu {
  mesh: Mesh;
  /**
   * Set for this frame: the sky plan, the eye's height over the ground in globe radii, the sun (site frame), the air
   * (optical depth straight up at the eye, R/H for the air mass) and the view's exposure.
   */
  set(a: AuroraSky | null, o: { eye: number; sun: [number, number, number]; tauEye: [number, number, number]; k: number; exposure: number }): void;
  dispose(): void;
}

/** `weather`: the cloud and rain before it, which hide it as they hide any sky. */
export function makeAuroraSky(weather: Pick<WeatherGpu, "lets" | "farEdge">, radius = 2.95e6): AuroraSkyGpu {
  const march = makeAuroraMarch(SKY_STEPS);
  const uTau = uniform(new Vector3(0, 0, 0));
  const uK = uniform(1000);
  const uEye = uniform(1);
  const uExp = uniform(1);
  const mat = new MeshBasicNodeMaterial({ side: BackSide, transparent: true, depthWrite: false });
  mat.blending = AdditiveBlending;
  const airMass = (mu: Node<"float">) => sqrt(uK.mul(mu).mul(uK.mul(mu)).add(uK.mul(2)).add(1)).sub(uK.mul(mu));
  mat.colorNode = Fn(() => {
    const d = normalize(positionWorld).toVar();
    const turn = max(length(dFdx(d)), length(dFdy(d))).toVar();
    const sum = march.along(vec3(0, 0, uEye), d, (s) => turn.mul(s));
    // The air between the eye and the light. A look under the level goes down to its lowest place and out again: from high
    // up, the glow beyond the world's edge stands right down to that edge.
    const out = airMass(abs(d.z)).toVar();
    const low = uEye.mul(sqrt(max(float(1).sub(d.z.mul(d.z)), 0)));
    const round = exp(uEye.sub(low).mul(uK)).mul(2).mul(airMass(float(0))).sub(out);
    const T = exp(uTau.mul(select(d.z.lessThan(0), round, out)).negate());
    // Nothing through the ground.
    const above = select(d.z.lessThan(0).and(low.lessThan(1)), float(0), float(1));
    return vec4(sum.mul(T).mul(uExp).mul(above).mul(weather.lets(weather.farEdge(d) as typeof d, float(1e7))), 1);
  })();
  const mesh = new Mesh(new SphereGeometry(radius, 96, 48), mat);
  mesh.renderOrder = 999;
  mesh.frustumCulled = false;
  mesh.visible = false;
  return {
    mesh,
    set(a, o) {
      mesh.visible = !!a && march.set(a.layers, a.axis, o.sun);
      if (!a) return;
      uTau.value.set(o.tauEye[0], o.tauEye[1], o.tauEye[2]);
      uK.value = o.k;
      uEye.value = o.eye;
      uExp.value = o.exposure;
    },
    dispose() {
      mesh.geometry.dispose();
      mat.dispose();
    },
  };
}
