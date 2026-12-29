// A ready-made crew wheel and the word about what would hit what (CW1): laid out from the palette's parts, turning at
// the kernel's rate, changed and read back; and the hits seen on real designs and refused by none.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { packDesigns } from "../src/assembly.ts";
import { addCrewWheel, crewWheelOf, setCrewWheel, spinCrewWheel, wheelLimits, WHEEL_PODS } from "../src/crew-wheel.ts";
import { movingHits } from "../src/moving-hits.ts";
import { frameOf, placeBuild, type BuildRecipe } from "../src/ship-build.ts";
import { withFloors, type ShipState } from "../src/ship-states.ts";
import { comfortWords, type PartsPalette } from "../../ui-contract/src/index.ts";
import { packOf, shipKernel } from "./ship-kernel.ts";

const json = (p: string) => JSON.parse(readFileSync(new URL(`../../../${p}`, import.meta.url), "utf8"));
const palette = packOf("base-parts").provides.other.palette as PartsPalette;
const ship = (): BuildRecipe => ({ format: "sse.build/1", name: "Tug", parts: [
  { key: "tank", part: "tank-4m", length_m: 20 },
  { key: "engine", part: "engine-rl10a-3", on: "tank", place: "behind" },
  { key: "spine", part: "truss", on: "tank", place: "front", length_m: 20 },
] });
const at = { on: "spine", place: "front" } as const;
const ids = (b: BuildRecipe) => b.parts.map((x) => x.key);
const dot = (a: readonly number[], b: readonly number[]) => a.reduce((s, v, i) => s + v * b[i]!, 0);

test("one wheel goes on whole: every room square to its spoke, the same distance out, evenly round", () => {
  for (const pods of WHEEL_PODS) {
    const got = addCrewWheel(ship(), [], palette, at, { pods, floor_m: 40 })!;
    const { placed, notes } = placeBuild(got.build, palette);
    assert.deepEqual(notes, []);
    const hub = frameOf(placed.find((q) => q.key === got.hub)!);
    const rooms = placed.filter((q) => q.part.kind === "habitat");
    assert.equal(rooms.length, pods);
    for (const q of rooms) {
      const { c, m } = frameOf(q);
      const out = c.map((v, i) => v - hub.c[i]!);
      assert.ok(Math.abs(Math.hypot(...out) + q.part.shape.radius_m - 40) < 1e-3, `${pods}: ${Math.hypot(...out)}`);
      assert.ok(Math.abs(out[0]!) < 1e-9, "in the wheel's own plane");
      assert.ok(Math.abs(m[0]) < 1e-9 && Math.abs(dot(m.slice(0, 3), out)) < 1e-6, `${pods}: it lies round the wheel`);
    }
    const round = rooms.map((q) => Math.atan2(frameOf(q).c[1], frameOf(q).c[2])).sort((a, b) => a - b);
    round.slice(1).forEach((v, i) => assert.ok(Math.abs(v - round[i]! - (2 * Math.PI) / pods) < 1e-9));
    assert.deepEqual(movingHits(placed, withFloors(got.states, placed)), [], `${pods} rooms clear the ship`);
  }
});

test("the kernel turns it: the weight asked for at the measured floor, and a pair leaves the ship still", async () => {
  const k = await shipKernel();
  try {
    const sums = async (g: { build: BuildRecipe; states: ShipState[] }) => (await k.sums({ build: g.build, states: withFloors(g.states, placeBuild(g.build, palette).placed) } as never)).states!;
    const one = addCrewWheel(ship(), [], palette, at)!;
    assert.deepEqual(one.states.map((s) => s.id), ["turning", "still"], "it stands turning, and can be held still");
    const [turning, still] = await sums(one);
    assert.equal(still!.sections, undefined);
    const [w] = turning!.sections!;
    assert.equal(w!.decks.length, 4);
    // sqrt(0.379 g0 / 25 m) in turns a minute.
    assert.ok(Math.abs(w!.rpm! - 3.68) < 0.01, `${w!.rpm}`);
    for (const d of w!.decks) assert.ok(Math.abs(d.radius_m - 25) < 0.06 && Math.abs(d.felt_g - 0.379) < 0.001, JSON.stringify(d));
    assert.equal(comfortWords(w), null);
    assert.ok(turning!.turning_left! > 0.99, "one alone pushes the ship round the other way");

    const two = addCrewWheel(ship(), [], palette, at, { pair: true })!;
    const pair = (await sums(two))[0]!;
    assert.equal(pair.sections!.length, 2);
    assert.deepEqual(pair.sections!.map((s) => s.axis![0]), [1, -1]);
    assert.ok(Math.abs(pair.turning_left!) < 1e-6, `${pair.turning_left}`);
    const { placed } = placeBuild(two.build, palette);
    assert.deepEqual(movingHits(placed, withFloors(two.states, placed)), [], "the two pass clear of each other");

    // Too small for home's weight: said, with a size and a weight that would do, and built all the same.
    const small = addCrewWheel(ship(), [], palette, at, { floor_m: 12, felt_g: 1 })!;
    const s = (await sums(small))[0]!.sections![0]!;
    assert.match(comfortWords(s)!, /Faster than most people get used to \(4 turns a minute\)\. It would be comfortable with its floor 56 m out, or at 0\.21 g\./);
    const larger = (await sums(setCrewWheel(small.build, small.states, palette, small.hub, { floor_m: 56 })))[0]!.sections![0]!;
    assert.equal(comfortWords(larger), null);
    // Heavier as it grows: its mass is the kernel's, from its size.
    const t = async (g: { build: BuildRecipe }) => (await k.sums({ build: g.build })).totals!;
    const [bare, with_, more] = [await t({ build: ship() }), await t(one), await t(two)];
    assert.deepEqual(with_.unmassed, bare.unmassed);
    assert.ok(with_.dry_t > bare.dry_t + 10 && Math.abs(more.dry_t - with_.dry_t - (with_.dry_t - bare.dry_t)) < 0.05 * with_.dry_t, `${bare.dry_t} ${with_.dry_t} ${more.dry_t}`);
  } finally {
    await k.close();
  }
});

test("a wheel is read back and changed: paint and what is clipped on stay, the ship goes on beyond a pair", () => {
  let g = addCrewWheel(ship(), [], palette, at)!;
  g.build.parts.push({ key: "nose", part: "crew-capsule", on: g.hub, place: "front" }, { key: "port", part: "docking-port", on: `${g.hub}-pod-4`, place: "front" });
  g.build.parts = g.build.parts.map((b) => (b.key.includes("-pod-") ? { ...b, paint: "#C8402A" } : b));
  const read = (key: string, b = g.build) => crewWheelOf(b, palette, key)!;
  for (const k of [g.hub, `${g.hub}-spoke-2`, `${g.hub}-pod-3`]) assert.equal(read(k).hub, g.hub);
  assert.equal(crewWheelOf(g.build, palette, "tank"), null);
  assert.deepEqual({ ...read(g.hub), kit: 0, parts: 0 }, { kit: 0, parts: 0, hub: g.hub, other: null, link: null, floor_m: 25, pods: 4, pod_m: 8, pair: false, across_m: 4 });

  const two = setCrewWheel(g.build, g.states, palette, g.hub, { pair: true, pods: 6, floor_m: 30 });
  const w = read(`${g.hub}-pair-pod-6`, two.build);
  assert.deepEqual([w.hub, w.pods, w.floor_m, w.pair, w.parts.length], [g.hub, 6, 30, true, 27]);
  assert.equal(two.build.parts.find((b) => b.key === "nose")!.on, `${g.hub}-pair`);
  assert.ok(ids(two.build).includes("port"));
  assert.ok(two.build.parts.filter((b) => b.key.includes("-pod-")).every((b) => b.paint === "#C8402A"), "new rooms are painted like the first");
  assert.equal(two.states[0]!.sections!.length, 2);
  assert.deepEqual(placeBuild(two.build, palette).notes, []);

  const back = setCrewWheel(two.build, two.states, palette, `${g.hub}-pair`, { pair: false, pods: 3 });
  assert.equal(back.build.parts.find((b) => b.key === "nose")!.on, g.hub);
  assert.ok(!ids(back.build).includes("port"), "what was on the fourth room goes with it");
  assert.equal(back.states[0]!.sections!.length, 1);
  assert.deepEqual(placeBuild(back.build, palette).notes, []);

  // Weight: one word turns both of a pair, opposite ways; none holds it still.
  const quick = spinCrewWheel(two.build, two.states, palette, g.hub, "turning", { rpm: 2 })[0]!.sections!;
  assert.deepEqual(quick.map((x) => [x.spin.rpm, x.spin.axis![0]]), [[2, 1], [2, -1]]);
  assert.equal(spinCrewWheel(two.build, two.states, palette, g.hub, "turning", null)[0]!.sections, undefined);
  // With no states kept, asking it to turn makes the same two a new wheel comes with; holding it still makes none.
  const made = spinCrewWheel(two.build, [], palette, g.hub, null, { felt_g: 0.3 });
  assert.deepEqual(made.map((s) => [s.id, s.sections?.length ?? 0]), [["turning", 2], ["still", 0]]);
  assert.deepEqual(spinCrewWheel(two.build, [], palette, g.hub, null, null), []);

  // Out of range is brought to what can be built.
  const tiny = setCrewWheel(g.build, g.states, palette, g.hub, { floor_m: 1, pods: 5, pod_m: 900 });
  const small = read(g.hub, tiny.build);
  const lim = wheelLimits(small, palette, tiny.build);
  assert.deepEqual([small.pods, small.floor_m, small.pod_m], [4, lim.floor_m[0], lim.pod_m[1]]);
  assert.deepEqual(placeBuild(tiny.build, palette).notes, []);
});

test("it goes on anywhere, and starts a build", () => {
  const first = addCrewWheel({ format: "sse.build/1", name: "Ring", parts: [] }, [], palette, null, { pair: true })!;
  assert.deepEqual(placeBuild(first.build, palette).notes, []);
  assert.equal(first.states[0]!.sections!.length, 2);
  // At a node's side port the hub stands across the ship; its spokes turn about it, and nothing else does.
  const node: BuildRecipe = { format: "sse.build/1", name: "Station", parts: [{ key: "node", part: "node-4" }] };
  const side = addCrewWheel(node, [], palette, { on: "node", place: "port", point: "port1" }, { pair: true, floor_m: 20 })!;
  assert.ok(side.states[0]!.sections!.every((x) => x.parts.every((k) => k.includes("-spoke-"))));
  const { placed } = placeBuild(side.build, palette);
  assert.ok(Math.abs(side.states[0]!.sections![0]!.spin.axis![2]) > 0.999, "it turns about its own hub, across the ship");
  assert.deepEqual(movingHits(placed, side.states), []);
  // Let into a ship already joined up: what was there goes on from the wheel's far side, a pair's too.
  for (const pair of [false, true]) {
    const mid = addCrewWheel(ship(), [], palette, { on: "tank", place: "front" }, { pair })!;
    assert.equal(mid.build.parts.find((b) => b.key === "spine")!.on, pair ? `${mid.hub}-pair` : mid.hub);
    const got = placeBuild(mid.build, palette);
    assert.deepEqual(got.notes, []);
    assert.deepEqual(movingHits(got.placed, mid.states), []);
  }
  // A second one on a ship that turns already turns with it, in the states where something turns.
  const again = addCrewWheel(side.build, side.states, palette, { on: "node", place: "front" }, {}, "still")!;
  assert.equal(again.hub, "crew-wheel-2");
  assert.deepEqual(again.states.map((s) => s.sections?.length ?? 0), [3, 1]);
});

test("a word about what turning parts would hit: any parts, by name, and none that only share a joint", () => {
  const wing = (g: { build: BuildRecipe; states: ShipState[] }, along: number) => {
    const build = { ...g.build, parts: [...g.build.parts, { key: "w1", part: "solar-panel", on: "spine", place: "hull" as const, along, length_m: 8, clock_deg: 90, sym: "w" }, { key: "w2", part: "solar-panel", on: "spine", place: "hull" as const, along, length_m: 8, clock_deg: 270, sym: "w" }] };
    const { placed } = placeBuild(build, palette);
    return movingHits(placed, g.states);
  };
  const g = addCrewWheel(ship(), [], palette, at)!;
  assert.deepEqual(wing(g, 0.3), [], "panels astern of it are clear");
  const hit = wing(g, 1);
  assert.equal(hit.length, 1);
  assert.equal(hit[0]!.state, "turning");
  assert.deepEqual(hit[0]!.b.sort(), ["w1", "w2"]);
  assert.match(hit[0]!.words, /^As it turns, the .*wheel spoke.* ×4.* would hit the .*×2\. Move one of them/);
  // Two crew wheels side by side with nothing between.
  const two = addCrewWheel(g.build, g.states, palette, { on: g.hub, place: "front" })!;
  const [a, b] = [placeBuild(two.build, palette).placed, two.states.map((s) => (s.sections ? { ...s, sections: s.sections.map((x, i) => ({ ...x, spin: { rpm: 2 + i } })) } : s))];
  assert.deepEqual(movingHits(a, b), [], "touching along their edges is not hitting");
  const wide = { ...two.build, parts: two.build.parts.map((x) => (x.key.includes("-pod-") ? { ...x, radius_m: 2.6 } : x)) };
  assert.match(movingHits(placeBuild(wide, palette).placed, b)[0]!.words, /^As they turn, the .* on the other\. Set them further apart\.$/);
});

test("a word about what folding and letting out would go through", () => {
  const b: BuildRecipe = { format: "sse.build/1", name: "Hinged", parts: [
    { key: "hull", part: "tank-4m", length_m: 20 },
    { key: "joint", part: "swing-joint", on: "hull", place: "front" },
    { key: "arm", part: "truss", on: "joint", place: "front", length_m: 14 },
    { key: "rack", part: "truss", on: "hull", place: "hull", along: 1, clock_deg: 0, length_m: 12, out_m: 5 },
    { key: "rack2", part: "truss", on: "hull", place: "hull", along: 1, clock_deg: 180, length_m: 12, out_m: 5 },
  ] };
  const { placed } = placeBuild(b, palette);
  const states: ShipState[] = [{ id: "straight", to: [{ state: "swung", s: 60 }] }, { id: "swung", poses: { joint: "across" }, to: [{ state: "straight", s: 60 }] }];
  const hits = movingHits(placed, states);
  assert.ok(hits.some((h) => h.state === "swung" && h.a.includes("arm") && /^On the way to Swung, the truss or spine would go through the truss or spine\.$/.test(h.words)), JSON.stringify(hits));
  assert.deepEqual(movingHits(placeBuild({ ...b, parts: b.parts.slice(0, 3) }, palette).placed, states), []);
});

test("the packs' own ships turn and change shape clear of themselves", () => {
  const seen: string[] = [];
  const HAIL = json("store-packs/hail-mary/pack.json");
  const parts = [palette.parts, ...["parts", "craft-parts", "rockets"].map((f) => json(`store-packs/spaceflight-parts/builds/${f}.json`).parts), json("store-packs/starship-parts/pack.json").provides.other.palette.parts, json("store-packs/for-all-mankind-parts/pack.json").provides.other.palette.parts, HAIL.provides.other.palette?.parts ?? []].flat();
  for (const d of packDesigns([json("store-packs/for-all-mankind-parts/pack.json"), json("store-packs/starship-parts/pack.json"), HAIL])) {
    if (!d.states?.length || !d.build) continue;
    const at = (build: BuildRecipe) => placeBuild(build, { parts } as PartsPalette).placed;
    assert.deepEqual(movingHits(at(d.build), d.states).map((h) => h.words), [], d.id);
    seen.push(d.id.split(".").at(-1)!);
    // With both its wheels on one hub, as they first were drawn, the arms go through each other.
    if (d.id.endsWith("uss-bradford")) assert.match(movingHits(at({ ...d.build, parts: d.build.parts.map((b) => (b.key.startsWith("arm-2") ? { ...b, on: d.build!.parts.find((x) => x.key.startsWith("arm-1"))!.on! } : b)) }), d.states)[0]!.words, /^As they turn/);
  }
  for (const id of ["uss-bradford", "dunlin", "hail-mary", "side-by-side"]) assert.ok(seen.includes(id), id);
});
