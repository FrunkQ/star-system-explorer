// Built things on the ground (GC1 to GC3): the designs the parts pack ships stand, found their slabs, know their deck, and
// lie as wrecks the same way every time.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildOfPlan, builtModel, builtPoint, clearedTo, clearing, covers, faceShare, footprint, lampPoint, levellest, lifted, standBuilt, Library, readLooks, type BuildRecipe, type Patch, type BuiltModel, type BuiltThing } from "../src/index.ts";
import { roomOutline } from "../src/room-pieces.ts";
import { sidesFor } from "../src/ship-mesh.ts";
import { liftOf, RAMP_MOST } from "../src/ground-levels.ts";

const pack = JSON.parse(readFileSync(new URL("../../../packs/base-parts/pack.json", import.meta.url), "utf8"));
const palette = pack.provides.other.palette;
const model = (id: string): BuiltModel => {
  const d = pack.provides.other.designs.find((x: { id: string }) => x.id === id);
  assert.ok(d, id);
  const m = builtModel(d.made.build, palette, {});
  assert.ok(m, id);
  return m;
};
const thing = (m: BuiltModel, more: Partial<BuiltThing> = {}): BuiltThing => ({ id: "u:x/construct:a", name: "A", at_m: [30, -10], model: m, wrecked: false, ...more });
/** A hillside, one in ten up to the east. */
const hill = (x: number) => x / 10;

test("a pad is a deck: rated, clear, and level over a hillside on a foundation that reaches the low side", () => {
  const m = model("landing-pad");
  assert.ok(m.deck && m.slab, "it has a deck and a slab");
  assert.equal(m.deck.rated_kg, 250000);
  assert.ok(m.deck.radius_m > 10 && m.deck.radius_m < 13, `${m.deck.radius_m} m`);
  // The drives' soot is shaded on it, in its middle: no cut shape lies on the pad for it.
  assert.equal(m.soot?.length, 1, "burnt once");
  assert.ok(Math.abs(m.soot![0]!.top_m - m.slab.top_m) < 0.1 && Math.hypot(...m.soot![0]!.at) < 1e-6, `${m.soot![0]!.top_m} against ${m.slab.top_m} m`);
  const s = standBuilt(thing(m), hill);
  assert.deepEqual(s.axes[0], [0, 0, 1], "upright, whatever the slope");
  const stern = builtPoint(s, [m.bounds[0][0], 0, 0]);
  const r = m.slab.radius_m;
  assert.ok(stern[2] >= hill(30 + r) - 0.05, "clear of the highest ground under it");
  assert.ok(stern[2] - s.foundation_m <= hill(30 - r), "and founded on the lowest");
});

test("a base and an air plant have slabs and no deck to land on, for what stands on them", () => {
  for (const id of ["ground-base", "air-plant"]) {
    const m = model(id);
    assert.ok(m.slab, id);
    assert.equal(m.deck, undefined, `${id} is no landing pad`);
  }
});

test("a wreck lies the same way every time, another lies another way, and a building leans on its slab", () => {
  const m = model("ground-base");
  const a = standBuilt(thing(m, { wrecked: true }), hill);
  assert.deepEqual(standBuilt(thing(m, { wrecked: true }), hill), a);
  assert.notDeepEqual(standBuilt(thing(m, { wrecked: true, id: "u:x/construct:b" }), hill).axes, a.axes);
  assert.ok(a.axes[0][2] > 0.95 && a.axes[0][2] < 0.9995, "tipped, not toppled");
  const { slab: _, ...ship } = m;
  const lies = standBuilt(thing(ship as BuiltModel, { wrecked: true }), () => 0);
  assert.ok(Math.abs(lies.axes[0][2]) < 1e-9, "a hull lies along the ground");
  for (const s of [a, lies]) {
    const [x, y, z] = s.axes;
    for (const v of [x, y, z]) assert.ok(Math.abs(Math.hypot(...v) - 1) < 1e-9);
    const det = x[0] * (y[1] * z[2] - y[2] * z[1]) - x[1] * (y[0] * z[2] - y[2] * z[0]) + x[2] * (y[0] * z[1] - y[1] * z[0]);
    assert.ok(Math.abs(det - 1) < 1e-9, "a turn, never a mirror");
  }
  assert.ok(footprint(thing(m)) > 5);
});

test("one rule keeps the woods off a base, a pad and a craft, sized by what stands there", () => {
  const far = (m: BuiltModel, more: Partial<BuiltThing> = {}) => clearing(thing(m, more))[0]?.r ?? 0;
  const [base, deck] = [model("ground-base"), model("landing-pad")];
  const high = base.bounds[1][0] - Math.max(0, base.bounds[0][0]);
  assert.ok(Math.abs(far(base) - footprint(thing(base)) - 3 * high) < 1e-6, "three of its own heights past its ground");
  // A deck with nothing on it has room for a craft and no more: a jungle stands close round its pad.
  assert.ok(far(deck) >= footprint(thing(deck)) + deck.deck!.radius_m - 1e-6 && far(deck) < 30, `${far(deck)} m`);
  assert.equal(far(base, { wrecked: true }), 0, "nobody clears the ground for a wreck");
  // The same shape at twice the size clears twice as far, whatever it is.
  for (const kept of [true, false]) assert.equal(clearedTo(8, 30, kept), 2 * clearedTo(4, 15, kept));
  assert.ok(clearedTo(3, 6, false) < clearedTo(3, 6), "a craft in the wild has less than one people keep a pad for");
});

test("woods come up to the sides of a long wreck, and none stands in it", () => {
  const fan = JSON.parse(readFileSync(new URL("../../../store-packs/another-bug-hunt/pack.json", import.meta.url), "utf8")).provides.other;
  const build = fan.designs.find((d: { id: string }) => d.id.endsWith(".hill-ship")).made.build;
  const ship = builtModel(build, { ...palette, parts: [...palette.parts, ...fan.palette.parts] })!;
  for (const more of [{ faces_deg: 300, buried: 0.33 }, {}]) {
    const t = thing(ship, { wrecked: true, ...more });
    const discs = covers(t);
    const stand = standBuilt(t, () => 0);
    for (const b of Object.values(ship.mesh.surfaces))
      for (let i = 0; b && i < b.positions.length; i += 3) {
        const p = builtPoint(stand, [...b.positions.subarray(i, i + 3)]);
        assert.ok(discs.some((d) => Math.hypot(p[0] - d.x, p[1] - d.y) < 1.2 * d.r), `a point of it at ${p} is in the open`);
      }
    assert.ok(discs.every((d) => d.r < footprint(t) / 2), "never a clearing as wide as it is long");
  }
  assert.deepEqual(covers(thing(model("ground-base"))).length, 1);
});

test("a winged craft by itself lies on its belly, and on its launcher it points up", () => {
  const read = (p: string) => JSON.parse(readFileSync(new URL(`../../../store-packs/${p}`, import.meta.url), "utf8"));
  const held = ["parts", "rockets", "craft-parts"].flatMap((f) => read(`spaceflight-parts/builds/${f}.json`).parts);
  const all = { ...palette, parts: [...palette.parts, ...held] };
  const of = (p: string, id: string) => builtModel(read(`${p}/pack.json`).provides.other.designs.find((x: { id: string }) => x.id === id).made.build, all, {})!;
  const down = of("spaceflight-parts", "space-shuttle-orbiter");
  const s = standBuilt(thing(down), () => 5);
  assert.equal(s.axes[0][2], 0, "level");
  assert.deepEqual(s.axes[2], [0, 0, 1], "its fin up");
  assert.ok(Math.abs(builtPoint(s, [0, 0, down.bounds[0][2]])[2] - 5) < 1e-9, "its lowest point on the ground");
  const up = standBuilt(thing(of("for-all-mankind-parts", "fan.for-all-mankind-parts.space-shuttle-stack")), () => 5);
  assert.ok(up.axes[0][2] > 0.99, "upright on its pad");
});

test("a craft on landing legs stands on its pads: none in the ground, three of them on it", () => {
  const read = (p: string) => JSON.parse(readFileSync(new URL(`../../../${p}`, import.meta.url), "utf8"));
  const craft = read("store-packs/spaceflight-parts/pack.json").provides.other;
  const held = ["parts", "rockets", "craft-parts"].flatMap((f) => read(`store-packs/spaceflight-parts/builds/${f}.json`).parts);
  const forms = new Library(readLooks(read("packs/base-ships/pack.json").provides.other));
  const m = builtModel(craft.designs.find((x: { id: string }) => x.id === "apollo-lm").made.build, { ...palette, parts: [...palette.parts, ...held] }, {}, 28, { forms })!;
  assert.equal(m.feet?.length, 4);
  // Pad to pad, the lunar module's legs reach 9.4 m to their outer edges (NASA photograph AS11-40-5927).
  for (const p of m.feet!) assert.ok(Math.abs(Math.hypot(...p) - 4.55) < 0.15, `a pad ${Math.hypot(...p)} m out`);
  // Legs that are parts of their own stand where their form's pads are, not where the plain leg under it ends.
  const fam = read("store-packs/for-all-mankind-parts/pack.json").provides.other;
  const lsam = builtModel(fam.designs.find((x: { id: string }) => x.id.endsWith(".lsam")).made.build, { ...palette, parts: [...palette.parts, ...held, ...(fam.palette ?? fam).parts] }, {}, 28, { forms })!;
  assert.equal(lsam.feet?.length, 4);
  for (const p of lsam.feet!) assert.ok(Math.hypot(...p) > 6, `a pad ${Math.hypot(...p)} m out`);
  // Rolling ground, a quarter metre up and down within the craft's own reach.
  const ground = (x: number, y: number) => 0.25 * Math.sin(x / 2) * Math.cos(y / 3) + x / 20;
  const s = standBuilt(thing(m), ground);
  const over = m.feet!.map((p) => {
    const at = builtPoint(s, [m.bounds[0][0], ...p]);
    return at[2] - ground(at[0], at[1]);
  }).sort((a, b) => a - b);
  assert.ok(over[0]! > -0.02, `no pad in the ground: ${over}`);
  assert.ok(over[2]! < 0.02, `three on it: ${over}`);
});

test("a vehicle stands on its wheels with its nose the way it faces, leaning with the ground, and its lamps look ahead", () => {
  const read = (p: string) => JSON.parse(readFileSync(new URL(`../../../store-packs/${p}`, import.meta.url), "utf8"));
  const all = { ...palette, parts: [...palette.parts, ...read("spaceflight-parts/builds/craft-parts.json").parts, ...read("starship-parts/pack.json").provides.other.palette.parts] };
  const of = (p: string, id: string) => builtModel(read(`${p}/pack.json`).provides.other.designs.find((x: { id: string }) => x.id === id).made.build, all, {})!;
  const lrv = of("spaceflight-parts", "lunar-roving-vehicle");
  const apc = of("mothership-ships", "fan.mothership-ships.comoco-sawtooth");
  assert.deepEqual([lrv.wheels?.length, apc.wheels?.length], [4, 8]);
  // The rover's own figures: 2.286 m between axles, 1.83 m between wheels.
  const span = (k: number) => Math.max(...lrv.wheels!.map((w) => w.at[k]!)) - Math.min(...lrv.wheels!.map((w) => w.at[k]!));
  assert.ok(Math.abs(span(0) - 2.286) < 0.002 && Math.abs(span(1) - 1.83) < 0.002, `${span(0)} by ${span(1)} m`);
  const bottoms = (m: BuiltModel, s: ReturnType<typeof standBuilt>) => m.wheels!.map((w) => builtPoint(s, [w.at[0], w.at[1], w.at[2] - w.r_m]));
  for (const m of [lrv, apc])
    for (const faces_deg of [0, 90, 200]) {
      const t = thing(m, { faces_deg });
      // One in five up to the east: a plane, so every wheel touches.
      const s = standBuilt(t, (x) => x / 5);
      for (const p of bottoms(m, s)) assert.ok(Math.abs(p[2] - p[0] / 5) < 1e-6, `a wheel ${p[2] - p[0] / 5} m off the ground`);
      const a = (faces_deg * Math.PI) / 180;
      assert.ok(s.axes[0][0] * Math.sin(a) + s.axes[0][1] * Math.cos(a) > 0.98, "its nose the way it faces");
      assert.ok(Math.abs(s.axes[2][2] - 1 / Math.hypot(1, 0.2)) < 1e-9 && s.axes[2][0] < 0, "square to the slope");
      const mid = bottoms(m, s).reduce((q, p) => [q[0]! + p[0] / m.wheels!.length, q[1]! + p[1] / m.wheels!.length], [0, 0]);
      assert.ok(Math.hypot(mid[0]! - t.at_m[0], mid[1]! - t.at_m[1]) < 0.02, "over its spot");
      const [x, y, z] = s.axes;
      assert.ok(Math.abs(x[0] * (y[1] * z[2] - y[2] * z[1]) + x[1] * (y[2] * z[0] - y[0] * z[2]) + x[2] * (y[0] * z[1] - y[1] * z[0]) - 1) < 1e-9, "a turn, never a mirror");
    }
  // On rough ground it rocks onto three wheels and none is under it.
  const rough = (x: number, y: number) => 0.2 * Math.sin(1.7 * x) * Math.cos(1.3 * y);
  const gaps = bottoms(lrv, standBuilt(thing(lrv, { faces_deg: 30 }), rough)).map((p) => p[2] - rough(p[0], p[1])).sort((a, b) => a - b);
  assert.ok(gaps[0]! > -0.02 && gaps[2]! < 0.02, `${gaps}`);
  assert.ok(apc.lamps.some((l) => l.aim[0] > 0.9 && l.aim[2] < 0), "its lamps on the ground ahead");
  // The rovers of other worlds stand the same way; a lander that carries one stands as it did.
  assert.equal(of("spaceflight-parts", "craft-d00344").wheels?.length, 8 - 2);
  const on = builtModel({ format: "sse.build/1", name: "x", parts: [{ key: "a", part: "sf-cyl", radius_m: 3, length_m: 4 }, { key: "b", part: "lrv-chassis", on: "a", place: "front" }, ...["w1", "w2", "w3", "w4"].map((point) => ({ key: point, part: "lrv-wheel", on: "b", place: "port", point }))] } as BuildRecipe, all)!;
  assert.equal(on.wheels, undefined);
});

test("a dome among a base's rooms stands on its own made ground on a slope, clear of the land and not left up with the rest", () => {
  const read = (p: string) => JSON.parse(readFileSync(new URL(`../../../store-packs/${p}`, import.meta.url), "utf8")).provides.other;
  const [star, fam] = [read("starship-parts/pack.json"), read("for-all-mankind-parts/pack.json")];
  const all = { ...palette, parts: [...palette.parts, ...(star.palette ?? star).parts, ...(fam.palette ?? fam).parts] };
  const build = JSON.parse(readFileSync(new URL("../../../store-packs/for-all-mankind-parts/builds/isn-mars-base.json", import.meta.url), "utf8"));
  const dome = build.elements.find((e: { part: string }) => e.part.endsWith("base-dome"));
  const m = builtModel({ parts: build.elements }, all, {})!;
  const { plan, feet } = m.floors!;
  const on = plan.of.get(dome.key)!;
  assert.ok(on !== undefined && [...plan.of].filter(([, f]) => f === on).length === 1, "a floor of its own");
  const slope = (x: number) => 0.3 * x;
  const t = thing(m, { at_m: [0, 0] });
  const s = standBuilt(t, slope);
  const under = feet.filter((f) => f.on === on).map((f) => slope(f.at[0]));
  assert.ok(Math.abs(builtPoint(s, [m.bounds[0][0] + s.levels![on]!, 0, 0])[2] - Math.max(...under)) < 1e-6, "on the highest ground under it");
  assert.ok(s.bank, "with ground made up under it");
});

test("on a slope the ground is made up to the floor: a bank at 45 degrees that ends in the land, never a sheer wall", () => {
  const m = model("landing-pad");
  const steep = (x: number) => 0.4 * x;
  const s = standBuilt(thing(m), steep);
  assert.ok(s.bank, "it has a bank");
  const pts = Array.from({ length: s.bank.positions.length / 3 }, (_, i) => builtPoint(s, s.bank!.positions.slice(3 * i, 3 * i + 3)));
  const floor = builtPoint(s, [m.bounds[0][0], 0, 0])[2];
  const r = (m.slab!.radius_m * 1.02) / Math.cos(Math.PI / m.slab!.sides);
  let low = 0;
  for (const p of pts) {
    const out = Math.hypot(p[0] - 30, p[1] + 10) - r;
    if (p[2] < floor - 0.6) {
      low = Math.max(low, floor - p[2]);
      assert.ok(p[2] <= steep(p[0]), "its foot is in the ground");
      assert.ok(floor - p[2] < out + 0.5 + 0.3 + 1, `${floor - p[2]} m down, ${out} m out`);
    }
  }
  assert.ok(low > 10, "a deep one here");
  assert.equal(standBuilt(thing(m), () => 0).bank, undefined, "and none on the level");
});

test("a floodlight's face is bright in its beam alone; a lamp that shines all round is bright from everywhere", () => {
  const flood = { beam_deg: 30 };
  assert.equal(faceShare(flood, [0, 0, -1], [0, 0, -1]), 1);
  assert.ok(faceShare(flood, [0, 0, -1], [0, 0, 1]) < 0.01);
  assert.equal(faceShare({ beam_deg: 180 }, [0, 0, -1], [0, 0, 1]), 1);
});

test("a base looks for level ground near: a shelf on a hillside, not the slope, clear of who stands there and of water", () => {
  const n = 81;
  const half_m = 900;
  const step_m = (2 * half_m) / (n - 1);
  const patch = (h: (x: number, y: number) => number, sea = (_x: number) => false, liquid = 1): Patch => {
    const at = (k: number): [number, number] => [-half_m + (k % n) * step_m, -half_m + Math.floor(k / n) * step_m];
    const height_m = Float32Array.from({ length: n * n }, (_, k) => h(...at(k)));
    return { n, half_m, step_m, height_m, floor_m: height_m, cover: Uint8Array.from({ length: n * n }, (_, k) => (sea(at(k)[0]) ? liquid : 0)) } as unknown as Patch;
  };
  // A hillside that levels off from 300 m to the east.
  const hillside = (x: number) => 0.5 * Math.min(x, 300);
  const b = levellest(patch(hillside), 800, 60);
  assert.ok(b.was > 0.4 && b.slope < 0.08, `${b.was} to ${b.slope}`);
  assert.ok(b.x > 300 && b.x < 460, `${b.x} m`);
  assert.deepEqual(levellest(patch(() => 5), 800, 60), { x: 0, y: 0, slope: 0, was: 0 });
  assert.ok(Math.hypot(...((q) => [q.x - 360, q.y])(levellest(patch(hillside), 800, 60, { x: 360, y: 0, r_m: 100 }))) >= 100);
  // Water, molten rock and methane alike.
  for (const liquid of [1, 2, 3]) assert.ok(levellest(patch(hillside, (x) => x > 250, liquid), 800, 60).x <= 250);
});

const cells = (list: [string, number, number, string, number?][], rest: BuildRecipe["parts"] = []): BuildRecipe =>
  buildOfPlan({ name: "b", cell_m: 3.6, rooms: list.map(([key, e, n, part, turn = 0]) => ({ key, e, n, part, turn, style: "dome" })), rest, ways: [] }, palette);

test("rooms that touch are one level chunk; a passage from chunk to chunk slopes between them, and one with a room at its side does not", () => {
  // Two halls joined by a passage of three cells, a store against the far one, a shed on its own.
  const m = builtModel(cells([["a", 0.5, 0.5, "room-hall-3x3"], ["way", 3.5, 0.5, "room-passage-3", 90], ["b", 6.5, 0.5, "room-hall-3x3"], ["s", 9, 0.5, "room-stores"], ["shed", 0.5, 20.5, "room-hall-3x3"]], [{ key: "lamp", part: "floodlight", on: "b", place: "front" }]), palette)!;
  const { plan } = m.floors!;
  assert.equal(plan.chunks, 3);
  assert.deepEqual(plan.ramps.map((r) => r.key), ["way"]);
  assert.equal(plan.of.get("b"), plan.of.get("s"));
  const slope = (x: number) => 0.12 * x;
  const t = thing(m, { at_m: [0, 0] });
  const s = standBuilt(t, slope);
  const [a, b] = [s.levels![plan.of.get("a")!]!, s.levels![plan.of.get("b")!]!];
  // Each is on the highest ground under it: the second stands higher, by no more than a person walks up.
  assert.ok(b - a > 1.5 && b - a <= RAMP_MOST * 10.8 + 1e-6, `${b - a}`);
  // The shed, joined to nothing, is on its own ground however the ramp lifts the hall.
  assert.ok(Math.abs(builtPoint(s, [s.levels![plan.of.get("shed")!]!, 0, 0])[2] - slope(5.65)) < 0.05);
  // Nothing is under the land, and the lamp went up with its hall.
  const { positions } = lifted(m, s.levels!);
  for (let i = 0; i < positions.length; i += 3) {
    const p = builtPoint(s, [positions[i]!, positions[i + 1]!, positions[i + 2]!]);
    assert.ok(p[2] > slope(p[0]) - 0.05, `${p}`);
  }
  assert.ok(Math.abs(lampPoint(t, s, m.lamps[0]!)[2] - builtPoint(s, m.lamps[0]!.at)[2] - b) < 1e-9);
  // The ramp meets each hall's floor.
  const r = plan.ramps[0]!;
  const ends = [0, 1].map((k) => liftOf(plan, s.levels!, plan.chunks, r.from[0] + k * r.length_m * r.along[0], r.from[1] + k * r.length_m * r.along[1]).up);
  assert.deepEqual(ends.map((x) => x.toFixed(6)), [a, b].map((x) => x.toFixed(6)));
  // On a cliff no ramp is steeper than it may be: the low chunk is raised to it.
  const cliff = standBuilt(t, (x) => (x > 10 ? 12 : 0));
  assert.ok(Math.abs(cliff.levels![plan.of.get("b")!]! - cliff.levels![plan.of.get("a")!]! - RAMP_MOST * 10.8) < 1e-6);
  // Land that humps up under the passage lifts both ends clear of it.
  const hump = standBuilt(t, (x) => 3 * Math.exp(-(((x - 10.8) / 3) ** 2)));
  assert.ok(hump.origin[2] > 2);
  assert.ok(standBuilt(t, () => 5).levels!.every((x) => x === 0));
});

test("a wall of plates knows where each point of it is in metres, and one of a single stuff has no joints", () => {
  const tank = (style: string) => builtModel({ format: "sse.build/1", name: "T", parts: [{ key: "a", part: "room-tank", radius_m: 8, length_m: 20, style }] } as BuildRecipe, palette)!;
  const spread = (m: BuiltModel) => {
    assert.equal(m.uvs.length / 2, m.positions.length / 3, "one place on the wall for each corner");
    let [lo, hi] = [Infinity, -Infinity];
    for (let i = 1; i < m.uvs.length; i += 2) [lo, hi] = [Math.min(lo, m.uvs[i]!), Math.max(hi, m.uvs[i]!)];
    return hi - lo;
  };
  const round = 2 * Math.PI * 8;
  assert.ok(spread(tank("drum")) > 0.9 * round && spread(tank("drum")) < 1.3 * round, `${spread(tank("drum"))} m round a tank ${round} m round`);
  assert.equal(new Set(tank("inflatable").uvs).size, 1, "fabric has none anywhere");
  assert.ok(palette.room_styles.filter((s: { seams?: boolean }) => s.seams === false).length > 5);
  // Round to the eye: from its foot no flat strays more than a few centimetres from the curve.
  assert.ok(8 * (1 - Math.cos(Math.PI / (roomOutline({ hint: "body", length_m: 20, radius_m: 8, round_ends: 2, roof: "tank" } as never).length))) < 0.03);
  assert.equal(sidesFor(8, 50), 8, "a coarse drawing stays coarse");
  assert.ok(sidesFor(28, 50) > 60 && sidesFor(28, 1) === 28);
});
