// GU3d: land at a labelled feature. The features round a spot come from the kernel's ground reads, each id once,
// notable first then nearest, at their own places (never the map's 0.01-degree pick grid).
import { test } from "node:test";
import assert from "node:assert/strict";
import { arcM, nearbyFeatures } from "../src/features-nearby.ts";
import type { FeatureLabel, GroundCharacterRead } from "../src/session.ts";

const label = (id: string, notable = false): FeatureLabel => ({ id, address: `u:x/sys:0/body:1/feature:${id}`, kind: id.split("@")[0]!, name: id, notable, known: false });
const lf = (id: string, lat: number, lon: number, notable = false) => ({ row: id.split("@")[0]!, shape: "cone", lat_deg: lat, lon_deg: lon, size_m: 40, height_m: 5, facing_rad: 0, label: label(id, notable) });
const R = 1_737_400;

test("arc distance on a sphere", () => {
  assert.ok(Math.abs(arcM(0, 0, 0, 1, R) - (R * Math.PI) / 180) < 1e-6);
  assert.equal(arcM(10, 20, 10, 20, R), 0);
});

test("features round a spot: each once, notable first, then nearest, at their own places", () => {
  const small: GroundCharacterRead = { floor_m: 80, airless: true, tiles: [], landforms: { landforms: [lf("cone@1.2.3.4", 0.001, 0), lf("pit@1.2.3.5", 0.0003, 0)], stamped: [lf("butte@1.9.1.1", 0.01, 0, true)] } };
  // The wider read finds the stamped butte again: listed once.
  const big: GroundCharacterRead = { floor_m: 80, airless: true, tiles: [], landforms: { stamped: [lf("butte@1.9.1.1", 0.01, 0, true)], scan: true } };
  const got = nearbyFeatures([small, big], 0, 0, R);
  assert.deepEqual(got.map((f) => f.label.id), ["butte@1.9.1.1", "pit@1.2.3.5", "cone@1.2.3.4"]);
  // The place is the feature's own, not rounded to the map's grid.
  assert.equal(got[1]!.lat_deg, 0.0003);
  assert.ok(Math.abs(got[1]!.distance_m - arcM(0, 0, 0.0003, 0, R)) < 1e-9);
  assert.equal(nearbyFeatures([small], 0, 0, R, 1).length, 1);
});

test("a river is landed at at its nearest point", () => {
  const v = (lat: number, w: number) => ({ lat_deg: lat, lon_deg: 0, z_m: 0, bank_m: 1, width_m: w, depth_m: 1, channel_width_m: w, channel_depth_m: 1, speed_m_s: 1, heading_rad: 0, discharge_m3_s: 1, channel_discharge_m3_s: 1, bed_grain_m: 0.01, bed_moving: false });
  const g: GroundCharacterRead = { floor_m: 80, airless: false, tiles: [], rivers: [{ id: 7, label: label("river@64.7"), state: "flowing", style: "meander", slope: 0.001, vertices: [v(0.02, 10), v(0.005, 30), v(0.01, 20)] }] };
  const [r] = nearbyFeatures([g], 0, 0, R);
  assert.equal(r!.lat_deg, 0.005);
  assert.equal(r!.size_m, 30);
});
