// The camera's grade: what a contrast wheel and a filter do to a finished picture (ui-contract camera-filters.ts), as
// one step of the shared finish (finish.ts). Presentation only, never on unless asked for.
//
// Contrast is raised about the brightness round each place, not about one grey for the whole picture: Jupiter's belts
// stand out from its zones, Mars and Mercury keep their own brightness, and a galaxy's faint arms are not lost beside
// its core. That brightness is read from a small blurred copy (`surroundNode`), on the card, in the same frame.
//
// Colour is deepened from halfway between grey and the colour round each place. From grey alone a pale cream world goes
// yellow all over; from its own colour alone its pale parts go blue and a rusty one loses its rust (the Photo switch of
// 1 Jan 2027 did that, and was dropped). And a place is drawn back only by as much of its surroundings' colour as it has
// itself: a grey asteroid in a pink nebula stays grey, where it would have gone green.
import { Fn, Loop, clamp, dot, exp, float, int, log, max, min, mix, pow, sqrt, vec2, vec3, vec4 } from "three/tsl";
import type { Node } from "three/webgpu";
import type { Grade, Rgb } from "../../ui-contract/src/index.ts";

export const GRADE = {
  /** How far round a place its surroundings reach, the sigma as a share of the picture's height. */
  reach: 0.15,
  /** The blurred copy's size, each way. */
  grid: 64,
  /** Light past this is a star or a lamp: it counts for no more than this in its surroundings. */
  lamp: 1.5,
  /** The most a place is brightened. */
  most: 2.5,
  /** The least share of a place's light one colour is taken to have, so a pure red stays finite. */
  least: 1e-3,
} as const;
/** Samples each way of the blur, and how many sigmas they reach. */
const TAPS = 13;
const SPAN = 2.2;

const LUMA = [0.2126, 0.7152, 0.0722] as const;
const level = (c: Rgb) => c[0] * LUMA[0] + c[1] * LUMA[1] + c[2] * LUMA[2];
type C3 = [number, number, number];

/** Contrast and colour in numbers, as the shader below takes them: one pixel's linear light and that round it. */
export function gradeLight(c: Rgb, round: Rgb, g: Pick<Grade, "power" | "colour" | "local" | "mix">): C3 {
  const l = Math.max(level(c), 1e-7);
  const p = Math.max(level(round), 1e-7);
  const gain = Math.min(GRADE.most, (l / p) ** (g.power - 1));
  const own = c.map((x) => Math.log(Math.max(x / l, GRADE.least)));
  const near = round.map((x) => Math.log(Math.max(x / p, GRADE.least)));
  const along = own.reduce((t, x, i) => t + x * near[i]!, 0) / Math.max(near.reduce((t, x) => t + x * x, 0), 1e-6);
  const shares = Math.min(1, Math.max(0, along, 2 * g.local - 1));
  const ch = own.map((x, i) => Math.exp(g.colour * x - g.local * (g.colour - 1) * shares * near[i]!)) as C3;
  const back = (l * gain) / level(ch);
  const d = ch.map((x) => x * back) as C3;
  return g.mix.map((row) => Math.max(0, row[0] * d[0] + row[1] * d[1] + row[2] * d[2])) as C3;
}

const luma = (c: Node<"vec3">) => dot(c, vec3(...LUMA));

/**
 * The light round each place: a wide blur weighted by the square root of brightness, so black space round a world
 * counts for nothing. `read`: the picture's light at a place, a grid's step wide. `aspect`: width over height.
 */
export const surroundNode = (at: Node<"vec2">, read: (uv: Node<"vec2">) => Node<"vec3">, aspect: Node<"float">): Node<"vec4"> =>
  Fn(() => {
    const sum = vec4(0).toVar();
    const half = (TAPS - 1) / 2;
    Loop({ start: int(0), end: int(TAPS * TAPS), type: "int", condition: "<" }, ({ i }) => {
      const n = i as unknown as Node<"int">;
      const o = vec2(float(n.mod(int(TAPS))), float(n.div(int(TAPS)))).sub(half).div(half).mul(SPAN).toVar();
      const uv = at.add(o.mul(GRADE.reach).div(vec2(aspect, 1))).toVar();
      const inside = uv.x.greaterThan(0).and(uv.x.lessThan(1)).and(uv.y.greaterThan(0)).and(uv.y.lessThan(1));
      const c = read(uv).toVar();
      const l = max(luma(c), float(0)).toVar();
      const held = c.mul(min(float(GRADE.lamp).div(max(l, float(1e-9))), float(1)));
      const w = inside.select(exp(dot(o, o).mul(-0.5)).mul(sqrt(min(l, float(GRADE.lamp)))), float(0));
      sum.addAssign(vec4(held, 1).mul(w));
    });
    return vec4(sum.rgb.div(max(sum.a, float(1e-9))), 1);
  })() as unknown as Node<"vec4">;

/** The numbers of a grade as the shader holds them. */
export interface GradeNodes {
  power: Node<"float">;
  colour: Node<"float">;
  local: Node<"float">;
  mix: readonly [Node<"vec3">, Node<"vec3">, Node<"vec3">];
}

/** `gradeLight`, on the card. */
export const gradeNode = (light: Node<"vec3">, round: Node<"vec3">, g: GradeNodes): Node<"vec3"> => {
  const l = max(luma(light), float(1e-7));
  const p = max(luma(round), float(1e-7));
  const gain = min(pow(l.div(p), g.power.sub(1)), float(GRADE.most));
  const own = log(max(light.div(l), vec3(GRADE.least)));
  const near = log(max(round.div(p), vec3(GRADE.least)));
  const shares = clamp(max(dot(own, near).div(max(dot(near, near), float(1e-6))), g.local.mul(2).sub(1)), 0, 1);
  const ch = exp(own.mul(g.colour).sub(near.mul(g.local.mul(g.colour.sub(1)).mul(shares))));
  const d = ch.mul(l.mul(gain).div(luma(ch)));
  return max(vec3(dot(g.mix[0], d), dot(g.mix[1], d), dot(g.mix[2], d)), vec3(0));
};

/** The print: black and white as the filter has them, and its grain (strongest in the middle tones, as film's is). `noise`: -1 to 1. */
export const printNode = (shown: Node<"vec3">, black: Node<"vec3">, white: Node<"vec3">, grain: Node<"float">, noise: Node<"float">): Node<"vec3"> => {
  const s = clamp(shown, 0, 1);
  const l = luma(s);
  return mix(black, white, s).add(vec3(noise.mul(grain).mul(l.mul(l.oneMinus()).mul(4).add(0.25))));
};
