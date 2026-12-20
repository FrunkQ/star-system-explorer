// Belt members in True (render audit item 3): the system view resolves a few members of each belt through the
// kernel's `small_body` and draws them where the kernel places them on their orbits (BV5b; packages/views/system-3d/src/small-sample.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readSmallSample, SAMPLE_RANKS, type SmallReader } from "../../packages/views/system-3d/src/small-sample.ts";
import { fromSmallSample } from "../../packages/views/system-3d/src/bodies.ts";

function member(rank: number, r_au?: number) {
  return {
    address: `u:t/sys:1/cloud:0/obj:${rank}`, cloud: "u:t/sys:1/cloud:0", rank, diameter_km: 1000 / rank, albedo: 0.1, weathering: 0.5, type_label: "C",
    makeup: { ice: rank === 10 ? 0.5 : 0 },
    place: { r_au: 2.0, longitude_deg: 40 },
    figure: { kind: "irregular", axes_m: [600e3 / rank, 500e3 / rank, 400e3 / rank] as [number, number, number], lobes: [], relief: 0.05 },
    ...(rank === 10 ? { activity: { r_au: r_au ?? 2.0, active: true, dominant: "h2o", gas_kg_s: 10, dust_kg_s: 5, coma_km: 1e4, dust_tail_km: 1e6, ion_tail_km: 1e7 } } : {}),
  };
}

test("each belt is sampled at its ranks, one ask a member (the kernel places it and works its activity out there), and a refused rank ends that belt", async () => {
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
  assert.ok(Math.abs(icy.activity!.r_au - 2.0) < 1e-9);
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
