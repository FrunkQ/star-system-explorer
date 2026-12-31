// How a star with a structure round it is said to look from other systems.
import { test } from "node:test";
import assert from "node:assert/strict";
import { sayLook } from "../src/built-forms.ts";
import { constant } from "../src/sheet.ts";

test("a look says how much light, and whether the eye sees any of it", () => {
  const sun = constant("L_sun");
  assert.match(sayLook({ luminosity_w: sun, temperature_k: 278 }), /^as much light as the Sun, all of it heat the eye can't see, at 278/);
  assert.match(sayLook({ luminosity_w: 0.02 * sun, temperature_k: 3000 }), /^0\.02 times the Sun's light, glowing at 3,000/);
});
