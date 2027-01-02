// The aurora from the ground (VP-AU7; curtains AU3): the same aurora as the globe's, looked at from under it on a dome
// round the eye. Each direction is followed out through the glowing air (gpu-aurora-march.ts, in globe radii, the
// ground at 1, the site at the top of the world, z up), dimmed by the air between (the Land screen's own air mass) and
// drowned where the glowing place is in sunlight. So an oval far poleward shows as an arc low over the poleward
// horizon, one overhead hangs its curtains across the sky with their rays meeting along the field, and nothing shows
// where the oval is below the horizon. Light is in the Land screen's units (per unit of the star's light at the top of
// the air), times its exposure.
import { AdditiveBlending, BackSide, Mesh, SphereGeometry, Vector3 } from "three";
import { MeshBasicNodeMaterial, type Node } from "three/webgpu";
import { Fn, abs, dFdx, dFdy, dot, exp, float, length, max, min, normalize, positionWorld, select, sqrt, uniform, vec3, vec4 } from "three/tsl";
import type { AuroraSky } from "./aurora.ts";
import { SKY_STEPS } from "./aurora-curtains.ts";
import { makeAuroraMarch } from "./gpu-aurora-march.ts";
import type { WeatherGpu } from "./gpu-weather.ts";

/** From over the layer, the sheet stands at this share of the eye's height. */
const NEARER = 0.25;
const ID = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];

export interface AuroraSkyGpu {
  mesh: Mesh;
  /**
   * What falls on water from direction `d` (over the horizon) through the clear air, before the exposure and without the
   * cloud; `turn` is the smallest angle shown, radians. For use inside an `Fn`.
   */
  light(d: Node<"vec3">, turn: Node<"float">): Node<"vec3">;
  /**
   * Set for this frame: the sky plan, the eye's height over the ground in globe radii, the sun (site frame), the air
   * (optical depth straight up at the eye, R/H for the air mass), the view's exposure and the glow in the air
   * (aurora.ts `auroraInAir`).
   */
  set(a: AuroraSky | null, o: { eye: number; sun: [number, number, number]; tauEye: [number, number, number]; k: number; radius_m: number; exposure: number; air?: readonly [number, number, number] }): void;
  dispose(): void;
}

/** `weather`: the cloud and rain before it, which hide it as they hide any sky. */
export function makeAuroraSky(weather: Pick<WeatherGpu, "lets" | "farEdge">, radius = 2.95e6): AuroraSkyGpu {
  const march = makeAuroraMarch(SKY_STEPS);
  const uTau = uniform(new Vector3(0, 0, 0));
  const uK = uniform(1000);
  const uEye = uniform(1);
  const uExp = uniform(1);
  const uAir = uniform(new Vector3(0, 0, 0));
  // The globe's axes in the eye's frame: the look is followed in the globe's own frame, where the folds are laid.
  const G = [new Vector3(1, 0, 0), new Vector3(0, 1, 0), new Vector3(0, 0, 1)].map((v) => uniform(v));
  const inGlobe = (v: readonly number[]) => G.map((g) => g.value.x * v[0]! + g.value.y * v[1]! + g.value.z * v[2]!);
  const mat = new MeshBasicNodeMaterial({ side: BackSide, transparent: true, depthWrite: false });
  mat.blending = AdditiveBlending;
  const airMass = (mu: Node<"float">) => sqrt(uK.mul(mu).mul(uK.mul(mu)).add(uK.mul(2)).add(1)).sub(uK.mul(mu));
  const toGlobe = (v: Node<"vec3">) => vec3(dot(v, G[0]!), dot(v, G[1]!), dot(v, G[2]!)).toVar();
  const light = (d: Node<"vec3">, turn: Node<"float">): Node<"vec3"> => {
    const T = exp(uTau.mul(airMass(max(d.z, float(0)))).negate()).toVar();
    return march.along(toGlobe(vec3(0, 0, 1)), toGlobe(d), (s) => turn.mul(s), T).add(vec3(uAir).mul(float(1).sub(T)));
  };
  mat.colorNode = Fn(() => {
    const d = normalize(positionWorld).toVar();
    const turn = max(length(dFdx(d)), length(dFdy(d))).toVar();
    // The air between the eye and the light. A look under the level goes down to its lowest place and out again: from high
    // up, the glow beyond the world's edge stands right down to that edge.
    const out = airMass(abs(d.z)).toVar();
    const low = uEye.mul(sqrt(max(float(1).sub(d.z.mul(d.z)), 0)));
    // Kept to a figure that fits: straight down the lowest place is the world's middle.
    const round = exp(min(uEye.sub(low).mul(uK), float(60))).mul(2).mul(airMass(float(0))).sub(out);
    const T = exp(uTau.mul(select(d.z.lessThan(0), round, out)).negate());
    // The march stops at the ground. From over the layer the near part of a look down through it stands before all the
    // cloud and the air; only what is past the lowest place is seen through them.
    const lets = weather.lets(weather.farEdge(d) as typeof d, float(1e7)).toVar();
    const beyond = T.mul(lets).toVar();
    // What the air takes out of a look it mostly sends on from elsewhere (the ground's own looks have this from gpu-surface.ts `airTo`).
    const sent = vec3(uAir).mul(float(1).sub(T)).mul(lets).mul(select(d.z.lessThan(0).and(low.lessThan(1)), float(0), float(1)));
    return vec4(march.along(toGlobe(vec3(0, 0, uEye)), toGlobe(d), (s) => turn.mul(s), beyond).add(sent).mul(uExp), 1);
  })();
  const mesh = new Mesh(new SphereGeometry(radius, 96, 48), mat);
  mesh.renderOrder = 999;
  mesh.frustumCulled = false;
  mesh.visible = false;
  return {
    mesh,
    light,
    set(a, o) {
      (a?.globe ?? ID).forEach((v, i) => G[i]!.value.set(v[0]!, v[1]!, v[2]!));
      mesh.visible = !!a && march.set(a.layers, inGlobe(a.axis), inGlobe(o.sun));
      if (!a) return;
      // From over the layer the ground is behind the glow and mustn't hide it: the sheet it is drawn on then comes nearer
      // than any ground, and still stays far past the craft the eye rides in, which hides it.
      mesh.scale.setScalar(o.eye > march.low() ? Math.min(1, (NEARER * (o.eye - 1) * o.radius_m) / radius) : 1);
      uTau.value.set(o.tauEye[0], o.tauEye[1], o.tauEye[2]);
      uK.value = o.k;
      uEye.value = o.eye;
      uExp.value = o.exposure;
      uAir.value.set(...(o.air ?? [0, 0, 0]));
    },
    dispose() {
      mesh.geometry.dispose();
      mat.dispose();
    },
  };
}
