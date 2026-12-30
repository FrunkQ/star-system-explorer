// How many pixels a view draws for each point of the page: one rule for every 3D view that asks for it (stage.ts
// `pixelRatio: "rest"`). On a screen with more pixels than points (a 4K desktop at 150%, a phone) a picture drawn at one
// pixel a point is enlarged, and a ship's edges look soft (Alex, 27 Dec 2026: "the ship looks weirdly low res here").
// Drawn at the screen's own ratio while it moves, it costs up to four times the pixels. So: one pixel a point while
// moving, the screen's own at rest; and while moving too where the person chose Full or Ultra, the first thing then
// given up on slow frames (true-run.ts). Pure, so it is tested anywhere.
import { SLOW_REST_MS } from "../still.ts";

/** Never more pixels a point than this: past it the eye gains little and the cost goes on growing with its square. */
export const MOST_RATIO = 2;
/** For a film, its picture time held and stepped: nobody waits on a frame, and stars, lines and names are sized in points
 * of the page. A small page drawn at many pixels a point is how a 4K film keeps them wide enough to be seen: at two, a
 * star of a 4K picture was a 1,920th of its width and the sky read as empty (30 Dec 2026). */
export const FILM_RATIO = 4;
/** The largest picture the ratio may make, pixels: a 4K screen, less on WebGL2, where phones are and memory is short
 * (the finish keeps several half-float pictures this size). A view already larger in points is drawn as it was. */
export const MOST_PIXELS: Readonly<Record<"webgpu" | "webgl2", number>> = { webgpu: 3840 * 2160, webgl2: 2560 * 1440 };
/** The largest side of a drawing canvas, px: past it some GPUs draw nothing. */
export const MOST_PX = 8192;

/** The most pixels a point a view of this size is ever drawn at: the screen's own ratio, within the limits above. */
export function sharpest(css_w: number, css_h: number, screen: number, backend: "webgpu" | "webgl2", filmed = false): number {
  const w = Math.max(1, css_w);
  const h = Math.max(1, css_h);
  const most = Math.min(filmed ? FILM_RATIO : MOST_RATIO, Number.isFinite(screen) ? screen : 1, Math.sqrt(MOST_PIXELS[backend] / (w * h)), MOST_PX / w, MOST_PX / h);
  return Math.max(1, most);
}

/** The ratios from the sharpest down to 1, each with about 30% fewer pixels than the one before. */
export function ratioSteps(top: number): number[] {
  const out: number[] = [];
  for (let r = top; r >= 1.1; r *= 0.85) out.push(r);
  return [...out, 1];
}

/** The sharpest step whose frame at rest is not a slow one, from the time of a frame at `drawn` pixels a point. */
export function restRatio(steps: readonly number[], drawn: number, frame_ms: number): number {
  return steps.find((r) => r <= drawn || frame_ms * (r / drawn) ** 2 <= SLOW_REST_MS) ?? drawn;
}

/** Looks at each pixel's edges where they are smoothed (finish.ts `samples`): one cannot draw thin rods and masts whole. */
export const EDGE_LOOKS = 4;
