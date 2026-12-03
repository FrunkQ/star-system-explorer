// The system edit screen's strip (world histories design 2G, WH8): the star's lines in order among its worlds, the three
// stretches, and the compact key's two lines; and the kernel's star_zones answer as the session reads it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Session } from "../src/session.ts";
import { gmSeat } from "../src/seat.ts";
import { DIST_RANGE, auWords, distAt, distPos, linesAround, stretchAt, stripRows, zoneTicks, type StarZones } from "../src/index.ts";
import { nodeKernel } from "./node-kernel.ts";

const pack = (p: string) => JSON.parse(readFileSync(new URL(`../../../packs/${p}/pack.json`, import.meta.url), "utf8"));

// A Sun-like answer, as star_zones gives it (rounded).
const sun: StarZones = {
  lines: [
    { key: "rock", name: "rock", temperature_k: 1400, au: 0.0396 },
    { key: "soot", name: "soot", temperature_k: 500, au: 0.31 },
    { key: "water", name: "water", temperature_k: 135, au: 4.26 },
    { key: "co2", name: "co2", temperature_k: 47, au: 35.1 },
    { key: "co", name: "co", temperature_k: 20, au: 194 },
  ],
  water_zone: { inner_au: 0.95, outer_au: 1.68, teff_fitted: 5772, outside_fits: false },
  notes: [],
  references: [],
};

test("the strip's ticks: the four lines a GM reads and the liquid-water zone's two edges, nearest first", () => {
  const t = zoneTicks(sun);
  assert.deepEqual(t.map((x) => x.key), ["rock", "soot", "water-in", "water-out", "water", "co2"]);
  assert.equal(t.find((x) => x.key === "water")!.label, "Frost line");
  assert.ok(!t.some((x) => x.key === "co"), "the CO line stays in the answer, off the strip");
  assert.deepEqual(zoneTicks(null), []);
  assert.deepEqual(zoneTicks({ ...sun, water_zone: null }).map((x) => x.key), ["rock", "soot", "water", "co2"]);
});

test("stretches: melting by the star, liquid water, past the frost line, and nothing between", () => {
  assert.equal(stretchAt(sun, 0.02), "melting");
  assert.equal(stretchAt(sun, 1), "water");
  assert.equal(stretchAt(sun, 5.2), "frost");
  assert.equal(stretchAt(sun, 0.39), null);
  assert.equal(stretchAt(sun, 2.5), null);
  assert.equal(stretchAt(null, 1), null);
});

test("the compact key names only the line just inside and the line just beyond", () => {
  const t = zoneTicks(sun);
  const at1 = linesAround(t, 1);
  assert.equal(at1.inside?.key, "water-in");
  assert.equal(at1.beyond?.key, "water-out");
  assert.equal(linesAround(t, 0.01).inside, null);
  assert.equal(linesAround(t, 100).beyond, null);
});

test("rows in order of distance: a tick before a world at the same distance, the ghost last", () => {
  const rows = stripRows([{ address: "b2", label: "Far", kind: "planet", au: 5 }, { address: "b1", label: "Near", kind: "planet", au: 1 }], zoneTicks(sun), 1);
  const words = rows.map((r) => (r.type === "body" ? r.body.label : r.type === "tick" ? r.tick.key : "ghost"));
  assert.deepEqual(words, ["rock", "soot", "water-in", "Near", "ghost", "water-out", "water", "Far", "co2"]);
  assert.ok(!stripRows([], [], 0).some((r) => r.type === "ghost"), "no ghost at zero");
});

test("the distance slider is a log scale over its range, and says distances in AU", () => {
  assert.equal(distAt(0), DIST_RANGE[0]);
  assert.ok(Math.abs(distAt(1) - DIST_RANGE[1]) < 1e-9);
  assert.ok(Math.abs(distAt(distPos(1)) - 1) < 1e-9);
  assert.equal(distPos(1e6), 1);
  assert.match(auWords(1.5), /^1\.5 AU$/);
});

test("star_zones through the session: the Sun's liquid-water zone straddles 1 AU, and a cooler, dimmer star's sits closer", async () => {
  const k = nodeKernel();
  try {
    const s = await Session.open(k.client, gmSeat(), { id: "kestrel", seed: "k" }, [pack("base-physics"), pack("base-climate")]);
    const a = await s.starZones!(3.828e26, 5772);
    assert.ok(a.ok, JSON.stringify(a));
    const z = a.zones;
    assert.ok(z.water_zone, JSON.stringify(z.notes));
    assert.ok(z.water_zone.inner_au < 1 && z.water_zone.outer_au > 1, JSON.stringify(z.water_zone));
    const keys = z.lines.map((l) => l.key);
    assert.deepEqual(keys, ["rock", "soot", "water", "co2", "co"]);
    const red = await s.starZones!(7.656e24, 3300);
    assert.ok(red.ok && red.zones.water_zone!.outer_au < z.water_zone.inner_au, JSON.stringify(red));
    const none = await s.starZones!(0, 5772);
    assert.ok(!none.ok && none.code === "bad_star", JSON.stringify(none));
    assert.ok(z.references.some((r) => r.doi === "10.1088/2041-8205/787/2/L29"));
  } finally {
    await k.close();
  }
});
