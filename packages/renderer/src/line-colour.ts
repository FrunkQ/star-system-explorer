// The colour of glowing gas's lines (one render engine design section 15, UR2b part 2): one sum for the whole
// renderer, and it is the kernel's. Wherever the kernel sends a line's colour (an aurora's emissions, a nebula's
// `line_colours`, a galaxy ring's glow), that colour is drawn. Where a line arrives with only its wavelength and
// power (a prominence's hydrogen, a comet's ions from the sheet's line rows), this file sums it exactly as
// `sse_light::colour::colour_of_lines` does: the same CIE 1931 2° observer fit (Wyman, Sloan and Shirley 2013, the
// light table's `eye` lobes), the same XYZ to linear sRGB matrix, negative channels clipped, brightest channel 1. It
// replaces the renderer's two other line sums (Bruton's piecewise colours in star-shells.ts, and the aurora's
// add-white desaturation), so one line has one colour everywhere.

/**
 * CIE 1931 2° colour matching functions, multi-lobe fit of Wyman, Sloan and Shirley 2013 (JCGT 2(2), 1-11),
 * wavelength in nm: the light table's `eye`.
 */
export function cieXyz(nm: number): [number, number, number] {
  const g = (x: number, mu: number, s1: number, s2: number) => {
    const t = (x - mu) / (x < mu ? s1 : s2);
    return Math.exp(-0.5 * t * t);
  };
  const x = 1.056 * g(nm, 599.8, 37.9, 31.0) + 0.362 * g(nm, 442.0, 16.0, 26.7) - 0.065 * g(nm, 501.1, 20.4, 26.2);
  const y = 0.821 * g(nm, 568.8, 46.9, 40.5) + 0.286 * g(nm, 530.9, 16.3, 31.1);
  const z = 1.217 * g(nm, 437.0, 11.8, 36.0) + 0.681 * g(nm, 459.0, 26.0, 13.8);
  return [x, y, z];
}

/** The eye's range, nm (the light table's `eye.from_nm`, `to_nm`): lines outside add nothing. */
const EYE_NM: readonly [number, number] = [380, 780];

/** XYZ to linear sRGB, negatives clipped. */
const toLinear = (X: number, Y: number, Z: number): [number, number, number] => [
  Math.max(0, 3.2406 * X - 1.5372 * Y - 0.4986 * Z),
  Math.max(0, -0.9689 * X + 1.8758 * Y + 0.0415 * Z),
  Math.max(0, 0.0557 * X - 0.204 * Y + 1.057 * Z),
];

/** Summed XYZ to linear sRGB, negatives clipped, brightest channel 1 (`colour_of_lines`' `from_xyz`). */
function toRgb(X: number, Y: number, Z: number): [number, number, number] {
  const [r, g, b] = toLinear(X, Y, Z);
  const hi = Math.max(r, g, b);
  return hi > 0 ? [r / hi, g / hi, b / hi] : [0, 0, 0];
}

/** One line's colour, linear sRGB, brightest channel 1 (black outside the eye's range). */
export function lineRgb(lambda_m: number): [number, number, number] {
  return linesRgb([{ at_m: lambda_m, power_w: 1 }]);
}

/**
 * One line's light, linear sRGB, for each watt where a watt of the eye's best green would be 1. Not by its luminance
 * alone: violet light is almost none of that and still fills a screen's blue, so lines of unlike colours are added so.
 */
export const lineLight = (nm: number): [number, number, number] => (nm < EYE_NM[0] || nm > EYE_NM[1] ? [0, 0, 0] : toLinear(...cieXyz(nm)));

/** The colour of light that is all in lines, each a wavelength and a power: their XYZ summed, then as `lineRgb`. */
export function linesRgb(lines: readonly { at_m: number; power_w: number }[]): [number, number, number] {
  let X = 0;
  let Y = 0;
  let Z = 0;
  for (const l of lines) {
    const nm = l.at_m * 1e9;
    if (!(l.power_w > 0) || nm < EYE_NM[0] || nm > EYE_NM[1]) continue;
    const [x, y, z] = cieXyz(nm);
    X += l.power_w * x;
    Y += l.power_w * y;
    Z += l.power_w * z;
  }
  return toRgb(X, Y, Z);
}

/** A linear colour as a CSS rgb() colour. */
export function linearCss(c: readonly [number, number, number]): string {
  const enc = (v: number) => Math.round(255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.max(0, v) ** (1 / 2.4) - 0.055));
  return `rgb(${enc(c[0])}, ${enc(c[1])}, ${enc(c[2])})`;
}
