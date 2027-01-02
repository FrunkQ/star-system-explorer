// Light from a thin glowing shell with air or gas streaming along it: a craft's sheath on the way in, an engine's flame.
import { AdditiveBlending, DoubleSide } from "three";
import { MeshBasicNodeMaterial, type Node } from "three/webgpu";
import { Fn, abs, cameraPosition, dot, exp, float, mix, normalWorld, normalize, positionWorld, sin, smoothstep, uv, vec4 } from "three/tsl";
import { onFace } from "./corner.ts";

/** How far in from its rim the glowing air round a craft comes to its full light, as the cosine of the slant it is met at; and what keeps
 * its mean light over the disc what a shell's with a hard rim is (`SHEATH_SEEN`; tested). Fudge register, TV22-night-flight. */
export const AIR_SOFT = 0.6;
export const AIR_MEAN = 1.209;
/**
 * The light of the glowing air round a craft where the eye meets its outer face at a slant whose cosine is `c`. A layer with
 * depth that thins outward gives none at its rim and most a little inside it. A shell of no thickness is brightest at
 * the rim itself and ends there: a glass bubble against the night sky (RTX 4070, 2 Jan 2027).
 */
export function throughAir(c: number): number {
  const t = Math.min(1, c / AIR_SOFT);
  return AIR_MEAN * t * t * (3 - 2 * t) * (1 - 0.75 * c);
}

/** Brighter where the eye looks along it, fading as it streams away, torn by the flow. `glow`: a light as the picture draws it. `thick`: a layer with depth, soft at its rim. */
export function streaming(radiance: Node<"vec3">, fade: number, torn: number, flicker: Node<"float">, glow: (radiance: Node<"vec3">) => Node<"vec4">, thick = false): MeshBasicNodeMaterial {
  const m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: DoubleSide, blending: AdditiveBlending });
  m.colorNode = Fn(() => {
    const facing = abs(dot(normalize(normalWorld), normalize(cameraPosition.sub(positionWorld))));
    // Read on the face: along the shell's edge, where a face is seen edge-on, a pixel's middle can lie far off it, and the
    // fade carried out there grew without end, a yellow spark for one picture (RTX 4070, 30 Dec 2026).
    const on = onFace(uv());
    const down = on.y;
    const round = on.x.mul(2 * Math.PI);
    const gust = sin(round.mul(7).add(down.mul(9)).sub(flicker.mul(23)))
      .mul(sin(round.mul(3).sub(down.mul(31)).add(flicker.mul(41))))
      // Told apart by their way round, they pinched to a star at the tip, where all ways round meet.
      .mul(smoothstep(0, 0.2, down).mul(torn))
      .add(1 - torn / 2);
    const rim = mix(float(1), float(0.25), facing);
    const shell = thick ? rim.mul(smoothstep(0, AIR_SOFT, facing)).mul(AIR_MEAN) : rim;
    return vec4(glow(radiance.mul(shell).mul(gust).mul(exp(down.mul(-fade)).mul(float(1).sub(down)))).xyz, 1);
  })();
  return m;
}
