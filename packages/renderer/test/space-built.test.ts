// A station in the same picture as its world (UR8): how it hangs, what lights it, where it is drawn.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { carriedOn, darkLight, darkLux, drawnShare, firstLook, hangs, nearUnderAir, spaceLight, spaceModel, starlight, turning } from "../src/space-built.ts";
import type { BuildRecipe } from "../src/ship-build.ts";
import type { PartsPalette } from "../../ui-contract/src/index.ts";

type V3 = [number, number, number];
const R = 71492e3;
const near = (a: number, b: number, e = 1e-6) => assert.ok(Math.abs(a - b) <= e, `${a} is not ${b}`);
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

test("its longest side points at the world and its thinnest to the poles of its orbit", () => {
  const axes = hangs([40, 300, 90], [R * 1.1, 0, 0], [0, 4e4, 0]);
  near(Math.abs(axes[1][0]), 1);
  near(Math.abs(axes[0][2]), 1);
  // Whatever its shape and place, the three are square to each other and right-handed.
  for (const across of [[1, 2, 3], [3, 1, 2], [2, 3, 1], [1, 1, 1], [3, 2, 1]] as V3[])
    for (const [r, v] of [[[1, 2, 3], [-2, 1, 0.5]], [[0, 0, 5], [1, 0, 0]], [[4, 0, 0], [0, 0, 0]]] as [V3, V3][]) {
      const [x, y, z] = hangs(across, r, v);
      near(dot(x, y), 0);
      near(dot(y, z), 0);
      near(x[0] * (y[1] * z[2] - y[2] * z[1]) + x[1] * (y[2] * z[0] - y[0] * z[2]) + x[2] * (y[0] * z[1] - y[1] * z[0]), 1);
    }
});

test("between the stars: even starlight comes from all round, and a brighter side is a direction", () => {
  // Six stars alike, one each way: no side is brighter, and any face has a quarter of all of it.
  const six = [1, 0, 0, -1, 0, 0, 0, 1, 0, 0, -1, 0, 0, 0, 1, 0, 0, -1];
  const even = starlight(six, new Array(18).fill(1e-9))!;
  assert.ok(Math.abs(even.of_sun / 1.5e-9 - 1) < 1e-9, `${even.of_sun}`);
  assert.ok(even.light.star < 1e-9 && Math.abs(even.light.world[1] - 1) < 1e-9);
  // One star alone is a sun, however faint: all of its light on a face turned to it.
  const one = starlight([0, 1, 0], [2e-9, 2e-9, 2e-9])!;
  assert.ok(Math.abs(one.sun[1] - 1) < 1e-12 && Math.abs(one.light.star - 1) < 1e-12 && Math.max(...one.light.world) < 1e-12);
  assert.ok(Math.abs(one.of_sun / 2e-9 - 1) < 1e-9);
  assert.equal(starlight([], []), null);
});

test("between the stars: a craft is seen by whichever is brightest of the stars, its own lamps and a neighbour's", () => {
  const lamp = { key: "a", at: [0, 0, 0] as [number, number, number], flux_lm: 4 * Math.PI * 900, beam_deg: 180, colour_k: 4000 };
  const lit = { model: { lamps: [lamp], radius_m: 20 }, r_m: [30, 0, 0] as [number, number, number] };
  const plain = { model: { lamps: [], radius_m: 1 }, r_m: [0, 0, 0] as [number, number, number] };
  const stars = { light: { star: 0.5, world: [0.5, 0.5, 0.5] as [number, number, number] }, sun: [0, 1, 0] as [number, number, number] };
  // 900 candela from 30 m off is one lux; from half way out in its own hull, nine.
  assert.ok(Math.abs(darkLux(plain, [lit], 2e-4) - 1) < 1e-12);
  assert.ok(Math.abs(darkLux(lit, [plain], 2e-4) - 9) < 1e-12);
  assert.equal(darkLux(plain, [], 2e-4), 2e-4);
  const l = darkLight(plain, [lit], stars, 2e-4, 1);
  assert.deepEqual(l.down, [1, 0, 0]);
  const y = 0.2126 * l.light.world[0] + 0.7152 * l.light.world[1] + 0.0722 * l.light.world[2];
  assert.ok(Math.abs(y - 1) < 0.02, `${y}`);
  assert.ok(Math.abs(l.light.star - 1e-4) < 1e-12);
  // On its own it has the starlight as it comes, the even part from the side away from the brighter.
  const alone = darkLight(plain, [], stars, 2e-4, 2e-4);
  assert.deepEqual([alone.light, alone.down.map((x) => x + 0)], [stars.light, [0, -1, 0]]);
});

test("one that turns keeps its line at the pole of its orbit and goes round it at its own rate", () => {
  const [r, v]: [V3, V3] = [[R, 0, 0], [0, 4e4, 0]];
  const spin = { rpm: 3, axis: [0, 1, 0] as V3, centre: [0, 0, 0] as V3 };
  const [a, b] = [turning(spin, r, v, 0), turning(spin, r, v, 5)];
  // Its y is the line: at the pole, and unmoved. Five seconds at three turns a minute is a quarter turn.
  for (const x of [a, b]) near(x[1][2], 1);
  near(dot(a[0], b[0]), 0);
  near(dot(a[0], turning(spin, r, v, 20)[0]), 1);
  for (const [x, y, z] of [a, b]) {
    near(dot(x, y), 0);
    near(x[0] * (y[1] * z[2] - y[2] * z[1]) + x[1] * (y[2] * z[0] - y[0] * z[2]) + x[2] * (y[0] * z[1] - y[1] * z[0]), 1);
  }
});

test("a craft is drawn in the state it is in: let out on its cables, turning about the kernel's point, without what it let go", () => {
  const palette = JSON.parse(readFileSync(new URL("../../../packs/base-parts/pack.json", import.meta.url), "utf8")).provides.other.palette as PartsPalette;
  const id = (kind: string) => palette.parts.find((p) => p.kind === kind)!.id;
  const build: BuildRecipe = { format: "sse.build/1", name: "Test", parts: [{ key: "tank", part: id("tank") }, { key: "hab", part: id("habitat"), on: "tank", place: "front" }] };
  const skin = { surfaces: {} } as Parameters<typeof spaceModel>[2];
  const of = (state?: object, about?: object) => spaceModel(build, palette, skin, [], state ? ({ state, turns: { about } } as Parameters<typeof spaceModel>[4]) : null)!;
  const built = of();
  const out = of({ id: "out", mounts: { hab: { let_out_m: 50 } } });
  near(out.across_m[0], built.across_m[0] + 50, 1e-3);
  assert.equal(out.pose!.cables.length, 4);
  assert.equal(out.pose!.spin, null);
  assert.notEqual(out.key, built.key);
  const near_ = of({ id: "t", mounts: { hab: { let_out_m: 50 } }, spin: { rpm: 3 } }, { mount: "hab", near_m: 10, far_m: 90 });
  const mid = of({ id: "t", mounts: { hab: { let_out_m: 50 } }, spin: { rpm: 3 } }, { mount: "hab", near_m: 50, far_m: 50 });
  assert.ok(near_.centre_m[0] < mid.centre_m[0], "it turns nearer the heavier half");
  assert.ok(near_.radius_m > mid.radius_m, "and the ball round it holds the far end");
  assert.deepEqual(of({ id: "gone", mounts: { hab: "released" } }).placed.map((q) => q.key), ["tank"]);
});

test("the star is out behind the world, and the world lights it from below", () => {
  const sun: V3 = [1, 0, 0];
  const rad = 0.001;
  const white: V3 = [1, 1, 1];
  const day = spaceLight([R * 1.001, 0, 0], R, sun, rad, white);
  assert.equal(day.star, 1);
  // Low over the middle of the day side a white world is as bright below as the star is above.
  near(day.world[0], 1, 0.01);
  const night = spaceLight([-R * 1.1, 0, 0], R, sun, rad, white);
  assert.equal(night.star, 0);
  near(night.world[0], 0, 1e-3);
  // At the shadow's very edge half the star's disc is over the limb.
  near(spaceLight([-3 * R, R, 0], R, sun, rad, white).star, 0.5, 1e-9);
  // Far off, a full world gives two thirds of what a flat white face its size would.
  near(spaceLight([100 * R, 0, 0], R, sun, rad, white).world[0] * 1e4, 2 / 3, 1e-3);
});

test("it is drawn clear of the near plane at the same angle, and not at all behind its world", () => {
  // Metres from the eye in a drawing whose unit is a world: moved out past the near plane, which would cut it away.
  const k = drawnShare([1e-7, 0, 0], 6e-8, 1e-3)!;
  assert.ok((1e-7 - 6e-8) * k > 1e-3, `${k}`);
  const far = drawnShare([1, 0, 0], 1e-6, 1e-3)!;
  near(far, 8e-3);
  const world = { rel: [2, 0, 0] as V3, radius: 0.5 };
  assert.notEqual(drawnShare([1.4, 0, 0], 1e-6, 1e-3, world), null);
  assert.equal(drawnShare([2.6, 0, 0], 1e-6, 1e-3, world), null);
  assert.notEqual(drawnShare([2.6, 0.9, 0], 1e-6, 1e-3, world), null);
});

test("the air of the world below never starts before a craft beside the camera ends", () => {
  // The lunar module, 110 km over the Earth, whose air is drawn up to 85 km: units are Earth's radius.
  const [R_KM, height] = [6371, 110];
  const gap = (height - 85) / R_KM;
  const rel: V3 = [0.03 / R_KM, 0, 0];
  const radius = 0.012 / R_KM;
  const ends = (n: number) => drawnShare(rel, radius, n)! * (rel[0] + radius);
  const view = (height / R_KM) * 0.05;
  assert.ok(ends(view) > gap, "the plain near plane put it in the air");
  assert.ok(ends(nearUnderAir(view, [gap])) < gap);
  // No air, none near, or the eye inside it: as it was.
  assert.equal(nearUnderAir(view, []), view);
  assert.equal(nearUnderAir(view, [3, -0.001]), view);
});

test("a craft is carried round its circle between readings", () => {
  const v = 42_000;
  const { r_m, v_m_s } = carriedOn([R, 0, 0], [0, v, 0], 60);
  near(Math.hypot(...r_m) / R, 1);
  near(Math.hypot(...v_m_s) / v, 1);
  // A minute at 42 km/s is 2,520 km along.
  near((Math.atan2(r_m[1], r_m[0]) * R) / 2.52e6, 1);
  // A jump of the clock waits for the next reading.
  assert.deepEqual(carriedOn([R, 0, 0], [0, v, 0], 1e6).r_m, [R, 0, 0]);
});

test("the first look has the world's edge behind it", () => {
  const fov = Math.PI / 4;
  for (const d of [1.02, 1.5, 6, 30]) {
    const r: V3 = [R * d, 0, 0];
    const { yaw, pitch } = firstLook(r, R, fov, [0, 1, 0]);
    // The sight runs from the eye through it: how far that is from straight down, against where the edge lies.
    const sight: V3 = [-Math.cos(pitch) * Math.cos(yaw), -Math.cos(pitch) * Math.sin(yaw), -Math.sin(pitch)];
    const off = Math.acos(-sight[0]);
    assert.ok(Math.abs(off - Math.asin(1 / d)) < fov / 2 || d > 5, `${d}: ${off}`);
    assert.ok(yaw > 0, "the eye stands on the star's side");
  }
});
