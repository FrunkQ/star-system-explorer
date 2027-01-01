import assert from "node:assert/strict";
import { test } from "node:test";
import { groundPicture, zoneColour } from "../src/built-ground.ts";
import { formMiddle } from "../src/form-hull.ts";
import { PerspectiveCamera } from "three";
import { farCorner } from "../src/gpu-hull.ts";
import { formMeshes } from "../src/forms.ts";
import { ownLight } from "../../views/system-3d/src/forms.ts";

const zone = (use: string, more = {}) => ({ use, share: 0.1, t_k: 288, label: use, ...more }) as Parameters<typeof zoneColour>[0];

test("a plan of ground is drawn in the colour of what is there, and its cities are lit after dark", () => {
  const zones = [zone("sea"), zone("city"), zone("wet", { green: 1, trees: 0.9 })];
  const ground = { lie: "ring", wide_m: 1.6e9, stretches: 73, zones, plants: null, cells: { long: 3, wide: 1, stretch: 8, belts: 6 } } as never;
  const p = groundPicture(ground, btoa(String.fromCharCode(0, 1, 2)), "k");
  const at = (i: number) => [...p.rgba.slice(i * 4, i * 4 + 4)] as [number, number, number, number];
  assert.ok(at(0)[2] > at(0)[0], "sea is blue");
  assert.ok(at(2)[1] > at(2)[0] && at(2)[1] > at(2)[2], "woods are green");
  assert.deepEqual([at(0)[3], at(2)[3]], [0, 0]);
  assert.ok(at(1)[3] > 100);
});

test("plants take the colour the light gives them, and frozen sea is pale", () => {
  const red = zoneColour(zone("farm", { green: 1 }), [0.2, 0.03, 0.03]);
  assert.ok(red[0] > 2 * red[1]);
  assert.ok(zoneColour(zone("sea", { frozen: true }), null)[0] > 10 * zoneColour(zone("sea"), null)[0]);
});

test("a ring with nights is gone to where it is noon", () => {
  const band = { shape: "band", id: "floor", radius_m: 100, width_m: 1, wall_m: 0, thick_m: 0, turn_s: 0 };
  const f = { parts: [band], per_m: 1, axes: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], rel: [0, 0, 0], t_s: 0 };
  const day = formMiddle({ ...f, nights: { count: 20, share: 0.4, edge: 0.01, zero: 0 } } as never)!.at;
  assert.ok(Math.abs(Math.atan2(day[1], day[0]) - Math.PI / 20) < 1e-9);
  assert.deepEqual(formMiddle({ ...f, nights: null } as never)!.at.map(Math.round), [100, 0, 0]);
});

test("a ring is gone to a second way: low beside its rim wall, looking along it, the star overhead", () => {
  const band = { shape: "band", id: "floor", radius_m: 1e6, width_m: 1e4, wall_m: 10, thick_m: 1, turn_s: 0 };
  const f = { parts: [band], per_m: 1, axes: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], rel: [0, 0, 0], t_s: 0, nights: null };
  const m = formMiddle(f as never)!.other!;
  // Part way up the wall at the edge, and the eye stands inside the ring and over its floor.
  assert.ok(m.at[2] === 5000 && m.at[0] < 1e6 && m.at[0] > 1e6 - 10);
  const eye = m.at.map((v, i) => v + m.from![i]! * 30);
  assert.ok(eye[2]! < 5000 && Math.hypot(eye[0]!, eye[1]!) < 1e6, String(eye));
  assert.ok(Math.abs(m.from![1]!) > 0.8, "along the ring");
  assert.ok(Math.abs(m.up![0] + 1) < 1e-9);
  assert.ok(m.gap(eye as never) > 1 && m.gap(eye as never) < 13);
  assert.equal(formMiddle({ ...f, parts: [{ ...band, wall_m: 0 }] } as never)!.other, undefined);
});

test("a sheet is gone to on its lit face, a cable at its foot on the day side", () => {
  const f = { per_m: 1, axes: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], rel: [0, 0, 0], star: [1, 0, 0], t_s: 0 };
  const dot = (a: readonly number[], b: readonly number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
  const shade = formMiddle({ ...f, parts: [{ shape: "sheet", id: "s", radius_m: 2, along_m: 50, side_m: 0, round_deg: 0, mirror: false }] } as never)!;
  assert.deepEqual([shade.at.map(Math.round), shade.r], [[50, 0, 0], 2]);
  assert.ok(dot(shade.from!, [1, 0, 0]) > 0.7);
  assert.ok(Math.abs(shade.gap([57, 1, 0]) - 7) < 1e-9);
  const cable = formMiddle({ ...f, parts: [{ shape: "cable", id: "c", lon_deg: 45, from_m: 10, to_m: 100, balance_m: 60, width_m: 1, taper: 1 }] } as never)!;
  assert.ok(dot(cable.from!, [1, 0, 0]) > 0 && Math.abs(dot(cable.from!, cable.at)) < 1e-9);
});

test("a spun sphere is gone to inside, on its strip, and a Birch planet no nearer than its map can bear", () => {
  const f = { per_m: 1, axes: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], rel: [0, 0, 0], star: [1, 0, 0], t_s: 0 };
  const shell = (made: string) => ({ shape: "shell", id: "s", radius_m: 1e6, cover: 1, turn_s: 0, made });
  const strip = formMiddle({ ...f, parts: [shell("plate")], floor: { lie: "strip", wide_m: 300 } } as never)!;
  // On the equator, and on the flat plate itself: a plate stands farther in than the strip is wide.
  assert.equal(strip.at[2], 0);
  const far = Math.hypot(...strip.at);
  assert.ok(far < 1e6 - 300 && far > 0.98e6, String(far));
  assert.deepEqual([strip.r, strip.solid], [150, false]);
  const up = strip.at.map((x) => x * (1 - 200 / far)) as [number, number, number];
  // Its plate leans a little from the star's way, so the height over it is a touch less.
  assert.ok(strip.gap(up) > 190 && strip.gap(up) <= 200 + 1e-6, String(strip.gap(up)));
  // Along the strip from low over it, with the middle overhead: the eye is inside, and nearer the star than the ground is.
  assert.ok(Math.abs(strip.from![2]) < 1e-9 && strip.up!.reduce((n, x, i) => n + x * strip.at[i]!, 0) < -0.98 * far);
  const eye = strip.at.map((x, i) => x + 500 * strip.from![i]!) as [number, number, number];
  assert.ok(strip.gap(eye) > 100 && strip.gap(eye) < 200, String(strip.gap(eye)));
  // With no strip it is a ball seen from outside.
  assert.equal(formMiddle({ ...f, parts: [shell("plate")] } as never)!.solid, true);
  const top = formMiddle({ ...f, parts: [shell("ground")], floor: { lie: "top", wide_m: 3e6 } } as never)!;
  assert.ok(top.solid && top.near! > 1.1);
});

test("ground that boils its sea away has no cloud over it, and ground with a sea does", () => {
  const of = (...zones: unknown[]) => groundPicture({ lie: "ball", wide_m: 1, stretches: 1, zones, plants: null, cells: { long: 1, wide: 1 } } as never, btoa("\0"), "k").clouds;
  assert.equal(of(zone("sea", { boiled: true }), zone("city")), 0);
  assert.equal(of(zone("sea"), zone("city")), 1);
  assert.ok(Math.abs(of(zone("sea"), zone("farm", { boiled: true })) - 0.5) < 1e-9);
});

test("a Birch planet is round all over: no flat pieces, and its ground faces out", () => {
  const f = { id: "x", per_m: 1, axes: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], rel: [0, 0, 5000], star: [1, 0, 0], t_s: 0, pixel: 1e-3, colour: "#fff" };
  const [m] = formMeshes({ ...f, parts: [{ shape: "shell", id: "g", radius_m: 1000, cover: 1, turn_s: 0, made: "ground" }] } as never);
  assert.equal(m!.what, "ground");
  const [p, n] = [m!.positions, m!.normals];
  let least = Infinity;
  for (let i = 0; i < m!.index.length; i += 3) {
    const mid = [0, 1, 2].map((c) => (p[m!.index[i]! * 3 + c]! + p[m!.index[i + 1]! * 3 + c]! + p[m!.index[i + 2]! * 3 + c]!) / 3);
    least = Math.min(least, Math.hypot(...mid));
  }
  assert.ok(least > 999.5, `the middle of a face stands ${least} of 1000 out`);
  for (let i = 0; i < p.length; i += 3) {
    const out = (p[i]! * n[i]! + p[i + 1]! * n[i + 1]! + p[i + 2]! * n[i + 2]!) / 1000;
    assert.ok(out > 0.99, String(out));
  }
});

test("ground hot enough to glow drowns its own lamps, and mild ground is lit by them", () => {
  const at = (runs_at_k: number, radius_m: number) => ownLight({ parts: [{ shape: "shell", id: "g", radius_m, cover: 1, turn_s: 0, made: "ground" }], figures: { runs_at_k }, settings: { lamps_w_m2: 340 }, ground: { lie: "ball" } } as never, { is_star: true, star_k: 5772, radius_m: 6.96e8 });
  const hot = at(2510, 3.7e9);
  assert.equal(Math.max(...hot.glow!), 1);
  assert.ok(hot.lamps < 0.01, String(hot.lamps));
  assert.deepEqual(at(255, 3.6e11), { glow: null, lamps: 1 });
});

test("a hull is looked for as far out as a picture slid aside for a card reaches", () => {
  const cam = new PerspectiveCamera(90, 2, 1e-3, 1e4);
  assert.ok(Math.abs(Math.tan(farCorner(cam)) - Math.hypot(2, 1)) < 1e-9);
  // Slid by a quarter of its width: three quarters of it lie to one side of the line of sight.
  cam.setViewOffset(800, 400, 200, 0, 800, 400);
  assert.ok(Math.abs(Math.tan(farCorner(cam)) - Math.hypot(3, 1)) < 1e-9);
});
