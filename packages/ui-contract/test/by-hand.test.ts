// Add by hand, first cut (parity P5a): a system put at a point on the Your systems map (grown round a chosen star, or
// its star alone), placed as one change; and a stock construct put under the pointer, made by the kernel and parked
// by one flight-log piece, so the chart's ships_at draws it where it was dropped.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Session } from "../src/session.ts";
import { gmSeat } from "../src/seat.ts";
import { commitFields, undoEdit } from "../src/edit.ts";
import { poisFromPlaces } from "../src/points-of-interest.ts";
import { tableOf } from "../src/known.ts";
import { subjectName } from "../src/player-scene.ts";
import { bearingTo, drawAt, firstHeightKm, freeBerth, mapPointAt, nearestPlaced, parkPiece, placedFormation, placeWords, pointNear, positionEdits, putConstructs, SCATTER_MOST, scatterSpots, orbitSet, spotBeside, starAloneSave, templatesFor, type ConstructPlace } from "../src/by-hand.ts";
import { layoutSystems, readCampaignSystems } from "../src/your-systems.ts";
import { knownAt } from "../src/known.ts";
import { constant } from "../src/sheet.ts";
import type { ConstructTemplate } from "../src/constructs.ts";
import { plainWorkspace } from "./workspace.ts";
import { nodeKernel } from "./node-kernel.ts";

const pack = (p: string) => JSON.parse(readFileSync(new URL(`../../../packs/${p}/pack.json`, import.meta.url), "utf8"));
const near = (a: number, b: number, tol = 1e-9) => Math.abs(a - b) <= tol * Math.max(1, Math.abs(b));

test("a press on the map is a point in the map's units, and the layout draws that point back under the press", () => {
  const laid = layoutSystems([{ system: "a", position: { x: 2, y: 3, z: 0 } }, { system: "b", position: { x: 12, y: -1, z: 0 } }], 560, 56);
  const p = mapPointAt(laid, 560, 300, 200);
  const d = drawAt(laid, 560, p);
  assert.ok(near(d.px, 300) && near(d.py, 200), JSON.stringify(d));
  // An empty map still has a frame, so the GM can place the first system on it.
  const empty = layoutSystems([], 560, 56, 20);
  assert.ok(near(empty.unitsPerPx * (560 - 112), 20));
  assert.deepEqual(mapPointAt(empty, 560, 280, 280), { x: 0, y: 0, z: 0 });
  // A lone system is drawn in a frame minSpan across, not one unit a pixel.
  assert.ok(near(layoutSystems([{ system: "a", position: { x: 7, y: 7, z: 0 } }], 560, 56, 20).unitsPerPx, 20 / 448));
});

test("Add near here: bearing 0 is up the map, 90 across; bearing and distance read back", () => {
  const from = { x: 1, y: 1, z: 0.5 };
  const up = pointNear(from, 0, 3);
  assert.ok(near(up.x, 1) && near(up.y, 4) && up.z === 0.5);
  const right = pointNear(from, 90, 2, 1);
  assert.ok(near(right.x, 3) && near(right.y, 1, 1e-12) && right.z === 1.5);
  const b = bearingTo(from, pointNear(from, 225, 5));
  assert.ok(near(b.bearing_deg, 225) && near(b.distance, 5));
  const n = nearestPlaced([{ title: "far", position: { x: 50, y: 0, z: 0 } }, { title: "close", position: { x: 2, y: 2, z: 0 } }, { title: "nowhere", position: null }], { x: 0, y: 0, z: 0 });
  assert.equal(n?.system.title, "close");
});

test("a placed system keeps its point and the unit it was placed in; parsecs on a map that gives none", () => {
  const e = positionEdits({ x: 1.23456, y: -2, z: 0 }, null, null);
  assert.deepEqual(e, [
    { field: "map.position", value: { x: 1.235, y: -2, z: 0 }, before: null },
    { field: "map.unit", value: "pc", before: null },
  ]);
  assert.equal(positionEdits({ x: 0, y: 0, z: 0 }, "ly", null)[1]!.value, "ly");
  const f = placedFormation("u:k", "Tarn's Reach", { label: "Red dwarf", mass_msun: 0.3, age_gyr: 5 }, { x: 1, y: 2, z: 0 });
  assert.equal(f.system, `u:k/sys:@${f.seed.toLowerCase().replace(/[^a-z0-9._:-]+/g, "-")}`);
  assert.deepEqual(f.star_pins, { primary_mass: 0.3 });
  assert.notEqual(placedFormation("u:k", "Tarn's Reach", null, { x: 1, y: 3, z: 0 }).seed, f.seed, "another place, another seed");
  assert.equal(placedFormation("u:k", "x", null, { x: 0, y: 0, z: 0 }).star_pins, undefined, "let it draw");
});

const tpl = (id: string, kind: string): ConstructTemplate => ({ id, kind, label: id, pack: "p", version: "1" });

test("a scatter lands inside its spread, the same each time, and wraps round the world", () => {
  const at = { lat_deg: 10, lon_deg: 179.99 };
  const R = 6.0e6;
  const some = scatterSpots(at, R, 5000, 20, "wrecks");
  assert.equal(some.length, 20);
  assert.deepEqual(some, scatterSpots(at, R, 5000, 20, "wrecks"));
  assert.notDeepEqual(some, scatterSpots(at, R, 5000, 20, "other wrecks"));
  const far = some.map((s) => {
    const dLon = ((((s.lon_deg - at.lon_deg + 540) % 360) + 360) % 360) - 180;
    return Math.hypot(((s.lat_deg - at.lat_deg) * Math.PI * R) / 180, ((dLon * Math.PI * R) / 180) * Math.cos((at.lat_deg * Math.PI) / 180));
  });
  assert.ok(Math.max(...far) < 5010 && Math.max(...far) > 3000, `${Math.max(...far)}`);
  assert.ok(some.every((s) => s.lon_deg >= -180 && s.lon_deg < 180));
  assert.equal(scatterSpots(at, R, 5000, 1000, "k").length, SCATTER_MOST, "never more than one press can write");
  assert.deepEqual(scatterSpots({ ...at, place: "p" }, R, 5000, 1, "k"), [{ ...at, place: "p" }], "one goes to the spot itself");
});

test("a site needs ground: offered at a world, held back round the star with the reason", () => {
  const all = [tpl("yard", "station"), tpl("dig", "site"), tpl("cutter", "ship")];
  const star: ConstructPlace = { around: "star", system: "u:k/sys:1", a_au: 2, angle_deg: 30 };
  const world: ConstructPlace = { around: "world", world: "u:k/sys:1/body:3", label: "Tarn", radius_m: 6e6, height_km: 3000, angle_deg: 0 };
  assert.deepEqual(templatesFor(all, star).offered.map((t) => t.id), ["yard", "cutter"]);
  assert.deepEqual(templatesFor(all, star).needWorld.map((t) => t.id), ["dig"]);
  assert.equal(templatesFor(all, world).offered.length, 3);
  assert.equal(firstHeightKm(6.0e6), 3000);
  assert.equal(firstHeightKm(7.0e7), 35000, "a giant: half its radius up");
  assert.equal(firstHeightKm(1.1e4), 6, "a small moon");
  const p = parkPiece(world, 100) as { state: { kind: string; around: string; elements: { a_m: number; epoch_s: number } } };
  assert.equal(p.state.kind, "orbit");
  assert.equal(p.state.elements.a_m, 9e6);
  const down: ConstructPlace = { ...world, ground: { lat_deg: 12, lon_deg: -40, place: "u:k/sys:1/body:3/feature:@pad" } };
  assert.deepEqual((parkPiece(down, 100, "hit the ridge") as { state: unknown }).state, { kind: "landed", body: "u:k/sys:1/body:3", lat_deg: 12, lon_deg: -40, place: "u:k/sys:1/body:3/feature:@pad", wrecked: "hit the ridge" });
  assert.equal(placeWords(down, "Kestrel", (a) => `${a} AU`), "on the ground of Tarn");
  const s = parkPiece(star, 100) as { state: { around: string; elements: { a_m: number; mean_longitude_deg: number } } };
  assert.equal(s.state.around, "u:k/sys:1");
  assert.ok(near(s.state.elements.a_m, 2 * constant("au")));
  assert.equal(s.state.elements.mean_longitude_deg, 30);
  assert.equal(placeWords(world, "Kestrel", (a) => `${a} AU`), "3000 km above Tarn");
  assert.equal(placeWords(star, "Kestrel", (a) => `${a} AU`), "round Kestrel at 2 AU");
});

test("afloat in a world's air: one log piece at a pressure and a place, and words that say so", () => {
  const p: ConstructPlace = { around: "world", world: "u:k/sys:sol/body:saturn", label: "Saturn", radius_m: 5.8e7, height_km: 0, angle_deg: 0, aloft: { lat_deg: 20, lon_deg: 30, p_bar: 9.7, z_m: -80e3, drift_deg_day: 4 } as never };
  assert.deepEqual(parkPiece(p, 50).state, { kind: "aloft", body: "u:k/sys:sol/body:saturn", epoch_s: 50, lat_deg: 20, lon_deg: 30, p_bar: 9.7, z_m: -80e3, drift_deg_day: 4 });
  assert.equal(placeWords(p), "afloat in the air of Saturn at 9.7 bar");
});

test("through the kernel: a system placed on the map, its star alone placed beside it, a station parked round its star", async () => {
  const k = nodeKernel();
  try {
    const s = await Session.open(k.client, gmSeat(), { id: "kestrel", seed: "k" }, [pack("base-physics"), pack("base-time"), pack("near-future"), JSON.parse(readFileSync(new URL("../../shell/src/documents/kestrel.player-data.pack.json", import.meta.url), "utf8"))]);
    const ws = plainWorkspace();
    const at = { x: 3, y: -4, z: 0.5 };
    // The typed name seeds the system. About one Sun-like disc in six leaves belts and no planets (4 of 24 names,
    // 10 Dec), and this test parks a station above a world: the first name whose system grows one.
    let name = "";
    let req = placedFormation(s.universe.root, "Tarn's Reach", null, at);
    for (const n of ["Tarn's Reach", "Tarn's Rest", "Tarn's Gate", "Tarn's Watch", "Tarn's Edge", "Tarn's Hollow"]) {
      req = placedFormation(s.universe.root, n, { label: "Sun-like", mass_msun: 1, age_gyr: 4.6 }, at);
      const trial = await s.runFormation(req);
      if (trial.ok && trial.result.run.worlds.length > 0) {
        name = n;
        break;
      }
    }
    assert.ok(name, "one of six names grows a world");
    const a = await s.adopt({ formation: req });
    assert.ok(a.ok, JSON.stringify(a));
    const sys = a.result.systems[0]!;
    const placed = await commitFields(s, ws, { address: sys, edits: [...positionEdits(at, null, null), { field: "name", value: name, before: null }], display: "placed", before_display: "not on the map" });
    assert.equal(placed.status, "applied", JSON.stringify(placed));
    assert.equal(ws.undo.length, 1, "its place is one change, one Undo");

    // The star alone, near the first, through the importer's door.
    const d = await s.describeStar(0.3, 5e9);
    assert.ok(d.ok, JSON.stringify(d));
    const there = pointNear(at, 90, 2);
    const b = await s.adopt({ import_v3: starAloneSave("Lone Ember", { mass_kg: d.star.now.mass_kg, radius_m: d.star.now.radius_m, teff_k: d.star.now.teff_k, age_gyr: 5 }, there) });
    assert.ok(b.ok, JSON.stringify(b));
    const lone = b.result.systems[0]!;
    assert.equal((await commitFields(s, ws, { address: lone, edits: positionEdits(there, "pc", null), display: "placed", before_display: "not on the map" })).status, "applied");

    const r = await readCampaignSystems(s);
    assert.ok(r.ok, JSON.stringify(r));
    const grown = r.systems.find((x) => x.system === sys)!;
    assert.equal(grown.title, name, "the name typed is the system's name");
    assert.deepEqual(grown.position, at);
    assert.equal(grown.unit, "pc");
    assert.ok(grown.summary.planets > 0, "grown: its worlds arrived");
    const ember = r.systems.find((x) => x.system === lone)!;
    assert.deepEqual(ember.position, { x: 5, y: -4, z: 0.5 });
    assert.equal(ember.summary.stars, 1);
    assert.equal(ember.summary.planets, 0, "the star alone, for worlds by hand");

    // A station round the grown system's star, 1.5 AU out, parked by one flight-log piece.
    const t = await s.templates!();
    assert.ok(t.ok && t.templates.some((x) => x.kind === "station"), JSON.stringify(t));
    const yard = t.templates.find((x) => x.kind === "station")!;
    const made = await s.createFrom!({ template: yard.id, under: sys, name: "Hand Yard", at_s: 0 });
    assert.ok(made.ok, JSON.stringify(made));
    const sun = grown.subjects.find((x) => x.kind === "star")!;
    assert.ok(sun);
    const place: ConstructPlace = { around: "star", system: sys, a_au: 1.5, angle_deg: 60 };
    const when = 1000;
    const logged = await s.logFlight({ construct: made.result.address, at_s: when, piece: parkPiece(place, when) });
    assert.ok(logged.ok, JSON.stringify(logged));
    assert.ok((await s.logFlight({ construct: made.result.address, at_s: when, name: "Hand Yard" })).ok, "its log carries its name");
    const ships = await s.shipsAt!({ at_s: when, system: sys });
    assert.ok(ships.ok, JSON.stringify(ships));
    const here = ships.ships.ships.find((x) => x.construct === made.result.address);
    assert.ok(here, JSON.stringify(ships.ships));
    assert.equal(here.name, "Hand Yard");
    const au = Math.hypot(here.r_m[0], here.r_m[1]) / constant("au");
    assert.ok(Math.abs(au - 1.5) < 0.01, `${au} AU`);
    const angle = (Math.atan2(here.r_m[1], here.r_m[0]) * 180) / Math.PI;
    assert.ok(Math.abs(angle - 60) < 0.5, `${angle} degrees`);

    // And one above a world of that system.
    const world = grown.subjects.find((x) => x.kind === "planet")!;
    const radius_m = Number(world.facts.find((f) => f.field === "radius_earth")?.value ?? 1) * constant("R_earth_mean");
    const w: ConstructPlace = { around: "world", world: world.address, label: world.label, radius_m, height_km: firstHeightKm(radius_m), angle_deg: 0 };
    const made2 = await s.createFrom!({ template: yard.id, under: world.address, at_s: 0 });
    assert.ok(made2.ok, JSON.stringify(made2));
    assert.ok((await s.logFlight({ construct: made2.result.address, at_s: when, piece: parkPiece(w, when) })).ok);
    const ships2 = await s.shipsAt!({ at_s: when, system: sys });
    assert.ok(ships2.ok);
    const above = ships2.ships.ships.find((x) => x.construct === made2.result.address);
    assert.equal(above?.with, world.address, JSON.stringify(ships2.ships));

    // CP1: a pad built to a design, on the ground, makes its place in the same change; a wreck beside it joins that place.
    const before = ws.undo.length;
    const spot: ConstructPlace = { ...w, ground: { lat_deg: 4, lon_deg: 20 } };
    const pad = await putConstructs(s, ws, { from: { design: { id: "landing-pad", kind: "site", label: "Landing pad" } }, name: "Pad 2", at: [spot], since_present_s: when });
    assert.ok(pad.ok, JSON.stringify(pad));
    assert.deepEqual(pad.places, [`${world.address}/feature:@pad-2`]);
    assert.equal(ws.undo.length, before + 1, "one change, one Undo");
    const hulk = await putConstructs(s, ws, { from: { template: yard.id }, name: "Hulk", at: [{ ...spot, ground: { ...spot.ground!, place: pad.places[0]! } }], since_present_s: when, wrecked: "lost its engines" });
    assert.ok(hulk.ok && hulk.places.length === 0, "it joins the place it was dropped on");
    const stands = async () => {
      const r = await s.shipsAt!({ at_s: when, system: sys });
      assert.ok(r.ok, JSON.stringify(r));
      return new Map(r.ships.ships.flatMap((x) => (x.ground ? [[x.name, x.ground] as const] : [])));
    };
    const there2 = await stands();
    assert.deepEqual(there2.get("Pad 2"), { lat_deg: 4, lon_deg: 20, place: pad.places[0] });
    assert.equal(there2.get("Hulk")?.wrecked, "lost its engines");
    const read = await s.resolvedSystem(sys);
    assert.ok(read.ok);
    const marked = poisFromPlaces(read.result.facts as never, world.address);
    assert.deepEqual(marked.map((x) => x.name), ["Pad 2"], "the place is on the world's map");
    await undoEdit(s, ws);
    assert.equal((await stands()).has("Hulk"), false, "Undo takes the wreck back");
    assert.equal((await stands()).has("Pad 2"), true, "and leaves the pad");
    await undoEdit(s, ws);
    const gone = await s.resolvedSystem(sys);
    assert.ok(gone.ok && poisFromPlaces(gone.result.facts as never, world.address).length === 0, "the pad's place goes with it");
    // Several designs in one press, each where it was asked, and one Undo for the lot.
    const design = (id: string) => ({ design: { id, kind: "site", label: id } });
    const base = await putConstructs(s, ws, { name: "Halden", set: [{ from: design("landing-pad"), name: "Halden pad", at: spot }, { from: design("ground-base"), name: "Halden base", at: { ...w, ground: spotBeside({ lat_deg: 4, lon_deg: 20 }, radius_m, 70, 45) } }], since_present_s: when });
    assert.ok(base.ok, JSON.stringify(base));
    assert.deepEqual([...(await stands()).keys()].sort(), ["Halden base", "Halden pad"]);
    await undoEdit(s, ws);
    assert.equal((await stands()).size, 0, "one Undo takes both back");
    // A thing only the game master knows of: its place and itself are hidden from the table, and nothing else is.
    const quiet = await putConstructs(s, ws, { name: "Orme", set: [{ from: design("landing-pad"), name: "Orme pad", at: spot }, { from: design("ground-base"), name: "Orme find", at: { ...w, ground: spotBeside({ lat_deg: 4, lon_deg: 20 }, radius_m, 70, 45) }, gm_only: true }], since_present_s: when, players_know: true });
    assert.ok(quiet.ok, JSON.stringify(quiet));
    const rung = async (a: string) => {
      const r = await s.knownTo(a);
      return r.ok ? tableOf(r.value)?.rung : r.message;
    };
    for (const [pad, find] of [quiet.made, quiet.places]) assert.deepEqual([await rung(pad!), await rung(find!)], ["long-range", "gm-only"]);
    // Put down as only the game master's: nothing a player is told names it, its place or what stands by it, and one
    // press on the first shows them all.
    const world_known = await s.send({ kind: "set_known", address: world.address, audience: "everyone", landmark: "known", scope: "this", ...knownAt(ws) });
    assert.equal(world_known.status, "applied", JSON.stringify(world_known));
    const den = await putConstructs(s, ws, { name: "Den", set: [{ from: design("ground-base"), name: "Den", at: spot }, { from: design("landing-pad"), name: "Den pad", at: { ...w, ground: spotBeside({ lat_deg: 4, lon_deg: 20 }, radius_m, 70, 45) } }], since_present_s: when, one_place: true, players_know: false, works: [{ world: world.address, name: "Den pit", shape: { line: [[4, 20]], half_width_m: 20, side_m: 10, change: { by_m: -5 } } }] });
    assert.ok(den.ok, JSON.stringify(den));
    const pits = async (audience: string) => {
      const r = await s.groundworksOn({ world: world.address, audience });
      assert.ok(r.ok, JSON.stringify(r));
      return r.works.filter((g) => g.name === "Den pit").map((g) => g.made_for ?? null);
    };
    assert.deepEqual(await pits("gm"), [den.made[0]], "the ground worked for it is its own");
    assert.deepEqual(await pits("everyone"), []);
    const told = async () => {
      const [scene, ships] = await Promise.all([s.scene(sys, { audience: "everyone" }), s.shipsAt!({ at_s: when, audience: "everyone", system: sys })]);
      assert.ok(scene.ok && ships.ok);
      const text = JSON.stringify([scene.scene.subjects, ships.ships]);
      return [...den.made, ...den.places].filter((a) => text.includes(`"${a}"`)).length;
    };
    assert.equal(await told(), 0, "no player hears of it");
    const shown = await s.send({ kind: "set_known", address: den.made[0]!, audience: "everyone", landmark: "known", scope: "this", ...knownAt(ws) });
    assert.equal(shown.status, "applied", JSON.stringify(shown));
    assert.equal(await told(), 3, "one press shows the base, its pad and the place they stand at");
    const scene = await s.scene(sys, { audience: "everyone" });
    const site = scene.ok ? scene.scene.subjects.find((x) => x.address === den.places[0]) : undefined;
    assert.equal(site && subjectName(site), "Den", "by its name");
    assert.equal(site!.facts.find((f) => f.field === "feature.kind")?.value, "site");
    assert.deepEqual(await pits("everyone"), [null], "and its pit, not saying whose");
  } finally {
    await k.close();
  }
});

test("a set that is all in orbit goes up as it says, spaced along the orbit, and touches no ground", () => {
  const at = { around: "world" as const, world: "u:t/sys:a/w:1", label: "Adrian", radius_m: 9_000_000, height_km: 40, angle_deg: 10, ground: { lat_deg: 1, lon_deg: 2 } };
  const up = orbitSet([{ height_km: 1000, east_m: 0 }, { height_km: 1000, east_m: 10_000 }], at)!;
  assert.ok(up.every((p) => p.ground === undefined && p.height_km === 1000));
  assert.equal(up[0]!.angle_deg, 10);
  // 10 km along a circle of 10,000 km is a thousandth of a radian.
  assert.ok(near(up[1]!.angle_deg - 10, 0.05729577951, 1e-6), String(up[1]!.angle_deg));
  assert.equal(orbitSet([{ height_km: 1000, east_m: 0 }, { east_m: 0 }], at), null, "one thing on the ground, and the set goes to the ground");
});

test("the same set goes round a star too, at the distance asked for, and keeps its metres", () => {
  const at = { around: "star" as const, system: "u:t/sys:a", a_au: 0.7, angle_deg: 200 };
  const up = orbitSet([{ height_km: 1500, east_m: 0 }, { height_km: 1500, east_m: 450 }], at)!;
  const deg = up.map((p) => (parkPiece(p, 0) as unknown as { state: { elements: { mean_longitude_deg: number; a_m: number } } }).state.elements);
  assert.ok(deg.every((e) => near(e.a_m, 0.7 * constant("au"))));
  const apart = ((deg[1]!.mean_longitude_deg - deg[0]!.mean_longitude_deg) * Math.PI * deg[0]!.a_m) / 180;
  assert.ok(Math.abs(apart - 450) < 0.1, `${apart} m`);
  assert.equal(orbitSet([{ east_m: 0 }], at), null);
});

test("a pack's own sets of designs are read by id, a later pack's winning, and an empty one is left out", async () => {
  const { packGroups } = await import("../src/ship-design.ts");
  const p = (id: string, groups: unknown) => ({ id, provides: { other: { groups } } });
  const thing = { design: "landing-pad", name: "pad", east_m: 0, north_m: 0 };
  const got = packGroups([p("a", [{ id: "x", name: "old", things: [thing] }, { id: "none", name: "none", things: [] }]), { id: "bare" }, p("b", [{ id: "x", name: "new", things: [thing] }])]);
  assert.deepEqual(got.map((g) => [g.pack, g.group.name]), [["b", "new"]]);
});

test("a ground vehicle is its own kind of thing, and it stands facing the way it was put", async () => {
  const { kindOfDesign, parkPiece, GROUND_KINDS } = await import("../src/by-hand.ts");
  assert.deepEqual(["ship", "station", "vehicle", "base", undefined].map(kindOfDesign), ["ship", "station", "vehicle", "site", "site"]);
  assert.ok(GROUND_KINDS.includes("vehicle"));
  const at = { around: "world" as const, world: "u:x/sys:s/body:a", label: "A", radius_m: 1e6, height_km: 0, angle_deg: 0 };
  const piece = (faces_deg?: number) => parkPiece({ ...at, ground: { lat_deg: 1, lon_deg: 2, ...(faces_deg !== undefined ? { faces_deg } : {}) } }, 0) as unknown as { state: Record<string, unknown> };
  assert.deepEqual([piece(270).state.kind, piece(270).state.faces_deg, "faces_deg" in piece().state], ["landed", 270, false]);
});

test("a second craft on one orbit is parked beside the first, not in it", () => {
  const a = 1.07e8;
  const at = (deg: number): [number, number, number] => [a * Math.cos((deg * Math.PI) / 180), a * Math.sin((deg * Math.PI) / 180), 0];
  assert.equal(freeBerth(30, a, []), 30);
  assert.equal(freeBerth(30, a, [at(200)]), 30);
  const second = freeBerth(30, a, [at(30)]);
  const third = freeBerth(30, a, [at(30), at(second)]);
  const apart = (p: number, q: number) => Math.hypot(...at(p).map((x, i) => x - at(q)[i]!));
  assert.ok(apart(30, second) > 2900 && apart(30, second) < 4000, `${apart(30, second)} m`);
  assert.ok(apart(second, third) > 2900 && apart(30, third) > 5000);
});

test("a thing on the ground carries the parts its packs bring, and leaves out the parts every page has", async () => {
  const { packPartsOf } = await import("../../views/surface/src/built-here.ts");
  const p = (id: string, ids: string[], name: string) => ({ id, provides: { other: { palette: { parts: ids.map((x) => ({ id: x, name })) } } } });
  const session = { stack: () => ({ base: [p("sse.base-parts", ["slab", "truss"], "base"), p("a", ["ring", "spare"], "old"), p("b", ["ring"], "new")] }) } as never;
  const got = packPartsOf(session, { parts: [{ part: "slab" }, { part: "ring" }, { part: "ring" }] });
  assert.deepEqual(got.map((x) => [x.id, x.name]), [["ring", "new"]]);
  assert.deepEqual(packPartsOf(session, null), []);
});
