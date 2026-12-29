// Infrared's false colour in a shader: the same stops as ui-contract heat-ramp.ts, straight in linear light and in the
// logarithm of the kelvin between them, so a hull and the world behind it at one temperature are one colour.
import type { Node } from "three/webgpu";
import { float, log, max, mix, smoothstep, vec3 } from "three/tsl";
import { HEAT_A_K, HEAT_COUNTS, HEAT_COUNTS_K, HEAT_LINEAR } from "../../ui-contract/src/index.ts";

/** The colour of a temperature, K, linear. */
export function heatColour(t_k: Node<"float">): Node<"vec3"> {
  const x = log(max(t_k, 1));
  let c: Node<"vec3"> = vec3(...HEAT_LINEAR[0]![1]);
  for (let i = 1; i < HEAT_LINEAR.length; i++) {
    const [a, b] = [HEAT_LINEAR[i - 1]![0], HEAT_LINEAR[i]!];
    c = mix(c, vec3(...b[1]), x.sub(a).div(b[0] - a).clamp(0, 1));
  }
  return c;
}

/** How many times over an engine at a temperature is drawn (heat-ramp.ts `heatCounts`). */
export const heatCounted = (t_k: Node<"float">): Node<"float"> => smoothstep(Math.log(HEAT_COUNTS_K[0]), Math.log(HEAT_COUNTS_K[1]), log(max(t_k, 1))).mul(HEAT_COUNTS - 1).add(1);

/** The temperature that looks `x` times as bright as a black body whose exp(a/T) - 1 at 10 µm is `ref`. */
export const heatLooks = (x: Node<"float">, ref: Node<"float">): Node<"float"> => float(HEAT_A_K).div(log(ref.div(max(x, 1e-30)).add(1)));
/** `ref` above, of a temperature. */
export const heatRef = (t_k: number): number => Math.expm1(HEAT_A_K / t_k);
