// A world's shape in True (TA6): the kernel's Darwin-Radau flow on its own facts flattens Jupiter and Saturn by about
// their measured amounts; a world missing a fact is drawn round and says which; the drawn volume is kept.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Session } from "../../ui-contract/src/session.ts";
import { gmSeat } from "../../ui-contract/src/seat.ts";
import { nodeKernel } from "../../ui-contract/test/node-kernel.ts";
import { flattenScale, surfaceToward, readTrueShape, SHAPE_FLOW, towardBasis, type ShapeReader } from "../src/true-shape.ts";
import { enterSol } from "../../ui-contract/src/sol.ts";

test("the drawn ellipsoid keeps the sphere's volume and its pole is (1 - f) of its equator", () => {
  const s = flattenScale(0.0649);
  assert.ok(Math.abs(s.equator * s.equator * s.pole - 1) < 1e-12);
  assert.ok(Math.abs(s.pole / s.equator - (1 - 0.0649)) < 1e-12);
});

test("the kernel's flow flattens Jupiter and Saturn by about their measured amounts, from their facts", async () => {
  const k = nodeKernel();
  try {
    const base = JSON.parse(readFileSync(new URL("../../../packs/base-physics/pack.json", import.meta.url), "utf8"));
    const s = await Session.open(k.client, gmSeat(), { id: "shape", seed: "shape" }, [base]);
    // Facts as resolved_system gives them (SI), with the proven core's computed inertia factors (MOI1, 24 Nov).
    const facts: Record<string, Record<string, number>> = {
      jupiter: { "body.mass": 1.898e27, "body.radius": 6.9911e7, "body.rotation_period": 35730, "body.moment_of_inertia_factor": 0.254 },
      saturn: { "body.mass": 5.683e26, "body.radius": 5.8232e7, "body.rotation_period": 38362, "body.moment_of_inertia_factor": 0.21 },
      rock: { "body.mass": 6e24, "body.radius": 6.4e6, "body.rotation_period": 86164 },
    };
    const reader: ShapeReader = { resolvedSystem: async () => ({ ok: true, result: { facts } }), derive: (ref) => s.derive(ref as never) as never };
    const j = await readTrueShape(reader, "x", "jupiter");
    assert.ok(typeof j !== "string", String(j));
    // NASA's fact sheets: Jupiter 0.06487, Saturn 0.09796.
    assert.ok(Math.abs(j.f - 0.06487) < 0.005, `Jupiter ${j.f}`);
    const sa = await readTrueShape(reader, "x", "saturn");
    assert.ok(typeof sa !== "string" && Math.abs(sa.f - 0.09796) < 0.008, JSON.stringify(sa));
    const r = await readTrueShape(reader, "x", "rock");
    assert.equal(typeof r, "string");
    assert.match(r as string, /body\.moment_of_inertia_factor/);
    assert.equal(SHAPE_FLOW, "sse.base.body-shape");
  } finally {
    k.close?.();
  }
});

// P10b: a moon locked to its world is stretched toward it. Galileo and Cassini measured Io 1829.4 by 1819.4 by 1815.7 km
// (Archinal et al. 2011), Enceladus 256.6 by 251.4 by 248.3 (Thomas et al. 2016): the kernel's flow on the catalogued
// Solar System's own facts, its locking from the surface chain. Jupiter, which turns freely, keeps its flattening.
test("a locked moon is stretched toward its world by the kernel's tidal flow; a free spinner stays flattened", async () => {
  const k = nodeKernel();
  try {
    const text = (p: string) => readFileSync(new URL(`../../../${p}`, import.meta.url), "utf8");
    const packs = [JSON.parse(text("packs/base-physics/pack.json")), JSON.parse(text("packs/base-time/pack.json"))];
    const s = await Session.open(k.client, gmSeat(), { id: "kestrel", seed: "k" }, packs);
    const sys = "u:kestrel/sys:sol";
    await enterSol(s, sys);
    const r = await s.resolvedSystem(sys);
    assert.ok(r.ok);
    const by = (name: string) => Object.entries(r.result.facts).find(([, f]) => f["name"] === name)![0];
    const reader = s as unknown as ShapeReader;
    const io = await readTrueShape(reader, sys, by("Io"));
    assert.ok(typeof io !== "string" && io.stretch, String(io));
    // Absolute, in km: the long axis within 3 km of Galileo's, the pole within 3.
    assert.ok(Math.abs(io.equatorial_radius_m / 1000 - 1829.4) < 3, `Io long ${io.equatorial_radius_m}`);
    assert.ok(Math.abs(io.polar_radius_m / 1000 - 1815.7) < 3, `Io pole ${io.polar_radius_m}`);
    const [a, b, c] = io.stretch;
    assert.ok(Math.abs(a * b * c - 1) < 1e-9 && a > b && b > c, "volume kept, longest toward Jupiter");
    assert.ok(Math.abs((b - c) / (a - c) - 0.25) < 0.01, "a hydrostatic synchronous figure: (b - c)/(a - c) = 1/4");
    const en = await readTrueShape(reader, sys, by("Enceladus"));
    assert.ok(typeof en !== "string" && en.stretch && Math.abs(en.equatorial_radius_m / 1000 - 256.6) < 3, JSON.stringify(en));
    const ju = await readTrueShape(reader, sys, by("Jupiter"));
    assert.ok(typeof ju !== "string" && !ju.stretch && Math.abs(ju.f - 0.0649) < 0.005, JSON.stringify(ju));
  } finally {
    await k.close();
  }
});

test("a locked moon drawn with no spin frame lies along its pole and the way to its world", () => {
  const [x, y, z] = towardBasis([0, 0, 2], [3, 4, 5]);
  assert.deepEqual(z, [0, 0, 1]);
  assert.ok(Math.abs(x[0] - 0.6) < 1e-12 && Math.abs(x[1] - 0.8) < 1e-12 && x[2] === 0, `${x}`);
  assert.ok(Math.abs(y[0] + 0.8) < 1e-12 && Math.abs(y[1] - 0.6) < 1e-12, `${y}`);
  // Seen down the pole the host gives no direction: still a square frame.
  const [x2] = towardBasis([0, 0, 1], [0, 0, 1]);
  assert.ok(Math.abs(Math.hypot(...x2) - 1) < 1e-12 && Math.abs(x2[2]) < 1e-12);
});

test("the surface under an eye is the drawn one: farther out at a fast spinner's equator, nearer at its pole (UR7c)", () => {
  // Jupiter: 71,492 km at the equator and 66,854 km at the pole, over the 69,911 km of the same volume.
  const shape = { flatten: 0.0649 };
  assert.ok(Math.abs(surfaceToward([0, 7, 0], shape) * 69911 - 71492) < 60);
  assert.ok(Math.abs(surfaceToward([0, 0, -2], shape) * 69911 - 66854) < 60);
  assert.equal(surfaceToward([0.3, 0.4, 0.5], undefined), 1);
  assert.ok(Math.abs(surfaceToward([1, 0, 0], { stretch: [1.01, 1, 0.99] }) - 1.01) < 1e-12);
});
