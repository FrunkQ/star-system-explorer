import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { MAP_OVERLAYS, zoneAt, zoneCell, zoneCellCentre, zoneColour, withZone, ZONE_COLOURS, type ZoneMap } from "../src/planet-map.ts";
import { poisFromLandmarks } from "../src/points-of-interest.ts";
import { Session } from "../src/session.ts";
import { gmSeat } from "../src/seat.ts";
import { sceneFromResolved } from "../src/make.ts";
import { nodeKernel } from "./node-kernel.ts";

const root = new URL("../../../", import.meta.url);
const text = (p: string) => readFileSync(new URL(p, root), "utf8");

test("a direction finds the kernel's own cell of the zones grid (face, row, column)", () => {
  for (const n of [1, 4, 32]) {
    for (let c = 0; c < 6 * n * n; c += Math.max(1, Math.floor(n / 3))) assert.equal(zoneCell({ n }, zoneCellCentre(n, c)), c, `n ${n} cell ${c}`);
  }
});

test("zones: a cell's code names its area, the sea none, and the colour lies over the ground", () => {
  const n = 2;
  const codes = "ab......" + ".".repeat(6 * n * n - 8);
  const z: ZoneMap = { n, codes, areas: [{ area: "desert", label: "Desert", because: "", share: 0.5 }, { area: "made-up-area", label: "New", because: "", share: 0.5 }], extremes: [] };
  assert.equal(zoneAt(z, zoneCellCentre(n, 0), false)?.area, "desert");
  assert.equal(zoneAt(z, zoneCellCentre(n, 1), false)?.area, "made-up-area");
  assert.equal(zoneAt(z, zoneCellCentre(n, 2), false), null);
  // Under the sea the ground's own colour; on land mostly the zone's.
  assert.deepEqual(withZone([10, 20, 30], z, zoneCellCentre(n, 5)), [10, 20, 30]);
  const c = withZone([0, 0, 0], { ...z, codes: "a".repeat(6 * n * n) }, zoneCellCentre(n, 5));
  assert.ok(c[0] > 150 && c[0] < ZONE_COLOURS.desert![0], String(c));
  // An area a pack adds still gets a steady colour.
  assert.deepEqual(zoneColour("made-up-area"), zoneColour("made-up-area"));
  assert.deepEqual(MAP_OVERLAYS.map((o) => o.id), ["places", "zones", "currents", "storms", "ores"]);
});

test("the climate's extremes are never hidden as made-up names on a measured world", () => {
  const l = { id: "climate@hottest", address: "x/feature:climate@hottest", kind: "climate", lat_deg: 0, lon_deg: 0, extent_km: 300, cause: "why", original_name: "Hottest place", remarkable: ["hottest place"] };
  const made = { ...l, id: "range@1.2", kind: "range", original_name: "Bolo Range", remarkable: [] };
  const [a, b] = poisFromLandmarks([l, made], true);
  assert.equal(a!.name, "Hottest place");
  assert.equal(b!.name, null);
});

test("the GM's planet map reads Earth's zones, its extremes and its places from one quick survey", async () => {
  const k = nodeKernel();
  try {
    const packs = [JSON.parse(text("packs/base-physics/pack.json")), JSON.parse(text("packs/base-time/pack.json"))];
    const s = await Session.open(k.client, gmSeat(), { id: "kestrel", seed: "k" }, packs);
    const a = await s.adopt({ import_v3: text("tests/fixtures/v3/synthetic-sol.json") });
    assert.ok(a.ok);
    const sys = a.result.systems[0]!;
    const r = await s.resolvedSystem(sys);
    assert.ok(r.ok);
    const earth = sceneFromResolved(r.result).subjects.find((b) => b.label === "Earth")!.address;
    const m = await s.surveyClimate(sys, earth, { places: 60 });
    assert.ok(m.ok, JSON.stringify(m));
    const z = m.climate.zones!;
    assert.ok(z, "Earth has climate zones");
    assert.equal(z.codes.length, 6 * z.n * z.n);
    assert.ok(z.codes.includes(".") && /[a-z]/.test(z.codes), "sea and land");
    assert.ok(Math.abs(z.areas.reduce((t, x) => t + x.share, 0) - 1) < 1e-9);
    const roles = z.extremes.map((x) => x.role);
    for (const want of ["hottest", "coldest"]) assert.ok(roles.includes(want), roles.join(" "));
    const hot = z.extremes.find((x) => x.role === "hottest")!;
    const cold = z.extremes.find((x) => x.role === "coldest")!;
    assert.ok(hot.value > cold.value && Math.abs(hot.lat_deg) < Math.abs(cold.lat_deg));
    // The same places are in the register, so the map's points carry them.
    const ids = new Set((m.places ?? []).map((p) => p.id));
    for (const x of z.extremes) assert.ok(ids.has(x.id), `${x.id} in the register`);
    // Without places asked for, the register is not read.
    const c = await s.surveyClimate(sys, earth);
    assert.ok(c.ok && c.places === undefined);
  } finally {
    await k.close();
  }
});
