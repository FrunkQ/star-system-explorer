// A star's typed light on the cards: a catalogued temperature that was scaled, and a light its star's size and heat
// do not give, each say so beside the figure.
import { test } from "node:test";
import assert from "node:assert/strict";
import { sceneFromResolved, type SystemResolved } from "../src/make.ts";
import { constant } from "../src/sheet.ts";

const L_SUN = constant("L_sun");
const [SYS, STAR, WORLD] = ["u:t/sys:a", "u:t/sys:a/star:0", "u:t/sys:a/body:0"];

function read(star: object, world: object, t_k: number): SystemResolved {
  const catalogued = { evidence: "catalogued", by: "authored.set" };
  return {
    type: "system_resolved",
    system: SYS,
    source: "facts",
    facts: {
      [STAR]: { "body.kind": "star", "body.mass": 2e30, "star.luminosity": 0.5 * L_SUN },
      [WORLD]: { "body.kind": "planet", "body.mass": 6e24, "body.radius": 6.4e6, "orbit.host": STAR, "orbit.semi_major_axis": 1.5e11, "planet.surface_temperature": t_k },
    },
    evidence: { [STAR]: { "star.luminosity": { ...catalogued, ...star } }, [WORLD]: { "planet.surface_temperature": { ...catalogued, ...world } } },
    surfaces: [{ address: WORLD, kind: "solid", t_surface_now_k: t_k, speculative: false }],
    tiles: [],
    refused: [],
  };
}
const fact = (r: SystemResolved, a: string, field: string) => sceneFromResolved(r).subjects.find((s) => s.address === a)!.facts.find((f) => f.field === field)!;

test("a star whose light, size and heat disagree says both figures, and which one lights its worlds", () => {
  const f = fact(read({ size_and_heat_w: 0.4 * L_SUN }, {}, 288), STAR, "luminosity_sun");
  assert.ok(Math.abs(f.beside!.value - 0.4) < 1e-12);
  assert.match(f.beside!.says, /Stated \{now\}; its size and heat give \{other\}\. Its worlds are lit by the stated figure\./);
  assert.equal(fact(read({}, {}, 288), STAR, "luminosity_sun").beside, undefined);
});

test("a scaled temperature is worked out, and says what the catalogue gave and what changed", () => {
  const f = fact(read({}, { scaled_by: ["star"], was: 288 }, 342), WORLD, "surface_k");
  assert.deepEqual([f.source, f.value, f.beside!.value], ["derived", 342, 288]);
  assert.match(f.beside!.says, /Catalogued at \{other\}\. Scaled to \{now\} because its star's light has changed since: worked out, not measured\./);
  assert.match(fact(read({}, { scaled_by: ["star", "orbit"], was: 288 }, 342), WORLD, "surface_k").beside!.says, /its star's light and its distance from its star have changed/);
  const kept = fact(read({}, {}, 288), WORLD, "surface_k");
  assert.deepEqual([kept.source, kept.value, kept.beside], ["catalogued", 288, undefined]);
});

test("a size, heat or light that gave way is worked out, and can still be typed over", () => {
  const r = read({ evidence: "derived", by: "sse.star.luminosity" }, {}, 288);
  const f = fact(r, STAR, "luminosity_sun");
  assert.deepEqual([f.source, f.editable], ["derived", true]);
});
