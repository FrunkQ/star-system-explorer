// The vehicles a base keeps (GV5): the same base has the same ones; a bigger one has all of those and more; each is parked
// clear of rooms, doors, roads, pads and pits; what is chosen suits the ground and the look of the place.
import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { roomPieces } from "../src/room-pieces.ts";
import { chooseFleet, digReach, groundReach, makeBase, parkFleet, peopleOf, type BaseOrder, type BuildRecipe, type MadeBase, type Parked } from "../src/index.ts";
import { baseVehicles, type BaseDesignRules, type BaseSums, type PartsPalette } from "../../ui-contract/src/index.ts";

const pack = (p: string) => JSON.parse(readFileSync(new URL(`../../../${p}/pack.json`, import.meta.url), "utf8"));
const parts = pack("packs/base-parts");
const palette = parts.provides.other.palette as PartsPalette;
const rules = pack("packs/base-ships").provides.other.base_design as BaseDesignRules;
const kept = new Map((parts.provides.other.designs as { id: string; made: { build: BuildRecipe } }[]).map((d) => [d.id, d.made.build]));
const base = baseVehicles([parts]);
const PACKS = ["packs/space-opera", "store-packs/for-all-mankind-parts", "store-packs/starship-to-mars-craft", "store-packs/another-bug-hunt", "store-packs/mothership-ships"].map(pack);
const each = rules.people[0]!.m3_per_person;
const MOON: Partial<BaseSums> = { push: "out", outside_pa: 0, wall_m: 0.006, round: true, cover_m: 2.3, source: "reactor", source_why: "long_night", standoff_m: 90, panels_m2: undefined };
const MILD: Partial<BaseSums> = { push: "even", outside_pa: 1e5 };
const FUEL = { id: "fuel", name: "fuel", days: 1, mass_kg: 2e5, each_m3: 90, count: 2, from: "made" } as unknown as BaseSums["stores"][number];
const make = async (o: Partial<BaseOrder> & { people: number }, s: Partial<BaseSums>): Promise<MadeBase> => {
  const pit = ["mining", "foundry"].includes(o.purpose ?? "");
  const t: BaseSums = { population: o.people, people: "human", volume_m3: each * o.people, inside_pa: 1e5, round: false, dug_in: false, allowed_dose_sv_s: 1.6e-9, power_w: 1e4 * o.people, source: "solar", source_why: "sun", panels_m2: 100 * o.people, radiator_m2: 0, braced: false, stores: [FUEL], blocks: {}, ...(pit ? { pit_m3: 4000 * o.people, spoil_m3: 2000 * o.people } : {}), ...s };
  return makeBase({ name: "Test", purpose: "outpost", seed: 1, walkable: s === MILD, ...o }, rules, palette, t, async () => t, kept);
};
const park = (m: MadeBase, offered = base): Parked[] => {
  const f = m.pieces[0]!.recipe.fleet!;
  return parkFleet(m, chooseFleet(f, peopleOf(f, m.plan, palette), offered, m), palette, f.seed);
};
const looks = (vs: readonly Parked[]) => new Set(vs.map((v) => v.vehicle.look));

test("every vehicle a pack offers is one of its designs, does a job there is, and there is one for every job", () => {
  for (const p of [parts, ...PACKS]) {
    const offered = baseVehicles([p]);
    assert.ok(offered.length, p.id);
    const jobs = new Set(rules.fleet!.jobs.map((j) => j.id));
    for (const v of offered) {
      assert.ok((p.provides.other.designs as { id: string }[]).some((d) => d.id === v.id), v.id);
      assert.ok(v.jobs.length && v.jobs.every((j) => jobs.has(j)), v.id);
      assert.ok(v.look === "any" || rules.fleet!.looks.some((l) => l.id === v.look), v.id);
    }
  }
  for (const j of rules.fleet!.jobs) if (j.id !== "soil") assert.ok(base.some((v) => (v.look === "plain" || v.look === "any") && v.jobs.includes(j.id)), j.id);
});

test("small craft are parked where they can fly, and nowhere else (GV3)", () => {
  const can = (id: string, words: string[]) => (base.find((v) => v.id === id)!.needs ?? []).every((w) => words.includes(w));
  assert.ok(can("heron", ["air", "wet"]) && !can("heron", ["airless", "light"]) && !can("heron", ["rare", "light"]));
  assert.ok(can("bat", ["air", "thick"]) && !can("bat", ["air"]));
  assert.ok(can("flea", ["airless", "light"]) && !can("flea", ["air"]));
});

test("no vehicle stands on a room, a road, a pad, a pit or another vehicle", async () => {
  let count = 0;
  for (const purpose of ["outpost", "mining", "fuelling", "settlement", "garrison"])
    for (const [people, seed] of [[6, 1], [24, 2], [90, 3]] as const)
      for (const world of [MOON, MILD]) {
        const m = await make({ people, seed, purpose, style: "prefab" }, world);
        const vs = park(m);
        count += vs.length;
        assert.deepEqual(park(m), vs);
        for (const v of vs) {
          const said = `${v.id} at ${purpose}, ${people} people, seed ${seed}`;
          // Its four corners and its middle.
          const h = (v.faces_deg * Math.PI) / 180;
          const [l, w] = v.vehicle.size_m.map((x) => x / 2) as [number, number];
          const at = [[0, 0], [l, w], [l, -w], [-l, w], [-l, -w]].map(([a, b]) => [v.east_m + a! * Math.sin(h) + b! * Math.cos(h), v.north_m + a! * Math.cos(h) - b! * Math.sin(h)] as const);
          for (const p of m.pieces.slice(1)) for (const [x, y] of at) assert.ok(Math.hypot(p.east_m - x, p.north_m - y) > groundReach(p.recipe, palette), `${said}: on ${p.id}`);
          for (const d of m.digs ?? []) for (const [x, y] of at) assert.ok(Math.hypot(d.east_m - x, d.north_m - y) > digReach(d.digs), `${said}: in the ${d.id}`);
          for (const way of m.plan.ways) for (const [i, b] of way.points.slice(1).entries()) {
            const a = way.points[i]!;
            for (let k = 0; k <= 20; k++) assert.ok(Math.hypot(a[0] + ((b[0] - a[0]) * k) / 20 - v.east_m, a[1] + ((b[1] - a[1]) * k) / 20 - v.north_m) > w, `${said}: on a ${way.kind}`);
          }
          for (const o of vs) if (o !== v) assert.ok(Math.hypot(o.east_m - v.east_m, o.north_m - v.north_m) >= Math.min(w, o.vehicle.size_m[1] / 2) * 2, `${said}: on ${o.id}`);
        }
      }
  assert.ok(count > 45, `${count} parked`);
});

test("more people have every vehicle fewer had, and more of them", async () => {
  for (const purpose of ["mining", "settlement", "science"]) {
    const f = (await make({ people: 20, purpose, style: "prefab" }, MOON)).pieces[0]!.recipe.fleet!;
    let had: string[] = [];
    for (const people of [1, 4, 8, 12, 20, 30, 45, 60, 90, 130, 200, 400]) {
      const now = chooseFleet(f, people, base).map((v) => `${v.id} ${v.vehicle.id}`);
      assert.ok(had.every((v) => now.includes(v)), `${purpose}, ${people}`);
      had = now;
    }
    assert.ok(had.length >= 8, `${purpose}: ${had.length}`);
  }
});

test("a small base has one or two, and on a wet world with the Mothership ships the first is a Sawtooth", async () => {
  for (const purpose of ["outpost", "mining", "fuelling", "garrison", "science"])
    for (const [people, most] of [[6, 1], [12, 1], [20, 2], [40, 2], [200, 6]] as const) {
      const n = park(await make({ people, purpose, style: "prefab" }, MOON)).length;
      assert.ok(n >= 1 && n <= most, `${purpose}, ${people} people: ${n}`);
    }
  for (const style of ["prefab", "bunker"])
    for (const seed of [1, 2, 3, 4]) {
      const vs = park(await make({ people: 40, seed, style, temperature_k: 300, wet: true }, MILD), baseVehicles([parts, ...PACKS]));
      assert.ok(vs.length <= 2 && vs[0]!.vehicle.id === "fan.mothership-ships.comoco-sawtooth" && vs.every((v) => v.vehicle.id.endsWith("sawtooth") || v.job.only_there), vs.map((v) => v.vehicle.id).join());
    }
});

test("a mine has dump trucks by its pit, a fuel station tankers by its tanks, and an outpost neither", async () => {
  const near = (m: MadeBase, vs: readonly Parked[], job: string, to: { east_m: number; north_m: number }[], within: number) => vs.filter((v) => v.job.id === job).every((v) => to.some((t) => Math.hypot(t.east_m - v.east_m, t.north_m - v.north_m) < within));
  const mine = await make({ people: 40, purpose: "mining", style: "prefab" }, MOON);
  const vs = park(mine);
  assert.ok(vs.length <= 2);
  const pit = mine.digs!.filter((d) => d.id === "pit");
  assert.ok(vs.some((v) => v.job.id === "dig") && near(mine, vs, "dig", pit, 1.5 * digReach(pit[0]!.digs) + 40));
  const fuel = await make({ people: 40, purpose: "fuelling", style: "prefab" }, MOON);
  assert.ok(near(fuel, park(fuel), "fuel", fuel.pieces.filter((p) => p.id.startsWith("fuel-")), 45) && park(fuel).filter((v) => v.job.id === "fuel").length >= 1);
  assert.ok(!park(await make({ people: 40, style: "prefab" }, MOON)).some((v) => v.job.id === "dig"));
});

test("the first stands right inside a garage, whether its gate is up or down, and outside one that cannot open", async () => {
  const m = await make({ people: 60, style: "prefab" }, MOON);
  const f = m.pieces[0]!.recipe.fleet!;
  const garages = m.plan.rooms.filter((r) => r.part === "room-garage");
  assert.ok(garages.length);
  const root = m.plan.rooms[0]!;
  const inside = (vs: readonly Parked[]) => vs.filter((v) => garages.some((g) => Math.max(Math.abs((g.e - root.e) * m.plan.cell_m - v.east_m), Math.abs((g.n - root.n) * m.plan.cell_m - v.north_m)) < 5.5));
  const vs = park(m);
  assert.deepEqual(inside(vs).map((v) => v.id), ["vehicle-crew-1"]);
  // All of it behind the gate and in front of the wall behind.
  const g = garages.find((r) => Math.hypot((r.e - root.e) * m.plan.cell_m - vs[0]!.east_m, (r.n - root.n) * m.plan.cell_m - vs[0]!.north_m) < 5)!;
  const off = Math.hypot((g.e - root.e) * m.plan.cell_m - vs[0]!.east_m, (g.n - root.n) * m.plan.cell_m - vs[0]!.north_m);
  assert.ok(off + vs[0]!.vehicle.size_m[0] / 2 <= 1.5 * m.plan.cell_m, `${off} m from its middle`);
  const as = (r: object) => { const x = { ...m, plan: { ...m.plan, rooms: m.plan.rooms.map((q) => ({ ...q, ...r })) } }; return parkFleet(x, chooseFleet(f, 60, base, x), palette, f.seed); };
  assert.deepEqual(as({ gate_up: true }), vs);
  const by = as({ cover_m: 2 });
  assert.equal(by.length, vs.length);
  assert.equal(inside(by).length, 0);
  // No two are kept in one place.
  for (const a of vs) for (const b of vs) if (a !== b) assert.ok(Math.hypot(a.east_m - b.east_m, a.north_m - b.north_m) > 12, `${a.id} and ${b.id}`);
});

test("a garage has room in it when its gate is up, and none when it is shut", () => {
  const shape = palette.parts.find((p) => p.id === "room-garage")!.shape;
  for (const style of [undefined, ...palette.room_styles!.filter((s) => !s.masses)]) {
    const at = { key: "g", shape, x0: 0, y: 0, z: 0, turn_deg: 0, upper: false, ...(style ? { style } : {}) };
    // Whether something of it fills the middle of the gate, a metre in, at a height.
    const filled = (shut: boolean, x: number, z = -4.4) => roomPieces({ ...at, gate_up: !shut }, [at], "crew", "").some((p) => p.prism && p.x0 < x && p.x1 > x && ((o) => o.every(([a, b], i) => { const [c, d] = o[(i + 1) % o.length]!; return (c - a) * (z - b) - (d - b) * (0 - a) >= 0; }))(p.prism.foot));
    const said = style?.id ?? "plain";
    for (const x of [0.3, 1, 2]) assert.ok(!filled(false, x), `${said}: open at ${x} m`);
    assert.ok(filled(true, 1.5) && [4.55, 4, 3.6].some((z) => filled(false, 1.5, z)), `${said}: shut, and a wall behind`);
  }
});

test("the look goes with the walls, and what the ground asks for comes first", async () => {
  const of = async (style: string, o: Partial<BaseOrder> = {}, s = MOON, offered = base) => looks(park(await make({ people: 60, style, ...o }, s), offered));
  assert.ok((await of("streamline")).has("retro"));
  const all = await Promise.all([1, 2, 3, 4, 5, 6].map((seed) => of("bunker", { seed })));
  assert.ok(all.some((l) => l.has("soviet")) && all.every((l) => !l.has("retro")));
  // Walls nobody has made a truck to go with.
  assert.equal((await make({ people: 60, style: "coral", words: ["strange"] }, MILD)).pieces[0]!.recipe.fleet, undefined);
  const names = async (o: Partial<BaseOrder>, s: Partial<BaseSums>, more = PACKS) => park(await make({ people: 200, style: "prefab", ...o }, s), baseVehicles([parts, ...more])).map((v) => v.vehicle.id);
  assert.ok((await names({ gravity_m_s2: 20 }, MILD)).includes("tortoise"));
  assert.ok(!(await names({ gravity_m_s2: 9 }, MILD)).includes("tortoise"));
  assert.ok((await names({ temperature_k: 95, purpose: "science" }, MOON)).includes("walrus"));
  assert.ok((await names({ temperature_k: 295, wet: true, purpose: "science" }, MILD, ["store-packs/another-bug-hunt"].map(pack))).some((d) => d.endsWith("capybara")));
  assert.ok(!(await names({ temperature_k: 295, wet: true }, MILD)).includes("badger"));
});

test("ground too steep is left alone, and what already stands there is parked round", async () => {
  const m = await make({ people: 60, style: "prefab" }, MOON);
  const f = m.pieces[0]!.recipe.fleet!;
  const list = chooseFleet(f, 60, base);
  const flat = (e: number) => e < 0;
  const vs = parkFleet(m, list, palette, f.seed, { flat });
  assert.ok(vs.length && vs.every((v) => v.east_m <= 0));
  assert.equal(parkFleet(m, list, palette, f.seed, { flat: () => false }).length, 0);
  const first = park(m)[0]!;
  const again = parkFleet(m, list, palette, f.seed, { standing: [{ east_m: first.east_m, north_m: first.north_m, reach_m: 4 }] });
  assert.ok(again.every((v) => Math.hypot(v.east_m - first.east_m, v.north_m - first.north_m) > 4));
});
