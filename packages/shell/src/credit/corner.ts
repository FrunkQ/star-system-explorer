// Where the small credit goes on a saved picture, and in which ink (US1; Alex, 30 Dec 2026: "we deserve credit", on by
// default, "lets not be annoying"). Bottom right unless it could not be read there; then the corner that reads best.
// Pure sums on the picture's own pixels, so they are tested without a browser.

export type Corner = "br" | "bl" | "tr" | "tl";
export type Ink = "light" | "dark";
export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
export const CORNERS: readonly Corner[] = ["br", "bl", "tr", "tl"];
export const INKS: Record<Ink, string> = { light: "#ffffff", dark: "#14181c" };
/** Contrast that small words need to be read easily (WCAG AA). */
export const READABLE = 4.5;

const linear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const luminance = (r: number, g: number, b: number) => 0.2126 * linear(r / 255) + 0.7152 * linear(g / 255) + 0.0722 * linear(b / 255);
const INK_LUMINANCE: Record<Ink, number> = { light: 1, dark: luminance(0x14, 0x18, 0x1c) };

/** The contrast each ink keeps against a patch of RGBA pixels, at its least kind tenth: the brightest for light, the darkest for dark. */
export function contrasts(rgba: Uint8ClampedArray | Uint8Array): Record<Ink, number> {
  const ls: number[] = [];
  for (let i = 0; i + 3 < rgba.length; i += 4) ls.push(luminance(rgba[i]!, rgba[i + 1]!, rgba[i + 2]!));
  if (!ls.length) return { light: 1, dark: 1 };
  ls.sort((a, b) => a - b);
  const at = (p: number) => ls[Math.round(p * (ls.length - 1))]!;
  const ratio = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  return { light: ratio(INK_LUMINANCE.light, at(0.9)), dark: at(0.1) <= INK_LUMINANCE.dark ? 1 : ratio(at(0.1), INK_LUMINANCE.dark) };
}

/** The mark's box in a corner of a picture `w` by `h`, `pad` in from both edges. */
export function boxAt(corner: Corner, w: number, h: number, mark: { w: number; h: number }, pad: number): Box {
  return { x: corner.endsWith("r") ? w - pad - mark.w : pad, y: corner.startsWith("b") ? h - pad - mark.h : pad, w: mark.w, h: mark.h };
}

/** The first corner in order where an ink reads easily; if none does, the one that reads best. */
export function placeCredit(patch: (c: Corner) => Uint8ClampedArray | Uint8Array): { corner: Corner; ink: Ink; contrast: number } {
  let best: { corner: Corner; ink: Ink; contrast: number } | null = null;
  for (const corner of CORNERS) {
    const c = contrasts(patch(corner));
    const ink: Ink = c.light >= READABLE || c.light >= c.dark ? "light" : "dark";
    if (!best || c[ink] > best.contrast) best = { corner, ink, contrast: c[ink] };
    if (c[ink] >= READABLE) return { corner, ink, contrast: c[ink] };
  }
  return best!;
}
