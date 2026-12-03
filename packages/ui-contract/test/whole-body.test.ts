// LN2 (one lens design 3.6): the whole-body step. Each body one brightness in a band, from the kernel's light model
// (read_light, through the light door), never worked out here. The star outshines its worlds in every band of light;
// in X-rays a world with no corona is dark; a warm world comes far closer to its star in the thermal infrared and the
// radio than in visible light; a body with no light of its own and no star is dark, and that is an answer.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Session } from "../src/session.ts";
import { gmSeat } from "../src/seat.ts";
import { lightConditions, wholeBodyLevels, type BodyLightRead } from "../src/whole-body.ts";
import { nodeKernel } from "./node-kernel.ts";

const root = new URL("../../../", import.meta.url);
const doc = (p: string) => JSON.parse(readFileSync(new URL(p, root), "utf8"));
const AU = 1.495978707e11;
const L_SUN = 3.828e26;

test("each body one brightness per band, from read_light", async () => {
  const k = nodeKernel();
  try {
    const scene = doc("packages/shell/src/documents/kestrel.scene.json");
    const s = await Session.open(k.client, gmSeat(), scene.universe, [doc("packs/base-physics/pack.json")]);
    const bodies = [
      { id: "sun", parent: null, radius_m: 6.957e8, luminosity_w: L_SUN, t_k: 5772 },
      { id: "earth", parent: "sun", radius_m: 6.371e6, bond_albedo: 0.3, distance_m: AU, t_k: 288 },
      { id: "jupiter", parent: "sun", radius_m: 6.9911e7, bond_albedo: 0.34, distance_m: 5.2 * AU, luminosity_w: 3.35e17, t_k: 125 },
      { id: "rogue", parent: null, radius_m: 1e6 },
    ];
    const conds = lightConditions(bodies);
    assert.equal(conds.find((c) => c.address === "earth")!.lit_by![0]!.address, "sun", "a world is lit by the star at the root of its branch");
    assert.equal(conds.find((c) => c.address === "sun")!.lit_by, undefined, "a star is lit by nothing here");
    const r = await s.readLight({ bodies: conds as never });
    assert.ok(r.ok, JSON.stringify(r));
    const reads = r.bodies as unknown as BodyLightRead[];
    const radii = new Map(bodies.map((b) => [b.id, b.radius_m]));
    const at = (band: Parameters<typeof wholeBodyLevels>[2]) => wholeBodyLevels(reads, radii, band, 12);
    for (const band of ["visible", "infrared", "ultraviolet", "radio"] as const) {
      const l = at(band);
      assert.equal(l.get("sun"), 1, `${band}: the star is the brightest`);
      assert.ok(l.get("earth")! < 1, `${band}: Earth is fainter than the Sun`);
    }
    assert.equal(at("visible").get("rogue"), 0, "no light of its own and no star: dark");
    // Warm worlds close the gap at long wavelengths (Wien and Rayleigh-Jeans): Earth nearer the Sun in infrared than in visible.
    assert.ok(at("infrared").get("earth")! > at("visible").get("earth")!, `infrared ${at("infrared").get("earth")} vs visible ${at("visible").get("earth")}`);
  } finally {
    await k.close();
  }
});
