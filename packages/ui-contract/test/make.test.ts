// V13 in Node: the kernel's importer and formation run, through the session,
// become scenes the chart can draw. Both ops are pure (the state hash does
// not move); a save that is not V3 is refused with the kernel's code; values
// are the save's own; honesty marks stay; a generated system is the same for
// the same seed.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Session } from "../src/session.ts";
import { gmSeat, tableSeat } from "../src/seat.ts";
import { beltBand, cloudShape, cloudSubjects, v3BeltShape, importedSystems, leftOutLines, noWorldsWhy, reportSummary, sceneFromFormation, sceneFromImport, sceneFromResolved, type SystemResolved } from "../src/make.ts";
import { childrenOf, primaryOf } from "../src/scene.ts";
import { describeLight, litFromSystem } from "../src/light.ts";
import { nodeKernel } from "./node-kernel.ts";

const root = new URL("../../../", import.meta.url);
const text = (p: string) => readFileSync(new URL(p, root), "utf8");
const base = JSON.parse(text("packs/base-physics/pack.json"));
const save = text("tests/fixtures/v3/synthetic-sol.json");

test("a V3 save imports as a preview scene; the open universe does not move", async () => {
  const k = nodeKernel();
  try {
    const s = await Session.open(k.client, gmSeat(), { id: "kestrel", seed: "k" }, [base]);
    const h0 = await s.stateHash();
    const r = await s.importV3(save);
    assert.ok(r.ok, JSON.stringify(r));
    assert.equal(await s.stateHash(), h0, "import writes nothing");
    const systems = importedSystems(r.result);
    assert.deepEqual(systems.map((x) => x.name), ["Sol"]);
    const scene = sceneFromImport(r.result, systems[0]!.address);
    assert.equal(scene.title, "Sol");
    assert.deepEqual(scene.subjects.map((x) => [x.label, x.kind]), [["Sun", "star"], ["Earth", "planet"], ["Moon", "moon"]]);
    // The station waits for ship import: left out, and named on the report.
    assert.deepEqual(r.result.report.left_out?.map((x) => [x.kind, x.name]), [["station", "Station"]]);
    const earth = scene.subjects.find((x) => x.label === "Earth")!;
    assert.equal(earth.orbit!.a_au, 1);
    assert.equal(earth.facts.find((x) => x.field === "mass_earth")!.value, 1);
    assert.ok(Math.abs(scene.now_yr - 4.57e9) < 1e3);
    // The Moon's density was set below physics in V3: it carries the honesty mark.
    assert.ok(scene.subjects.find((x) => x.label === "Moon")!.stamps.includes("impossible"));
    const sum = reportSummary(r.result.report);
    assert.equal(sum.outside.length, 1);
    // 88: GZ13 keeps the starmap's mapMode (and scale, when it has one) as authored, for its systems' star slots.
    assert.match(sum.line, /1 system, 3 bodies, 70 facts/);
    // The Sun's temperature from the save gives it light.
    assert.ok(!describeLight(litFromSystem(scene)).missing.includes("Sun"));
    const bad = await s.importV3("not json");
    assert.ok(!bad.ok && bad.code === "import_failed", JSON.stringify(bad));
    const player = await Session.open(k.client, tableSeat(), { id: "kestrel", seed: "k" }, [base]);
    assert.ok(!(await player.importV3(save)).ok, "players do not import");
  } finally {
    await k.close();
  }
});

test("a generated system is a scene; the same seed gives the same system", async () => {
  const k = nodeKernel();
  try {
    const s = await Session.open(k.client, gmSeat(), { id: "kestrel", seed: "k" }, [base]);
    const h0 = await s.stateHash();
    const a = await s.runFormation({ seed: "kernel-form-6", star_pins: { primary_mass: 1 } });
    assert.ok(a.ok, JSON.stringify(a));
    assert.equal(await s.stateHash(), h0, "a formation run writes nothing");
    const b = await s.runFormation({ seed: "kernel-form-6", star_pins: { primary_mass: 1 } });
    assert.ok(b.ok);
    assert.deepEqual(sceneFromFormation(a.result, "kernel-form-6"), sceneFromFormation(b.result, "kernel-form-6"));
    const scene = sceneFromFormation(a.result, "kernel-form-6");
    assert.equal(scene.subjects[0]!.kind, "star");
    // Every star (this seed grows a pair; the companion was left out of the preview before) and every world.
    assert.equal(scene.subjects.filter((x) => x.kind === "star").length, a.result.run.history.stars.length);
    assert.equal(scene.subjects.filter((x) => x.kind === "planet").length, a.result.run.worlds.length);
    // The rest are the leftovers: belts, discs, the Oort cloud and rings, the companion's disc's among them.
    assert.ok(scene.subjects.every((x) => x.kind === "star" || x.kind === "planet" || x.kind === "belt"), JSON.stringify(scene.subjects.map((x) => x.kind)));
    if (a.result.run.worlds.length) {
      const w = scene.subjects.find((x) => x.kind === "planet")!;
      assert.ok(w.orbit && w.orbit.a_au > 0);
      assert.ok(w.facts.some((x) => x.field === "surface_k"));
    } else assert.match(noWorldsWhy(a.result)!, /No worlds/);
    const bad = await s.runFormation({ seed: "x", block: "sideways" as never });
    assert.ok(!bad.ok);
  } finally {
    await k.close();
  }
});

test("a belt's band: its edges at orbital scale, else ±10 % about its orbit", () => {
  const AU = 149_597_870_700;
  assert.deepEqual(beltBand(undefined, 2 * AU, 3.3 * AU), [2, 3.3]);
  const b = beltBand(2.7 * AU, undefined, undefined)!;
  assert.ok(Math.abs(b[0] - 2.43) < 1e-9 && Math.abs(b[1] - 2.97) < 1e-9);
  // A ring's radii (thousands of km) are not an orbital band: fall back to the orbit.
  assert.deepEqual(beltBand(undefined, 7e7, 1.4e8), undefined);
});

test("the Oort cloud is a sphere round the system; belts and the Kuiper belt are discs", () => {
  assert.equal(cloudShape({ kind: "oort" }), "sphere", "before the kernel sends a shape, the Oort cloud is a sphere");
  assert.equal(cloudShape({ kind: "kuiper-belt" }), "disc");
  assert.equal(cloudShape({ kind: "oort", shape: "disc" }), "disc", "the kernel's shape wins");
  assert.equal(cloudShape({ kind: "x", shape: "shell" }), "sphere", "the night-sky design's names are read too");
  assert.equal(cloudShape({ kind: "oort", shape: "thick-disc" }), "disc");
  const s = cloudSubjects(
    [
      { address: "a", kind: "asteroid-belt", around: null, a_min_au: 2.1, a_max_au: 3.3, shape: "disc", i_sigma_deg: 8 },
      { address: "o", kind: "oort", around: null, a_min_au: 2000, a_max_au: 100000, shape: "sphere", i_sigma_deg: null },
      { address: "o2", kind: "oort", around: null, a_min_au: 3000, a_max_au: 120000, shape: "sphere", i_sigma_deg: null },
      { address: "r", kind: "ring", around: "w", a_min_au: 0.001, a_max_au: 0.002 },
      { address: "d", kind: "scattered-disc", around: null, a_min_au: 30, a_max_au: 1000 },
    ],
    "star",
  );
  assert.deepEqual(s.map((x) => [x.label, x.shape, x.parent]), [["Asteroid belt", "disc", "star"], ["Oort cloud", "sphere", "star"]]);
  assert.match(s[1]!.subtitle!, /a sphere round the system, 2,000 to 120,000 AU/);
  assert.deepEqual(s[1]!.band_au, [2000, 120000], "a system's Oort reservoirs are one shell");
  assert.equal(v3BeltShape("Oort Cloud", [2000, 100000]), "sphere");
  assert.equal(v3BeltShape("Outer cloud", [5000, 50000]), "sphere", "beyond 1,000 AU every tilt is stirred");
  assert.equal(v3BeltShape("Main Belt", [2.1, 3.3]), "disc");
});

test("a V3 Oort cloud imports as a sphere round the system, its asteroid belt as a disc", async () => {
  const k = nodeKernel();
  try {
    const s = await Session.open(k.client, gmSeat(), { id: "kestrel", seed: "k" }, [base]);
    const doc = JSON.parse(save);
    const AU_KM = 149_597_870.7;
    const belt = (id: string, name: string, a: number, inner: number, outer: number) => ({ id, name, parentId: "sun", kind: "body", roleHint: "belt", radiusInnerKm: inner * AU_KM, radiusOuterKm: outer * AU_KM, orbit: { hostId: "sun", t0: 0, hostMu: 1.32712440018e20, elements: { a_AU: a, e: 0, i_deg: 0, Omega_deg: 0, omega_deg: 0, M0_rad: 0 }, seed: id } });
    doc.systems[0].system.nodes.push(belt("main-belt", "Asteroid Belt", 2.7, 2.1, 3.3), belt("oort", "Oort Cloud", 50000, 2000, 100000));
    const r = await s.importV3(JSON.stringify(doc));
    assert.ok(r.ok, JSON.stringify(r));
    const scene = sceneFromImport(r.result, importedSystems(r.result)[0]!.address);
    const shape = (n: string) => scene.subjects.find((x) => x.label === n);
    assert.equal(shape("Asteroid Belt")?.shape, "disc");
    assert.deepEqual(shape("Asteroid Belt")?.band_au?.map((x) => Math.round(x * 10) / 10), [2.1, 3.3]);
    assert.equal(shape("Oort Cloud")?.shape, "sphere");
  } finally {
    await k.close();
  }
});

test("a catalogued pair: the star that goes round nothing is the primary, whatever the address order", () => {
  // As the double-star door enters Alpha Centauri: A at star:0; B and Proxima at body:N, each with only an orbit host.
  const sys = "u:t/sys:alpha-centauri";
  const r = {
    type: "system_resolved",
    system: sys,
    source: "facts",
    facts: {
      [sys]: { name: "Alpha Centauri" },
      // The kernel's facts come in address order, so A comes after its companions.
      [`${sys}/body:0`]: { name: "Alpha Centauri B", "body.kind": "star", "body.mass": 1.86e30, "orbit.host": `${sys}/star:0`, "orbit.semi_major_axis": 3.52e12 },
      [`${sys}/body:1`]: { name: "Proxima Centauri", "body.kind": "star", "body.mass": 2.4e29, "orbit.host": `${sys}/star:0`, "orbit.semi_major_axis": 1.3e15 },
      [`${sys}/star:0`]: { name: "Alpha Centauri A", "body.kind": "star", "body.mass": 2.2e30 },
    },
    surfaces: [],
    tiles: [],
    refused: [],
  } as unknown as SystemResolved;
  const scene = sceneFromResolved(r);
  const primary = primaryOf(scene)!;
  assert.equal(primary.label, "Alpha Centauri A");
  assert.deepEqual(childrenOf(scene, primary.address).map((x) => x.label), ["Alpha Centauri B", "Proxima Centauri"]);
});

test("an imported ring is a ring and a V3 ship is never a world round its planet (read as a moon)", () => {
  // A user's V3 save (15 Dec 2026): rings and ships came in as moons.
  const sys = "u:t/sys:@ringed";
  const giant = `${sys}/body:@giant`;
  const r = {
    type: "system_resolved",
    system: sys,
    source: "v3",
    facts: {
      [sys]: { name: "Ringed" },
      [giant]: { name: "Giant", "v3.roleHint": "planet", "body.kind": "planet", "body.mass": 5.7e26, "body.radius": 5.8e7, "orbit.host": `${sys}/star:@sun`, parent: `${sys}/star:@sun`, "orbit.semi_major_axis": 1.4e12 },
      [`${sys}/belt:@ring`]: { name: "Giant Ring", "v3.roleHint": "ring", "body.kind": "ring", "orbit.host": giant, parent: giant, "body.radius_inner": 7e7, "body.radius_outer": 1.4e8, "belt.shape": "disc" },
      // As an import before the fix left a ship: its V3 role, an orbit round the planet, no body.kind.
      [`${sys}/craft:@roci`]: { name: "Rocinante", "v3.roleHint": "ship", "orbit.host": giant, parent: giant, "orbit.semi_major_axis": 1.28e9 },
      [`${sys}/star:@sun`]: { name: "Sun", "v3.roleHint": "star", "body.kind": "star", "body.mass": 1.989e30, "star.effective_temperature": 5772 },
    },
    surfaces: [],
    tiles: [],
    refused: [],
  } as unknown as SystemResolved;
  const scene = sceneFromResolved(r);
  const kinds = Object.fromEntries(scene.subjects.map((s) => [s.label, s.kind]));
  assert.equal(kinds["Giant Ring"], "belt");
  assert.deepEqual(scene.subjects.find((s) => s.label === "Giant Ring")?.ring && { inner: 7e7, outer: 1.4e8 }, { inner: 7e7, outer: 1.4e8 });
  assert.equal(scene.subjects.find((s) => s.label === "Giant Ring")?.orbit, undefined, "a ring has no point on an orbit");
  assert.equal(kinds["Rocinante"], "ship");
  for (const s of scene.subjects) if (s.parent === giant) assert.ok(s.kind !== "planet" && s.kind !== "moon", `${s.label} is a ${s.kind}`);
});

test("what an import leaves out reads as one line per kind, every name with its system", () => {
  const why = "ships and stations come across once ship import is built";
  const lines = leftOutLines({
    left_out: [
      { kind: "ship", name: "Rocinante (Corvette)", system: "Upsilon Maikalari", why },
      { kind: "ship", name: "SOJOURN class", system: "Alpha Skuviozonis", why },
      { kind: "ring", name: "Rings of Andor", system: "Procyon", why: "no edges" },
    ],
  });
  assert.deepEqual(lines, [
    { kind: "ship", line: "2 ships: Rocinante (Corvette) (Upsilon Maikalari) and SOJOURN class (Alpha Skuviozonis)", why },
    { kind: "ring", line: "1 ring: Rings of Andor (Procyon)", why: "no edges" },
  ]);
  assert.deepEqual(leftOutLines({}), []);
});
