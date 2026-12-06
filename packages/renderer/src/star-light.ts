// The star's light in the renderer's units (PQ18), one number for every True drawing: the system view's lamps, its air
// shells, the Body globe's ground and air, and the aurora's exposure. A white surface face-on to the star reflects
// STAR_LIGHT / pi of it (three's Lambert), about 0.95, so at exposure 1 a white surface in daylight shows near white
// and a grey card of reflectance 0.18 reads about 0.17 before the tone map (tests/ui/grey-card.e2e.mjs).
//
// Before PQ18 the Body globe used 6 (passes.ts `sun`), twice the system view's 3: the same world was drawn twice as
// bright in the panel as on the map.
export const STAR_LIGHT = 3;

/**
 * The tone map for True pictures (PQ18 b): "neutral", the default, is Khronos PBR Neutral for the system view and the
 * Body globe alike (it keeps a surface's own colour below its shoulder). Alex chose it on 2 Dec 2026 after same-frame
 * pairs of Uranus, Jupiter and Mars (project files sse4/handover-screens/PQ18-screens/). "classic" keeps the old look,
 * AgX on the system view and ACES Filmic on the Body globe, for comparison. Chosen for a page by `?tone=classic` (or
 * `neutral`) in its address, or by the `sse4.tone` entry in this browser's storage; read once, when a drawing starts.
 */
export type ToneChoice = "classic" | "neutral";
export const TONE_DEFAULT: ToneChoice = "neutral";
export function toneChoice(): ToneChoice {
  let v: string | null = null;
  try {
    v = new URLSearchParams(globalThis.location?.search ?? "").get("tone") ?? globalThis.localStorage?.getItem("sse4.tone") ?? null;
  } catch {
    v = null;
  }
  return v === "neutral" || v === "classic" ? v : TONE_DEFAULT;
}
