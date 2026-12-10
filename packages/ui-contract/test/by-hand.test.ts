// Add by hand, first cut (parity P5a): a system put at a point on the Your systems map (grown round a chosen star, or
// its star alone), placed as one change; and a stock construct put under the pointer, made by the kernel and parked
// by one flight-log piece, so the chart's ships_at draws it where it was dropped.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Session } from "../src/session.ts";
import { gmSeat } from "../src/seat.ts";
import { commitFields } from "../src/edit.ts";
import { bearingTo, drawAt, firstHeightKm, mapPointAt, nearestPlaced, parkPiece, placedFormation, placeWords, pointNear, positionEdits, starAloneSave, templatesFor, type ConstructPlace } from "../src/by-hand.ts";
import { layoutSystems, readCampaignSystems } from "../src/your-systems.ts";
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
    { field: "system.position_map_units", value: { x: 1.235, y: -2, z: 0 }, before: null },
    { field: "system.position_unit", value: "pc", before: null },
  ]);
  assert.equal(positionEdits({ x: 0, y: 0, z: 0 }, "ly", null)[1]!.value, "ly");
  const f = placedFormation("u:k", "Tarn's Reach", { label: "Red dwarf", mass_msun: 0.3, age_gyr: 5 }, { x: 1, y: 2, z: 0 });
  assert.equal(f.system, `u:k/sys:@${f.seed.toLowerCase().replace(/[^a-z0-9._:-]+/g, "-")}`);
  assert.deepEqual(f.star_pins, { primary_mass: 0.3 });
  assert.notEqual(placedFormation("u:k", "Tarn's Reach", null, { x: 1, y: 3, z: 0 }).seed, f.seed, "another place, another seed");
  assert.equal(placedFormation("u:k", "x", null, { x: 0, y: 0, z: 0 }).star_pins, undefined, "let it draw");
});

const tpl = (id: string, kind: string): ConstructTemplate => ({ id, kind, label: id, pack: "p", version: "1" });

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
  const p = parkPiece(world, "station", 100) as { state: { kind: string; around: string; elements: { a_m: number; epoch_s: number } } };
  assert.equal(p.state.kind, "orbit");
  assert.equal(p.state.elements.a_m, 9e6);
  assert.equal((parkPiece(world, "site", 100) as { state: { kind: string } }).state.kind, "landed");
  const s = parkPiece(star, "station", 100) as { state: { around: string; elements: { a_m: number; mean_longitude_deg: number } } };
  assert.equal(s.state.around, "u:k/sys:1");
  assert.ok(near(s.state.elements.a_m, 2 * constant("au")));
  assert.equal(s.state.elements.mean_longitude_deg, 30);
  assert.equal(placeWords(world, "station", "Kestrel", (a) => `${a} AU`), "3000 km above Tarn");
  assert.equal(placeWords(star, "ship", "Kestrel", (a) => `${a} AU`), "round Kestrel at 2 AU");
});

test("through the kernel: a system placed on the map, its star alone placed beside it, a station parked round its star", async () => {
  const k = nodeKernel();
  try {
    const s = await Session.open(k.client, gmSeat(), { id: "kestrel", seed: "k" }, [pack("base-physics"), pack("base-time"), pack("near-future")]);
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
    const logged = await s.logFlight({ construct: made.result.address, at_s: when, piece: parkPiece(place, yard.kind, when) });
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
    assert.ok((await s.logFlight({ construct: made2.result.address, at_s: when, piece: parkPiece(w, yard.kind, when) })).ok);
    const ships2 = await s.shipsAt!({ at_s: when, system: sys });
    assert.ok(ships2.ok);
    const above = ships2.ships.ships.find((x) => x.construct === made2.result.address);
    assert.equal(above?.with, world.address, JSON.stringify(ships2.ships));
  } finally {
    await k.close();
  }
});
