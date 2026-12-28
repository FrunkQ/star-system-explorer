// ND2d: a star drawn in the light its own air lets out (kernel `star.light_left.*`), and one whose air takes nothing.
import { test } from "node:test";
import assert from "node:assert/strict";
import { lightLeftOf, thermalColour, type LightLeft, type StarThen, type SystemScene } from "../../ui-contract/src/index.ts";
import { carriedStar, readingStar, starGiven, starKey } from "../src/live-star.ts";
import { liveFace } from "../src/star-now.ts";
import { starCss } from "../src/true-look.ts";

const LEFT: LightLeft = [0.3, 0.9, 0.4];
const dwarf = { teff_k: 6000, mass_sun: 0.6, radius_sun: 0.0125 };
const middle = (left?: LightLeft) => {
  const s = readingStar(`left:${left ?? "all"}`, { ...dwarf, light_left: left })!;
  const { face } = liveFace(s.address, s, { t: 0, clock: 0, span: 0, calm: true, px: 60 });
  const o = 4 * (face.width * (face.width >> 1) + (face.width >> 1));
  return [...face.data.slice(o, o + 3)] as [number, number, number];
};

test("a star whose air takes nothing is the colour of its glow, to the byte", () => {
  assert.equal(lightLeftOf({ "star.effective_temperature": 6000 }), undefined);
  assert.equal(thermalColour(6000, [1, 1, 1]), thermalColour(6000));
  assert.deepEqual(middle([1, 1, 1]), middle());
});

test("one whose air keeps red and blue back is drawn green, disc and dot alike", () => {
  assert.deepEqual(lightLeftOf({ "star.light_left.red": 0.3, "star.light_left.green": 0.9, "star.light_left.blue": 0.4 }), LEFT);
  const [r, g, b] = middle(LEFT);
  assert.ok(g > r + 20 && g > b + 20, `${r} ${g} ${b}`);
  const css = starCss(6000, LEFT).match(/\d+/g)!.map(Number);
  assert.ok(css[1] === 255 && css[0]! < 200 && css[2]! < 200, css.join());
});

test("each age of a look ahead brings its own, and none is carried on from the age before", () => {
  const then = (light_left?: LightLeft): StarThen => ({ address: "s", age_myr: 11000, phase: "white dwarf", mass_sun: 0.6, radius_sun: 0.0125, teff_k: 6000, ...(light_left ? { light_left } : {}) });
  const given = (t: StarThen) => starGiven({ subjects: [], star_then: t } as Pick<SystemScene, "subjects" | "star_then">, "s");
  const green = given(then(LEFT));
  const white = given(then());
  assert.notEqual(starKey("y", "s", green), starKey("y", "s", white));
  const before = carriedStar(null, "s", green)!;
  assert.deepEqual(before.left, LEFT);
  assert.equal(carriedStar(before, "s", white)!.left, undefined);
});
