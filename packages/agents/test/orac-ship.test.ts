// Orac designs whole ships (OS1): from a short document to a design the Shipyard opens, every figure the kernel's.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Session } from "../../ui-contract/src/session.ts";
import { gmSeat } from "../../ui-contract/src/seat.ts";
import type { ShipDesign, SystemScene } from "../../ui-contract/src/index.ts";
import { crewWheelOf, placeBuild, type BuildRecipe, type BuiltPart } from "../../renderer/src/index.ts";
import { nodeKernel } from "../../ui-contract/test/node-kernel.ts";
import { plainWorkspace } from "../../ui-contract/test/workspace.ts";
import { changed, clipOn, lookups, shipEntries, shipLookup, shipTarget, type ShipDoc, type ShipDraft } from "../src/orac-ship.ts";
import { runOrac } from "../src/orac.ts";

const packOf = (n: string) => JSON.parse(readFileSync(new URL(`../../../packs/${n}/pack.json`, import.meta.url), "utf8"));
const file = packOf("base-parts").provides.other;
const parts = async () => ({ palette: file.palette, designs: file.designs ?? [] });
const made = { kind: "ship", title: "Mars crew ship", rationale: "", doc: {} } as never;

let k: ReturnType<typeof nodeKernel>;
let session: Session;
const ws = plainWorkspace();
before(async () => {
  k = nodeKernel();
  session = await Session.open(k.client, gmSeat(), { id: "orac-ships", seed: "orac-ships" }, [packOf("base-physics"), packOf("base-reference"), packOf("base-tech")] as never);
});
after(async () => await k.close());

const world = (id: string, label: string, a_au: number, mass_earth: number, radius_earth: number) => ({ address: `u:t/sys:sol/${id}`, label, kind: "planet", parent: "u:t/sys:sol/star", orbit: { a_au, e: 0 }, facts: [{ field: "mass_earth", value: mass_earth }, { field: "radius_earth", value: radius_earth }] });
const chart = { title: "Sol", system: "u:t/sys:sol", subjects: [{ address: "u:t/sys:sol/star", label: "Sun", kind: "star", facts: [{ field: "mass_sun", value: 1 }, { field: "luminosity_sun", value: 1 }, { field: "radius_sun", value: 1 }] }, world("earth", "Earth", 1, 1, 1), world("mars", "Mars", 1.524, 0.107, 0.532)] } as unknown as SystemScene;
const target = (opened: string[] = []) => shipTarget(session, ws, { chart: () => chart, parts, opened: (id) => void opened.push(id) });
const check = async (doc: ShipDoc) => target().check(doc, made);
const good = async (doc: ShipDoc): Promise<ShipDraft> => {
  const r = await check(doc);
  assert.deepEqual(r.problems, []);
  return r.value!;
};
const buildOf = (d: ShipDesign) => (d.made as { build: BuildRecipe }).build;
const at = (b: BuildRecipe, key: string) => b.parts.find((p) => p.key === key);

test("a new part at an end that is taken goes in between, whichever end faces the join", () => {
  const line: BuiltPart[] = [{ key: "crew", part: "a" }, { key: "tank1", part: "b", on: "crew", place: "behind" }, { key: "engine1", part: "c", on: "tank1", place: "behind" }];
  const behind = clipOn(line, { key: "hub", part: "h", on: "crew", place: "behind" });
  assert.deepEqual(behind.map((b) => [b.key, b.on, b.place]), [["crew", undefined, undefined], ["tank1", "hub", "behind"], ["engine1", "tank1", "behind"], ["hub", "crew", "behind"]]);
  // In front of the tank is the same place: the tank is clipped behind the crew's room.
  assert.deepEqual(clipOn(line, { key: "hub", part: "h", on: "tank1", place: "front" }), behind);
  // Round a stern, side by side, nothing moves.
  assert.equal(clipOn(line, { key: "e2", part: "c", on: "tank1", place: "behind", ring_m: 3 }).find((b) => b.key === "engine1")!.on, "tank1");
});

test("taking a part off takes what hangs from it, and copies go evenly round", () => {
  const base: BuildRecipe = { format: "sse.build/1", name: "x", parts: [{ key: "crew", part: "habitat-4m" }, { key: "arm", part: "boom", on: "crew", place: "hull" }, { key: "dish", part: "dish", on: "arm", place: "front" }] };
  const r = changed(base, { remove: ["arm"], parts: [{ key: "wing", part: "radiator-panel", on: "crew", place: "hull", clock_deg: 45, copies: 4 }] }, file.palette).recipe;
  assert.deepEqual(r.parts.map((b) => [b.key, b.clock_deg]), [["crew", undefined], ["wing", 45], ["wing-2", 135], ["wing-3", 225], ["wing-4", 315]]);
  assert.ok(r.parts.slice(1).every((b) => b.sym === "wing"));
});

test("a crew ship for six to Mars and back: the physics sizes tanks and engines, and carries what Orac adds", async () => {
  const trip = { from: "Earth", to: "Mars", back: true, refuel: true, crew: 6, cargo_t: 10, what: "supplies" };
  const plain = await good({ name: "Red Heron", trip });
  const b = buildOf(plain.design);
  assert.equal(b.crew, 6);
  assert.ok(at(b, "tank1") && at(b, "engine1") && at(b, "crew"));
  assert.match(plain.lines.join(" "), /Earth to Mars: [\d.]+ km\/s, \d+ days\./);
  // Shielding and radiators aboard from the first sum: more tank than without them.
  const dressed = await good({ name: "Red Heron", trip, shield_g_cm2: 20, parts: [{ key: "radiator", part: "radiator-panel", on: "spine", place: "hull", along: 0.5, clock_deg: 0, copies: 2 }] });
  const length = (r: BuildRecipe) => r.parts.filter((p) => p.key.startsWith("tank")).reduce((n, p) => n + p.length_m! * p.radius_m! ** 2, 0);
  assert.ok(length(buildOf(dressed.design)) > length(b), "the tanks grew to carry the shielding");
  assert.ok(at(buildOf(dressed.design), "radiator-2"));
});

test("a spinning crew wheel is the Shipyard's own: let into the line behind the crew, turning, and sized into the tanks", async () => {
  const trip = { from: "Earth", to: "Mars", back: true, refuel: true, crew: 6 };
  const v = await good({ name: "Curlew", trip, wheel: { on: "crew", place: "behind", felt_g: 0.38, pair: true } });
  const b = buildOf(v.design);
  const hub = b.parts.find((p) => p.on === "crew" && p.place === "behind")!.key;
  const wheel = crewWheelOf(b, file.palette, hub)!;
  assert.ok(wheel.pair && wheel.other);
  assert.equal(at(b, "tank1")!.on, wheel.other, "the ship goes on from the far side of the pair");
  assert.deepEqual(v.design.states!.map((s) => [s.id, s.sections?.length ?? 0]), [["turning", 2], ["still", 0]]);
  assert.match(v.lines.join(" "), /Turning: 0\.38 g in .* turns a minute/);
  const mass = async (r: BuildRecipe) => ((await session.shipSums({ build: r, year: 2026 })) as { sums: { needs: { drive: { delta_v_m_s: number } } } }).sums.needs.drive.delta_v_m_s;
  const plain = await good({ name: "Curlew", trip });
  assert.ok((await mass(b)) > 0.97 * (await mass(buildOf(plain.design))), "with the wheel aboard she can still make the trip");
  // Too small and too fast: kept, and said. Out of range: the nearest, and said.
  const small = await good({ name: "Curlew", trip, wheel: { on: "crew", place: "behind", felt_g: 1, floor_m: 1, pods: 5 } });
  assert.match(small.warns.join(" "), /Turning: Faster than most people get used to/);
  assert.match(small.warns.join(" "), /The wheel's floor is [\d.]+ m out: the nearest to 1 m out that can be built/);
  assert.match((await check({ trip, wheel: { felt_g: 1, colour: "red" } as never })).problems.join(" "), /colour is not one of its settings.*say what it is on/);
});

test("a wheel on a kept design is changed by its key, and held still by no weight", async () => {
  const first = await good({ name: "Plover", trip: { delta_v_km_s: 5, crew: 4 }, wheel: { on: "crew", place: "behind" } });
  assert.equal(await target().accept(first), null);
  const hub = buildOf(first.design).parts.find((p) => p.on === "crew" && p.place === "behind")!.key;
  const wide = await good({ design: "plover", replace: true, wheel: { key: hub, floor_m: 40, felt_g: 1 } });
  assert.equal(crewWheelOf(buildOf(wide.design), file.palette, hub)!.floor_m, 40);
  assert.match(wide.lines.join(" "), /1 g in .*40 m from the middle/);
  const still = await good({ design: "plover", replace: true, wheel: { key: hub, felt_g: 0 } });
  assert.doesNotMatch(still.lines.join(" "), /turns a minute/);
  assert.equal(await target().undo!(first)!(), null);
});

test("what is wrong comes back all at once, in words that say how to mend it", async () => {
  const trip = { from: "Earth", to: "Mars", crew: 3, refuel: true };
  const said = async (doc: ShipDoc) => (await check(doc)).problems.join("\n");
  const bad = await said({ trip, parts: [{ key: "tank1", part: "tank-4m", length_m: 90 }, { key: "x", part: "warp-core", on: "crew", place: "hull" }, { key: "y", part: "dish", on: "crew", place: "hull", mass_in: "crew" }] });
  assert.match(bad, /tank1: the trip's tanks and engines are sized by the physics/);
  assert.match(bad, /x: there is no part warp-core/);
  assert.match(bad, /y: mass_in is not something a part has here/);
  assert.match(await said({ trip: { ...trip, to: "Titan" } }), /worlds that go round the chart's star \(Earth, Mars\).*delta_v_km_s/);
  assert.match(await said({ trip, parts: [{ key: "dish", part: "dish", on: "mast", place: "front" }] }), /dish is clipped to mast/);
  assert.match(await said({ trip: { ...trip, refuel: false, back: true, cargo_t: 5000, pace: "fast" }, year: 1950 }), /No engine flown by 1950/);
  assert.match(await said({ parts: [{ key: "hab", part: "habitat-4m" }], crew: 400 }), /a crew of 400 needs .* add or lengthen a habitat/);
  assert.match(await said({ parts: [{ key: "hab", part: "habitat-4m" }], must: { delta_v_km_s: 4 } }), /she must have 4 km\/s and has 0 km\/s/);
  assert.match(await said({ design: "nothing" }), /there is no design nothing/);
});

test("a lander: a chosen engine, a small cabin for a short stay, and the broker's parts changed by key", async () => {
  const trip = { delta_v_km_s: 4, crew: 2, engine: "engine-aj10-190" };
  const parts = [{ key: "crew", part: "crew-capsule", length_m: 3.5 }, { key: "leg", part: "landing-leg", on: "tank1", place: "hull" as const, along: 0, copies: 4 }];
  assert.match((await check({ trip, parts })).problems.join(" "), /a crew of 2 needs .*short_stay/);
  const v = await good({ name: "Sandpiper", trip, parts, short_stay: true });
  assert.match(v.warns.join(" "), /A crew of 2 needs/);
  assert.equal(at(buildOf(v.design), "engine1")!.part, "engine-aj10-190");
  // Only a size, for a part the broker draws on a later pass.
  await good({ trip: { delta_v_km_s: 4, crew: 2 }, parts: [{ key: "crew", length_m: 9 } as never] });
  assert.match((await check({ trip, short_stay: true, parts: [{ key: "mast", length_m: 9 } as never] })).problems.join(" "), /mast is not one of her parts/);
  assert.match((await check({ trip: { ...trip, engine: "engine-x" } })).problems.join(" "), /trip.engine is one of .*engine-rl10a-3/);
});

test("legs follow from the ship: her weight sets how many, her engine how long, her height how far out", async () => {
  const lander = { trip: { delta_v_km_s: 4, crew: 2, engine: "engine-aj10-190" }, parts: [{ key: "crew", part: "crew-capsule", length_m: 3.5 }], short_stay: true };
  const drawn = async (doc: ShipDoc) => {
    const v = await good(doc);
    const { placed } = placeBuild(buildOf(v.design), file.palette);
    return { v, placed, legs: placed.filter((q) => q.part.kind === "legs"), engines: placed.filter((q) => q.part.kind === "engine") };
  };
  const moon = await drawn({ name: "Sandpiper", ...lander, legs: { gravity_g: 0.165 } });
  assert.equal(moon.legs.length, 4);
  // The pads are the lowest thing she has, half a metre under the engines, and each leg is held by the tank.
  const tank = moon.placed.find((q) => q.key === "tank1")!;
  assert.ok(Math.abs(Math.min(...moon.engines.map((q) => q.x0)) - moon.legs[0]!.x0 - 0.5) < 0.05);
  for (const q of moon.legs) {
    const top = q.x0 + q.part.points[0]!.at[0];
    assert.ok(top > tank.x0 && top < tank.x0 + tank.part.shape.length_m, `held at ${top}`);
    assert.ok(Math.abs(Math.hypot(q.y, q.z) - q.part.shape.radius_m - tank.part.shape.radius_m) < 0.01, "against its side");
  }
  assert.match(moon.v.lines.join(" "), /Stands on 4 legs, [\d.]+ m from pad to pad: she can lean \d+°/);
  // The same ship on a heavier world has more of them; a shorter one stands closer in.
  assert.equal((await drawn({ name: "Dunnock", ...lander, legs: { gravity_g: 0.38 } })).legs.length, 8);
  const across = (x: { legs: typeof moon.legs }) => Math.hypot(x.legs[0]!.y, x.legs[0]!.z) + x.legs[0]!.part.shape.radius_m;
  const low = await drawn({ name: "Wagtail", ...lander, parts: [{ key: "crew", part: "crew-capsule", length_m: 2.4 }], legs: { gravity_g: 0.1 } });
  assert.equal(low.legs.length, 4);
  assert.ok(across(low) < across(moon) - 0.3, `${across(low)} m out for the shorter, ${across(moon)} m for the taller`);
  assert.match((await check({ ...lander, legs: { world: "Nowhere" } })).problems.join(" "), /Nowhere is not on the chart \(Earth, Mars\)/);
  assert.match((await check({ ...lander, legs: { count: 3 } as never })).problems.join(" "), /count is not one of its settings/);
});

test("a push the GM gives stands in for a course, and the ship has it", async () => {
  const v = await good({ name: "Long Reach", trip: { delta_v_km_s: 6, crew: 2 }, must: { delta_v_km_s: 6 } });
  assert.ok(!/days/.test(v.lines.join(" ")));
});

test("accept keeps a new design and opens it, a change can take a design's place, and each has its own undo", async () => {
  const opened: string[] = [];
  const t = target(opened);
  const first = await good({ name: "Teal", trip: { delta_v_km_s: 4, crew: 3 } });
  const v = JSON.parse(JSON.stringify(first)) as ShipDraft;
  assert.equal(await t.accept(v), null);
  assert.deepEqual(opened, ["teal"]);
  const ids = async () => ((await session.designs()) as { designs: { id: string }[] }).designs.map((d) => d.id);
  assert.deepEqual(await ids(), ["teal"]);
  // Asked again under the same name, it is another design, never over the first.
  assert.equal((await good({ name: "Teal", trip: { delta_v_km_s: 4, crew: 3 } })).design.id, "teal-2");
  const more = await good({ design: "teal", replace: true, parts: [{ key: "dish", part: "dish", on: "crew", place: "hull", along: 0.5 }] });
  assert.equal(more.design.id, "teal");
  assert.match(more.warns.join(" "), /every craft built to that design changes/);
  assert.equal(await t.accept(more), null);
  const now = async () => buildOf(((await session.designs()) as { designs: { design: ShipDesign }[] }).designs[0]!.design);
  assert.ok(at(await now(), "dish"));
  assert.equal(await t.undo!(more)!(), null);
  assert.ok(!at(await now(), "dish"));
  assert.equal(await t.undo!(v)!(), null);
  assert.deepEqual(await ids(), []);
});

test("Orac reads parts by kind, by name and by plain words, then drafts, is put right and passes", async () => {
  const look = lookups(shipLookup(session, parts));
  assert.match((await look.need("parts"))!, /parts:habitat \d+/);
  assert.match((await look.need("parts:habitat"))!, /part:habitat-4m .*any size/);
  assert.doesNotMatch((await look.need("parts:habitat"))!, /part:room-/);
  assert.match((await look.need("part:node-4"))!, /Joins: .*port/);
  assert.match((await look.find("radiator panel"))!, /part:radiator-panel/);
  assert.equal(await look.need("flow:x"), null);
  const says = [
    { need: ["parts:radiator"] },
    { note: "A ship.", make: [{ kind: "ship", title: "Kite", rationale: "Asked.", doc: { trip: { from: "Earth", to: "Mars", crew: 6, refuel: true }, parts: [{ key: "rad", part: "radiator", on: "crew", place: "hull" }] } }] },
    { note: "A ship.", make: [{ kind: "ship", title: "Kite", rationale: "Asked.", doc: { trip: { from: "Earth", to: "Mars", crew: 6, refuel: true }, parts: [{ key: "rad", part: "radiator-panel", on: "crew", place: "hull", copies: 2 }] } }] },
  ];
  const sent: string[] = [];
  const r = await runOrac({ request: "a crew ship for six to Mars", targets: [target()], catalogue: shipEntries(session), live: look, ask: async (m) => {
    sent.push(m.at(-1)!.content);
    return { ok: true, text: `\`\`\`json\n${JSON.stringify(says[sent.length - 1])}\n\`\`\`` } as never;
  } });
  assert.match(sent[1]!, /part:radiator-panel/);
  assert.match(sent[2]!, /there is no part radiator; near it: .*radiator-panel/);
  assert.equal(r.passed.length, 1);
  assert.equal((r.passed[0]!.value.value as ShipDraft).design.name, "Kite");
});
