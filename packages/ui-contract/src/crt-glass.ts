// The curved glass of a CRT look: the picture bows out toward the middle and in at the corners, as on an old tube. The
// sum is the first explorer's own CRT filter (star-system-generator, holo/filters/definitions/crt: `barrelDistortion`,
// "Barrel Warp" from 0 to 0.15). Alex, 27 Dec 2026: "for these crt views we have a filter to distort the screen more -
// they should be adopted by default when CRT mode is selcted". Presentation only, one preference a device.

/** The barrel at full strength (the first explorer's slider's own top). */
export const GLASS_MOST = 0.15;
/** How curved the glass is until somebody moves the slider, 0 to 1. */
export const DEFAULT_GLASS = 0.4;

/** A kept strength, read back: anything else is the usual one. */
export function readGlass(v: unknown): number {
  const n = typeof v === "string" && v !== "" ? Number(v) : v;
  return typeof n === "number" && n >= 0 && n <= 1 ? n : DEFAULT_GLASS;
}

/** What the slider's place is called. */
export const glassSays = (s: number): string => (s <= 0 ? "Off" : s < 0.3 ? "Slight" : s < 0.6 ? "Curved" : "Very curved");

/** Where in the flat picture the eye sees through a point of the glass: both from 0 to 1 across and down. Outside 0 to 1
 * there is no picture, only the tube's dark edge. */
export function throughGlass(u: number, v: number, strength: number): [number, number] {
  if (!(strength > 0)) return [u, v];
  const [x, y] = [u * 2 - 1, v * 2 - 1];
  const k = 1 + GLASS_MOST * Math.min(1, strength) * (x * x + y * y);
  return [(x * k + 1) / 2, (y * k + 1) / 2];
}

/** The other way: where on the glass a point of the flat picture is seen, for what is drawn bent in the first place. */
export function ontoGlass(u: number, v: number, strength: number): [number, number] {
  if (!(strength > 0)) return [u, v];
  const [x, y] = [u * 2 - 1, v * 2 - 1];
  const a = GLASS_MOST * Math.min(1, strength);
  const far = Math.hypot(x, y);
  let r = far;
  for (let i = 0; i < 5; i++) r -= (r * (1 + a * r * r) - far) / (1 + 3 * a * r * r);
  const k = far > 0 ? r / far : 1;
  return [(x * k + 1) / 2, (y * k + 1) / 2];
}

/** The most the glass moves anything, in pixels of a picture this size (its corners). */
export const glassReach = (w: number, h: number, strength: number): number => GLASS_MOST * Math.min(1, Math.max(0, strength)) * Math.max(w, h);

const KEY = "sse4.crt-glass";
/** The device's own choice; null until somebody moves the slider there. */
export function deviceGlass(): number | null {
  try {
    const kept = globalThis.localStorage?.getItem(KEY) ?? null;
    return kept === null ? null : readGlass(kept);
  } catch {
    return null;
  }
}
export function keepGlass(s: number): void {
  try {
    globalThis.localStorage?.setItem(KEY, String(s));
  } catch {
    /* private window or blocked storage: the choice just is not remembered */
  }
}
