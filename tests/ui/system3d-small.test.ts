// Belt members in True (render audit item 3): the system view resolves a few members of each belt through the
// kernel's `small_body` and draws them where the kernel places them on their orbits (BV5b; packages/views/system-3d/src/small-sample.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readSmallSample, SAMPLE_RANKS, type SmallReader } from "../../packages/views/system-3d/src/small-sample.ts";
import { fromSmallSample, layoutReal, stretchedPath, type Body3D } from "../../packages/views/system-3d/src/bodies.ts";
import { cometsToAsk } from "../../packages/views/system-3d/src/comet-read.ts";
import type { CometLight } from "../../packages/renderer/src/comet.ts";

function member(rank: number, r_au?: number) {
  return {
    address: `u:t/sys:1/cloud:0/obj:${rank}`, cloud: "u:t/sys:1/cloud:0", rank, diameter_km: 1000 / rank, albedo: 0.1, weathering: 0.5, type_label: "C",
    makeup: { ice: rank === 10 ? 0.5 : 0 },
    place: { r_au: 2.0, longitude_deg: 40 },
    figure: { kind: "irregular", axes_m: [600e3 / rank, 500e3 / rank, 400e3 / rank] as [number, number, number], lobes: [], relief: 0.05 },
  };
}

test("each belt is sampled at its ranks, one ask a member (the kernel places it), and a refused rank ends that belt", async () => {
  const asks: { cloud?: string; rank?: number; r_au?: number }[] = [];
  const k: SmallReader = {
    async smallBody(a) {
      asks.push({ cloud: a.cloud, rank: a.rank, r_au: a.r_au });
      if (a.cloud === "u:t/sys:1/cloud:1" && (a.rank ?? 0) > 1) return { ok: false, code: "not_found", message: "no such member" };
      return { ok: true, body: member(a.rank ?? 1, a.r_au), notables: [] };
    },
  };
  const got = await readSmallSample(k, "u:t/sys:1", [{ address: "u:t/sys:1/cloud:0", name: "Main belt" }, { address: "u:t/sys:1/cloud:1", name: "Outer belt" }]);
  assert.deepEqual(got.map((s) => s.rank), [...SAMPLE_RANKS, 1]);
  assert.equal(got[0]!.name, "Main belt, largest (C type)");
  assert.equal(got[1]!.name, "Main belt, 10th largest (C type)");
  const icy = got[1]!;
  assert.equal(asks.filter((x) => x.cloud === "u:t/sys:1/cloud:0" && x.rank === 10).length, 1, "the icy one is asked once: no second ask at a distance the screen worked out");
  assert.ok(asks.every((x) => x.r_au === undefined), "the screen solves no orbit of its own");
  assert.deepEqual(icy.figure.axes_m, [60e3, 50e3, 40e3]);
  assert.equal(icy.radius_m, 50e3);
  const b = fromSmallSample(icy, "u:t/sys:1/star:0");
  assert.equal(b.parent, "u:t/sys:1/star:0");
  assert.ok(Math.abs(b.a_m! - 2.0 * 1.495978707e11) < 1e3);
  assert.equal(b.phase_deg, 40);
});

test("stops between requests when the view no longer wants them", async () => {
  let n = 0;
  const k: SmallReader = { async smallBody(a) { n++; return { ok: true, body: member(a.rank ?? 1), notables: [] }; } };
  const got = await readSmallSample(k, "s", [{ address: "c", name: "B" }], () => n < 2);
  assert.equal(got.length, 2);
});

// SB5: an orbit as stretched as a comet's is drawn where it is; a planet's stays a ring.
test("a stretched orbit is laid out as its ellipse, its body where the kernel has it", () => {
  const au = 1.495978707e11;
  const mu = 1.32712440018e20;
  const body = (id: string, a: number, e: number): Body3D => {
    const q = a * (1 - e) * au;
    const r_m: [number, number, number] = [0, 0, q];
    const v_m_s: [number, number, number] = [Math.sqrt((mu * (1 + e)) / q), 0, 0];
    const period_s = 2 * Math.PI * Math.sqrt((a * au) ** 3 / mu);
    const path = stretchedPath(r_m, v_m_s, a * au, period_s);
    return { id, parent: "s", name: id, a_m: a * au, phase_deg: 0, phase_known: true, mark: null, radius_m: 1e4, r_m, v_m_s, period_s, ...(path ? { path } : {}) };
  };
  const star: Body3D = { id: "s", parent: null, name: "s", a_m: null, phase_deg: 0, phase_known: true, mark: null, radius_m: 7e8 };
  const [planet, comet] = [body("p", 1, 0.2), body("c", 17.86, 0.967)];
  assert.equal(planet.path, undefined);
  assert.ok(Math.abs(comet.path!.near_m / au - 0.589) < 0.01 && Math.abs(comet.path!.far_m / au - 35.13) < 0.05, JSON.stringify([comet.path!.near_m / au, comet.path!.far_m / au]));
  const lay = layoutReal([star, planet, comet], "s")!;
  const at = lay.nodes.find((n) => n.id === "c")!.local;
  assert.ok(Math.abs(at[2] - lay.dist(0.58938 * au)) < 1e-3 && Math.abs(at[0]) < 1e-9, `${at}`);
  assert.ok(Math.abs(Math.hypot(...lay.paths.get("c")![128]!) - 10) < 1e-6, "its far end is the frame's edge");
  assert.ok(!lay.paths.has("p"));
});

test("only bodies small enough to lose their gas are asked about, and a comet again once it has moved on", () => {
  const b = (id: string, radius_m: number): Body3D => ({ id, parent: "s", name: id, a_m: 1, phase_deg: 0, phase_known: true, mark: null, radius_m });
  const all = [b("comet", 5e3), b("moon", 1.7e6), b("rock", 1e4)];
  assert.deepEqual(cometsToAsk(all, new Map(), 0), ["comet", "rock"]);
  const light = {} as CometLight;
  const kept = new Map([["comet", { light, at_s: 0, good_s: 100 }], ["rock", { light: null, at_s: 0, good_s: Infinity }]]);
  assert.deepEqual(cometsToAsk(all, kept, 50), []);
  assert.deepEqual(cometsToAsk(all, kept, 500), ["comet"]);
});
