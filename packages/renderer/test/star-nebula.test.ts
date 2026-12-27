// A dying star's shell as light in space: the kernel's light and no more, the same pattern as it grows, dim when spread.
import { test } from "node:test";
import assert from "node:assert/strict";
import type { ShedShell } from "../../ui-contract/src/index.ts";
import { SHELL_BRIGHTEST, shellCloud, shellLight, shellLuminance, shellNote, shellOver } from "../src/star-nebula.ts";

const AU = 1.495978707e11;
const shell = (au: number, o: Partial<ShedShell> = {}): ShedShell => ({ star: "s", age_s: 1e8, radius_m: au * AU, thickness_m: 0.2 * au * AU, speed_m_s: 18e3, elongation: 1.2, lines: [{ line: "ha", power_w: 1e27 }, { line: "hb", power_w: 3e26 }], seed: "00ab12cd", why: [], ...o });

test("all the clouds' light together is the kernel's, wherever the wisps put it", () => {
  const s = shell(2000);
  const per_nit = 1e-2;
  const c = shellCloud(s, [0, 0, -5], 2, per_nit, 1e-6)!;
  assert.ok(shellLuminance(s) * per_nit < SHELL_BRIGHTEST, "not held down");
  // Each emitter gives off its middle luminance × 8π²σ² (gpu-light-cloud.ts), in the shell's radius squared.
  let y = 0;
  for (let i = 0; i < c.sigma.length; i++) y += (0.2126 * c.rgb[3 * i]! + 0.7152 * c.rgb[3 * i + 1]! + 0.0722 * c.rgb[3 * i + 2]!) * 8 * Math.PI ** 2 * c.sigma[i]! ** 2;
  const lumens = (y * c.scale! * s.radius_m ** 2) / per_nit;
  assert.ok(Math.abs(lumens / shellLight(s).lumens - 1) < 1e-3, `${lumens} of ${shellLight(s).lumens} lumens`);
});

test("it grows with one pattern and dims as it spreads, until it is too faint to show", () => {
  const [a, b] = [shellCloud(shell(100), [0, 0, -5], 1, 1, 1e-6)!, shellCloud(shell(1000), [0, 0, -5], 10, 1, 1e-6)!];
  assert.deepEqual(a.at, b.at, "the same wisps, farther out");
  assert.ok(Math.abs(shellLuminance(shell(100)) / shellLuminance(shell(1000)) - 100) < 1e-6);
  assert.equal(shellCloud(shell(1e7), [0, 0, -5], 1, 1e-3, 1e-6), null);
  assert.match(shellNote(shell(1e7), 1e-3), /too thin to show/);
  assert.notDeepEqual(shellCloud(shell(100, { seed: "77770001" }), [0, 0, -5], 1, 1, 1e-6)!.at, a.at, "another star, another shell");
});

test("from a world it is the space view's shell about that world's own eye, its light on the ground the kernel's", () => {
  const s = shell(2);
  const [orbit, lux] = [1.1 * AU, 1e6];
  const from = shellOver(s, orbit, [0.6, 0, 0.8], lux)!;
  const space = shellCloud(s, [0.6 * orbit, 0, 0.8 * orbit], s.radius_m, 1, 1e-6, { brightest: Infinity, faintest: 0 })!;
  assert.deepEqual(from.cloud.at, space.at, "the same parts of it");
  assert.deepEqual(from.cloud.rgb, space.rgb);
  assert.ok(Math.abs((from.cloud.scale! * from.gain * lux) / space.scale! - 1) < 1e-9, "as bright");
  assert.ok(Math.abs((from.cloud.size! * orbit) / space.size! - 1) < 1e-9);
  // Far outside it is a lamp at the star, a quarter of its light through a point falling on level ground.
  const far = shellOver(s, 100 * AU, [0, 0, 1], lux)!.on_ground;
  const y = (0.2126 * far[0] + 0.7152 * far[1] + 0.0722 * far[2]) * lux;
  assert.ok(Math.abs(y / (shellLight(s).lumens / (4 * Math.PI * (100 * AU) ** 2) / 4) - 1) < 1e-3, `${y} lux`);
  for (const [x, up, to] of from.cubes) for (const [a, b] of [[x, up], [up, to], [to, x]] as const) assert.ok(Math.abs(a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) < 1e-12, "a square frame");
  assert.ok(Math.abs(from.cubes[0][2][0] - 0.6) < 1e-12 && Math.abs(from.cubes[0][2][2] - 0.8) < 1e-12, "the first faces the star");
});

test("a film's sky holds it four times as finely, with fainter wisps kept apart, and no brighter", () => {
  const at = (fine: boolean) => shellOver(shell(2), 2 * AU, [0, 0, 1], 1e5, fine)!;
  const [plain, film] = [at(false), at(true)];
  assert.equal(film.dots, 4 * plain.dots);
  assert.equal(film.gain, plain.gain);
  assert.deepEqual(film.on_ground, plain.on_ground);
  assert.notEqual(film.cloud.key, plain.cloud.key, "drawn again when the sky's own size changes");
});

test("too bright for the view, it is held down and says so", () => {
  const s = shell(2);
  const mean = shellLuminance(s);
  const [bright, held] = [shellCloud(s, [0, 0, -5], 1, 1e-9, 1e-6), shellCloud(s, [0, 0, -5], 1, 1, 1e-6)!];
  assert.ok(mean > 10 * SHELL_BRIGHTEST);
  assert.ok(Math.abs((held.scale! * s.radius_m ** 2) / shellLight(s).lumens / (SHELL_BRIGHTEST / mean) - 1) < 1e-9);
  assert.equal(bright, null);
  assert.match(shellNote(s, 1), /times dimmer/);
  assert.match(shellNote({ ...s, age_s: 0 }, 1), /2 AU out as it leaves, at 18 km\/s/);
});
