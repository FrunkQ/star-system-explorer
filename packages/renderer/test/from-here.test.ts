// "From here" inside a giant (FH8, FH9): the kernel's column read between its levels, and the view drawn from it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { deckAround, drawInside, levelAt, lightHere, lightWords, longExposure, pressureAt, readFromHere, skyTable, type FromHere, type FromHereLevel, type Rgb } from "../src/from-here.ts";

const grey = (v: number): Rgb => [v, v, v];
const level = (p_bar: number, z_m: number, sun: number, sky: number, glow: number): FromHereLevel => ({
  p_bar,
  t_k: 165 * Math.pow(p_bar, 0.29),
  z_m,
  density_kg_m3: 0.16 * p_bar,
  sun_rgb: grey(sun),
  sky_rgb: grey(sky),
  below_rgb: grey(sky * 0.5),
  glow_down_rgb: grey(glow),
  glow_up_rgb: grey(glow),
  gas_per_m: grey(1e-6 * p_bar),
  gas_albedo: grey(0.99),
  black_rgb: grey(glow * 4),
  eye_lux: sun * 136700,
});

function column(): FromHere {
  return {
    lat_deg: 5,
    lon_deg: 0,
    day: 0,
    star_rgb: grey(0.037),
    star_t_k: 5772,
    levels: [level(0.1, 50e3, 0.037, 0.002, 0), level(1, 0, 0.02, 0.006, 0), level(10, -60e3, 0.001, 0.002, 1e-6)],
    decks: [{ condensate: "nh3", base_bar: 0.8, top_bar: 0.6, base_z_m: 5e3, top_z_m: 12e3, cover: 0.7, optical_depth: 40, per_m: grey(6e-3), albedo: grey(0.99), asymmetry: 0.8, haze: false }],
    named: [],
    ends_bar: 10,
    ends_why: "the column bottom",
    stretched_bar: null,
    stretched_why: [],
    said: [],
  };
}

test("a malformed answer is refused, a well formed one kept", () => {
  assert.equal(readFromHere(null), null);
  assert.equal(readFromHere({ levels: [] }), null);
  const bad = column();
  bad.levels = [bad.levels[1]!, bad.levels[0]!, bad.levels[2]!];
  assert.equal(readFromHere(bad), null, "levels must run top down");
  assert.ok(readFromHere(column()));
});

test("levels are read between the kernel's in log pressure, and heights turn back into pressures", () => {
  const fh = column();
  const l = levelAt(fh, Math.sqrt(10));
  assert.ok(Math.abs(l.z_m - -30e3) < 1e-6, `${l.z_m}`);
  assert.ok(Math.abs(pressureAt(fh, -30e3) - Math.sqrt(10)) < 1e-9);
  assert.equal(levelAt(fh, 1e-6).p_bar, 0.1, "above the top reads the top");
  assert.equal(deckAround(fh, 0.7)?.condensate, "nh3");
  assert.equal(deckAround(fh, 2), null);
});

test("the light meter says how dim it is in words, and long exposure never darkens", () => {
  assert.equal(lightWords(1), "About as bright as Earth's noon");
  assert.equal(lightWords(1 / 27), "About 1/27 of Earth's noon");
  assert.equal(lightWords(0), "Darker than anything an eye can see");
  const fh = column();
  assert.ok(lightHere(fh, 10, 1) < lightHere(fh, 0.1, 1), "dimmer going down");
  assert.ok(longExposure(fh, 0.1, 1) >= 1 && longExposure(fh, 10, 1) > longExposure(fh, 0.1, 1));
});

test("the deck's sunlit top brightens the view down, and the sky up stays dim", () => {
  const w = 64;
  const h = 48;
  const shot = (fh: FromHere, pitch: number) => {
    const out = new Uint8ClampedArray(w * h * 4);
    drawInside(fh, skyTable(fh, 0.3, 0.5), { yaw: 0, pitch, fov: 0.6, sun: [0, 0.866, 0.5], sun_radius: 0.001, exposure: "long" }, w, h, out);
    let s = 0;
    for (let i = 0; i < w * h; i++) s += out[i * 4 + 1]!;
    return s / (w * h);
  };
  const clouded = column();
  const clear = column();
  clear.decks = [];
  const down = -Math.PI / 2 + 0.05;
  // The levels are coarser than the deck: it must still be drawn (slices cut at deck faces).
  assert.ok(shot(clouded, down) > shot(clear, down) + 5, `${shot(clouded, down)} vs ${shot(clear, down)}`);
  assert.ok(shot(clouded, down) > shot(clouded, Math.PI / 2 - 0.05));
});
