// RW16a: the Body globe's canvas tier draws a small body's lump, the same one the GPU tiers draw, not a disc.
import { test } from "node:test";
import assert from "node:assert/strict";
import { drawCanvas } from "../src/canvas.ts";
import { prepare } from "../src/surface.ts";
import type { Plan } from "../src/recipe.ts";

/** A 2D canvas stand-in: keeps the image the tier puts. */
function fakeCanvas(n: number) {
  let put: { width: number; height: number; data: Uint8ClampedArray } | null = null;
  const ctx = {
    createImageData: (w: number, h: number) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }),
    putImageData: (img: typeof put) => void (put = img),
    drawImage: () => {},
    clearRect: () => {},
  };
  const c = { width: n, height: n, getContext: () => ctx };
  return { c: c as unknown as HTMLCanvasElement, image: () => put! };
}

/** Covered pixels and the silhouette's width and height. */
function silhouette(img: { width: number; height: number; data: Uint8ClampedArray }) {
  let count = 0, x0 = img.width, x1 = -1, y0 = img.height, y1 = -1;
  for (let y = 0; y < img.height; y++)
    for (let x = 0; x < img.width; x++)
      if (img.data[(y * img.width + x) * 4 + 3]! > 128) {
        count++;
        x0 = Math.min(x0, x), x1 = Math.max(x1, x), y0 = Math.min(y0, y), y1 = Math.max(y1, y);
      }
  return { count, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

const plan = { render_scale: 1, passes: [{ pass: "relief-globe", params: {} }] } as unknown as Plan;
const n = 96;

test("without a shape the canvas tier draws the globe's disc", () => {
  const f = fakeCanvas(n);
  drawCanvas(f.c, prepare([], "survey", 1), plan, 0, 0, n, {});
  const s = silhouette(f.image());
  assert.ok(Math.abs(s.w - s.h) <= 1, `${s.w} by ${s.h}`);
  assert.ok(Math.abs(s.count - (Math.PI * n * n) / 4) < 0.03 * n * n, `${s.count} px`);
});

test("with a lump it draws the lump: an ellipsoid twice as long as it is wide, seen side on", () => {
  // Long axis on the view's horizontal: at longitude 0 the view looks along x, so put it on y.
  const shape = { key: "test-ellipsoid", at: (d: [number, number, number]) => 1 / Math.sqrt(d[0] * d[0] * 4 + d[1] * d[1] + d[2] * d[2] * 4) };
  const f = fakeCanvas(n);
  drawCanvas(f.c, prepare([], "survey", 1), plan, 0, 0, n, {}, null, shape);
  const s = silhouette(f.image());
  const long = Math.max(s.w, s.h), short = Math.min(s.w, s.h);
  assert.ok(long > 0.9 * n, `the long axis spans the square: ${s.w} by ${s.h}`);
  assert.ok(short < 0.6 * n && short > 0.4 * n, `the short axis is half of it: ${s.w} by ${s.h}`);
  assert.ok(s.count < 0.6 * ((Math.PI * n * n) / 4), `fewer pixels than the disc: ${s.count}`);
});

test("the canvas air takes the gas's absorption: a thick methane giant veils teal, not grey (issue 1236)", async () => {
  const { columnLight, columnVeil } = await import("../src/canvas.ts");
  // No absorption: exactly the plain veil, in every colour.
  for (const t of [1e-4, 0.3, 800]) assert.equal(columnLight(t, 0, 1.4, 2), columnVeil(t, 1.4, 2));
  // A cold giant's deep air: Rayleigh a little stronger in blue, methane eating the red (absorption per scattering
  // about 3 in red, a hundredth in green and blue). Thousands of optical depths saturate every colour's veil alike,
  // so only the absorption can colour it.
  const H = 4000;
  const red = columnLight(0.6 * H, 3 * 0.6 * H, 1, 1);
  const green = columnLight(1.0 * H, 0.01 * H, 1, 1);
  const blue = columnLight(1.4 * H, 0.01 * 1.4 * H, 1, 1);
  assert.ok(green > 0.45 && blue > 0.45, `green and blue still veil brightly: ${green}, ${blue}`);
  assert.ok(red < 0.15, `red is eaten by the methane: ${red}`);
  assert.ok(red < 0.3 * green, `teal, not grey: red ${red} against green ${green}`);
  // The painter itself: the disc's middle, lit, through that air, is teal (red under half of green and blue);
  // drawn without the absorption it is grey (the channels within a few percent of each other).
  const centre = (air: Parameters<typeof drawCanvas>[7]) => {
    const f = fakeCanvas(n);
    // Six level-0 tiles of plain grey deck, as a giant's tiles read.
    const m = 16 * 16;
    const deck = [0, 1, 2, 3, 4, 5].map((face) => ({ address: "giant", key: { face, level: 0, x: 0, y: 0 }, samples: 16, spacing_m: 4_000_000, epoch_myr: 0, elevation_dm: Array(m).fill(0), material: Array(m).fill(0), cover: Array(m).fill(0), albedo: Array(m).fill(500), slope_ddeg: Array(m).fill(0), surface_age_myr: Array(m).fill(0), pending: [], hash: `h${face}` }));
    drawCanvas(f.c, prepare(deck, "survey", 1), plan, 0, 0, n, {}, air);
    const img = f.image();
    const o = ((n >> 1) * n + (n >> 1)) * 4;
    return [img.data[o]!, img.data[o + 1]!, img.data[o + 2]!];
  };
  const beta: [number, number, number] = [0.6, 1.0, 1.4];
  const grey = centre({ beta, scale_height: H, top: 1 + 10 * H });
  const teal = centre({ beta, absorb: [1.8, 0.01, 0.014], scale_height: H, top: 1 + 10 * H });
  assert.ok(Math.max(...grey) - Math.min(...grey) < 0.1 * Math.max(...grey), `no absorption: grey ${grey}`);
  assert.ok(teal[0]! < 0.5 * teal[1]! && teal[0]! < 0.5 * teal[2]!, `with methane's absorption: teal ${teal}`);
});

test("the canvas air veils a thick giant brightly and a thin air as before (issue 1236: a lava giant drawn black)", async () => {
  const { columnVeil } = await import("../src/canvas.ts");
  // Thin air: the veil is the view path's depth, tau times its air mass.
  assert.ok(Math.abs(columnVeil(1e-4, 2, 1) - 2e-4) < 1e-7);
  // A 14,000 bar giant (hundreds to thousands of optical depths): half the light comes back with the sun and eye
  // both overhead, never black.
  assert.ok(Math.abs(columnVeil(5000, 1, 1) - 0.5) < 1e-9);
  assert.ok(columnVeil(800, 1, 3) > 0.2);
  // No air, or the sun gone: nothing.
  assert.equal(columnVeil(0, 1, 1), 0);
});
