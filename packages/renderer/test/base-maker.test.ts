// The base maker (BM1): the same people and seed give the same base; nothing overlaps; every room can be reached; a base
// under no air is one joined thing with two ways out; the roads keep off the rooms; and a base put together by hand is
// the same kind of thing.
import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { TOWN, buildOfPlan, builtModel, cellsOf, coveredBy, digReach, fits, groundReach, joinsOf, loadsOf, makeBase, makeFloating, makeOrbital, makeRock, nearestWorn, placeBuild, planOfBuild, restyled, roomChanged, routeWays, shellOf, smallPicture, standBuilt, storeWords, styleFor, withoutRoom, withPiece, withPower, withRoom, wornGround, type BaseOrder, type BasePlan, type BuildRecipe, type MadeBase } from "../src/index.ts";
import { pitVolume, rockLength, rockMesh, rockReach, type RockShape } from "../src/mined-rock.ts";
import type { BaseDesignRules, BaseSums, PartsPalette, StationSums } from "../../ui-contract/src/index.ts";

const read = (p: string) => JSON.parse(readFileSync(new URL(`../../../packs/${p}/pack.json`, import.meta.url), "utf8")).provides.other;
const parts = read("base-parts") as { palette: PartsPalette; designs: { id: string; made: { build: BuildRecipe } }[] };
const ships = read("base-ships") as { base_design: BaseDesignRules; station_shapes: Parameters<typeof makeOrbital>[3] };
const { palette } = parts;
const rules = ships.base_design;
const kept = new Map(parts.designs.map((d) => [d.id, d.made.build]));
const byId = new Map(palette.parts.map((p) => [p.id, p]));

const each = rules.people[0]!.m3_per_person;
const sums = (people: number, more: Partial<BaseSums>): BaseSums => ({ population: people, people: "human", volume_m3: each * people, inside_pa: 1e5, round: false, dug_in: false, allowed_dose_sv_s: 1.6e-9, power_w: 1e4 * people, source: "solar", source_why: "sun", panels_m2: 100 * people, radiator_m2: 0, braced: false, stores: [], blocks: {}, ...more });
const MOON: Partial<BaseSums> = { push: "out", outside_pa: 0, wall_m: 0.006, round: true, cover_m: 2.3, source: "reactor", source_why: "long_night", standoff_m: 90, panels_m2: undefined };
const MILD: Partial<BaseSums> = { push: "even", outside_pa: 1e5 };
const make = (o: Partial<BaseOrder> & { people: number }, s: Partial<BaseSums>): Promise<MadeBase> => {
  const t = sums(o.people, s);
  return makeBase({ name: "Test", purpose: "outpost", seed: 1, walkable: s === MILD, ...o }, rules, palette, t, async () => t, kept);
};
const cellsTaken = (p: BasePlan) => p.rooms.flatMap((r) => coveredBy(r, byId.get(r.part)!).map(String));
function reached(p: BasePlan, from: string): Set<string> {
  const j = joinsOf(p, palette);
  const seen = new Set([from]);
  for (const k of seen) for (const n of j.get(k) ?? []) seen.add(n);
  return seen;
}

test("the same order gives the same base, and another seed another", async () => {
  const a = await make({ people: 24 }, MILD);
  assert.deepEqual(await make({ people: 24 }, MILD), a);
  assert.notDeepEqual((await make({ people: 24, seed: 2 }, MILD)).plan.rooms, a.plan.rooms);
});

test("no two blocks share a cell, command comes first, and everyone has a bed", async () => {
  for (const [people, seed] of [[4, 1], [24, 2], [80, 3], [200, 4]] as const)
    for (const world of [MOON, MILD]) {
      const m = await make({ people, seed }, world);
      const c = cellsTaken(m.plan);
      assert.equal(new Set(c).size, c.length, `${people} people, seed ${seed}`);
      assert.equal(m.plan.rooms[0]!.part, "room-command");
      assert.ok(m.beds >= people, `${m.beds} beds for ${people}`);
      assert.ok(m.volume_m3 >= each * people);
    }
});

test("where nobody can step outside, every block is joined, and there are two airlocks that open on clear ground", async () => {
  for (const seed of [1, 2, 3, 4, 5, 6]) {
    const m = await make({ people: 30, seed }, MOON);
    assert.equal(reached(m.plan, m.plan.rooms[0]!.key).size, m.plan.rooms.length, `seed ${seed}`);
    assert.ok(m.plan.rooms.filter((r) => r.part === "room-airlock").length >= 2);
    const taken = new Set(cellsTaken(m.plan));
    for (const r of m.plan.rooms.filter((x) => x.part === "room-airlock" || x.part === "room-garage")) {
      const [de, dn] = ([[0, -1], [-1, 0], [0, 1], [1, 0]] as const)[(r.turn / 90) as 0 | 1 | 2 | 3];
      const [w, h] = cellsOf(byId.get(r.part)!, r.turn);
      const ahead = [Math.floor(r.e + de * (w / 2 + 0.5)), Math.floor(r.n + dn * (h / 2 + 0.5))];
      assert.ok(!taken.has(String(ahead)), `${r.key} opens on a wall, seed ${seed}`);
    }
    // The soil goes over the rooms people live in, not over the doors.
    assert.ok(m.plan.rooms.filter((r) => r.part === "room-quarters").every((r) => r.cover_m === 2.3));
    assert.ok(m.plan.rooms.filter((r) => r.part === "room-airlock").every((r) => r.cover_m === undefined));
  }
});

test("where people can walk about, some buildings stand alone with a door of their own", async () => {
  let alone = 0;
  for (const seed of [1, 2, 3, 4]) {
    const m = await make({ people: 40, seed }, MILD);
    const main = reached(m.plan, m.plan.rooms[0]!.key);
    const seen = new Set(main);
    // Each group that stands apart has a way in of its own.
    for (const r of m.plan.rooms) {
      if (seen.has(r.key)) continue;
      const group = reached(m.plan, r.key);
      for (const k of group) seen.add(k);
      alone++;
      assert.ok(m.plan.rooms.some((x) => group.has(x.key) && (x.opening === "door" || x.part === "room-airlock" || byId.get(x.part)!.shape.opening === "gate")), `seed ${seed}: ${[...group]}`);
    }
  }
  assert.ok(alone > 2);
});

test("what stands apart is clear of the base, the reactor as far as the kernel says, and the roads go round the rooms", async () => {
  const m = await make({ people: 60, purpose: "port", seed: 3 }, MOON);
  const reactor = m.pieces.find((p) => p.id === "reactor")!;
  assert.ok(Math.hypot(reactor.east_m, reactor.north_m) >= 90);
  const pads = m.pieces.filter((p) => p.id.startsWith("pad-"));
  assert.deepEqual(pads.map((p) => p.recipe.parts.find((b) => b.part === "pad-marking")?.number), [1, 2], "each pad has its own number on it");
  assert.ok(m.plan.ways.some((w) => w.kind === "road"));
  const root = m.plan.rooms[0]!;
  const rooms = m.plan.rooms.flatMap((r) => coveredBy(r, byId.get(r.part)!)).map(([x, y]) => [(x + 0.5 - root.e) * m.plan.cell_m, (y + 0.5 - root.n) * m.plan.cell_m] as const);
  let inside = 0;
  for (const w of m.plan.ways)
    for (let i = 1; i < w.points.length; i++) {
      const [a, b] = [w.points[i - 1]!, w.points[i]!];
      const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]));
      for (let k = 0; k <= n; k++) if (rooms.some(([x, y]) => Math.max(Math.abs(a[0] + ((b[0] - a[0]) * k) / n - x), Math.abs(a[1] + ((b[1] - a[1]) * k) / n - y)) < m.plan.cell_m / 2)) inside++;
    }
  assert.equal(inside, 0);
});

test("a way goes round what stands there, and a second one joins the first", () => {
  const [w] = routeWays([{ from: [-60, 0], to: [60, 0], kind: "track" }], [{ x: 0, y: 0, r: 20 }]);
  for (let i = 1; i < w!.points.length; i++) {
    const [a, b] = [w!.points[i - 1]!, w!.points[i]!];
    for (let k = 0; k <= 20; k++) assert.ok(Math.hypot(a[0] + ((b[0] - a[0]) * k) / 20, a[1] + ((b[1] - a[1]) * k) / 20) > 20);
  }
  const two = routeWays([{ from: [0, 0], to: [100, 0], kind: "road" }, { from: [0, 20], to: [100, 10], kind: "path" }], []);
  const path = two.filter((x) => x.kind === "path").reduce((t, x) => t + x.points.slice(1).reduce((s, p, i) => s + Math.hypot(p[0] - x.points[i]![0], p[1] - x.points[i]![1]), 0), 0);
  assert.ok(path < 60, `${path} m of new path`);
});

test("the ground wears where the ways are laid, and draws the nearest where there are many", async () => {
  const m = await make({ people: 120, purpose: "settlement", seed: 5 }, MILD);
  const ends = m.pieces.map((p) => ({ at_m: [p.east_m, p.north_m] as [number, number], radius_m: 14, ...(p.recipe.ways ? { ways: p.recipe.ways } : {}) }));
  const worn = wornGround(ends);
  const laid = m.plan.ways.reduce((n, w) => n + w.points.length - 1, 0);
  assert.ok(worn.length >= laid);
  assert.equal(worn.filter((s) => s.ruts).length, m.plan.ways.filter((w) => w.kind === "track").reduce((n, w) => n + w.points.length - 1, 0));
  const near = nearestWorn(worn, 0, 0);
  assert.ok(near.length <= 24);
});

test("a style is picked for the spot: under no air it is one that holds its air or is dug in, and never the strange one unasked", () => {
  const styles = palette.room_styles!;
  for (let seed = 1; seed < 60; seed++) {
    const s = styleFor(styles, { name: "", people: 20, purpose: "science", seed, walkable: false }, sums(20, MOON))!;
    assert.ok(s.suits!.includes("round") || s.suits!.includes("dose"), s.id);
    assert.ok(!s.suits!.includes("strange"), s.id);
  }
  assert.ok(new Set(Array.from({ length: 60 }, (_, seed) => styleFor(styles, { name: "", people: 20, purpose: "outpost", seed, walkable: true }, sums(20, MILD))!.id)).size >= 4);
});

test("a base is built block by block by hand: the round-ended, garage and passage layout on its grid, in any style, and back again", () => {
  // The layout of the picture the table asked for, from one block: a command hall, three passages behind it, a garage,
  // homes to the west, a round room and a long hall to the east.
  let plan: BasePlan = { name: "By hand", cell_m: 3.6, rooms: [{ key: "hub", part: "room-command", e: 0.5, n: 0.5, turn: 0 }], rest: [], ways: [] };
  const put = (part: string, e: number, n: number, turn = 0) => {
    assert.ok(fits(plan, { key: "", part, e, n, turn }, palette), `${part} fits at ${e}, ${n}`);
    plan = withRoom(plan, { part, e, n, turn }).plan;
  };
  put("room-airlock", 0.5, -2.5);
  put("room-cell", 0.5, 2.5);
  put("room-passage-3", -1.5, 2.5, 90);
  put("room-passage-3", 2.5, 2.5, 90);
  put("room-garage", -2.5, 4.5, 90);
  put("room-bay-end", -4, 2, 270);
  put("room-passage-2", -2.5, 1);
  put("room-quarters", -3.5, -1.5);
  put("room-cell", 1.5, 3.5);
  put("room-rotunda", 1.5, 5.5);
  put("room-mess", 5.5, 3);
  put("room-cell", 2.5, -0.5);
  put("room-bay-end", 4, -1, 90);
  assert.equal(reached(plan, "hub").size, plan.rooms.length);
  assert.ok(!fits(plan, { key: "", part: "room-lab", e: 0.5, n: 1.5, turn: 0 }, palette), "no block goes where one stands");
  const build = buildOfPlan(plan, palette);
  assert.deepEqual(placeBuild(build, palette).notes, []);
  const back = planOfBuild(JSON.parse(JSON.stringify(build)), palette)!;
  assert.deepEqual(back.rooms, plan.rooms);
  for (const s of palette.room_styles!) assert.ok(builtModel(buildOfPlan(restyled(plan, null, s), palette), palette)!.indices.length > 1000, s.id);
  // The parts pack's own modular base opens on the same plan.
  assert.equal(planOfBuild(kept.get("modular-base")!, palette)!.rooms.length, 14);
  assert.equal(planOfBuild(kept.get("kittiwake")!, palette), null);
});

test("moving or losing the first block leaves the ways where they lay", () => {
  let plan: BasePlan = { name: "", cell_m: 3, rooms: [{ key: "a", part: "room-command", e: 0.5, n: 0.5, turn: 0 }, { key: "b", part: "room-lab", e: 3.5, n: 0.5, turn: 0 }], rest: [{ key: "lamp", part: "floodlight", on: "a", place: "front" }], ways: [{ kind: "path", points: [[0, 0], [30, 0]] }] };
  plan = roomChanged(plan, "a", { e: 0.5, n: -5.5 });
  assert.deepEqual(plan.ways[0]!.points[0], [0, 18]);
  plan = withoutRoom(plan, "a");
  assert.deepEqual([plan.rooms.length, plan.rest.length], [1, 0]);
  assert.deepEqual(plan.ways[0]!.points[0], [-9, 0]);
  assert.ok(shellOf(plan, palette).shell_m2 > 100);
});

test("nobody at all: a pad, a light and nothing else", async () => {
  const m = await make({ people: 0 }, MILD);
  assert.deepEqual([m.pieces.length, m.plan.rooms.length], [2, 0]);
});

const orbit = (people: number, more: Partial<StationSums> = {}): StationSums => ({ population: people, living: "post", volume_m3: 50 * people, gravity_g: 1, spin_min_radius_m: 224, spin_rpm_limit: 2, power_w: 1e4 * people, solar_m2: 24 * people, radiator_m2: 11 * people, radiator_k: 300, mass_kg: 1, mass_given: false, rule_kg_per_m3: 150, self_gravity: false, self_gravity_m_s: 1, berths: 1, docks: [], blocks: {}, ...more });

test("in orbit: a few people weightless, more swung round where they can stand, a town in the station builder's shapes", () => {
  const go = (people: number, seed = 1) => makeOrbital({ name: "Test", people, purpose: "outpost", seed }, rules, palette, ships.station_shapes, orbit(people), { source: "solar", source_why: "sun" });
  for (const people of [2, 6, 14, 30, 100, 400]) {
    const m = go(people, people);
    const { placed, notes } = placeBuild(m.recipe!, palette);
    assert.deepEqual(notes, [], `${people} people`);
    const area = placed.filter((q) => q.part.kind === "solar").reduce((t, q) => t + (q.part.figures.area_m2?.v ?? 0), 0);
    assert.ok(Math.abs(area / (24 * people) - 1) < 0.02, `${area} m2 of panels for ${people}`);
    const cans = placed.filter((q) => q.part.kind === "habitat" || q.part.kind === "bay");
    assert.ok(cans.reduce((t, q) => t + (q.part.figures.volume_m3?.v ?? 0), 0) >= 50 * people);
    const far = Math.max(...cans.map((q) => Math.hypot(q.y, q.z)));
    assert.ok(people < 20 ? far < 40 : Math.abs(far - 224) < 2, `${people} people at ${far} m`);
    // Balanced: as many cans on one arm as on the one across from it, give or take one.
    if (people >= 20) assert.ok(cans.filter((q) => q.z > 100).length >= 1 && Math.abs(cans.filter((q) => q.z > 100).length - cans.filter((q) => q.z < -100).length) <= 1);
  }
  const town = go(5000);
  assert.equal(town.recipe, null);
  assert.equal(ships.station_shapes[town.station!.shape]!.place, "space");
});

test("the small picture draws it, sky and ground round it", async () => {
  const m = await make({ people: 12 }, MILD);
  const models = m.pieces.map((p) => ({ model: builtModel(p.recipe, palette)!, east_m: p.east_m, north_m: p.north_m }));
  const px = smallPicture({ models, ways: m.plan.ways, ground: [0.1, 0.1, 0.1], sky: [0, 0, 0] }, 160, 100);
  const shades = new Set<number>();
  for (let i = 0; i < px.length; i += 4) shades.add((px[i]! << 16) | (px[i + 1]! << 8) | px[i + 2]!);
  assert.ok(shades.size > 40);
  assert.equal(px[3], 255);
});

test("strange looks grow over every block, the same each time, and leave the ways in clear", () => {
  const strange = palette.room_styles!.filter((s) => s.masses?.length);
  assert.ok(strange.length >= 8, `${strange.length} looks made of masses`);
  for (const s of strange) {
    const lock: BuildRecipe = { format: "sse.build/1", name: "Lock", parts: [{ key: "lock", part: "room-airlock", style: s.id }] };
    const a = placeBuild(lock, palette);
    assert.deepEqual(placeBuild(lock, palette).placed, a.placed);
    const plain = builtModel({ ...lock, parts: [{ key: "lock", part: "room-airlock" }] }, palette)!;
    const grown = builtModel(lock, palette)!;
    assert.notEqual(grown.indices.length, plain.indices.length, `${s.id} changes nothing`);
    for (const v of grown.positions) assert.ok(Number.isFinite(v), s.id);
    // Its door looks south: nothing stands in the way out, a person's height up and room for shoulders.
    const cell = byId.get("room-airlock")!.shape;
    const south = -(cell.span_m ?? 2 * cell.radius_m) / 2;
    for (let i = 0; i < grown.positions.length; i += 3) {
      const [up, y, z] = [grown.positions[i]!, grown.positions[i + 1]!, grown.positions[i + 2]!];
      assert.ok(!(up > 0.6 && up < 1.8 && Math.abs(y) < 0.6 && z < south - 0.6 && z > south - 3), `${s.id} stands in its own door at ${[up, y, z].map((n) => n.toFixed(2))}`);
    }
  }
});

test("a hideout looks thrown together, with a wreck and a scrap yard by it, whatever the ground", async () => {
  for (const world of [MOON, MILD]) {
    const m = await make({ people: 20, purpose: "hideout" }, world);
    assert.equal(m.style?.id, "salvage");
    assert.deepEqual(["hulk", "scrap-yard"].filter((k) => !m.pieces.some((p) => p.id === k)), []);
  }
});

test("its power is what the kernel sized: panels, a reactor of either kind, or both, asked with what was drawn", async () => {
  let drawn: { shell_m2: number; loads: Record<string, number> } | null = null;
  const t = sums(24, MILD);
  const m = await makeBase({ name: "Test", purpose: "outpost", seed: 1, walkable: true, people: 24 }, rules, palette, t, async (d) => ((drawn = d), { ...t, source: "both", source_why: "asked", reactor: "fusion", standoff_m: 60 }), kept);
  assert.deepEqual(drawn!.loads, loadsOf(m.plan, m.pieces));
  assert.equal(drawn!.loads["landing-pad"], 1);
  assert.equal(drawn!.loads.command, 1);
  assert.ok(m.pieces.some((p) => p.id === "solar"));
  assert.equal(m.pieces.find((p) => p.id === "reactor")!.recipe.parts[0]!.part, "room-fusion");
  assert.match(m.why.join(" "), /fusion/);
});

test("a base changed by hand has its power sized again: what stands stays, and what is not wanted goes with its way", async () => {
  const m = await make({ people: 24 }, MILD);
  const solar = m.pieces.find((p) => p.id === "solar")!;
  const more = withPower(m, sums(24, { ...MILD, panels_m2: 2500 }), palette);
  const now = more.pieces.find((p) => p.id === "solar")!;
  assert.ok(now.recipe.parts.length > solar.recipe.parts.length);
  assert.deepEqual([now.east_m, now.north_m], [solar.east_m, solar.north_m]);
  assert.equal(more.plan.ways.length, m.plan.ways.length);

  const nuclear = withPower(m, sums(24, { ...MILD, source: "reactor", source_why: "asked", reactor: "fission", panels_m2: undefined, standoff_m: 60 }), palette);
  assert.ok(!nuclear.pieces.some((p) => p.id === "solar"));
  const reactor = nuclear.pieces.find((p) => p.id === "reactor")!;
  const ends = nuclear.plan.ways.map((w) => w.points.at(-1)!);
  assert.ok(ends.some((e) => Math.hypot(e[0] - reactor.east_m, e[1] - reactor.north_m) < 8), "a way to it");
  assert.ok(!ends.some((e) => Math.hypot(e[0] - solar.east_m, e[1] - solar.north_m) < 8), "no way to panels that are gone");
  // Asking for the same twice changes nothing more.
  assert.deepEqual(withPower({ ...m, ...nuclear }, sums(24, { ...MILD, source: "reactor", source_why: "asked", reactor: "fission", panels_m2: undefined, standoff_m: 60 }), palette), nuclear);
});

test("another thing stood by a base has a place and a name of its own", async () => {
  const m = await make({ people: 12 }, MILD);
  const pad = kept.get("landing-pad")!;
  const once = withPiece(m, "landing-pad", pad, palette);
  const twice = withPiece({ ...m, pieces: once }, "landing-pad", pad, palette);
  const [a, b] = twice.slice(-2);
  assert.notEqual(a!.id, b!.id);
  for (const p of twice.slice(1)) for (const q of twice.slice(1)) if (p !== q) assert.ok(Math.hypot(p.east_m - q.east_m, p.north_m - q.north_m) > 8, `${p.id} on ${q.id}`);
});

const stored = (id: string, from: "outside" | "made" | "kept", count: number, each_m3: number) => ({ id, from, ...(id === "fuel" ? {} : { days: 180 }), mass_kg: each_m3 * 100, count, each_kg: each_m3 * 40, each_m3, indoors: id === "food" });
test("tanks stand apart all round it, in its own style, as big as the kernel asks; a port's fuel dwarfs the rest", async () => {
  const STORES = { stores: [stored("air", "kept", 4, 60), stored("water", "kept", 4, 20), stored("food", "kept", 4, 5), stored("fuel", "kept", 4, 3700)] };
  const m = await make({ people: 60, purpose: "port", seed: 3 }, { ...MOON, ...STORES });
  const farms = m.pieces.filter((p) => p.id.startsWith("tanks-"));
  const fuel = m.pieces.filter((p) => p.id.startsWith("fuel-"));
  assert.deepEqual([farms.length, fuel.length], [4, 4]);
  // On every side: no two within a quarter turn less a little of each other.
  const ways = farms.map((p) => Math.atan2(p.east_m, p.north_m)).sort((a, b) => a - b);
  ways.forEach((a, i) => assert.ok((((ways[(i + 1) % 4]! - a) % 6.283) + 6.283) % 6.283 > 0.6, `${ways}`));
  const [air, water] = [0, 1].map((i) => farms[0]!.recipe.parts[i]!);
  assert.equal(air!.style, m.style!.id);
  assert.ok(Math.abs(Math.PI * air!.radius_m! ** 2 * air!.length_m! - 60) < 1.5);
  assert.ok(water!.length_m! < air!.length_m!);
  const big = fuel[0]!.recipe.parts[0]!;
  assert.ok(big.radius_m! > 8 && big.length_m! > 14, `${big.radius_m} by ${big.length_m}`);
  // Every foot is on one level, and every style can draw one.
  for (const st of palette.room_styles!) {
    const model = builtModel({ ...farms[0]!.recipe, parts: farms[0]!.recipe.parts.map((p) => ({ ...p, style: st.id })) }, palette)!;
    assert.ok(Math.abs(model.bounds[0][0]) < 0.02, `${st.id} ${model.bounds[0][0]}`);
  }
  assert.ok(m.why.some((w) => w.startsWith("Air and water cannot be had here")));
  // Changed by hand, the tanks keep their places and take their new size.
  const again = withPower(m, sums(60, { ...MOON, stores: STORES.stores.map((x) => ({ ...x, each_m3: x.each_m3 / 2 })) }), palette);
  const now = again.pieces.find((p) => p.id === "fuel-1")!;
  assert.deepEqual([now.east_m, now.north_m], [fuel[0]!.east_m, fuel[0]!.north_m]);
  assert.ok(now.recipe.parts[0]!.radius_m! < big.radius_m!);
});

test("a base has its waste recycling, away from the beds, and where a hit could be the end of it two stores and two plants far apart", async () => {
  const m = await make({ people: 30, seed: 5 }, MOON);
  const of = (part: string) => m.plan.rooms.filter((r) => r.part === part);
  assert.equal(of("room-recycler").length, 1);
  for (const part of ["room-stores", "room-plant"]) {
    const [a, b] = of(part);
    assert.ok(b && Math.hypot(a!.e - b.e, a!.n - b.n) > 4, part);
  }
});

/** What a works has won, as the kernel gives it (its own test holds the sums). */
const won = (id: string, keep: string, each_m3: number, count: number) => ({ id, from: "won" as const, keep, days: 5, mass_kg: 1e6, count, each_kg: 1e6 / count, each_m3, indoors: false });

test("gas, liquid and ore each stand in stores of their own kind, clear of everything else", async () => {
  for (const [purpose, w, part] of [["gas", won("gas", "pressure", 900, 17), "room-ball"], ["refinery", won("liquid", "tall", 3000, 9), "room-tank"], ["mining", won("ore", "silo", 1500, 10), "room-silo"]] as const) {
    const m = await make({ people: 40, purpose }, { ...MOON, stores: [w] });
    const stores = m.pieces.filter((p) => p.id.startsWith("ware-"));
    const drawn = stores.flatMap((p) => p.recipe.parts.filter((b) => b.part === part));
    assert.equal(drawn.length, w.count, purpose);
    // Its works stand there too, and nothing stands in anything else.
    assert.ok(m.pieces.some((p) => p.id.startsWith("works-")), purpose);
    const apart = m.pieces.slice(1);
    for (const [i, a] of apart.entries())
      for (const b of apart.slice(i + 1)) assert.ok(Math.hypot(a.east_m - b.east_m, a.north_m - b.north_m) >= 0.98 * Math.max(groundReach(a.recipe, palette), groundReach(b.recipe, palette)), `${a.id} is in ${b.id}`);
    assert.ok(storeWords(sums(40, { stores: [w] })).length);
  }
});

test("past what one base holds, a town of streets houses the rest, and more people make it larger", async () => {
  const town = async (people: number) => {
    const m = await make({ people }, MILD);
    assert.ok(m.beds >= people, `${m.beds} beds for ${people}`);
    const homes = m.pieces.filter((p) => p.recipe.parts.some((b) => b.part.startsWith("block-")));
    assert.ok(homes.length > 0, `${people}`);
    return Math.max(...homes.map((p) => Math.hypot(p.east_m, p.north_m)));
  };
  assert.equal((await make({ people: TOWN.from }, MILD)).pieces.some((p) => p.recipe.parts.some((b) => b.part.startsWith("block-"))), false);
  assert.ok((await town(50_000)) > (await town(1000)));
});

test("a clear dome covers all of it but the pads and the reactor, and stands on the rim of a crater it is given", async () => {
  const m = await make({ people: 60, dome: true }, MOON);
  const dome = m.pieces.find((p) => p.id === "dome")!;
  const r = groundReach(dome.recipe, palette);
  for (const p of m.pieces.filter((x) => /^(pad|reactor)/.test(x.id))) assert.ok(Math.hypot(p.east_m, p.north_m) > r, p.id);
  assert.ok(m.plan.rooms.every((x) => !x.cover_m), "no soil over rooms under a dome");
  const wide = await make({ people: 60, dome: true, dome_m: 3 * r }, MOON);
  const over = wide.pieces.find((p) => p.id === "dome")!;
  assert.ok(Math.abs(groundReach(over.recipe, palette) - 3 * r) < 0.05 * r);
  // Over a bowl it is level with the rim, and the ring it stands in is made up to it from inside as well.
  const model = builtModel(over.recipe, palette)!;
  const R = 3 * r;
  const stand = standBuilt({ id: "d", name: "", at_m: [0, 0], model, wrecked: false }, (x, y) => 60 * Math.min(1, (x * x + y * y) / (R * R)) + 0.01 * x);
  assert.ok(stand.origin[2] > 55, `${stand.origin[2]}`);
  assert.ok(stand.bank);
});

test("a works goes right round a small asteroid: everything is strapped on, none of it in the rock or in its neighbour, and more needs a bigger rock", () => {
  const station = (people: number) => ({ volume_m3: each * people, radiator_m2: 8 * people, solar_m2: 10 * people, gravity_g: 0 }) as unknown as StationSums;
  const wrap = (people: number, purpose: string, w: ReturnType<typeof won>) => makeRock({ name: "Rock", people, purpose, seed: 1 }, rules, palette, station(people), sums(people, { ...MOON, stores: [w] })).recipe!;
  const across = (r: BuildRecipe) => r.parts[0]!.radius_m!;
  const small = wrap(12, "gas", won("gas", "pressure", 900, 5));
  const large = wrap(300, "refinery", won("liquid", "tall", 3000, 20));
  assert.ok(across(large) > across(small));
  for (const r of [small, large]) {
    const { placed, notes } = placeBuild(r, palette);
    assert.deepEqual(notes, []);
    const tied = placed.filter((q) => /^(can|gas|liquid)-/.test(q.key));
    assert.equal(tied.filter((q) => !q.key.startsWith("can")).length, r === small ? 5 : 20);
    for (const [i, a] of tied.entries()) {
      const [ra, la] = [a.part.shape.radius_m, a.part.shape.length_m];
      const t = (a.x0 + la / 2 - placed[0]!.x0) / placed[0]!.part.shape.length_m;
      assert.ok(Math.hypot(a.y, a.z) - ra > rockReach(r.parts[0]!.rock!, t, (Math.atan2(a.y, a.z) * 180) / Math.PI), `${a.key} is in the rock`);
      for (const b of tied.slice(i + 1)) if (Math.abs(a.x0 + la / 2 - b.x0 - b.part.shape.length_m / 2) < (la + b.part.shape.length_m) / 2) assert.ok(Math.hypot(a.y - b.y, a.z - b.z) > 0.99 * (ra + b.part.shape.radius_m), `${a.key} is in ${b.key}`);
    }
  }
});

test("a mined-out asteroid: as much rock is gone as was dug, the lifts stand in its pit, and its plant clears the edge", () => {
  const lump = { seed: "s/small:works-3", figure: { kind: "irregular", axes_m: [150, 90, 70] as [number, number, number], lobes: [], relief: 0.2, albedo: 0.06, weathering: 1 } };
  const station = (people: number) => ({ volume_m3: each * people, radiator_m2: 8 * people, solar_m2: 10 * people, gravity_g: 0 }) as unknown as StationSums;
  const of = (people: number, pit_m3: number, figure = lump) => makeRock({ name: "Rock", people, purpose: "mining", seed: 3 }, rules, palette, station(people), sums(people, { ...MOON, pit_m3 }), figure).recipe!;
  const r = of(60, 900_000);
  const rock = r.parts[0]!.rock!;
  assert.ok(Math.abs(pitVolume(rock.pit!) / 900_000 - 1) < 0.01, `${pitVolume(rock.pit!)}`);
  assert.ok(of(60, 9_000_000).parts[0]!.radius_m! > r.parts[0]!.radius_m!, "more dug needs a bigger rock");
  const { placed, notes } = placeBuild(r, palette);
  assert.deepEqual(notes, []);
  const face = placed[0]!.x0 + placed[0]!.part.shape.length_m;
  const lifts = placed.find((q) => q.key === "lifts")!;
  assert.ok(Math.abs(lifts.x0 - (face - rock.pit!.deep_m)) < 0.02, "they stand on its floor");
  assert.ok(lifts.x0 + lifts.part.shape.length_m > face + 1, "and come out of it");
  for (const q of placed.filter((x) => x.key.startsWith("works-"))) {
    const [d, far] = [Math.hypot(q.y, q.z), Math.hypot(q.part.shape.radius_m, (q.part.shape.span_m ?? 0) / 2)];
    assert.ok(d - far > rock.pit!.rim_m, `${q.key} hangs over the pit`);
    assert.ok(d + far < rockReach(rock, 1, (Math.atan2(q.y, q.z) * 180) / Math.PI), `${q.key} hangs off the rock`);
  }
  // The mesh is shut, and what it holds is the lump less its pit: its volume by the divergence theorem.
  const held = (s: RockShape) => {
    const p = rockMesh(s, 96).positions;
    let v = 0;
    for (let i = 0; i < p.length; i += 9) v += (p[i]! * (p[i + 4]! * p[i + 8]! - p[i + 5]! * p[i + 7]!) - p[i + 1]! * (p[i + 3]! * p[i + 8]! - p[i + 5]! * p[i + 6]!) + p[i + 2]! * (p[i + 3]! * p[i + 7]! - p[i + 4]! * p[i + 6]!)) / 6;
    return v;
  };
  const { pit: _, ...whole } = rock;
  assert.ok(held(whole) > 0, "faces look out");
  assert.ok(Math.abs((held(whole) - held(rock)) / 900_000 - 1) < 0.04, `${held(whole) - held(rock)}`);
  assert.ok(rockLength(rock) > 0 && Math.abs(rockLength(rock) - r.parts[0]!.length_m!) < 0.02);
});

test("a gas station in orbit racks what it keeps ahead of its people: every tank there, none in another or in the plant, an arm for each ship", () => {
  const dark = { source: "reactor" as const, source_why: "dark" as const };
  for (const [purpose, people, w] of [["gas", 12, won("gas", "pressure", 900, 5)], ["gas", 60, won("gas", "pressure", 940, 24)], ["fuelling", 18, won("fuel", undefined, 1700, 3)], ["refinery", 40, won("liquid", "tall", 1500, 10)]] as const) {
    const m = makeOrbital({ name: "Gas", people, purpose, seed: 3 }, rules, palette, ships.station_shapes, orbit(people), { ...dark, stores: [w] });
    const { placed, notes } = placeBuild(m.recipe!, palette);
    assert.deepEqual(notes, [], purpose);
    const tanks = placed.filter((q) => q.key.startsWith(`${w.id}-`));
    assert.equal(tanks.length, w.count);
    const plant = placed.filter((q) => q.key.startsWith("works-"));
    assert.ok(plant.length && plant.every((q) => q.part.id !== "works-wellhead"), `${purpose} has a plant and no well`);
    const end = Math.max(...plant.map((q) => q.x0 + q.part.shape.length_m));
    for (const [i, a] of tanks.entries()) {
      assert.ok(a.x0 >= end, `${a.key} is in the plant`);
      for (const b of tanks.slice(i + 1)) if (a.x0 < b.x0 + b.part.shape.length_m && b.x0 < a.x0 + a.part.shape.length_m) assert.ok(Math.hypot(a.y - b.y, a.z - b.z) >= 0.999 * (a.part.shape.radius_m + b.part.shape.radius_m), `${a.key} is in ${b.key}`);
    }
    const berths = rules.purposes.find((p) => p.id === purpose)!.pads ?? 1;
    assert.equal(placed.filter((q) => q.part.id === "docking-port").length, berths);
  }
});

test("afloat, in any look a base on the ground can have: modular rooms on decks, none in another, under a pitched roof and an envelope", () => {
  const lift = { fill: "hot", radius_m: 60 } as BaseSums["lift"];
  for (const style of [undefined, ...palette.room_styles!.map((x) => x.id)])
    for (const people of [6, 45]) {
      const m = makeFloating({ name: "Aloft", people, purpose: "gas", seed: 3, ...(style ? { style } : {}) }, rules, palette, sums(people, { source: "reactor", source_why: "dark", stores: [won("gas", "pressure", 900, 5)], lift }));
      const said = `${style ?? "unasked"}, ${people}`;
      if (style) assert.equal(m.style?.id, style);
      else assert.ok(m.style?.gable, "it rains in a cloud: pitched roofs unless another look is asked for");
      const { placed, notes } = placeBuild(m.recipe!, palette);
      assert.deepEqual(notes, [], said);
      const rooms = placed.filter((q) => q.part.id.startsWith("room-") && !/^(way|stair)-/.test(q.key) && !q.key.startsWith("works-"));
      const beds = rooms.filter((q) => q.part.id === "room-quarters").length;
      assert.ok(rooms.some((q) => q.part.id === "room-command") && beds >= 1, said);
      assert.ok(rooms.every((q) => !style || m.recipe!.parts.find((x) => x.key === q.key)?.style === style), `${said}: every room in its look`);
      // Rooms on one deck stand clear of each other: some side of one has all of the other beyond it.
      const box = (q: (typeof rooms)[number]) => {
        const b = m.recipe!.parts.find((x) => x.key === q.key)!;
        const [t, half, deep] = [((b.turn_deg ?? 0) * Math.PI) / 180, q.part.shape.span_m! / 2, q.part.shape.radius_m];
        const [u, v] = [[Math.cos(t), Math.sin(t)], [-Math.sin(t), Math.cos(t)]] as const;
        return { sides: [u, v], corners: [[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([i, j]) => [q.y + i! * half * u[0]! + j! * deep * v[0]!, q.z + i! * half * u[1]! + j! * deep * v[1]!]) };
      };
      for (const [i, a] of rooms.entries())
        for (const b of rooms.slice(i + 1)) {
          if (Math.abs(a.x0 - b.x0) > 1) continue;
          const [p, q] = [box(a), box(b)];
          const gap = Math.max(...[...p.sides, ...q.sides].flatMap((n) => {
            const on = (c: number[][]) => c.map((x) => x[0]! * n[0]! + x[1]! * n[1]!);
            return [Math.min(...on(p.corners)) - Math.max(...on(q.corners)), Math.min(...on(q.corners)) - Math.max(...on(p.corners))];
          }));
          assert.ok(gap > -0.01, `${said}: ${a.key} is ${-gap} m into ${b.key}`);
        }
      const top = Math.max(...rooms.map((q) => q.x0 + q.part.shape.length_m));
      const bag = placed.find((q) => q.part.id === "envelope")!;
      assert.ok(bag.x0 > top && placed.find((q) => q.key === "yoke")!.x0 > top, `${said}: roof and envelope over it all`);
    }
});

test("a mine's pit and tip lie clear of everything that stands there and of each other", async () => {
  const m = await make({ people: 60, purpose: "mining" }, { ...MOON, stores: [won("ore", "silo", 1500, 10)], pit_m3: 1.6e6, spoil_m3: 1.56e6 });
  const [pit, tip] = m.digs!;
  assert.deepEqual([pit!.id, tip!.id], ["pit", "tip"]);
  assert.ok(Math.hypot(pit!.east_m - tip!.east_m, pit!.north_m - tip!.north_m) > digReach(pit!.digs) + digReach(tip!.digs));
  for (const d of [pit!, tip!]) for (const p of m.pieces) assert.ok(Math.hypot(p.east_m - d.east_m, p.north_m - d.north_m) > digReach(d.digs) + groundReach(p.recipe, palette), `${p.id} by the ${d.id}`);
  assert.equal((await make({ people: 60, purpose: "refinery" }, MOON)).digs, undefined);
});

test("a launch pad stands clear of the base, its tower falling short of the rooms: a ring for a small place, a trench for a big one", async () => {
  for (const [people, table] of [[12, "launch-ring"], [200, "launch-mount"]] as const)
    for (const there of [MOON, MILD]) {
      const m = await make({ people, launch: true }, there);
      const pad = m.pieces.find((p) => p.id === "launch")!;
      const model = builtModel(pad.recipe, palette)!;
      assert.ok(pad.recipe.parts.some((b) => b.part === table) && model.table);
      const tower = placeBuild(pad.recipe, palette).placed.find((q) => q.key === "tower")!;
      const top = tower.x0 + tower.part.shape.length_m;
      for (const q of placeBuild(m.pieces[0]!.recipe, palette).placed) assert.ok(Math.hypot(q.y - pad.east_m, q.z - pad.north_m) > top, `${q.key}: ${Math.hypot(q.y - pad.east_m, q.z - pad.north_m)} from a tower ${top} high`);
      for (const p of m.pieces) if (p !== pad) assert.ok(Math.hypot(p.east_m - pad.east_m, p.north_m - pad.north_m) > groundReach(pad.recipe, palette), p.id);
      assert.ok(m.plan.ways!.length > 0);
    }
  assert.ok(!(await make({ people: 12 }, MOON)).pieces.some((p) => p.id === "launch"));
});

test("a way goes round something far wider than itself, a mine's pit, and never straight over it", () => {
  const pit = { x: 0, y: 0, r: 140 };
  const [w] = routeWays([{ from: [-160, 5], to: [160, -5], kind: "track" }], [pit]);
  for (let i = 1; i < w!.points.length; i++)
    for (let k = 0; k <= 50; k++) {
      const [a, b] = [w!.points[i - 1]!, w!.points[i]!];
      assert.ok(Math.hypot(a[0] + ((b[0] - a[0]) * k) / 50, a[1] + ((b[1] - a[1]) * k) / 50) > pit.r, "over the pit");
    }
});
