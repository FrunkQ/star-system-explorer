// Light from a thin glowing shell with air or gas streaming along it: a craft's sheath on the way in, an engine's flame.
import { AdditiveBlending, DoubleSide } from "three";
import { MeshBasicNodeMaterial, type Node } from "three/webgpu";
import { Fn, abs, cameraPosition, dot, exp, float, mix, normalWorld, normalize, positionWorld, sin, smoothstep, uv, vec4 } from "three/tsl";
import { onFace } from "./corner.ts";

/** Brighter where the eye looks along it, fading as it streams away, torn by the flow. `glow`: a light as the picture draws it. */
export function streaming(radiance: Node<"vec3">, fade: number, torn: number, flicker: Node<"float">, glow: (radiance: Node<"vec3">) => Node<"vec4">): MeshBasicNodeMaterial {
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
    const shell = mix(float(1), float(0.25), facing);
    return vec4(glow(radiance.mul(shell).mul(gust).mul(exp(down.mul(-fade)).mul(float(1).sub(down)))).xyz, 1);
  })();
  return m;
}
