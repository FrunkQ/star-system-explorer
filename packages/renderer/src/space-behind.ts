// Black space with the sky's stars behind a world's globe (Body screen, side globe, postcards; Alex 2 Dec: "1 yes" to
// black space with stars instead of cream paper). The stars are the one sky store's (Y5b), lit exactly as True's are
// (stars-behind.ts: π · share / Ω_pixel of white, times the long exposure's gain, clipped at LONG_CLIP), and seen
// from where the globe's camera stands, looking past the world: the globe's own turn (`viewRotation`) is the
// camera's, so turning the world turns its sky with it.
//
// The world's own axes (the scene's `orbit.axes`, its longitude 0 and north pole in the system's frame at the time in
// view, RW17 part 3) turn the sky into the globe's frame, so a tilted world's sky is tilted and turns with its day.
// A world with no spin model keeps the system frame's pole. Behind the stars, when the kept sky has its glow, lies
// the same dome as True's (sky-dome.ts): the Milky Way's band and the galaxies, at the long exposure's own gain with
// the sky's even level taken off (`domeFor`).
//
// One stand-in, in the fudge row "Space behind a globe": the field across the picture is FIELD_DEG, since the globe
// is drawn with no perspective (an orthographic camera has no field of its own).
import type { KeptSky, SkyLight } from "../../ui-contract/src/index.ts";
import { LONG_CLIP, longGain, starsBehind } from "./stars-behind.ts";
import { domeFor, domeSample, skyDome } from "./sky-dome.ts";
import { viewRotation } from "./surface.ts";

/** The angle across the picture's shorter side, degrees: a camera three radii out sees its globe about this wide. */
export const FIELD_DEG = 40;

/**
 * A star's square is one pixel in a picture about this many pixels across its shorter side, two at twice that: on a
 * dense screen, or a large postcard shown smaller, single-pixel stars all but vanished (seen on the PC, 22 Dec 2026).
 */
const STAR_ACROSS = 600;

/**
 * The dome is sampled on a grid this many blocks to one of its texels, blended between them. Set by angle, not by the
 * picture's size: at a fixed count of blocks a wide picture stepped over whole texels, and round nebulae were drawn as
 * squares (seen on the PC, 22 Dec 2026).
 */
const BLOCKS_PER_TEXEL = 2.5;

type Axes = readonly [readonly [number, number, number], readonly [number, number, number]] | null;
/** System frame to the world's own (x longitude 0, z north pole, y completing them); none: the system frame. */
function worldFrame(axes: Axes): (x: number, y: number, z: number) => [number, number, number] {
  if (!axes) return (x, y, z) => [x, y, z];
  const [ex, ez] = axes;
  const ey: [number, number, number] = [ez[1] * ex[2] - ez[2] * ex[1], ez[2] * ex[0] - ez[0] * ex[2], ez[0] * ex[1] - ez[1] * ex[0]];
  return (x, y, z) => [x * ex[0] + y * ex[1] + z * ex[2], x * ey[0] + y * ey[1] + z * ey[2], x * ez[0] + y * ez[1] + z * ez[2]];
}
/** The world's own frame back to the system's. */
function systemFrame(axes: Axes): (x: number, y: number, z: number) => [number, number, number] {
  if (!axes) return (x, y, z) => [x, y, z];
  const [ex, ez] = axes;
  const ey: [number, number, number] = [ez[1] * ex[2] - ez[2] * ex[1], ez[2] * ex[0] - ez[0] * ex[2], ez[0] * ex[1] - ez[1] * ex[0]];
  return (x, y, z) => [x * ex[0] + y * ey[0] + z * ez[0], x * ex[1] + y * ey[1] + z * ez[1], x * ex[2] + y * ey[2] + z * ez[2]];
}

/** The long exposure's gain, worked once per kept sky and pixel size (it sorts every star). */
const gains = new WeakMap<Float32Array, Map<number, number>>();
function keptGain(share: Float32Array, pixel: number): number {
  let m = gains.get(share);
  if (!m) gains.set(share, (m = new Map()));
  let g = m.get(pixel);
  if (g === undefined) m.set(pixel, (g = longGain(share, pixel)));
  return g;
}

/** sRGB encoding of linear 0..1, by a table (every pixel of the dome is lit). */
const ENC_N = 4096;
const ENC = Float32Array.from({ length: ENC_N + 1 }, (_, i) => {
  const c = i / ENC_N;
  return 255 * (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);
});
/** The table between its entries (the band is a few dozen of them deep), 0..255 and not yet rounded. */
const enc = (c: number) => {
  const x = Math.min(1, c) * ENC_N;
  const i = Math.min(ENC_N - 1, Math.floor(x));
  return ENC[i]! + (ENC[i + 1]! - ENC[i]!) * (x - i);
};
/**
 * A pixel's rounding offset, −0.5 to 0.5: the sky's soft light spans only a few of the screen's levels, and rounded
 * plainly it showed their steps as bands (seen on the PC, 22 Dec 2026). The same pixel always rounds the same way.
 */
const dither = (px: number, py: number) => {
  const v = 52.9829189 * ((0.06711056 * px + 0.00583715 * py) % 1);
  return v - Math.floor(v) - 0.5;
};

/**
 * Paint black space and the stars behind a globe turned to (`lon_deg`, `lat_deg`) into `out` (opaque). Returns how
 * many stars landed in the picture. `light` says how the sky's light is shown (lifted by default; "eye" and "camera" at
 * its real brightness, where beside a sunlit world almost none show), and `exposure` is the camera's brightness over
 * the view's own, as the globe in front is drawn (camera.ts `exposureScale`).
 */
export function paintSpaceBehind(out: { width: number; height: number; data: Uint8ClampedArray }, sky: KeptSky | null, lon_deg: number, lat_deg: number, opts: { light?: SkyLight; exposure?: number; field_deg?: number; /** The world's longitude 0 and north pole in the system's frame. */ axes?: readonly [readonly [number, number, number], readonly [number, number, number]] | null } = {}): number {
  const { width: w, height: h, data } = out;
  data.fill(0);
  for (let o = 3; o < data.length; o += 4) data[o] = 255;
  if (!sky || sky.points.n === 0) return 0;
  const { dirs, share } = starsBehind(sky);
  const field = ((opts.field_deg ?? FIELD_DEG) * Math.PI) / 180;
  const k = Math.min(w, h) / 2 / Math.tan(field / 2);
  const dot = Math.max(1, Math.round(Math.min(w, h) / STAR_ACROSS));
  const pixel = (field / Math.min(w, h)) * dot;
  const how = opts.light ?? "lifted";
  const exposure = opts.exposure ?? 1;
  const own = how === "lifted" ? keptGain(share, pixel) : 1;
  const gain = own * exposure;
  const cap = own > 1 ? LONG_CLIP * exposure : Infinity;
  const toPixel = (Math.PI / (pixel * pixel)) * gain;
  const view = viewRotation(lon_deg, lat_deg);
  const toWorld = worldFrame(opts.axes ?? null);
  const light = new Float32Array(w * h * 3);
  // The dome first.
  const glow = sky.glow ? skyDome(sky) : null;
  if (glow) {
    // The dome's radiance at the corners of a grid of `step` pixels, then blended across each block, so a nebula a few
    // texels wide keeps its round edge.
    const { dome: d, dome_gain } = domeFor(glow, how, own);
    const dg = dome_gain * exposure;
    const step = Math.max(1, Math.floor((k * Math.PI) / d.height / BLOCKS_PER_TEXEL));
    const fromWorld = systemFrame(opts.axes ?? null);
    const gw = Math.ceil(w / step) + 1;
    const gh = Math.ceil(h / step) + 1;
    const grid = new Float32Array(gw * gh * 3);
    const rgb: [number, number, number] = [0, 0, 0];
    for (let gy = 0; gy < gh; gy++)
      for (let gx = 0; gx < gw; gx++) {
        // The view's direction through this corner, the camera looking along −z, into the world's then the system's frame.
        const [sx, sy, sz] = fromWorld(...view.toWorld((gx * step - w / 2) / k, -(gy * step - h / 2) / k, -1));
        domeSample(d, sx, sy, sz, rgb);
        grid.set(rgb, (gy * gw + gx) * 3);
      }
    for (let py = 0; py < h; py++) {
      const gy = Math.floor(py / step);
      const ty = (py + 0.5) / step - gy;
      for (let px = 0; px < w; px++) {
        const gx = Math.floor(px / step);
        const tx = (px + 0.5) / step - gx;
        const g = (gy * gw + gx) * 3;
        const u = g + gw * 3;
        const q = (py * w + px) * 3;
        for (let c = 0; c < 3; c++) light[q + c] = ((grid[g + c]! * (1 - tx) + grid[g + 3 + c]! * tx) * (1 - ty) + (grid[u + c]! * (1 - tx) + grid[u + 3 + c]! * tx) * ty) * dg;
      }
    }
  }
  let n = 0;
  for (let i = 0; i < dirs.length / 3; i++) {
    const [wx, wy, wz] = toWorld(dirs[i * 3]!, dirs[i * 3 + 1]!, dirs[i * 3 + 2]!);
    const [x, y, z] = view.toView(wx, wy, wz);
    // The camera looks along the view's −z, past the world.
    if (!(z < 0)) continue;
    const px = Math.floor(w / 2 + (x / -z) * k);
    const py = Math.floor(h / 2 - (y / -z) * k);
    if (px < 0 || py < 0 || px >= w || py >= h) continue;
    // Its light over its square, so a denser picture shows the same star, not a smaller one.
    for (let dy = 0; dy < dot && py + dy < h; dy++)
      for (let dx = 0; dx < dot && px + dx < w; dx++) {
        const o = ((py + dy) * w + px + dx) * 3;
        for (let c = 0; c < 3; c++) light[o + c] = light[o + c]! + Math.min(cap, share[i * 3 + c]! * toPixel);
      }
    n++;
  }
  for (let p = 0, o = 0; p < light.length; p += 3, o += 4) {
    if (!(light[p]! + light[p + 1]! + light[p + 2]! > 0)) continue;
    const at = p / 3;
    const nudge = dither(at % w, Math.floor(at / w));
    // A clamped array rounds to the nearest level itself.
    data[o] = enc(light[p]!) + nudge;
    data[o + 1] = enc(light[p + 1]!) + nudge;
    data[o + 2] = enc(light[p + 2]!) + nudge;
  }
  return n;
}
