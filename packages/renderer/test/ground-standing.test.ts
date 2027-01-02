// Standing rock and cliff faces as true 3D: overhangs, arches, faces, and the walk going round them.
import { test } from "node:test";
import assert from "node:assert/strict";
import { blockedAt, standAt, inHole } from "../src/ground-solids.ts";
import { landformSolids, standsAsRock, type LandformSolid, type SolidLandform } from "../src/ground-standing.ts";

// Flat ground at 100 m; the site's frame puts each landform at (lon × 1000, lat × 1000) m.
const ground = (_x: number, _y: number) => 100;
const at = (la: number, lo: number): [number, number] => [lo * 1000, la * 1000];
const rock = (): [number, number, number] => [0.3, 0.25, 0.2];
const R = 3.4e6;

const solid = (o: Partial<LandformSolid>): LandformSolid => ({
  form: "standing",
  rock: "sediment",
  along_m: 3,
  across_m: 3,
  height_m: 18,
  cap_m: 1.8,
  soft_m: [1.8, 16.2],
  undercut_m: 2,
  holds_m: 5.2,
  arch_m: 0,
  spans_m: 12,
  side_deg: 80,
  why: "",
  ...o,
});
// A hoodoo at the origin: 3 m round, 18 m tall, its neck worn 2 m in under a 1.8 m cap.
const hoodoo: SolidLandform = { row: "hoodoo", lat_deg: 0, lon_deg: 0, size_m: 6, height_m: 18, facing_rad: 0, cell: [4, 18, 7, 9], solid: solid({}) };
// A fin 60 m long across its facing (east), 6 m thick, worn through: an arch 20 m wide from 1.5 to 9 m up.
const fin: SolidLandform = { row: "rock-fin", lat_deg: 0, lon_deg: 0.2, size_m: 60, height_m: 15, facing_rad: 0, solid: solid({ along_m: 3, across_m: 30, height_m: 15, cap_m: 5, soft_m: [1.5, 9], undercut_m: 3, arch_m: 20 }) };

test("only standing rock leaves the height map; a cliff face keeps its stamp", () => {
  assert.ok(standsAsRock(hoodoo));
  assert.ok(!standsAsRock({ solid: solid({ form: "face" }) }));
  assert.ok(!standsAsRock({}));
});

test("a hoodoo is one closed mesh of rock, its id the kernel's, the walk going round its neck and under its cap", () => {
  const s = landformSolids([hoodoo], at, ground, rock, R)!;
  assert.ok(s && s.mesh.indices.length > 0 && s.mesh.indices.length % 3 === 0);
  assert.equal(s.blocks![0]!.id, "hoodoo@4.18.7.9");
  assert.equal(s.holes.length, 0, "standing rock takes nothing from the ground");
  // Into the rock at the foot: stopped. Beside the neck under the cap (2.5 m out, the neck worn to 1 m): the cap is
  // 16.2 m up, so the walk passes beneath it.
  assert.ok(blockedAt([s], 0.5, 0, 100));
  assert.ok(!blockedAt([s], 2.5, 0, 100 + 1.8 + 0.1), "on the pedestal, under the overhang");
  assert.ok(!blockedAt([s], 5, 0, 100), "clear ground");
  // Up on the top, one stands on it.
  assert.equal(standAt([s], 0, 0, 118, 100), 118);
  assert.equal(standAt([s], 5, 0, 100, 100), 100);
  // The cap reaches out past the neck: the widest ring under the cap is narrower than the cap.
  const p = s.mesh.positions;
  let neck = Infinity;
  let cap = 0;
  for (let k = 0; k < p.length / 3; k++) {
    const r = Math.hypot(p[k * 3]!, p[k * 3 + 1]!);
    const z = p[k * 3 + 2]! + (p[k * 3]! ** 2 + p[k * 3 + 1]! ** 2) / (2 * R);
    if (r < 0.01) continue;
    if (z > 104 && z < 115) neck = Math.min(neck, r);
    if (z > 116.5) cap = Math.max(cap, r);
  }
  assert.ok(cap - neck > 1.5, `cap ${cap} neck ${neck}`);
});

test("a fin worn through stands on two legs with the cap spanning the gap, which the walk passes through", () => {
  const s = landformSolids([fin], at, ground, rock, R)!;
  const [cx, cy] = at(0, 0.2);
  // Through the middle of the arch at the floor of the gap: clear; into a leg near the fin's end: stopped.
  assert.ok(!blockedAt([s], cx, cy, 101.5), "through the arch");
  assert.ok(blockedAt([s], cx, cy + 20, 101.5), "a leg");
  assert.ok(blockedAt([s], cx, cy, 100), "the rock under the gap's floor is a step too high to walk into from the ground");
});

test("a cliff face takes its steep band out of the ground, is a true face, and is not walked up", () => {
  // A step facing east (low to the east): ground 100 m beyond x = 3 m, 120 m behind x = −3 m.
  const step = (x: number) => (x > 3 ? 100 : x < -3 ? 120 : 110 - (x / 3) * 10);
  const f: SolidLandform = { row: "cliff-band", lat_deg: 0, lon_deg: 0, size_m: 20, height_m: 20, facing_rad: 0, solid: solid({ form: "face", along_m: 3, across_m: 10, height_m: 20, cap_m: 4, soft_m: [0, 10], undercut_m: 2 }) };
  const s = landformSolids([f], at, (x) => step(x), rock, R)!;
  assert.equal(s.holes.length, 1);
  assert.ok(inHole(s.holes[0]!, 0, 0) && inHole(s.holes[0]!, 2.9, 5) && !inHole(s.holes[0]!, 3.5, 0) && !inHole(s.holes[0]!, 0, 11));
  // From the foot one cannot step into the band; from the top one walks on to its edge.
  assert.ok(blockedAt([s], -1, 0, 100));
  assert.ok(!blockedAt([s], -1, 0, 119.95));
  // The face leans back in at the notch: some vertex lies behind the face line (x < −1.5) below the top.
  const p = s.mesh.positions;
  let notch = false;
  for (let k = 0; k < p.length / 3; k++) if (p[k * 3]! < -1.5 && p[k * 3]! > -2.5 && p[k * 3 + 2]! < 110) notch = true;
  assert.ok(notch, "an undercut under the cap");
});

test("a beaded hoodoo is worn back at every soft band, full width at the hard beds between", () => {
  // Necked under its 1.8 m cap (12 to 16.2 m), a hard bed 8 to 12 m left whole, a lower band 3 to 8 m worn less.
  const beaded: SolidLandform = {
    ...hoodoo,
    solid: solid({ soft_m: [12, 16.2], undercut_m: 2, bands: [{ soft_m: [12, 16.2], undercut_m: 2 }, { soft_m: [3, 8], undercut_m: 1 }] }),
  };
  const s = landformSolids([beaded], at, ground, rock, R)!;
  assert.ok(!blockedAt([s], 2.5, 0, 100 + 13), "beside the neck under the cap");
  assert.ok(blockedAt([s], 2.5, 0, 100 + 9), "the hard bed between is whole");
  assert.ok(!blockedAt([s], 2.6, 0, 100 + 5.5), "the lower band is worn back");
  assert.ok(blockedAt([s], 1.5, 0, 100 + 5.5), "but less than the neck");
});

test("while the ground is still being read an empty mesh has the rock's shader built; it goes once the read has landed", async () => {
  const { createStandingGpu } = await import("../src/gpu-standing.ts");
  type Shown = InstanceType<typeof import("three").Mesh>;
  const gpu = createStandingGpu({} as never, (() => 0) as never, {} as never);
  const shown = () => (gpu.group.visible ? (gpu.group.children as Shown[]).filter((m) => m.visible) : []);
  /** What three.js writes a shader for: the material, and the geometry's parts in their order. */
  const shader = (m: Shown) => `${(m.material as { id: number }).id}|${Object.entries(m.geometry.attributes).map(([k, a]) => k + a.itemSize).join()}|${!!m.geometry.index}`;
  gpu.place([0, 0, 2], true);
  assert.equal(shown().length, 0);
  gpu.place([0, 0, 2], true, true);
  const wait = shown();
  assert.deepEqual(wait.map((m) => m.count), [0], "nothing is drawn");
  gpu.set({ positions: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]), indices: new Uint32Array([0, 1, 2]), albedo: new Float32Array(9), kind: new Float32Array(3) } as never);
  gpu.place([0, 0, 2], true);
  const rock = shown();
  assert.deepEqual(rock.map((m) => m.count), [1]);
  assert.equal(shader(rock[0]!), shader(wait[0]!), "the same shader");
  gpu.set(null);
  gpu.place([0, 0, 2], true);
  assert.equal(shown().length, 0, "read, and no rock here");
  gpu.dispose();
});
