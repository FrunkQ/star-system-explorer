// The players' 3D stage takes the GM's sent camera (PV camera, handover/packages/PV-camera-what-players-see.md). A pose
// is said in metres about its world, so a players' body carries its size where the audience has been told it, and
// only then.
import { test } from "node:test";
import assert from "node:assert/strict";
import { fromPlayerScene } from "../../packages/views/system-3d/src/bodies.ts";
import type { PlayerScene } from "../../packages/ui-contract/src/index.ts";

const SYS = "u:k/sys:1";
const scene: PlayerScene = {
  audience: "everyone",
  scope: SYS,
  subjects: [
    { address: SYS, view: "v", facts: [], tags: [] },
    { address: `${SYS}/body:1`, view: "v", facts: [{ field: "orbit.semi_major_axis_m", value: 1.5e11 }, { field: "body.radius", value: 6.4e6 }], tags: [] },
    { address: `${SYS}/body:2`, view: "v", facts: [{ field: "orbit.semi_major_axis_m", value: 2.2e11 }, { field: "body.radius", band: [3e6, 4e6] }], tags: [] },
    { address: `${SYS}/body:3`, view: "v", facts: [{ field: "orbit.semi_major_axis_m", value: 7.8e11 }], tags: [] },
  ],
} as unknown as PlayerScene;

test("a players' body carries its size where the audience has it: a value, a band's middle, or none", () => {
  const b = new Map(fromPlayerScene(scene, "orbit.semi_major_axis_m").map((x) => [x.id, x]));
  assert.equal(b.get(`${SYS}/body:1`)?.radius_m, 6.4e6);
  assert.equal(b.get(`${SYS}/body:2`)?.radius_m, 3.5e6);
  assert.equal(b.get(`${SYS}/body:3`)?.radius_m, undefined, "not told, no size: the sent camera's angle is taken and the distance kept");
  assert.equal(b.get(SYS)?.radius_m, undefined);
});
