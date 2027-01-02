// Small glows in a system on the one Light mechanism (UR2b part 2): where a pair's stream strikes, a fed disc's wind. Each is a few round emitters at one place, built once per shape as a light cloud
// (gpu-light-cloud.ts) whose origin follows the place and whose size follows the drawing's scale, so a moving or
// zooming view never rebuilds it. They replace the textured sprites (`GpuDraw.glows`) these were drawn as. Their
// brightness is in the system view's own linear units (a star's face drawn at 1), as the sprites were: the view is not
// in physical light yet (that comes when systems join the one stage, UR6).
import type { LightCloud } from "./gpu-light-cloud.ts";
import type { Vec3 } from "./frames.ts";

/** One glow: round emitters at its centre, each a width (a share of `radius`) and a peak brightness. */
export interface GlowSpot {
  /** What its emitters are (a new key rebuilds them). */
  key: string;
  /** Its centre, camera-relative, display units. */
  at: Vec3;
  /** Its size, display units: every part's width is a share of it. */
  radius: number;
  /** Nested round emitters: width as a share of `radius`, and linear r g b at the middle, view units. */
  parts: { sigma: number; rgb: [number, number, number] }[];
}

/** The glow as a light cloud: its emitters at the origin, the cloud placed at the glow and sized by its radius. */
export function spotCloud(s: GlowSpot, pixel_sr: number): LightCloud {
  const n = s.parts.length;
  const at = new Float32Array(3 * n);
  const sigma = new Float32Array(n);
  const rgb = new Float32Array(3 * n);
  s.parts.forEach((p, i) => {
    sigma[i] = p.sigma;
    rgb.set(p.rgb, 3 * i);
  });
  return { key: `spot|${s.key}`, at, sigma, rgb, origin: [-s.at[0], -s.at[1], -s.at[2]], size: s.radius, scale: 1, pixel_sr };
}
