// Black space with the sky's stars behind a world's globe (Body screen, side globe, postcards; Alex 2 Dec: "1 yes" to
// black space with stars instead of cream paper). The stars are the one sky store's (Y5b), lit exactly as True's are
// (stars-behind.ts: π · share / Ω_pixel of white, times the long exposure's gain, clipped at LONG_CLIP), and seen
// from where the globe's camera stands, looking past the world: the globe's own turn (`viewRotation`) is the
// camera's, so turning the world turns its sky with it.
//
// Two stand-ins, both in the fudge row "Space behind a globe": the world's pole is taken as the system frame's
// (its tilt and spin phase are not yet read into the view), and the field across the picture is FIELD_DEG, since
// the globe is drawn with no perspective (an orthographic camera has no field of its own).
import type { KeptSky } from "../../ui-contract/src/index.ts";
import { LONG_CLIP, longGain, starsBehind } from "./stars-behind.ts";
import { viewRotation } from "./surface.ts";

/** The angle across the picture's shorter side, degrees: a camera three radii out sees its globe about this wide. */
export const FIELD_DEG = 40;

const enc = (c: number) => Math.round(255 * (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055));

/**
 * Paint black space and the stars behind a globe turned to (`lon_deg`, `lat_deg`) into `out` (opaque). Returns how
 * many stars landed in the picture. `long` false draws them as the eye sees them (gain 1: almost none show).
 */
export function paintSpaceBehind(out: { width: number; height: number; data: Uint8ClampedArray }, sky: KeptSky | null, lon_deg: number, lat_deg: number, opts: { long?: boolean; field_deg?: number } = {}): number {
  const { width: w, height: h, data } = out;
  data.fill(0);
  for (let o = 3; o < data.length; o += 4) data[o] = 255;
  if (!sky || sky.points.n === 0) return 0;
  const { dirs, share } = starsBehind(sky);
  const field = ((opts.field_deg ?? FIELD_DEG) * Math.PI) / 180;
  const k = Math.min(w, h) / 2 / Math.tan(field / 2);
  const pixel = field / Math.min(w, h);
  const gain = opts.long === false ? 1 : longGain(share, pixel);
  const cap = gain > 1 ? LONG_CLIP : Infinity;
  const toPixel = (Math.PI / (pixel * pixel)) * gain;
  const view = viewRotation(lon_deg, lat_deg);
  const light = new Float32Array(w * h * 3);
  let n = 0;
  for (let i = 0; i < dirs.length / 3; i++) {
    const [x, y, z] = view.toView(dirs[i * 3]!, dirs[i * 3 + 1]!, dirs[i * 3 + 2]!);
    // The camera looks along the view's −z, past the world.
    if (!(z < 0)) continue;
    const px = Math.floor(w / 2 + (x / -z) * k);
    const py = Math.floor(h / 2 - (y / -z) * k);
    if (px < 0 || py < 0 || px >= w || py >= h) continue;
    const o = (py * w + px) * 3;
    for (let c = 0; c < 3; c++) light[o + c] = light[o + c]! + Math.min(cap, share[i * 3 + c]! * toPixel);
    n++;
  }
  for (let p = 0, o = 0; p < light.length; p += 3, o += 4) {
    if (!(light[p]! + light[p + 1]! + light[p + 2]! > 0)) continue;
    data[o] = enc(Math.min(1, light[p]!));
    data[o + 1] = enc(Math.min(1, light[p + 1]!));
    data[o + 2] = enc(Math.min(1, light[p + 2]!));
  }
  return n;
}
