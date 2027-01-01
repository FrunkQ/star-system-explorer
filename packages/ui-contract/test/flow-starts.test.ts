// CT1: the flows the screen runs start where they say they do, and nowhere else. The kernel's own start points are held
// the same way by crates/sse-kernel/src/starts_tests.rs. And: what the flow editor's header says, and "Run now".
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Session, type DeriveRef } from "../src/session.ts";
import { gmSeat } from "../src/seat.ts";
import { deriveScene, type DerivationDoc } from "../src/derivation.ts";
import { ASKED, CRAFT_DRAWN, PAGE_BUILT, PICTURE_DRAWN, lastRan, runFlowNow, startsWhen } from "../src/flow-starts.ts";
import { driveLimits, readWheelGround } from "../../renderer/src/drive.ts";
import { flyLimits } from "../../renderer/src/fly.ts";
import { readTrueShape, type ShapeReader } from "../../renderer/src/true-shape.ts";
import type { SystemScene } from "../src/scene.ts";
import type { Workspace } from "../src/view.ts";
import type { FlowDoc } from "../src/physics.ts";
import { nodeKernel } from "./node-kernel.ts";

const root = new URL("../../../", import.meta.url);
const json = (p: string) => JSON.parse(readFileSync(new URL(p, root), "utf8"));
const scene: SystemScene = json("packages/shell/src/documents/kestrel.scene.json");
const doc: DerivationDoc = json("packages/shell/src/documents/derivations.base.json");
const packs = ["base-physics", "base-reference", "base-climate", "base-formation", "base-light"].map((p) => json(`packs/${p}/pack.json`));
const TARN = "u:kestrel/sys:1/body:3";
const BULK = "sse.base.planet-bulk";

const declared = (at: string) => packs.flatMap((p) => (p.provides.flows ?? []) as FlowDoc[]).filter((f) => f.starts?.some((x) => (typeof x === "string" ? x : x.at) === at)).map((f) => f.id).sort();

test("the screen's two start points run exactly the flows that declare them", async () => {
  const k = nodeKernel();
  try {
    const s = await Session.open(k.client, gmSeat(), scene.universe, packs, k.scratch);
    // Every derive the callers make, with whether the kernel let it run at that start point.
    const ran = new Set<string>();
    const spy = async (ref: DeriveRef) => {
      const r = await s.derive(ref);
      assert.ok(r.ok, `${ref.flow} at ${ref.start}: ${r.ok ? "" : r.message}`);
      ran.add(`${ref.start} ${ref.flow}`);
      return r;
    };
    await deriveScene({ derive: spy, stack: () => s.stack() }, scene, doc);
    const at = "u:x/sys:0/body:1";
    const facts = { "body.mass": 7.3e22, "body.radius": 1.74e6, "body.rotation_period": 9e4, "body.moment_of_inertia_factor": 0.39, "orbit.host": "u:x/sys:0/body:0", "orbit.semi_major_axis": 3.8e8 };
    const reader = (locked: boolean): ShapeReader => ({ resolvedSystem: async () => ({ ok: true, result: { facts: { [at]: facts, "u:x/sys:0/body:0": { "body.mass": 6e24 } }, surfaces: [{ address: at, locked }] } }), derive: spy as never });
    for (const locked of [true, false]) assert.notEqual(typeof (await readTrueShape(reader(locked), "u:x/sys:0", at)), "string");

    // A vehicle about to be driven (GV2): Apollo's rover on the Moon's own soil, from the sheet.
    const soil = await readWheelGround(s, "lunar-soil-mature-mare");
    const rover = { wheel_count: 4, wheel_width: 0.818, tread_width: 0.229, wheel_power: 186, drive_efficiency: 0.8, geared_speed: 3.9, track_width: 1.6, base_m: 2.286, weight_height: 0.8, face_area: 2, turn_radius_m: 3.05, store_j: 3.14e7, load_kg: 440 };
    const can = await driveLimits({ readMatter: s.readMatter.bind(s), derive: spy as never }, rover, 650, { gravity: 1.62, air_density: 0 }, soil!, at);
    assert.ok(typeof can !== "string" && can.steepest_climb > 0.36 && can.steepest_climb < 0.43, `20 to 23 degrees, as NASA measured: ${JSON.stringify(can)}`);

    // A small craft about to be flown (GV3): Ingenuity in Mars's air.
    const ingenuity = { blade_area: 0.17, disc_area: 1.15, tip_speed: 160, sweep_share: 1 / 3, lift_coefficient: 0.7, flight_power: 350, figure_of_merit: 0.45, jet_thrust: 0, exhaust_speed: 0, drag_area: 0.03, steady_speed: 10, store_j: 1e5, fuel_kg: 0, load_kg: 0 };
    const flies = await flyLimits({ readMatter: s.readMatter.bind(s), derive: spy as never }, ingenuity, 1.8, { gravity: 3.71, air_density: 0.017, air_pressure: 650 }, at);
    assert.ok(typeof flies !== "string" && flies.most_lift > flies.weight && flies.most_lift < 1.5 * flies.weight, `it only just flies, as NASA's did: ${JSON.stringify(flies)}`);

    // The sky over a place as the Moon hides half the Sun (EC3): the kernel runs these two itself when True draws.
    const sky = ["sse.base.eclipse-sky", "sse.base.star-covered"];
    const eclipse = await s.readEclipse([{ id: "half", star: { radius_m: 6.957e8, at_m: [0, 0, 1.496e11] }, bodies: [{ radius_m: 1.7374e6, at_m: [1.8e6, 0, 3.8e8] }], world_radius_m: 6.4e6, air: { tau: [0.05, 0.1, 0.25], scale_height_m: 8000 } }]);
    assert.ok(eclipse.ok, eclipse.ok ? "" : eclipse.message);
    const seen = eclipse.items[0] as { covered: number; light: number[] };
    assert.ok(seen.covered > 0.3 && seen.covered < 0.7 && Math.abs(seen.light[1]! - (1 - seen.covered)) < 1e-9, JSON.stringify(seen));

    // Absolute: the ten by name.
    const page = ["sse.base.orbit-basics", BULK, "sse.base.planet-climate", "sse.base.star-main-sequence"];
    const picture = ["sse.base.body-shape", "sse.base.body-tidal-shape", "sse.base.ground-drive", "sse.base.small-flight"];
    assert.deepEqual(declared(PAGE_BUILT), page);
    assert.deepEqual(declared(PICTURE_DRAWN), [...picture, ...sky].sort());
    // Nothing here has a face; a pack's flow that starts there is run by craft-mood.test.ts.
    assert.deepEqual(declared(CRAFT_DRAWN), []);
    assert.deepEqual([...ran].sort(), [...page.map((f) => `${PAGE_BUILT} ${f}`), ...picture.map((f) => `${PICTURE_DRAWN} ${f}`)].sort());
  } finally {
    await k.close();
  }
});

test("the header's words come from the kernel: where a flow starts, when it last ran, and a run now", async () => {
  const k = nodeKernel();
  try {
    const s = await Session.open(k.client, gmSeat(), scene.universe, packs, k.scratch);
    const read = async (flow: string, thing?: string) => {
      const r = await s.flowStarts({ flow, ...(thing ? { thing } : {}) });
      assert.ok(r.ok, r.ok ? "" : r.message);
      return r.result;
    };
    assert.deepEqual(startsWhen(await read(BULK), BULK).map((x) => x.words), ["When a world is placed", "Each time a system's page is built"]);
    assert.deepEqual(startsWhen(await read("sse.base.world-climate"), "sse.base.world-climate").map((x) => x.words), ["Runs only here"]);
    // CT4b: the kernel runs moon tides itself, so its header names the start and does not say "Shown only".
    const tides = await read("sse.base.moon-tides");
    assert.deepEqual(startsWhen(tides, "sse.base.moon-tides").map((x) => x.words), ["When a world's facts are worked out"]);
    assert.ok(!tides.flows[0]!.shown_only);
    assert.equal((await read("sse.base.world-climate")).flows[0]!.kernel_direct, true);
    assert.equal(lastRan(await read(BULK, TARN), BULK), null, "nothing is said before it has run");

    const d = await deriveScene(s, scene, doc);
    const last = lastRan(await read(BULK, TARN), BULK);
    assert.equal(last?.id, PAGE_BUILT);
    assert.ok(last!.at_s > 0n, "dated by the campaign's now");

    // Run now: the same values as the page's, the time measured, and nothing changed.
    const before = await s.stateHash();
    const ws = { selection: TARN, bench: { flow: BULK } } as unknown as Workspace;
    let t = 0;
    const run = await runFlowNow(s, ws, d, BULK, () => (t += 5));
    assert.ok(typeof run !== "string", String(run));
    assert.equal(run.thing, TARN);
    assert.equal(run.ms, 5);
    const page = await s.derive(d.subjects.find((x) => x.address === TARN)!.facts.find((f) => f.field === "gravity_g")!.why!);
    assert.ok(page.ok);
    assert.deepEqual(run.values, page.values);
    assert.equal(await s.stateHash(), before);
    assert.ok((await read(BULK, TARN)).flows[0]!.ran!.some((r) => r.start === ASKED));
    assert.equal(await runFlowNow(s, { selection: null, bench: null } as unknown as Workspace, { ...d, subjects: [] }, BULK), "Pick a world this flow serves, then run it");
  } finally {
    await k.close();
  }
});
