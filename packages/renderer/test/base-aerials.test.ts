// A base's dishes and aerials (BM7; Alex, 27 Dec 2026: "antennas, dishes, comms panels. We need them in most bases.
// Science sites more. Surveillance/spy sites LOADS"): as many and as wide as the kernel says, clear of everything, those
// that work as one looking one way; and every dish a true bowl that fits the block it says it fills.
import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { buildOfPlan, groundReach, isSized, linkWords, linksOf, makeBase, makeFloating, makeOrbital, makeRock, placeBuild, withPower, type BuildRecipe, type MadeBase } from "../src/index.ts";
import type { BaseDesignRules, BaseLink, BaseSums, PartsPalette, StationSums } from "../../ui-contract/src/index.ts";
import { roomPieces } from "../src/room-pieces.ts";
import { roomAt } from "../src/ship-build.ts";
import { shipMesh } from "../src/ship-mesh.ts";

const read = (p: string) => JSON.parse(readFileSync(new URL(`../../../packs/${p}/pack.json`, import.meta.url), "utf8")).provides.other;
const parts = read("base-parts") as { palette: PartsPalette; designs: { id: string; made: { build: BuildRecipe } }[] };
const { palette } = parts;
const ships = read("base-ships") as { base_design: BaseDesignRules & { radio: { links: { id: string; says: string; listens?: boolean }[] } }; station_shapes: Parameters<typeof makeOrbital>[3] };
const rules = ships.base_design;
const kept = new Map(parts.designs.map((d) => [d.id, d.made.build]));

/** What the kernel says of a few people about as far from their star as Earth is. */
const SAID: Record<string, [count: number, at_once: number, dish_m: number]> = { orbit: [1, 1, 3], system: [1, 1, 4], instruments: [3, 1, 17], probes: [6, 3, 11], overhead: [8, 8, 9], traffic: [15, 1, 12] };
const linksFor = (purpose: string): BaseLink[] =>
  linksOf(rules, rules.purposes.find((p) => p.id === purpose)).map((id) => {
    const r = rules.radio.links.find((l) => l.id === id)!;
    const [count, at_once, dish_m] = SAID[id]!;
    return { id, says: r.says, listens: !!r.listens, count, at_once, dish_m, distance_m: 3e11, bits_s: 10, carries_bits_s: 10, reach_m: 3e11 };
  });
const sums = (people: number, links: BaseLink[]): BaseSums => ({ population: people, people: "human", volume_m3: 120 * people, inside_pa: 1e5, outside_pa: 0, push: "out", wall_m: 0.006, round: true, dug_in: false, allowed_dose_sv_s: 1.6e-9, power_w: 1e4 * people, loads_w: 0, source: "reactor", source_why: "dark", reactor: "fission", standoff_m: 90, radiator_m2: 0, braced: false, stores: [], blocks: {}, links });
const make = (purpose: string, people = 16, seed = 3): Promise<MadeBase> => makeBase({ name: "Test", purpose, seed, walkable: false, people }, rules, palette, sums(people, []), async (drawn) => {
  assert.deepEqual(drawn.links, linksOf(rules, rules.purposes.find((p) => p.id === purpose)));
  return sums(people, linksFor(purpose));
}, kept);
const aerials = (m: MadeBase) => m.pieces.flatMap((p) => p.recipe.parts.filter((x) => x.part.startsWith("aerial-")));

test("every purpose's links and aerials are ones the packs have", () => {
  const known = new Set(palette.parts.map((p) => p.id));
  for (const p of rules.purposes) {
    for (const id of linksOf(rules, p)) assert.ok(rules.radio.links.some((l) => l.id === id), `${p.id}: ${id}`);
    for (const a of p.aerials ?? []) assert.ok(known.has(a.part), `${p.id}: ${a.part}`);
  }
});

test("most bases have dishes and aerials, a science base more, and a listening post a great many", async () => {
  const n = Object.fromEntries(await Promise.all(["outpost", "mining", "settlement", "science", "surveillance"].map(async (p) => [p, aerials(await make(p)).length] as const)));
  for (const p of ["outpost", "mining", "settlement"]) assert.ok(n[p]! >= 4, `${p}: ${n[p]}`);
  assert.ok(n.science! > 2 * n.outpost!, JSON.stringify(n));
  assert.ok(n.surveillance! > 2 * n.science! && n.surveillance! >= 35, JSON.stringify(n));
});

test("the dishes are as many and as wide as the kernel says, clear of each other and of all that stands there", async () => {
  for (const seed of [1, 2, 3]) {
    const m = await make("surveillance", 16, seed);
    for (const l of linksFor("surveillance")) {
      const p = m.pieces.find((x) => x.id === `dishes-${l.id}`)!;
      const dishes = placeBuild(p.recipe, palette).placed;
      assert.equal(dishes.length, l.count);
      for (const [i, a] of dishes.entries()) {
        assert.ok(Math.abs(a.part.shape.radius_m - l.dish_m / 2) < 0.01);
        for (const b of dishes.slice(i + 1)) assert.ok(Math.hypot(a.y - b.y, a.z - b.z) > 1.25 * l.dish_m, `${a.key} by ${b.key}`);
      }
      // Those that work as one look one way; those that follow different things do not.
      assert.equal(new Set(dishes.map((d) => d.built.turn_deg)).size, l.at_once, l.id);
    }
    const [, ...rest] = m.pieces;
    for (const [i, a] of rest.entries()) for (const b of rest.slice(i + 1)) if (a.id.startsWith("dishes-") || b.id.startsWith("aerial-")) assert.ok(Math.hypot(a.east_m - b.east_m, a.north_m - b.north_m) > groundReach(a.recipe, palette) + groundReach(b.recipe, palette), `${a.id} by ${b.id}`);
  }
});

test("a plan changed by hand keeps its dishes where they stood, sized again", async () => {
  const m = await make("science");
  const more = linksFor("science").map((l) => (l.id === "system" ? { ...l, dish_m: 6 } : l));
  const next = withPower(m, sums(30, more), palette);
  for (const l of more) {
    const [was, now] = [m, next].map((x) => x.pieces.find((p) => p.id === `dishes-${l.id}`)!);
    assert.deepEqual([now!.east_m, now!.north_m], [was!.east_m, was!.north_m]);
    assert.ok(isSized(now!.id) && Math.abs(now!.recipe.parts[0]!.radius_m! - l.dish_m / 2) < 0.01);
  }
  assert.ok(next.pieces.some((p) => p.id === "aerial-mast-1"));
  assert.equal(withPower(m, sums(30, []), palette).pieces.filter((p) => p.id.startsWith("dishes-")).length, 0);
  assert.ok(buildOfPlan(next.plan, palette).parts.length);
});

test("a station, a mined rock and a floating base carry their dishes too", () => {
  const station: StationSums = { population: 16, living: "post", volume_m3: 800, gravity_g: 1, spin_min_radius_m: 224, spin_rpm_limit: 2, power_w: 1.6e5, solar_m2: 400, radiator_m2: 180, radiator_k: 300, mass_kg: 1, mass_given: false, rule_kg_per_m3: 150, self_gravity: false, self_gravity_m_s: 1, berths: 1, docks: [], blocks: {} };
  const o = { name: "Test", people: 16, purpose: "surveillance", seed: 3 };
  const s = sums(16, linksFor("surveillance"));
  const wanted = s.links!.reduce((t, l) => t + l.count, 0);
  for (const m of [makeOrbital(o, rules, palette, ships.station_shapes, station, s), makeRock(o, rules, palette, station, s)]) {
    const { placed, notes } = placeBuild(m.recipe!, palette);
    assert.deepEqual(notes, []);
    const dishes = placed.filter((q) => q.part.id === "dish");
    assert.equal(dishes.length, wanted);
    const boom = placed.find((q) => q.key === dishes[0]!.built.on)!;
    for (const [i, a] of dishes.entries()) {
      const mid = a.x0 + a.part.shape.length_m / 2;
      assert.ok(mid - a.part.shape.radius_m > boom.x0 - 0.5 && mid + a.part.shape.radius_m < boom.x0 + boom.part.shape.length_m + 0.5, `${a.key} on its boom`);
      for (const b of dishes.slice(i + 1)) if (a.built.clock_deg === b.built.clock_deg) assert.ok(Math.abs(mid - b.x0 - b.part.shape.length_m / 2) > a.part.shape.radius_m + b.part.shape.radius_m, `${a.key} by ${b.key}`);
      // Clear along the boom of the panels and radiators beside them.
      for (const b of placed.filter((q) => /^(array|radiator)-/.test(q.key))) assert.ok(b.x0 + b.part.shape.length_m / 2 < mid - a.part.shape.radius_m, `${a.key} by ${b.key}`);
    }
    assert.ok(m.why.some((w) => w.includes("listen for")));
  }
  const lift = { fill: "air", name: "air", asked: false, hung_kg: 1e6, lift_share: 0.3, radius_m: 40, inside_k: 294, heat_w: 0 };
  const m = makeFloating(o, rules, palette, { ...s, lift });
  const { placed, notes } = placeBuild(m.recipe!, palette);
  assert.deepEqual(notes, []);
  const [bag, up] = [placed.find((q) => q.key === "envelope")!, placed.filter((q) => q.part.id === "aerial-dish")];
  assert.equal(up.length, 8);
  for (const d of up) {
    // Its foot is in the skin, not over it or lost inside.
    const under = bag.x0 + 40 + Math.sqrt(40 ** 2 - Math.hypot(d.y - bag.y, d.z - bag.z) ** 2);
    assert.ok(d.x0 < under && under - d.x0 < 0.2 * d.part.shape.length_m + 1, `${d.key}: ${under - d.x0}`);
  }
});

test("what is said of a dish that cannot reach is how far it does", () => {
  const l = { ...linksFor("surveillance").find((x) => x.id === "traffic")! };
  assert.match(linkWords({ links: [l] })[0]!, /^15 dishes, each 12 m across, listen for .* and hear them out to 300 million km\.$/);
  assert.match(linkWords({ links: [{ ...l, count: 24, carries_bits_s: 2.5, reach_m: 1.5e11 }] })[0]!, /out to 150 million km\.$/);
  assert.match(linkWords({ links: [{ ...l, listens: false, count: 1, carries_bits_s: 5 }] })[0]!, /^One dish 12 m across talks to .*, at 50 percent/);
});

test("each aerial fits the block its part says, and every face of it looks outward or into its bowl", () => {
  for (const id of ["aerial-dish", "aerial-mast", "aerial-panels", "aerial-radome"]) {
    const { placed } = placeBuild({ format: "sse.build/1", name: id, parts: [{ key: "a", part: id, turn_deg: 40 }] }, palette);
    const q = placed[0]!;
    const pieces = roomPieces(roomAt(q), [], "crew", id);
    assert.ok(pieces.length > 10);
    const s = q.part.shape;
    for (const p of pieces) {
      assert.ok(p.x1 > p.x0 && p.x0 > q.x0 - 0.05 * s.length_m && p.x1 < q.x0 + 1.06 * s.length_m, `${id}: ${p.x0} to ${p.x1}`);
      if (!p.aimed) continue;
      const l = Math.hypot(...p.aimed.dir);
      assert.ok(Math.abs(l - 1) < 1e-9);
      // Drawn alone, it fills the block it gives and no more.
      const mesh = shipMesh({ pieces: [p] }, { segments: 24, panel_m: 1 });
      for (const b of Object.values(mesh.surfaces)) {
        const at = (from: Float32Array, i: number) => [from[3 * i]!, from[3 * i + 1]!, from[3 * i + 2]!] as const;
        for (let i = 0; i < b.positions.length / 3; i++) {
          const v = at(b.positions, i);
          assert.ok(v[0] > p.x0 - 0.06 * p.r1 - 1e-4 && v[0] < p.x1 + 0.06 * p.r1 + 1e-4);
          assert.ok(Math.hypot(v[1] - p.y, v[2] - p.z) < 1.06 * p.r1 + 1e-4);
        }
        // Each face is wound the way its light falls.
        for (let i = 0; i < b.indices.length; i += 3) {
          const [u, v, w] = [0, 1, 2].map((k) => at(b.positions, b.indices[i + k]!)) as [readonly number[], readonly number[], readonly number[]];
          const [e, f] = [u.map((x, k) => v[k]! - x), u.map((x, k) => w[k]! - x)] as [number[], number[]];
          const n = [e[1]! * f[2]! - e[2]! * f[1]!, e[2]! * f[0]! - e[0]! * f[2]!, e[0]! * f[1]! - e[1]! * f[0]!];
          const m = [0, 1, 2].map((k) => at(b.normals, b.indices[i]!)[k]! + at(b.normals, b.indices[i + 1]!)[k]! + at(b.normals, b.indices[i + 2]!)[k]!);
          assert.ok(n[0]! * m[0]! + n[1]! * m[1]! + n[2]! * m[2]! > -1e-6, `${id}: a face wound inside out`);
        }
      }
    }
  }
});
