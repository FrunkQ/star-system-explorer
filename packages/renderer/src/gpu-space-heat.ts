// Built things in True's infrared (TV12): each side of a hull glows by the heat it takes in, in the same false colour as
// the worlds round it (heat-ramp-gpu.ts), or their grey where infrared is one layer of a composite (true-look.ts `thermalGrey`). The lights are the visible picture's own, read as watts.
import { BufferAttribute, DoubleSide, type BufferGeometry } from "three";
import { MeshLambertNodeMaterial } from "three/webgpu";
import { attribute, exp, float, log2, max, min, output, uniform, vec3, vec4 } from "three/tsl";
import { constant, type PartSkin } from "../../ui-contract/src/index.ts";
import { luminance } from "./drive-light.ts";
import type { Rgb } from "./lights.ts";
import { heatColour } from "./heat-ramp-gpu.ts";
import { THERMAL_DECADES, THERMAL_IR_M } from "./true-look.ts";
import { STAR_LIGHT } from "./star-light.ts";

/** What infrared needs to know of where a thing stands. */
export interface BuiltHeat {
  /** Its star's temperature: the picture's white. */
  star_k: number;
  /** Its star's light here before anything stands in the way, W/m². */
  full_w_m2: number;
  /** Its world's own heat on a face turned to it, as a share of the star's light on a face turned to the star. */
  world: number;
  /** On the grey scale, for a composite to colour. Absent: in false colour. */
  grey?: boolean;
}

/** The share of full starlight's heat that comes to a part's cold sides, from within and round its frame, where nothing says what is kept in it (fudge register, F-TV12-hull-heat). */
const COMES_THROUGH = 0.02;

/** Steps to a wall's balance: each lands above it and nearer, and four are within a kelvin from 3 K to 2,000 K. */
const STEPS = 4;

/** What a wall comes to, K: warmed by `took_w` on each square metre, and by what is kept `within_k` behind a wall that lets `u` through for each kelvin. */
export function wallHeat(took_w: number, within_k = 0, u = 0): number {
  const s = constant("sigma_SB");
  const all = Math.max(0, took_w) + u * within_k;
  let t = Math.min((all / s) ** 0.25, u > 0 ? all / u : Infinity);
  for (let i = 0; i < STEPS && t > 0; i++) t = (3 * s * t ** 4 + all) / (4 * s * t ** 3 + u);
  return t;
}

/**
 * What a piece brings to that, written on its geometry: `soaks`, the share of starlight its colour takes in, and its
 * part's own heat or cold (`ship_sums` `skins`).
 */
export function wearHeat(g: BufferGeometry, soaks: number | ((vertex: number) => number), own?: PartSkin): void {
  const n = g.attributes.position!.count;
  const [wall, sheds] = [new Float32Array(3 * n), new Float32Array(2 * n)];
  const w = (k?: number) => (k ? constant("sigma_SB") * k ** 4 : 0);
  const [always, burning] = [w(own?.sheds_k), w(own?.burning_k)];
  for (let i = 0; i < n; i++) {
    wall.set([typeof soaks === "number" ? soaks : soaks(i), own?.within_k ?? 0, own?.within_k ? (own.u_w_m2_k ?? 0) : 0], 3 * i);
    sheds.set([always, burning], 2 * i);
  }
  g.setAttribute("wall", new BufferAttribute(wall, 3));
  g.setAttribute("sheds", new BufferAttribute(sheds, 2));
}

/** The share of starlight a material takes in: what its colour does not throw back. Bare metal throws most back and sheds as
 * little of what it keeps, so it is counted as black (fudge register, F-TV12-hull-heat). */
export const soaksOf = (colour: Rgb, metallic: number): number => 1 - luminance(colour) * (1 - metallic);

/**
 * A lamp here is told by its colour: starlight is red alone, which a pale coat throws back; a world's own heat is blue alone,
 * which any coat takes in; and an engine's, grey, is heat too.
 */
export function heatSkin(grey = false) {
  const [full, star, burn] = [uniform(1), uniform(1), uniform(0)];
  const [wall, sheds] = [attribute<"vec3">("wall", "vec3"), attribute<"vec2">("sheds", "vec2")];
  const material = new MeshLambertNodeMaterial({ color: 0xffffff, side: DoubleSide });
  const a = (constant("h") * constant("c")) / (THERMAL_IR_M * constant("k_B"));
  // Its light as watts on each square metre, with what is kept or made within; what it sheds goes with its own heat to the fourth.
  const took = output.r.sub(output.g).max(0).mul(wall.x).add(output.b).mul(Math.PI / STAR_LIGHT);
  const u = wall.z;
  const kept = u.greaterThan(0);
  const all = took.add(kept.select(0, COMES_THROUGH)).mul(full).add(sheds.x).add(sheds.y.mul(burn)).add(u.mul(wall.y)).max(1e-5);
  // As `wallHeat`, in hundreds of kelvin.
  const s = constant("sigma_SB") * 1e8;
  let h = min(all.div(s).pow(0.25), all.div(u.mul(100).max(1e-9))).toVar();
  for (let i = 0; i < STEPS; i++) h = h.pow(4).mul(3 * s).add(all).div(h.pow(3).mul(4 * s).add(u.mul(100))).toVar();
  const t = max(h.mul(100), 3);
  // Marked with no cover, which tells the finish it is a hull and not an engine or a star (finish.ts `soft`).
  if (!grey) material.outputNode = vec4(heatColour(t), 0);
  // Planck's law over the star's, in logarithms: a cold side's e^(a/T) is past what the card can hold.
  const cold = float(a).div(t);
  const lg = log2(exp(float(a).div(star)).sub(1)).sub(cold.mul(Math.LOG2E).add(log2(max(float(1).sub(exp(cold.negate())), 1e-6)))).mul(Math.LOG10E / Math.LOG2E);
  if (grey) material.outputNode = vec4(vec3(lg.div(THERMAL_DECADES).add(1).clamp(0, 1)), 1);
  return {
    material,
    set(h: BuiltHeat, throttle: number) {
      full.value = h.full_w_m2;
      burn.value = throttle;
      star.value = h.star_k;
    },
  };
}
