import assert from "node:assert/strict";
import { test } from "node:test";
import { Drive, toldDrive, tracksFor, type DrivePose, type DriveSite } from "../../views/surface/src/driving.ts";
import type { BuiltThing, DriveReader, PlacedPart } from "../src/index.ts";

const wheel = (x: number, y: number): PlacedPart => ({ part: { shape: { look: "wheel", radius_m: 0.4, length_m: 0.23 }, figures: { drive_w: { v: 200 }, geared_m_s: { v: 4 }, mass_t: { v: 0.05 } } }, c: [x, y, 0.4], m: [[1, 0, 0], [0, 1, 0], [0, 0, 1]] }) as unknown as PlacedPart;

test("tracks that go by a hidden thing are its own, and a hidden vehicle's are the vehicle's", () => {
  const way = [{ x: 0, y: 0 }, { x: 0, y: 900 }];
  const base = (y: number, hidden: boolean, id = "base") => ({ id, at_m: [40, y] as [number, number], hidden });
  const rover = (hidden: boolean) => ({ id: "rover", at_m: [0, 0] as [number, number], hidden });
  assert.equal(tracksFor("rover", way, [rover(false), base(900, false)]), "rover", "a base players know");
  assert.equal(tracksFor("rover", way, [rover(false), base(900, true)]), "base", "driven to a hidden base");
  assert.equal(tracksFor("rover", way, [rover(false), base(1000, true, "far"), base(900, true)]), "base", "the nearest of two");
  assert.equal(tracksFor("rover", way, [rover(false), base(1400, true)]), "rover", "far off, it tells of nothing");
  assert.equal(tracksFor("rover", way, [rover(true), base(900, true)]), "rover", "neither is known");
});

test("players' screens are not told of a drive in a vehicle only the game master knows of", () => {
  const at = { id: "rover", at: [0, 0, 0], heading: 0, slope: [0, 0] } as unknown as DrivePose;
  assert.deepEqual(toldDrive(at, [{ id: "rover", gm_only: true }]), {});
  assert.deepEqual(toldDrive(at, [{ id: "rover" }, { id: "base", gm_only: true }]), { drive: at });
  assert.deepEqual(toldDrive(null, []), {});
});

/** A kernel that knows two grounds and lets every wheel sink 2 cm. */
const reader = {
  readMatter: async () => ({ ok: true, value: { row: { wheels: Object.fromEntries(["sink_cohesive", "sink_frictional", "sink_exponent", "ground_cohesion", "ground_friction", "shear_slide", "tyre_loss"].map((k) => [k, { v: 1 }])) } } }),
  derive: async () => ({ ok: true, values: Object.fromEntries(Object.entries({ sinkage: 0.02, steepest_climb: 0.4, tipping_slope: 1.5, hardest_turn: 0.8, hardest_stop: 0.8, top_speed: 4, rolling_resistance: 100, energy_per_metre: 125 }).map(([k, value]) => [`drive.${k}`, { value }])) }),
} as unknown as DriveReader;

async function driven(o: Partial<DriveSite>): Promise<Drive> {
  const site: DriveSite = { gravity: 1.62, air_density: 0, heightAt: () => 0, blocked: () => false, edgeAt: () => false, looseAt: () => 5, iceAt: () => false, spotAt: (x, y) => [y * 1e-5, x * 1e-5], ...o };
  const thing = { id: "rover", at_m: [0, 0] } as unknown as BuiltThing;
  const d = await Drive.start(reader, { thing, placed: [wheel(-1, -0.9), wheel(-1, 0.9), wheel(1, -0.9), wheel(1, 0.9)], mass_kg: 700, site, faces_deg: 0 });
  if (typeof d === "string") throw new Error(d);
  // Each kind of ground is asked of the kernel once, so let its answer come.
  for (let t = 0; t < 20; t += 0.05) (d.step({ go: 1, turn: 0, brake: false }, 0.05), await null);
  return d;
}

test("a drive leaves ruts behind it on loose airless ground, and none under air, on rock or over the rock on its way", async () => {
  const moon = await driven({});
  assert.ok(moon.state.gone_m > 40, `${moon.state.gone_m} m`);
  assert.ok(moon.ruts.length > 10, "laid as it goes");
  const kept = moon.leaves();
  assert.equal(kept.length, 1);
  assert.deepEqual([kept[0]!.line.length, kept[0]!.change, kept[0]!.half_width_m], [2, { by_m: -0.02 }, 0.115]);
  assert.ok(Math.abs(kept[0]!.ruts_m! - 1.8) < 1e-9);
  assert.ok(Math.abs(kept[0]!.line[1]![0] - moon.state.y * 1e-5) < 1e-6, "to where it stands");
  for (const o of [{ air_density: 0.02 }, { looseAt: () => 0 }]) {
    const d = await driven(o);
    assert.ok(d.state.gone_m > 40);
    assert.deepEqual([d.ruts.length, d.leaves().length], [0, 0]);
  }
  const mixed = await driven({ looseAt: (_x, y) => (y > 15 && y < 25 ? 0 : 5) });
  assert.equal(mixed.leaves().length, 2, "broken by the rock");
  // Thrown over a sharp drop it leaves the ground, and its ruts stop at the edge and start again where it lands.
  const thrown = await driven({ heightAt: (_x, y) => (y > 25 ? -3 : 0) });
  const [before, after] = thrown.leaves();
  const [stop, start] = [before!.line.at(-1)![0] * 1e5, after!.line[0]![0] * 1e5];
  assert.ok(stop > 22 && stop < 27 && start - stop > 3 && start - stop < 12, `${stop} to ${start} m`);
});
