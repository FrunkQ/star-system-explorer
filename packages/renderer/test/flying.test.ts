// The small craft one flies by hand (GV3; scripts/spaceflight/flying_vehicles.py): each stands on its feet, wears a shape the
// form check takes, has blades that turn or wings that beat, and is flown by the hand as fly.ts says.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Box3 } from "three";
import { airDensity, builtModel, canFly, columnsHit, columnsOf, flyFigures, flyLeft, groundedWords, placeBuild, startFly, stepFly, type FlyKeys, type FlyLimits, type FlyState, type FlyWorld } from "../src/index.ts";
import { movedBy, movingOf } from "../src/ground-built.ts";
import { Library, readLooks } from "../src/materials/library.ts";
import { checkForm, formPieces } from "../src/part-form.ts";

const read = (p: string) => JSON.parse(readFileSync(new URL(`../../../${p}`, import.meta.url), "utf8"));
const LIB = new Library(readLooks(read("packs/base-ships/pack.json").provides.other));
const packs = ["packs/base-parts", "packs/space-opera", "store-packs/another-bug-hunt", "store-packs/starship-to-mars-craft", "store-packs/for-all-mankind-parts"].map((p) => read(`${p}/pack.json`).provides.other);
const palette = { ...packs[0].palette, parts: packs.flatMap((p) => p.palette?.parts ?? []) };
const all = packs.flatMap((p) => p.designs);
const parked = packs.flatMap((p) => p.base_vehicles);
const FLYERS = { heron: 1, strekoza: 2, bat: 2, flea: 0, bee: 2, "so.gannet": 2, "so.cricket": 0, "fan.starship-to-mars-craft.cranefly": 4, "fan.another-bug-hunt.kingfisher": 2, "fan.for-all-mankind-parts.grasshopper": 0 };
const design = (id: string) => all.find((d) => d.id === id);

for (const [id, blades] of Object.entries(FLYERS))
  test(`${id}: its shape, its feet and what moves on it`, () => {
    const d = design(id);
    assert.ok(d, `${id} is in a pack`);
    for (const row of d.made.build.parts) {
      const p = palette.parts.find((x: { id: string }) => x.id === row.part);
      assert.deepEqual(checkForm(p.form), [], p.id);
      const [box, pieces] = [new Box3(), formPieces(p.form, p.shape, 36)];
      for (const q of pieces) (q.geometry.computeBoundingBox(), box.union(q.geometry.boundingBox!));
      assert.ok(box.max.x - box.min.x > 0.85 * p.shape.length_m, `${p.id} is drawn as long as it says`);
      assert.ok(pieces.reduce((n, q) => n + q.geometry.attributes.position!.count, 0) / 3 <= 9000, p.id);
    }
    const m = builtModel(d.made.build, palette, {}, 28, { forms: LIB })!;
    assert.equal(m.wheels?.length, 4, "it stands on four feet");
    assert.equal(m.flies, true);
    const { placed } = placeBuild(d.made.build, palette);
    const moving = placed.map(movingOf).filter((q) => q);
    assert.equal(moving.length, blades + (id === "heron" ? 1 : 0));
    assert.equal(!!m.formed?.some((f) => f.moves), moving.length > 0, "what moves is drawn apart from what does not");
    for (const q of moving) if (q!.how === "turns") assert.ok(Math.abs(q!.about[2]) > 0.99 || id === "heron", "a rotor's shaft stands up");
    // What a base keeps clear for it holds all of it.
    const room = parked.find((v) => v.id === id).size_m;
    assert.ok(room[0] >= 0.9 * (m.bounds[1][0] - m.bounds[0][0]) && room[1] >= 0.85 * (m.bounds[1][1] - m.bounds[0][1]), `${id} is ${[0, 1].map((k) => m.bounds[1][k]! - m.bounds[0][k]!)}, its room ${room}`);
  });

test("both wings of an ornithopter rise together", () => {
  const { placed } = placeBuild(design("bat").made.build, palette);
  const [l, r] = placed.map(movingOf).filter((q) => q);
  assert.ok(l!.how === "beats" && r!.how === "beats");
  // One is hinged on the left and turns one way, the other on the right and turns the other: at a quarter beat both are up.
  assert.ok(l!.at[1] * movedBy(l!, 0.2) > 0 && r!.at[1] * movedBy(r!, 0.2) > 0);
});

const MOON: FlyWorld = { gravity: 1.62, air_density: 0, air_pressure: 0 };
const flea = flyFigures(placeBuild(design("flea").made.build, palette).placed)!;
const MASS = 260;
// As sse.base.small-flight answers for it (its own golden cases hold the sums).
const L: FlyLimits = { weight: MASS * 1.62, most_lift: 1300, hover_power: 0, level_push: 0.6, top_speed: 20, climb_speed: 8, jet_burn: (MASS * 1.62) / 2300 } as FlyLimits;
const KEYS: FlyKeys = { go: 0, turn: 0, brake: false, rise: 0 };
const flat = { heightAt: () => 0, blocked: () => false, lands: () => true };
const fly = (s: FlyState, keys: Partial<FlyKeys>, seconds: number, g = flat, limits = L) => {
  for (let t = 0; t < seconds; t += 1 / 30) s = stepFly(s, { ...KEYS, ...keys }, flea, limits, MASS, MOON, g, 1 / 30);
  return s;
};

test("up leaves the ground, letting go hangs there, forward goes and down lands", () => {
  let s = fly(startFly(0, 0, 0, 90), {}, 1);
  assert.equal(s.aloft, false);
  s = fly(s, { rise: 1 }, 4);
  assert.ok(s.aloft && s.z > 10, `${s.z} m up`);
  s = fly(s, {}, 10);
  const z = s.z;
  s = fly(s, {}, 5);
  assert.ok(Math.abs(s.z - z) < 0.1 && Math.abs(s.speed) < 0.1, "it hangs still");
  s = fly(s, { go: 1 }, 10);
  assert.ok(s.x > 45 && Math.abs(s.y) < 1, `it flew east: ${s.x}, ${s.y}`);
  s = fly(fly(s, {}, 25), { rise: -1 }, 40);
  assert.ok(!s.aloft && s.z === 0, "it is down");
  assert.ok(s.burnt_kg > 0 && flyLeft(s, flea) < 1);
});

test("it climbs by itself over a hill ahead and stops at a cliff it cannot clear", () => {
  const hill = { ...flat, heightAt: (x: number) => 40 * Math.exp(-(((x - 300) / 80) ** 2)) };
  let s = fly(startFly(0, 0, 0, 90), { rise: 1 }, 2, hill);
  let least = Infinity;
  for (let t = 0; t < 40; t += 1 / 30) ((s = fly(s, { go: 1 }, 1 / 60, hill)), (least = Math.min(least, s.z - hill.heightAt(s.x))));
  assert.ok(s.x > 400 && least > 0, `past it at ${s.x} m, never nearer than ${least} m`);
  const cliff = { ...flat, heightAt: (x: number) => (x > 200 ? 400 : 0) };
  s = fly(fly(startFly(0, 0, 0, 90), { rise: 1 }, 2, cliff), { go: 1 }, 25, cliff);
  assert.ok(s.x < 201 && s.held === "blocked" || s.z > 399, `${s.x} ${s.z} ${s.held}`);
});

test("it will not settle on water, nor leave the ground where it cannot lift itself", () => {
  const sea = { ...flat, lands: () => false };
  let s = fly(startFly(0, 0, 0, 90), { rise: 1 }, 3, sea);
  s = fly(s, { rise: -1 }, 30, sea);
  assert.ok(s.aloft && s.z > 1 && s.held === "wet");
  const heavy = { ...L, most_lift: 0.9 * L.weight };
  assert.equal(canFly(heavy), false);
  s = fly(startFly(0, 0, 0, 90), { rise: 1 }, 3, flat, heavy);
  assert.ok(!s.aloft && s.held === "thin");
  assert.match(groundedWords(flea, heavy, MOON), /\w/);
});

test("on the last of its fuel it comes down gently by itself", () => {
  let s = fly(startFly(0, 0, 0, 90), { rise: 1 }, 5);
  s = { ...s, burnt_kg: flea.fuel_kg * 0.97 };
  s = fly(s, { rise: 1 }, 60);
  assert.ok(!s.aloft && s.z === 0);
});

test("a building is as high as it stands over each square of ground", () => {
  const p = [0, 0, 0, 10, 0, 0, 10, 0, 6, 0, 0, 0, 10, 0, 6, 0, 0, 6];
  const c = columnsOf({ positions: new Float32Array(p), indices: undefined as never }, { origin: [0, 0, 0], axes: [[1, 0, 0], [0, 1, 0], [0, 0, 1]] } as never);
  assert.ok(columnsHit(c, [[5, 0.1]], 3) && !columnsHit(c, [[5, 0.1]], 7) && !columnsHit(c, [[5, 3]], 3));
});

test("one that climbs slowly leaves the ground all the same, and air weighs what it does", () => {
  const slow = fly(startFly(0, 0, 0, 0), { rise: 1 }, 5, flat, { ...L, climb_speed: 0.6 } as FlyLimits);
  assert.ok(slow.aloft && slow.z > 1.5, `${slow.z} m up`);
  assert.ok(Math.abs(airDensity(101325, 28.97, 288.15) - 1.225) < 0.001, "the Earth's at sea level");
  assert.equal(airDensity(0, 0, 220), 0);
});
