// Built things in True's infrared (TV12): each side of a hull glows by the heat it takes in, in the same false colour as
// the worlds round it (heat-ramp-gpu.ts), or their grey where infrared is one layer of a composite (true-look.ts `thermalGrey`). The lights are the visible picture's own, read as watts.
import { DoubleSide } from "three";
import { MeshLambertNodeMaterial } from "three/webgpu";
import { exp, float, log2, luminance as lightness, max, output, uniform, vec3, vec4 } from "three/tsl";
import { constant } from "../../ui-contract/src/index.ts";
import { heatColour } from "./heat-ramp-gpu.ts";
import { THERMAL_DECADES, THERMAL_IR_M } from "./true-look.ts";
import { STAR_LIGHT } from "./star-light.ts";

/** What infrared needs to know of where a thing stands. */
export interface BuiltHeat {
  /** Its star's temperature: the picture's white. */
  star_k: number;
  /** Its star's light here before anything stands in the way, W/m². */
  full_w_m2: number;
  /** On the grey scale, for a composite to colour. Absent: in false colour. */
  grey?: boolean;
}

/** The share of full starlight's heat that comes through a hull to its cold sides, from within and round its frame (fudge register, F-TV12-hull-heat). */
const COMES_THROUGH = 0.02;

/** What a black plate square to this much light comes to, K. */
export const plateHeat = (w_m2: number): number => (Math.max(0, w_m2) / constant("sigma_SB")) ** 0.25;

export function heatSkin(grey = false) {
  const [plate, star] = [uniform(1), uniform(1)];
  const material = new MeshLambertNodeMaterial({ color: 0xffffff, side: DoubleSide });
  const a = (constant("h") * constant("c")) / (THERMAL_IR_M * constant("k_B"));
  // Its light as a share of full starlight on a square face, whose fourth root is its heat.
  const took = lightness(output.rgb).mul(Math.PI / STAR_LIGHT).add(COMES_THROUGH);
  const t = max(plate.mul(took.pow(0.25)), 3);
  if (!grey) material.outputNode = vec4(heatColour(t), 1);
  // Planck's law over the star's, in logarithms: a cold side's e^(a/T) is past what the card can hold.
  const cold = float(a).div(t);
  const lg = log2(exp(float(a).div(star)).sub(1)).sub(cold.mul(Math.LOG2E).add(log2(max(float(1).sub(exp(cold.negate())), 1e-6)))).mul(Math.LOG10E / Math.LOG2E);
  if (grey) material.outputNode = vec4(vec3(lg.div(THERMAL_DECADES).add(1).clamp(0, 1)), 1);
  return {
    material,
    set(h: BuiltHeat) {
      plate.value = plateHeat(h.full_w_m2);
      star.value = h.star_k;
    },
  };
}
