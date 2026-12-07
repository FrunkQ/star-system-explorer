// Stations from their description (Alex, 24 Nov): one shape at every size, docks by size, the megastructure line read
// off the physics, the same recipe the same station anywhere. SS2: every figure is the kernel's `station_sums`, so these
// tests ask a real kernel (base-ships and base-tech are its built-in floor).
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildStation, pickShape, stationPackData, stationViews, type StationLayout } from "../src/station-design.ts";
import { stationMesh } from "../src/station-mesh.ts";
import type { StationSums, StationSumsAsk } from "../../ui-contract/src/index.ts";
import { shipKernel, type ShipKernel } from "./ship-kernel.ts";

const ships = JSON.parse(readFileSync(new URL("../../../packs/base-ships/pack.json", import.meta.url), "utf8")).provides.other;
const d = stationPackData(ships)!;
let k: ShipKernel;
before(async () => void (k = await shipKernel()));
after(async () => void (await k.close()));
const sums = async (a: StationSumsAsk): Promise<StationSums> => {
  const r = await k.session.stationSums(a);
  if (!r.ok) throw new Error(r.message);
  return r.sums;
};
const build = (population: number, shape: string, more: Record<string, unknown> = {}, seed = 1): Promise<StationLayout> => buildStation({ name: "Test", population, ...more }, d.rules, d.shapes, { shape, seed }, sums);

test("about two dozen shapes, on every place, each building without error", async () => {
  const ids = Object.keys(d.shapes);
  assert.ok(ids.length >= 24, `${ids.length} shapes`);
  for (const place of ["space", "ground"]) assert.ok(ids.some((i) => d.shapes[i]!.place === place), place);
  for (const id of ids) {
    const l = await build(1000, id, { place: d.shapes[id]!.place });
    assert.equal(l.shape, id);
    assert.ok(l.parts.length > 0 && Number.isFinite(l.size_m) && l.size_m > 0, id);
    const m = stationMesh(l, { segments: 12, panel_m: 4 });
    assert.ok(m.triangles > 0, `${id} has a model`);
    const v = stationViews(l, [560, 240]);
    assert.ok(v.top.paths.length > 0 && v.side.paths.every((p) => !p.d.includes("NaN")), `${id} plans`);
  }
});

test("a 30-person ring and a 20-million ring are the same shape, one far bigger with more bolt-ons and berths", async () => {
  const small = await build(30, "ring");
  const big = await build(2e7, "ring");
  assert.equal(small.shape, big.shape);
  assert.ok(big.size_m > 100 * small.size_m, `${small.size_m} m against ${big.size_m} m`);
  assert.ok(big.parts.length > small.parts.length, "more parts");
  const berths = (l: typeof small) => l.docks.reduce((a, x) => a + x.count, 0);
  assert.ok(berths(big) > 100 * berths(small));
  assert.ok(big.docks.length > small.docks.length, "bigger berths open up on a bigger station");
});

test("spin: a few people get the smallest radius a person can bear; a crowd sets its own", async () => {
  const small = await build(3, "ring");
  const s = await sums({ population: 3 });
  assert.ok(s.spin_min_radius_m > 0 && s.spin_rpm_limit > 0);
  assert.equal(small.spin!.radius_m, s.spin_min_radius_m);
  assert.ok(Math.abs(small.spin!.rpm - s.spin_rpm_limit) < 1e-9);
  const big = await build(2e7, "ring");
  assert.ok(big.spin!.rpm < s.spin_rpm_limit);
  assert.ok(Math.abs(big.spin!.g - 1) < 1e-9);
});

test("the megastructure line is the hull's strength: ordinary steel holds a small ring, not a 20-million one", async () => {
  assert.equal((await build(30, "ring")).mega, null);
  const big = await build(2e7, "ring");
  assert.ok(big.mega, "a 20-million ring is a megastructure");
  assert.ok(!big.mega!.fictional && big.mega!.needs, "a stronger material could carry it");
  // Where the line sits: the ring radius at which the hull needs more than the best built material.
  const st = (await sums({ population: 2e7, frame: big.frame })).strength!;
  assert.equal(st.what, "hoop");
  assert.ok(st.need_j_kg > st.ordinary.v && st.needs !== null);
  // Past the carbon bond: fictional.
  const absurd = await build(1e15, "ring");
  assert.ok(absurd.mega?.fictional, "past every material it is marked fictional");
});

test("a tower on the ground: its height against what its material stands", async () => {
  assert.equal((await build(1e4, "arcology", { place: "ground" })).mega, null);
  assert.ok((await build(1e9, "arcology", { place: "ground" })).mega, "a tower for a billion is past steel");
});

test("its own gravity: a heavy enough construct is a body", async () => {
  const l = await build(500, "fortress_ball", { mass_kg: 1e14 });
  assert.match(l.mega?.why ?? "", /own gravity/);
});

test("the description picks the shape", () => {
  const pick = (words: string, tags: string[] = [], place = "space") => pickShape({ name: "x", population: 100, words, tags, place: place as "space" }, d.shapes);
  assert.equal(pick("a hollowed rock with an unlisted berth and no questions asked"), "hollow_rock");
  assert.equal(pick("a ring station where any ship may berth"), "ring");
  assert.equal(pick("a small, isolated laboratory"), "truss");
  assert.equal(pick("an old derelict hulk"), "derelict_ship");
  assert.equal(pick("an arcology tower", [], "ground"), "arcology");
  assert.equal(pick("", [], "ground"), "dome", "no words: the first shape for the place");
});

test("the same recipe gives the same station; a remix changes only the arrangement", async () => {
  const a = await build(5000, "cluster", { modules: ["labs", "hangar"] }, 3);
  const b = await build(5000, "cluster", { modules: ["labs", "hangar"] }, 3);
  assert.deepEqual(a, b);
  const c = await build(5000, "cluster", { modules: ["labs", "hangar"] }, 4);
  assert.equal(c.volume_m3, a.volume_m3);
  assert.deepEqual(c.docks, a.docks);
  assert.ok(a.parts.some((p) => p.label === "labs") && a.parts.some((p) => p.label === "hangar"), "each listed module is a bolt-on");
});
