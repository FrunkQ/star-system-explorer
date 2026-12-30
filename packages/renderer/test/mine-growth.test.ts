// A mine grows with its base: rooms added dig its pit on, and no room, building or passing road ever goes over its edge.
import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { deepOf, digReach, groundReach, grownMine, makeBase, minedFor, movedBy, waresOf, withRoom, coveredBy, type BasePlan, type BuildRecipe, type BuiltWay, type Dig, type MadeBase, buildOfPlan, builtModel, covers, roomsOnDug, withPiece, withPower, wornGround, type BuiltThing } from "../src/index.ts";
import type { BaseDesignRules, BaseSums, PartsPalette } from "../../ui-contract/src/index.ts";

const read = (p: string) => JSON.parse(readFileSync(new URL(`../../../packs/${p}/pack.json`, import.meta.url), "utf8")).provides.other;
const parts = read("base-parts") as { palette: PartsPalette; designs: { id: string; made: { build: BuildRecipe } }[] };
const rules = (read("base-ships") as { base_design: BaseDesignRules }).base_design;
const { palette } = parts;
const kept = new Map(parts.designs.map((d) => [d.id, d.made.build]));
const byId = new Map(palette.parts.map((p) => [p.id, p]));

/** As the kernel says it: so much rock for each of its people, three parts in four of it tipped. */
const asked: string[][] = [];
const make = async (people: number, purpose: string, mine?: boolean, seed = 1): Promise<MadeBase> => {
  const said = (wares: readonly string[]): BaseSums => {
    const dug = Math.max(0, ...rules.stores!.wares!.filter((w) => wares.includes(w.id)).map((w) => w.dug?.kg_each ?? 0));
    const pit_m3 = (people * dug) / 2700;
    return { population: people, people: "human", volume_m3: rules.people[0]!.m3_per_person * people, inside_pa: 1e5, outside_pa: 0, push: "out", wall_m: 0.006, round: true, cover_m: 2.3, dug_in: false, allowed_dose_sv_s: 1.6e-9, power_w: 1e4 * people, source: "reactor", source_why: "long_night", standoff_m: 90, radiator_m2: 100, braced: false, stores: [], links: [], ...(pit_m3 ? { pit_m3, spoil_m3: 0.975 * pit_m3 } : {}), blocks: {} } as unknown as BaseSums;
  };
  return makeBase({ name: "Test", people, purpose, seed, walkable: false, ...(mine !== undefined ? { mine } : {}) }, rules, palette, said([]), async (d) => (asked.push(d.wares), said(d.wares)), kept);
};
const pitOfBase = (m: MadeBase) => m.digs!.find((d) => d.id === "pit")!;
const tipOfBase = (m: MadeBase) => m.digs!.find((d) => d.id === "tip")!;
const others = (m: MadeBase) => m.pieces.slice(1).map((p) => ({ east_m: p.east_m, north_m: p.north_m, reach_m: groundReach(p.recipe, palette) }));
/** So many more quarters in a block on the far side of it from its pit and its tip. */
function bigger(m: MadeBase, more: number): BasePlan {
  let plan = m.plan;
  const a = [pitOfBase(m), tipOfBase(m)].map((w) => Math.atan2(w.north_m, w.east_m));
  const away = Math.atan2(-Math.sin(a[0]!) - Math.sin(a[1]!), -Math.cos(a[0]!) - Math.cos(a[1]!));
  const at = [Math.round(40 * Math.cos(away)) - 12, Math.round(40 * Math.sin(away)) - 12];
  for (let i = 0; i < more; i++) plan = withRoom(plan, { part: "room-quarters", e: at[0]! + 3 * (i % 8), n: at[1]! + 3 * Math.floor(i / 8), turn: 0 }).plan;
  return plan;
}
const floor = (p: BasePlan) => p.rooms.reduce((t, r) => t + coveredBy(r, byId.get(r.part)!).length, 0);

/** Everything there stands clear of the edge of what is dug and heaped, and no road runs over it. */
function clear(plan: BasePlan, there: ReturnType<typeof others>, works: readonly { east_m: number; north_m: number; digs: readonly Dig[] }[], ways: readonly BuiltWay[]) {
  const root = plan.rooms[0]!;
  for (const w of works) {
    const r = digReach(w.digs);
    const off = (x: number, y: number) => Math.hypot(x - w.east_m, y - w.north_m);
    for (const o of there) assert.ok(off(o.east_m, o.north_m) > r + o.reach_m, "a building over the edge");
    for (const room of plan.rooms) for (const [x, y] of coveredBy(room, byId.get(room.part)!)) assert.ok(off((x + 0.5 - root.e) * plan.cell_m, (y + 0.5 - root.n) * plan.cell_m) > r, `${room.key} over the edge`);
    for (const way of ways)
      for (let i = 1; i < way.points.length; i++)
        for (let k = 0; k <= 40; k++) {
          const [a, b] = [way.points[i - 1]!, way.points[i]!];
          assert.ok(off(a[0] + ((b[0] - a[0]) * k) / 40, a[1] + ((b[1] - a[1]) * k) / 40) > r, "a road over the edge");
        }
  }
  if (works.length > 1) assert.ok(Math.hypot(works[0]!.east_m - works[1]!.east_m, works[0]!.north_m - works[1]!.north_m) > digReach(works[0]!.digs) + digReach(works[1]!.digs), "the tip slides into the pit");
}

test("the bigger the base the deeper its hole, and what it is for says whether it has one", async () => {
  const deep = async (n: number, purpose = "mining", mine?: boolean) => deepOf(pitOfBase(await make(n, purpose, mine)).digs);
  const [a, b, c] = [await deep(20), await deep(60), await deep(200)];
  assert.ok(a < b && b < c, `${a} ${b} ${c}`);
  // Research digs a trial pit; a port digs none till it is asked, and a mine none when it is told not to.
  assert.ok((await deep(60, "science")) < 0.4 * b);
  assert.equal((await make(60, "port")).digs, undefined);
  const own = await deep(60, "port", true);
  assert.ok(own > (await deep(60, "science")) && own < b);
  assert.equal((await make(60, "mining", false)).digs, undefined);
  assert.equal((await make(60, "science", false)).digs, undefined);
  const job = (id: string) => rules.purposes.find((p) => p.id === id);
  assert.deepEqual([waresOf(rules, job("science"), false), waresOf(rules, job("mining"), false), waresOf(rules, job("science"), true, true)], [[], ["ore"], ["rock"]]);
});

test("rooms added to a base dig its pit on by as much, and nothing goes over the edge", async () => {
  for (const [people, seed] of [[20, 1], [60, 2], [60, 3], [150, 4]] as const) {
    const m = await make(people, "mining", undefined, seed);
    const [pit, tip] = [pitOfBase(m), tipOfBase(m)];
    clear(m.plan, others(m), [pit, tip], m.plan.ways);
    const each = minedFor(m.plan, pit.digs, palette);
    assert.equal(grownMine(m.plan, palette, others(m), pit, tip, each), null, "as big as its base already");
    let [was, now] = [pit.digs as Dig[], m.plan];
    for (const more of [6, 20, 60]) {
      const plan = bigger(m, more);
      const g = grownMine(plan, palette, others(m), pit, tip, each)!;
      assert.ok(movedBy(g.pit) > movedBy(was) && deepOf(g.pit) >= deepOf(was), `${people} and ${more} rooms`);
      if (!g.short) assert.ok(Math.abs(movedBy(g.pit) / movedBy(pit.digs) / (floor(plan) / floor(m.plan)) - 1) < 0.03);
      clear(plan, others(m), [{ ...pit, digs: g.pit }, { ...tip, digs: [g.tip!] }], g.ways);
      assert.ok(g.ways.some((w) => w.points.some(([x, y]) => Math.abs(Math.hypot(x - pit.east_m, y - pit.north_m) - digReach(g.pit) - 5) < 0.1)), "the haul road still comes to its edge");
      [was, now] = [g.pit, plan];
    }
    // Rooms taken away again fill nothing in.
    assert.equal(grownMine(m.plan, palette, others(m), { ...pit, digs: was }, tip, minedFor(now, was, palette)), null);
  }
});

test("with something standing at its edge the pit goes down, not out", async () => {
  const m = await make(60, "mining");
  const [pit, tip] = [pitOfBase(m), tipOfBase(m)];
  const each = minedFor(m.plan, pit.digs, palette);
  const r = digReach(pit.digs);
  // On the far side from the tip.
  const a = Math.atan2(pit.north_m - tip.north_m, pit.east_m - tip.east_m);
  const hut = { east_m: pit.east_m + (r + 12) * Math.cos(a), north_m: pit.north_m + (r + 12) * Math.sin(a), reach_m: 5 };
  const g = grownMine(bigger(m, 60), palette, [...others(m), hut], pit, tip, each)!;
  assert.ok(deepOf(g.pit) > 1.3 * deepOf(pit.digs) && digReach(g.pit) < r + 1.2);
  assert.ok(g.short);
  clear(bigger(m, 60), [hut], [{ ...pit, digs: g.pit }, { ...tip, digs: [g.tip!] }], g.ways);
});

test("rooms added away to one side leave the ground between as it was: nothing is trodden or cleared over the mine", async () => {
  const m = await make(30, "mining");
  const [pit, tip] = [pitOfBase(m), tipOfBase(m)];
  // Rooms put down past the mine, as far out from the base again.
  const cell = m.plan.cell_m;
  const [e, n] = [Math.round((2 * pit.east_m) / cell), Math.round((2 * pit.north_m) / cell)];
  let plan = m.plan;
  for (let i = 0; i < 20; i++) plan = withRoom(plan, { part: "room-quarters", e: e + 3 * (i % 5), n: n + 3 * Math.floor(i / 5), turn: 0 }).plan;
  assert.ok(plan.rooms.length >= m.plan.rooms.length + 20);
  for (const p of [m.plan, plan]) {
    const thing = { id: "b", at_m: [0, 0], model: builtModel(buildOfPlan(p, palette), palette) } as unknown as BuiltThing;
    const bare = covers(thing);
    const ends = [{ at_m: [0, 0] as const, radius_m: thing.model.legs!.radius_m, ground: bare.map((b) => ({ ...b, r: b.r - 2 })) }];
    const yards = wornGround(ends).map((w) => ({ x: w.ax, y: w.ay, r: w.r }));
    for (const w of [pit, tip]) for (const d of [...bare, ...yards]) assert.ok(Math.hypot(d.x - w.east_m, d.y - w.north_m) > d.r, `the middle of ${w.id} is ${p === plan ? "bare once it has grown" : "bare"}`);
    // Every foot still has bare ground under it.
    for (const [x, y] of thing.model.legs!.at) assert.ok(bare.some((d) => Math.hypot(d.x - x, d.y - y) <= d.r), "a room in the weeds");
    assert.ok(bare.length <= 8);
  }
});

test("what is stood by a mine afterwards, and the ways to it, keep off the pit and the tip", async () => {
  const m = await make(30, "mining");
  const pad = kept.get("landing-pad")!;
  let pieces = m.pieces;
  for (let i = 0; i < 40; i++) pieces = withPiece({ ...m, pieces }, "landing-pad", pad, palette);
  const sums = { power_w: 6e5, source: "reactor", source_why: "asked", reactor: "fission", standoff_m: 330, radiator_m2: 100, stores: [], links: [] } as unknown as BaseSums;
  const next = withPower({ ...m, pieces }, sums, palette);
  assert.ok(next.pieces.some((p) => p.id === "reactor"));
  const stood = next.pieces.slice(1).map((p) => ({ east_m: p.east_m, north_m: p.north_m, reach_m: groundReach(p.recipe, palette) }));
  clear(next.plan, stood, [pitOfBase(m), tipOfBase(m)], next.plan.ways);
});

test("a plan says which rooms stand on the pit or the tip, to the metre, and says nothing of the rest", async () => {
  const m = await make(30, "mining");
  const dug = [pitOfBase(m), tipOfBase(m)].map((d) => ({ name: d.id, east_m: d.east_m, north_m: d.north_m, r_m: digReach(d.digs) }));
  assert.deepEqual(roomsOnDug(m.plan, palette, dug), []);
  const tip = dug[1]!;
  const { cell_m } = m.plan;
  const root = m.plan.rooms[0]!;
  const at = { part: "room-quarters", e: Math.round(tip.east_m / cell_m + root.e) + 0.5, n: Math.round(tip.north_m / cell_m + root.n) + 0.5, turn: 0 };
  assert.deepEqual(roomsOnDug(withRoom(m.plan, at).plan, palette, dug), [{ name: "tip", rooms: 1 }]);
  // The nearest wall of its first room to a spot due east: just short of the edge, then just over it.
  const wall = Math.max(...coveredBy(root, byId.get(root.part)!).map(([x]) => (x + 1 - root.e) * cell_m));
  const one = { ...m.plan, rooms: [root] };
  const over = (by: number) => roomsOnDug(one, palette, [{ name: "pit", east_m: wall + 50, north_m: 0, r_m: 50 + by }]).length;
  assert.deepEqual([over(-0.1), over(0.1)], [0, 1]);
});
