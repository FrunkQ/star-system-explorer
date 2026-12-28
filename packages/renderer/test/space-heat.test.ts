// How warm each side of a ship is in infrared (TV12a): by the light on it, its colour, and what is kept within.
import test from "node:test";
import assert from "node:assert/strict";
import { BufferAttribute, BufferGeometry } from "three";
import { soaksOf, wallHeat, wearHeat } from "../src/gpu-space-heat.ts";
import { infraredSoft } from "../src/true-look.ts";

const SUN = 1361;
const within = (x: number, lo: number, hi: number) => assert.ok(x > lo && x < hi, `${x} is not in ${lo} to ${hi}`);

test("a bare black plate is as warm as its light makes it", () => {
  within(wallHeat(SUN), 393, 395);
  assert.equal(wallHeat(0), 0);
});

test("a wall settles where what it takes in and lets through is what it sheds", () => {
  for (const [took, k, u] of [[0, 20, 0.8], [0, 294, 0.3], [SUN, 20, 0.8], [5, 90, 0.8], [1e6, 20, 0.8], [0, 20, 1e4]] as const) {
    const t = wallHeat(took, k, u);
    const [loses, gains] = [5.670374e-8 * t ** 4 + u * t, took + u * k];
    assert.ok(Math.abs(loses - gains) / (4 * 5.670374e-8 * t ** 3 + u) < 1, `${took} W/m², ${k} K, ${u}: ${t} K is not settled`);
  }
});

test("in the dark a hydrogen tank is colder than an oxygen one, and both than a cabin", () => {
  const [h2, o2, cabin] = [wallHeat(0, 20.4, 0.8), wallHeat(0, 90.2, 0.8), wallHeat(0, 294, 0.3)];
  within(h2, 18, 20.4);
  within(o2, 75, 90.2);
  within(cabin, 150, 175);
});

test("a pale coat stays cooler in the Sun than a dark one, and bare metal counts as black", () => {
  const [white, dark] = [soaksOf([0.8, 0.8, 0.8], 0), soaksOf([0.03, 0.03, 0.03], 0)];
  assert.ok(wallHeat(white * SUN, 20.4, 0.8) < wallHeat(dark * SUN, 20.4, 0.8) - 90);
  assert.equal(soaksOf([0.8, 0.8, 0.8], 1), 1);
});

test("each piece carries its part's own heat, and one with none carries nothing", () => {
  const plain = () => new BufferGeometry().setAttribute("position", new BufferAttribute(new Float32Array(9), 3));
  const [tank, vane, hull] = [plain(), plain(), plain()];
  wearHeat(tank, (i) => i / 4, { key: "t", within_k: 20, u_w_m2_k: 0.8 });
  assert.deepEqual([...tank.attributes.wall!.array].map((x) => Math.round(x * 100) / 100), [0, 20, 0.8, 0.25, 20, 0.8, 0.5, 20, 0.8]);
  wearHeat(vane, 1, { key: "v", sheds_k: 300, burning_k: 1500 });
  within(vane.attributes.sheds!.getX(0), 458, 461);
  within(vane.attributes.sheds!.getY(0), 2.8e5, 2.9e5);
  wearHeat(hull, 0.5);
  assert.deepEqual([hull.attributes.wall!.getY(2), hull.attributes.wall!.getZ(2), hull.attributes.sheds!.getX(2)], [0, 0, 0]);
});

test("an infrared camera draws a point about two pixels soft in a picture 900 high, and more than its lens alone", () => {
  within(infraredSoft() * 900, 1.5, 2.5);
  // The lens alone at f/8: an Airy disc 82 µm wide at half its height, on a picture 24 mm high.
  assert.ok(infraredSoft() > 82e-6 / 2.355 / 0.024);
});
