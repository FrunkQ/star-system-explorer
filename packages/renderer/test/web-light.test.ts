import { test } from "node:test";
import assert from "node:assert/strict";
import { longTimeWords, webGlowMeter, webLightCloud, WEB_GLOW } from "../src/web-light.ts";
import type { WebGalaxyData } from "../src/web-cube.ts";

// A 2-a-side cube 8 Mpc across: parcels on their starting grid, one squeezed (room 0.1), one spread (room 4).
const v = {
  centre: [0, 0, 0] as [number, number, number],
  extent: 8,
  scale_factor: 1,
  position: [-2, -2, -2, 2, -2, -2, -2, 2, -2, 2, 2, -2, -2, -2, 2, 2, -2, 2, -2, 2, 2, 2, 2, 2],
  environment: ["void", "void", "sheet", "filament", "knot", "void", "sheet", "knot"],
  room: [4, 1, 1, 1, 0.1, 1, 1, 1],
};
const galaxy = { position: [1, 1, 1] as [number, number, number], halo_msun: 1e12, stars_msun: 5e10, sfr_msun_yr: 1, quenched: false };

test("the glow carries the mean light less the listed galaxies', shared by matter", () => {
  const all = webLightCloud(v, null);
  const total = WEB_GLOW.j_lsun_mpc3 * 8 ** 3;
  assert.ok(Math.abs(all.glow_lsun - total) / total < 1e-12);
  assert.equal(all.points.length, 0);
  const lit = webLightCloud(v, [galaxy]);
  assert.equal(lit.points.length, 3);
  assert.ok(lit.listed_lsun > 0);
  assert.ok(Math.abs(lit.glow_lsun + lit.listed_lsun - total) / total < 1e-9, "listed and glow make up the mean");
  // Light follows matter (bias 1): every parcel the same lumens.
  for (const l of all.lum) assert.ok(Math.abs(l - all.lum[0]!) / all.lum[0]! < 1e-6);
  // Its shape comes from where the step carried its neighbours (web-light-shape.test): here the grid is undeformed,
  // so every parcel is the same round glow, as bright as the next.
  for (let j = 1; j < all.sigma.length; j++) assert.ok(Math.abs(all.sigma[j]! - all.sigma[0]!) < 1e-6 && Math.abs(all.rgb[3 * j + 1]! - all.rgb[1]!) / all.rgb[1]! < 1e-5);
});

test("the meter reads the web absurdly dim, and falls as the square of the distance", () => {
  const c = webLightCloud(v, null);
  const at = (d: number) => webGlowMeter(c, { eye: [0, 0, d], forward: [0, 0, -1], up: [0, 1, 0], fovY: 0.8, aspect: 1 });
  const near = at(60);
  const far = at(120);
  assert.ok(near > 0 && near < 1e-6, `about 1e-8 cd/m² (read ${near})`);
  assert.ok(Math.abs(near / far - 4) < 0.2, "inverse square once it is small in the frame");
  // A real galaxy's lumens pass a 32-bit float's top (3.4e38): the meter still reads a finite light.
  const g = webGlowMeter(webLightCloud(v, [galaxy]), { eye: [0, 0, 60], forward: [0, 0, -1], up: [0, 1, 0], fovY: 0.8, aspect: 1 });
  assert.ok(Number.isFinite(g) && g > near, `galaxies add light (${g})`);
  assert.equal(webGlowMeter(c, { eye: [0, 0, 60], forward: [0, 0, 1], up: [0, 1, 0], fovY: 0.8, aspect: 1 }), 0, "looking away reads nothing");
});

test("a galaxy passing the eye neither blinds the meter nor drops out of it with a jump", () => {
  const read = (galaxies: WebGalaxyData[] | null, eye: [number, number, number]) => webGlowMeter(webLightCloud(v, galaxies), { eye, forward: [0, 0, -1], up: [0, 1, 0], fovY: 0.7, aspect: 16 / 9 });
  const p = galaxy.position;
  // Just in front of the eye, inside the web: with a bare inverse square this one galaxy read thousands of times the web.
  const eye: [number, number, number] = [p[0] - v.centre[0], p[1] - v.centre[1], p[2] - v.centre[2] + 0.05];
  const web = read(null, eye);
  const passing = read([galaxy], eye);
  assert.ok(web > 0 && passing / web < 1.5, `under two thirds of a stop (${web} to ${passing})`);
});

test("flying through the web, the meter never steps", () => {
  const c = webLightCloud(v, [galaxy]);
  const at = (z: number) => webGlowMeter(c, { eye: [0.4, 0.3, z], forward: [0, 0, -1], up: [0, 1, 0], fovY: 0.7, aspect: 16 / 9 });
  const top = at(6);
  for (let z = 6; z > -1; z -= 0.01) assert.ok(Math.abs(at(z) - at(z - 0.01)) < 0.02 * top, `a step at ${z.toFixed(2)}: ${at(z)} to ${at(z - 0.01)}, from ${top}`);
});

test("shutter times in words a person can hold", () => {
  assert.equal(longTimeWords(1 / 60), "1/60 s");
  assert.equal(longTimeWords(40), "40 s");
  assert.equal(longTimeWords(3 * 3600), "3 hours");
  assert.equal(longTimeWords(25 * 365.25 * 86400), "25 years");
  assert.equal(longTimeWords(4e6 * 365.25 * 86400), "4 million years");
});
