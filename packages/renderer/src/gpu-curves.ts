// The smooth curves the shaders share, for a number that runs from 0 to 1 (anything outside is held to the ends).
//
// They work on twice the number, held to 0..2, on purpose. Held to 0..1 and kept in a variable, Direct3D 11's compiler on
// an RTX 4070 lost a power of it in a large shader: t³ came out as t and t²(1 − t)² as nothing, as if t were only ever 0 or
// 1. Neptune's winds were 592 m/s out (30 Dec 2026). `min` and `max` in place of `clamp`, other orders of multiplying, and
// keeping the number before it is held all failed the same way; this is right to 0.055 m/s. Software drawing and WebGPU never show the fault, so
// a cube of a clamped number in a large shader is only known to be right once a real card has drawn it in WebGL2.

import { clamp, float } from "three/tsl";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

const twice = (y: N): N => clamp(y.mul(2), 0, 2).toVar();

/** The quintic step, t³ (10 − 15 t + 6 t²): 0 to 1 with no slope or bend at either end. */
export const smooth5 = (y: N): N => {
  const x = twice(y);
  return x.mul(x).mul(x).mul(x.mul(x.mul(6 / 32).sub(15 / 16)).add(10 / 8));
};

/** The quintic step's slope over 30, t² (1 − t)²: nought at both ends. */
export const slope5 = (y: N): N => {
  const x = twice(y);
  const rest = x.mul(float(2).sub(x)).toVar();
  return rest.mul(rest).div(16);
};
