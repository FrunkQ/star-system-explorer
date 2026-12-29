// Thermal infrared in false colour (LN5a; Alex, 27 Dec 2026: "i would hope it would be more false colour across the
// range", "blues and greens for lower colours - eg tanks cold against engine"): one ramp for every picture of heat.
//
// A colour stands for a temperature: the one a black body would have to look this bright at 10 µm (its brightness
// temperature). The stops are fixed, so a colour means the same kelvin beside any star, in any view and at any moment,
// and nothing changes colour because something hotter came into the picture. They crowd between 170 K and 650 K, where
// worlds, hulls and tanks differ, and spread out where only metal, fire and stars are.
//
// Presentation only: it colours what the light already says, and never feeds a sum.
import { constant } from "./sheet.ts";

/** Where thermal infrared is read: 10 µm, where a world's own heat outshines the starlight it reflects. */
export const HEAT_AT_M = 10e-6;

/** Kelvin and its colour, coldest first; straight in linear light and in the logarithm of the kelvin between them. */
export const HEAT_STOPS: readonly (readonly [number, string])[] = [
  [3, "#000004"],
  [20, "#0b1450"],
  [60, "#1433a0"],
  [110, "#1565d8"],
  [170, "#12a0d0"],
  [230, "#14b8a0"],
  [290, "#2fbf5b"],
  [350, "#a6d62f"],
  [430, "#f7dc2e"],
  [650, "#ff9418"],
  [1100, "#f7481f"],
  [1900, "#ff6a55"],
  [3300, "#ffc0aa"],
  [5800, "#ffffff"],
];

type Rgb = [number, number, number];
const linear = (hex: string): Rgb =>
  [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  }) as Rgb;
/** The stops as a drawing takes them: the logarithm of the kelvin, and the colour in linear light. */
export const HEAT_LINEAR: readonly (readonly [number, Rgb])[] = HEAT_STOPS.map(([t, c]) => [Math.log(t), linear(c)] as const);

/** The colour of a temperature, linear sRGB 0..1. No heat at all is black. */
export function heatRgb(t_k: number): Rgb {
  if (!(t_k > 0)) return [0, 0, 0];
  const x = Math.log(t_k);
  let i = 1;
  while (i < HEAT_LINEAR.length - 1 && x > HEAT_LINEAR[i]![0]) i++;
  const [a, p] = HEAT_LINEAR[i - 1]!;
  const [b, q] = HEAT_LINEAR[i]!;
  const u = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return [0, 1, 2].map((k) => p[k]! + (q[k]! - p[k]!) * u) as Rgb;
}

/**
 * How many times over an engine's or a star's own colour is drawn: a hot point thinner than a pixel, or spread over a
 * soft camera's spot, must still show as hot, and by its colour alone it would fade into what is round it. It is written
 * this much brighter, so every average and blur after it is a plain sum of light, whatever order they come in; the
 * picture's end brings what is over full back to full with its hue kept (renderer finish.ts `mapped`). None below the
 * first of these temperatures, all of it from the second.
 */
export const HEAT_COUNTS = 60;
export const HEAT_COUNTS_K = [430, 650] as const;
export function heatCounts(t_k: number): number {
  const [a, b] = HEAT_COUNTS_K;
  const u = Math.max(0, Math.min(1, Math.log(Math.max(t_k, 1) / a) / Math.log(b / a)));
  return 1 + (HEAT_COUNTS - 1) * u * u * (3 - 2 * u);
}

const encode = (v: number) => Math.round(255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055));
/** The same colour for the page, "#rrggbb". */
export const heatHex = (t_k: number): string => "#" + heatRgb(t_k).map((v) => encode(v).toString(16).padStart(2, "0")).join("");

/** h c / (λ k) at 10 µm, K: how steeply that light falls off with cold (Planck's law). */
export const HEAT_A_K = (constant("h") * constant("c")) / (HEAT_AT_M * constant("k_B"));

/** The temperature a black body has to be at to give `x` times what one at `ref_k` gives at 10 µm. */
export function looksAt(x: number, ref_k: number): number {
  if (!(x > 0 && ref_k > 0)) return 0;
  return HEAT_A_K / Math.log1p(Math.expm1(HEAT_A_K / ref_k) / x);
}
/** What the key marks, kelvin. */
export const HEAT_MARKS: readonly number[] = [20, 100, 300, 1000, 5800];
const [KEY_FROM, KEY_TO] = [Math.log(20), Math.log(5800)];
/** Where a temperature stands along the key, 0..1. */
export const heatKeyAt = (t_k: number): number => Math.max(0, Math.min(1, (Math.log(Math.max(t_k, 1)) - KEY_FROM) / (KEY_TO - KEY_FROM)));
/** The key as a CSS background, cold on the left. */
export const HEAT_CSS = `linear-gradient(90deg, ${Array.from({ length: 33 }, (_, i) => heatHex(Math.exp(KEY_FROM + ((KEY_TO - KEY_FROM) * i) / 32))).join(", ")})`;
