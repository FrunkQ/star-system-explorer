// A base by water (WC1): it finds the shore of a sea, a lake or a river of any liquid, runs a dock out to where its boats
// float, and moors them there; how deep each sits follows from its mass and the liquid's.
import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { builtModel, builtPoint, chooseFleet, dockAt, draughtOf, everyPart, kernelHullOf, fleetOfBuild, findDock, floatHullOf, groundReach, layRound, planOfBuild, floats, isDock, liquidOfRivers, makeBase, parkFleet, peopleOf, placeBuild, standBuilt, shoreside, shoresideStands, type BuildRecipe, type LiquidAt, type MadeBase, type Wet } from "../src/index.ts";
import { baseVehicles, type BaseDesignRules, type BaseSums, type FloatPlan, type PartsPalette } from "../../ui-contract/src/index.ts";

const pack = (p: string) => JSON.parse(readFileSync(new URL(`../../../${p}/pack.json`, import.meta.url), "utf8"));
const parts = pack("packs/base-parts").provides.other;
const palette = parts.palette as PartsPalette;
const rules = pack("packs/base-ships").provides.other.base_design as BaseDesignRules;
const sheet = pack("packs/base-reference").provides.reference.substances as { id: string; phases: { density_liquid?: { v: number } } }[];
const rho = (id: string) => sheet.find((s) => s.id === id)!.phases.density_liquid!.v;
const [WATER, METHANE] = [rho("h2o"), rho("ch4")];
const kept = new Map<string, BuildRecipe>(parts.designs.map((d: { id: string; made: { build: BuildRecipe } }) => [d.id, d.made.build]));
const offered = baseVehicles([{ provides: { other: parts } }]);
const boats = offered.filter((v) => parts.designs.find((d: { id: string }) => d.id === v.id).vehicle.moves === "floats");
const hull = (id: string) => floatHullOf(placeBuild(kept.get(id)!, palette).placed);

const base = async (people: number, purpose = "settlement", seed = 1): Promise<MadeBase> => {
  const t = { population: people, people: "human", volume_m3: 50 * people, inside_pa: 1e5, outside_pa: 1e5, push: "even", wall_m: 0.01, round: false, dug_in: false, allowed_dose_sv_s: 1.6e-9, power_w: 1e4 * people, source: "solar", source_why: "sun", panels_m2: 20 * people, radiator_m2: 0, standoff_m: 0, stores: [], fuel: [] } as unknown as BaseSums;
  return makeBase({ name: "Test", purpose, people, seed, walkable: true, style: "prefab" }, rules, palette, t, async () => t, kept);
};
const list = (m: MadeBase, people = 0) => {
  const f = m.pieces[0]!.recipe.fleet!;
  return chooseFleet(f, people || peopleOf(f, m.plan, palette), offered);
};
/** A sea to the south of a line, its floor falling away. */
const sea = (edge: number, slope = 0.08, density = WATER): Wet => ({ density, at: (_x, y) => (y < edge ? { level_m: 0, depth_m: slope * (edge - y) } : null) });
const corners = (v: { east_m: number; north_m: number; faces_deg: number; vehicle: { size_m: [number, number] } }) => {
  const h = (v.faces_deg * Math.PI) / 180;
  const [l, w] = [v.vehicle.size_m[0] / 2, v.vehicle.size_m[1] / 2];
  return [[0, 0], [l, w], [l, -w], [-l, w], [-l, -w]].map(([a, b]) => [v.east_m + a! * Math.sin(h) + b! * Math.cos(h), v.north_m + a! * Math.cos(h) - b! * Math.sin(h)] as const);
};

test("there is a boat for every job on the water, and each floats level at a depth its weight says", () => {
  assert.equal(boats.length, 7);
  for (const j of rules.fleet!.jobs.filter((x) => x.by === "dock")) assert.ok(boats.some((v) => v.look === "plain" && v.jobs.includes(j.id)), j.id);
  for (const v of boats) {
    const h = hull(v.id)!;
    assert.ok(floats(h, WATER) && floats(h, METHANE), `${v.id} floats on both`);
    // Archimedes: what it pushes aside weighs what it does.
    assert.ok(Math.abs(draughtOf(h, METHANE) * METHANE * h.waterplane_m2 - h.mass_kg) < 1e-6);
    assert.ok(Math.abs(draughtOf(h, METHANE) / draughtOf(h, WATER) - WATER / METHANE) < 1e-9);
    // Ten times too light a liquid holds nothing like it up.
    assert.ok(!floats(h, WATER / 12), v.id);
    const model = builtModel(kept.get(v.id)!, palette)!;
    assert.ok(model.floats && !model.wheels, v.id);
    const thing = { id: v.id, name: "", at_m: [30, -20] as [number, number], model, wrecked: false, faces_deg: 90 };
    const deep = standBuilt(thing, () => 7, () => ({ level_m: 7, depth_m: 40, density: METHANE }));
    const keel = builtPoint(deep, [0, 0, -h.keel_m])[2];
    assert.ok(Math.abs(keel - (7 - draughtOf(h, METHANE))) < 1e-6, `${v.id} sits at its draught`);
    // Its bow points where it was told, and its middle is where it was put.
    const [bow, mid] = [builtPoint(deep, [model.bounds[1][0], 0, 0]), builtPoint(deep, [(model.bounds[0][0] + model.bounds[1][0]) / 2, 0, 0])];
    assert.ok(bow[0] > mid[0] + 2 && Math.abs(bow[1] - mid[1]) < 1e-6 && Math.abs(mid[0] - 30) < 1e-6 && Math.abs(mid[1] + 20) < 1e-6);
    // Aground in shallows, and on dry land where the liquid has gone.
    assert.ok(Math.abs(builtPoint(standBuilt(thing, () => 7, () => ({ level_m: 7, depth_m: 0.02, density: WATER })), [0, 0, -h.keel_m])[2] - 6.98) < 1e-6);
    assert.ok(Math.abs(builtPoint(standBuilt(thing, () => 3), [0, 0, -h.keel_m])[2] - 3) < 1e-6);
  }
});

test("a base by a sea has a dock that reaches deep enough, a track to it, and its boats alongside", async () => {
  for (const [people, purpose] of [[6, "outpost"], [30, "science"], [90, "settlement"], [120, "port"]] as const)
    for (const density of [WATER, METHANE]) {
      const m = await base(people, purpose);
      const wet = sea(-170, 0.08, density);
      const w = shoreside(m, list(m), palette, wet, hull)!;
      const said = `${people} at ${purpose}, ${density}`;
      assert.ok(w?.dock && isDock(w.dock.recipe), said);
      assert.deepEqual(shoreside(m, list(m), palette, wet, hull), w);
      assert.ok(Math.abs(w.dock!.shore[1] + 170) < 3 && Math.abs(w.dock!.faces_deg - 180) < 20, said);
      assert.ok(w.ways.length && w.ways.at(-1)!.points.some((p) => Math.hypot(p[0] - w.dock!.shore[0], p[1] - w.dock!.shore[1]) < 1), said);
      assert.equal(w.boats.length, list(m).filter((v) => v.job.by === "dock").length, said);
      for (const b of w.boats) {
        const need = draughtOf(hull(b.vehicle.id)!, density);
        for (const [x, y] of corners(b)) assert.ok((wet.at(x, y)?.depth_m ?? 0) > need, `${said}: ${b.id} afloat`);
        for (const o of w.boats) if (o !== b) assert.ok(Math.hypot(o.east_m - b.east_m, o.north_m - b.north_m) > (o.vehicle.size_m[1] + b.vehicle.size_m[1]) / 2, `${said}: ${b.id} and ${o.id}`);
      }
      // Its stores stand on the bank at its foot, dry, and hard ground runs from them to it.
      assert.ok(w.works && !wet.at(w.works.east_m, w.works.north_m - groundReach(w.works.recipe, palette)), said);
      assert.ok(Math.hypot(w.works!.east_m - w.dock!.shore[0], w.works!.north_m - w.dock!.shore[1]) < 40 && w.ways.at(-1)!.kind === "road", said);
      assert.ok(!shoreside(m, list(m), palette, wet, hull, { flat: () => false })!.works, "none on a slope");
      // What is parked after keeps off it, and no boat is parked on land.
      const f = m.pieces[0]!.recipe.fleet!;
      const on = parkFleet(m, list(m), palette, f.seed, { standing: shoresideStands(w) });
      assert.ok(on.length && on.every((v) => v.job.by !== "dock"), said);
    }
});

test("there is no dock where there is nothing to float on, it is out of reach, or it is too shallow or too light", async () => {
  const m = await base(60);
  const side = (at: LiquidAt, density = WATER) => shoreside(m, list(m), palette, { at, density }, hull);
  assert.equal(side(() => null), null);
  assert.equal(side(sea(-2000).at), null);
  assert.equal(side(sea(-170, 0.002).at), null);
  assert.equal(side(sea(-170).at, 60), null);
});

test("more people have every boat fewer had, where it lies, and a base with a dock is given no other", async () => {
  const m = await base(120, "port");
  const wet = sea(-170);
  let had: string[] = [];
  const first = shoreside(m, list(m, 100), palette, wet, hull)!;
  const dock = dockAt(first.dock!.recipe, palette, first.dock!.east_m, first.dock!.north_m, first.dock!.faces_deg);
  assert.ok(Math.hypot(dock.shore[0] - first.dock!.shore[0], dock.shore[1] - first.dock!.shore[1]) < 0.3 && dock.length_m === first.dock!.length_m && dock.half_m === first.dock!.half_m);
  for (const people of [4, 20, 60, 200]) {
    const w = shoreside(m, list(m, people), palette, wet, hull, { had: dock });
    assert.ok(w && !w.dock);
    const now = w.boats.map((b) => `${b.id} ${b.vehicle.id}`);
    assert.ok(had.every((b) => now.includes(b)), `${people}`);
    had = now;
  }
  assert.ok(had.length >= 3 && had.length <= 4, `${had.length}`);
  const lying = first.boats.map((b) => ({ east_m: b.east_m, north_m: b.north_m, reach_m: b.vehicle.size_m[0] / 2 }));
  const more = shoreside(m, list(m, 200).slice(-1), palette, wet, hull, { had: dock, standing: lying })!;
  assert.ok(more.boats.every((b) => lying.every((l) => Math.hypot(b.east_m - l.east_m, b.north_m - l.north_m) > b.vehicle.size_m[1])));
});

test("a flowing river is somewhere to moor, and the dock leaves most of it open; a frozen or dry one is not", async () => {
  const at = { lat_deg: 0, lon_deg: 0 };
  const R = 6.371e6;
  const v = (lon: number) => ({ lat_deg: -180 / (R * (Math.PI / 180)), lon_deg: lon, z_m: 50, bank_m: 52, width_m: 120, depth_m: 4, channel_width_m: 130, channel_depth_m: 5, speed_m_s: 1, heading_rad: 0 });
  const river = (state: string, more = {}) => [{ id: 1, state, style: "", slope: 0.001, vertices: [{ ...v(-0.02), ...more }, { ...v(0.02), ...more }] }];
  const wet = liquidOfRivers(river("flowing"), at, R);
  assert.deepEqual([wet(0, -180)!.level_m, wet(0, -180)!.depth_m, wet(0, -90)], [50, 4, null]);
  const m = await base(60);
  const w = shoreside(m, list(m), palette, { at: wet, density: WATER }, hull)!;
  assert.ok(w.dock && w.boats.length);
  assert.ok(w.dock.length_m <= 0.45 * 120);
  for (const b of w.boats) for (const [x, y] of corners(b)) assert.ok(wet(x, y), b.id);
  for (const state of ["frozen", "dry"]) assert.equal(liquidOfRivers(river(state), at, R)(0, -180), null);
  assert.equal(liquidOfRivers(river("flowing", { bank_m: 90 }), at, R)(0, -180), null);
});

test("every base a pack brings has something to drive, with no fleet written in it, and an older one gains more as it grows", () => {
  const all = ["packs/base-parts", "store-packs/another-bug-hunt", "store-packs/for-all-mankind-parts", "store-packs/starship-to-mars-craft"].map(pack);
  const every = everyPart(parts.palette, all.slice(1));
  const vehicles = baseVehicles(all);
  const designs = new Map(all.flatMap((p) => p.provides.other.designs).map((d: { id: string }) => [d.id, d])) as never;
  const seen: string[] = [];
  for (const d of all.flatMap((p) => p.provides.other.designs) as { id: string; class: string; made: { build?: BuildRecipe } }[]) {
    const recipe = d.made.build;
    if (d.class !== "site" || !recipe?.crew) continue;
    const plan = planOfBuild(recipe, every);
    const f = fleetOfBuild(recipe, plan, rules, every, { outside_pa: 0 })!;
    const round = layRound({ plan, pieces: [{ id: "base", name: "", recipe, east_m: 0, north_m: 0 }] }, chooseFleet(f.fleet, f.people, vehicles), { designs, palette: every }, f.fleet.seed);
    assert.ok(round.parked.length, d.id);
    // One that is not made of rooms is parked round, never on.
    if (!plan) for (const v of round.parked) assert.ok(Math.hypot(v.east_m, v.north_m) > groundReach(recipe, every), `${d.id}: ${v.id}`);
    seen.push(d.id);
  }
  assert.ok(seen.includes("fan.another-bug-hunt.heron-station") && seen.includes("modular-base") && seen.length > 15, seen.join());
  // A base kept before there were fleets: its rules come from its own rooms, and more rooms bring more.
  const old = parts.designs.find((d: { id: string }) => d.id === "modular-base").made.build as BuildRecipe;
  const plan = planOfBuild(old, palette)!;
  const was = fleetOfBuild(old, plan, rules, palette)!;
  assert.equal(was.people, 24);
  assert.ok(Math.abs(peopleOf(was.fleet, plan, palette) - 24) < 1e-9);
  const ids = (n: number) => chooseFleet(was.fleet, n, offered).map((v) => v.id);
  assert.ok(ids(24).every((x) => ids(48).includes(x)) && ids(48).length > ids(24).length);
  assert.equal(fleetOfBuild({ ...old, crew: undefined, parts: old.parts.filter((p) => p.part === "room-passage-2") } as BuildRecipe, null, rules, palette), null);
  // Its pack may say what its rooms do not.
  assert.equal(fleetOfBuild({ ...old, drives: { look: "soviet" } }, plan, rules, palette)!.fleet.look, "soviet");
});

test("no dock goes out from a liquid that stands over the land beside it like a wall", () => {
  const o = { from: [0, 0] as const, within_m: 400, need_m: 1, long_m: 6, beam_m: 3, big: false, clear: () => true, name: "dock" };
  const sea = (deep: (x: number) => number) => (x: number) => (x > 100 ? { level_m: 0, depth_m: deep(x) } : null);
  assert.ok(findDock(sea((x) => 0.2 * (x - 100)), palette, o));
  assert.equal(findDock(sea(() => 300), palette, o), null);
});

test("the kernel floats each boat and dock just as deep, level, and says what waves do to it", async () => {
  const { nodeKernel } = await import("../../ui-contract/test/node-kernel.ts");
  const k = nodeKernel();
  const waves = [{ wavelength_m: 40, amplitude_m: 0.5, period_s: 5.06, along_deg: 30 }];
  try {
    for (const v of boats) {
      const model = builtModel(kept.get(v.id)!, palette)!;
      const h = kernelHullOf(v.id, model.floats!, model.bounds);
      // It covers as much of the surface as its parts say.
      const s = h.stations;
      const area = s.slice(1).reduce((t, q, i) => t + ((q.width_m + s[i]!.width_m) / 2) * (q.at_m - s[i]!.at_m), 0);
      assert.ok(Math.abs(area / model.floats!.waterplane_m2 - 1) < 0.01, `${v.id}: ${area}`);
      const r = (await k.client.call({ op: "float_craft", fixture: "Earth", quick: true, lat_deg: 26, lon_deg: -97.16, hull: h, lean_deg: 90, waves } as never)) as unknown as { float?: FloatPlan };
      assert.ok(r.float, JSON.stringify(r));
      const { rest, liquid, rides } = r.float;
      assert.equal(rest?.way, "level", v.id);
      assert.ok(Math.abs(rest.under_m / draughtOf(model.floats!, liquid.density_kg_m3) - 1) < 0.02, `${v.id}: ${rest.under_m} m under`);
      assert.ok(rides![0]!.rise_m > 0.05 && rides![0]!.rise_m < 1.5 && rides![0]!.lean_deg > 0.2, JSON.stringify(rides));
    }
  } finally {
    await k.close();
  }
});
