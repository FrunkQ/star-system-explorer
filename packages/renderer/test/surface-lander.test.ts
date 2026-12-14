// LR7: the lander drawn (surface-lander.ts) puts its pads where its rest (lander-rest.ts) says: on the drawn ground,
// turned to its plane, each leg let out or in to its pad. Its own three.js turn, checked against the ground.
import { test } from "node:test";
import assert from "node:assert/strict";
import { Vector3, type Mesh, type CylinderGeometry } from "three";
import { vec4 } from "three/tsl";
import { createLander } from "../src/surface-lander.ts";
import { settle, STOCK_FOOTING, STOCK_LEG } from "../src/lander-rest.ts";

test("the drawn lander's pads sit on the ground it settled on, at any heading", () => {
  const lander = createLander({ lit: (a) => vec4(a, 1), glow: (r) => vec4(r, 1), ink: vec4(0, 0, 0, 1) });
  // A 19 degree slope falling to the south-east, with ripples a pad's width across.
  const ground = (x: number, y: number) => 5 + Math.tan(0.33) * (0.8 * x - 0.6 * y) + 0.08 * Math.sin(1.7 * x + 0.4 * y);
  for (const heading of [0, 72]) {
    const H = 4;
    const r = settle(STOCK_FOOTING, H, heading, [1, 2], ground);
    lander.set({ at_m: r.at_m, ground_m: r.base_m, slope: r.slope, legs_m: r.legs_m, heading_deg: heading, height_m: H, lights: false });
    lander.place([0, 0, 0], "true");
    lander.group.updateMatrixWorld(true);
    const pads: Vector3[] = [];
    lander.group.traverse((o) => {
      const g = (o as Mesh).geometry as CylinderGeometry | undefined;
      // A pad's underside centre: half its thickness below its middle, along its own axis (y before its turn upright).
      if (g?.parameters?.radiusTop === STOCK_LEG.pad) pads.push(new Vector3(0, (-STOCK_LEG.pad * 0.3) / 2, 0).applyMatrix4(o.matrixWorld));
    });
    assert.equal(pads.length, 4);
    for (const p of pads) assert.ok(Math.abs(p.z - ground(p.x, p.y)) < 0.01, `heading ${heading}: pad at ${p.z.toFixed(3)} m over ground ${ground(p.x, p.y).toFixed(3)} m`);
  }
  lander.dispose();
});
