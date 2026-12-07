// Reach it (ED5 part 1): the input that gives the result asked for, searched on a scratch branch the kernel resolves
// (BC1); nothing reaches the campaign.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Session } from "../src/session.ts";
import { gmSeat } from "../src/seat.ts";
import { readSol, solBatches, solSourceText } from "../src/sol.ts";
import { reachIt, resultFrom, surfaceKelvin } from "../src/reach.ts";
import { constant } from "../src/sheet.ts";
import { nodeKernel } from "./node-kernel.ts";

const root = new URL("../../../", import.meta.url);
const text = (p: string) => readFileSync(new URL(p, root), "utf8");
const packs = [JSON.parse(text("packs/base-physics/pack.json")), JSON.parse(text("packs/base-time/pack.json"))];
const sheet = readSol(JSON.parse(text("packs/base-sol/pack.json")))!;
const AU = constant("au");

test("Reach it: move Mars until its surface is 260 K, on a scratch branch; the main line does not move", async () => {
  const k = nodeKernel();
  try {
    const s = await Session.open(k.client, gmSeat(), { id: "kestrel", seed: "k" }, packs);
    const sys = "u:kestrel/sys:sol";
    const { batches, addresses } = solBatches(sheet, sys);
    for (const b of batches) await s.send({ kind: "set_values", edits: b.edits, at_yr: 0, evidence: "catalogued", source: solSourceText(sheet, b.source) });
    const mars = addresses.mars!;
    const h0 = await s.stateHash();
    const r = await reachIt(s, { system: sys, address: mars, field: "orbit.semi_major_axis", at_yr: 4.5673e9, lo: 0.3 * AU, hi: 3 * AU, log: true, target: 260, read: surfaceKelvin(mars), within: 2e-3 });
    assert.ok(r.ok, JSON.stringify(r));
    if (!r.ok) return;
    assert.ok(Math.abs(r.got - 260) < 0.6, `got ${r.got} K`);
    assert.ok(r.value > 1 * AU && r.value < 1.52 * AU, `Mars must move in to warm: ${r.value / AU} AU`);
    assert.ok(r.tries < 26, `${r.tries} tries`);
    assert.equal(await s.stateHash(), h0, "nothing reaches the campaign");
    const no = await reachIt(s, { system: sys, address: mars, field: "orbit.semi_major_axis", at_yr: 4.5673e9, lo: 0.3 * AU, hi: 3 * AU, log: true, target: 5000, read: surfaceKelvin(mars) });
    assert.ok(!no.ok && no.closest && no.closest.value === 0.3 * AU, "how close it can come: the nearest end");
    // A yes-or-no result: the lightest Mars that keeps a magnetic field of its own today (the core's dynamo).
    const m = 6.417e23;
    const f = await reachIt(s, { system: sys, address: mars, field: "body.mass", at_yr: 4.5673e9, lo: m / 8, hi: m * 8, log: true, target: 0.5, read: resultFrom(mars, "core.dynamo_now"), within: 0, tries: 14, want: (g) => g === 1 });
    assert.ok(f.ok && f.got === 1 && f.value > m && f.value < 8 * m, JSON.stringify(f));
    // Locked to its star: the furthest Mars from the Sun whose day the tides have stopped by now (ED5 part 2c).
    const a = 1.5237 * AU;
    const l = await reachIt(s, { system: sys, address: mars, field: "orbit.semi_major_axis", at_yr: 4.5673e9, lo: a / 8, hi: a * 8, log: true, target: 0.5, read: resultFrom(mars, "locked"), within: 0, tries: 14, want: (g) => g === 1 });
    console.log(`Mars locks inside ${l.ok ? (l.value / AU).toFixed(3) : JSON.stringify(l)} AU`);
    assert.ok(l.ok && l.got === 1 && l.value < a, JSON.stringify(l));
    assert.equal(await s.stateHash(), h0, "still nothing reaches the campaign");
    // The same searches reading the one result (`body_result`, the kernel working out only what the key needs) land
    // on exactly the same value, result and number of tries as reading the whole system at every try.
    for (const [field, lo, hi, key, target, more] of [
      ["orbit.semi_major_axis", 0.3 * AU, 3 * AU, "t_surface_now_k", 260, { within: 2e-3 }],
      ["body.mass", m / 8, m * 8, "core.dynamo_now", 0.5, { within: 0, tries: 14, want: (g: number) => g === 1 }],
      ["orbit.semi_major_axis", a / 8, a * 8, "locked", 0.5, { within: 0, tries: 14, want: (g: number) => g === 1 }],
      ["body.mass", m / 8, m * 8, "locked", 0.5, { within: 0, tries: 12, want: (g: number) => g === 0 }],
    ] as const) {
      const base = { system: sys, address: mars, field, at_yr: 4.5673e9, lo, hi, log: true, target, ...more };
      let t = performance.now();
      const whole = await reachIt(s, { ...base, read: resultFrom(mars, key) });
      const tWhole = performance.now() - t;
      t = performance.now();
      const one = await reachIt(s, { ...base, key });
      console.log(`${field} for ${key}: ${whole.tries} tries, whole system ${(tWhole / 1000).toFixed(1)} s, one result ${((performance.now() - t) / 1000).toFixed(1)} s`);
      assert.deepEqual(one, whole, `${field} for ${key}`);
    }
    assert.equal(await s.stateHash(), h0, "and nothing reaches the campaign");
  } finally {
    k.close?.();
  }
});
