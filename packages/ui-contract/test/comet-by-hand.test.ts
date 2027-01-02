// SB5: a body added by hand the way the Edit screen adds one ("Something else": a mass, a size and a distance), then
// sent on a long loop, is a comet near its star. Nobody says it is icy: its density does.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Session } from "../src/session.ts";
import { gmSeat } from "../src/seat.ts";
import { anythingClip, clipAt, placeClip } from "../src/index.ts";
import { enterFacts, type AuthoredFacts } from "../src/data-views.ts";
import { enterSol } from "../src/sol.ts";
import { nodeKernel } from "./node-kernel.ts";

const json = (p: string) => JSON.parse(readFileSync(new URL(`../../../${p}`, import.meta.url), "utf8"));

test("a small icy body added by hand on a long loop is a comet near its star", async () => {
  const facts = json("packages/shell/src/documents/kestrel.player-facts.json") as AuthoredFacts;
  const k = nodeKernel();
  try {
    const packs = ["base-physics", "base-time", "base-small-bodies"].map((p) => json(`packs/${p}/pack.json`));
    const s = await Session.open(k.client, gmSeat(), facts.universe, packs, k.scratch);
    assert.equal(await enterFacts(s, facts), null);
    const sol = `u:${facts.universe.id}/sys:sol`;
    const there = await enterSol(s, sol);
    const star = there.sun!;

    const r_m = 4000;
    const kg = 900 * (4 / 3) * Math.PI * r_m ** 3;
    const clip = clipAt(anythingClip({ name: "Lump", kind: "planet", mass_earth: kg / 5.9722e24, radius_earth: r_m / 6.371e6 }), 20);
    const p = placeClip(clip, { system: sol, host: star, hostKind: "star", taken: Object.values(there) });
    const body = p.placed[0]!.address;
    for (const edits of [p.edits.filter((e) => !e.impossible), p.edits.filter((e) => e.impossible)]) {
      const r = await s.send({ kind: "set_values", edits, at_yr: 0 });
      assert.equal(r.status, "applied", JSON.stringify(r));
    }
    const see = async (mean: number) => {
      for (const [field, value] of [["orbit.eccentricity", 0.96], ["orbit.mean_anomaly_at_epoch", mean]] as const) {
        const r = await s.send({ kind: "set_value", address: body, field, value, at_yr: 0 });
        assert.equal(r.status, "applied", JSON.stringify(r));
      }
      const r = await s.cometLight({ system: sol, body });
      assert.ok(r.ok, JSON.stringify(r));
      return r.comet as unknown as { r_m: number[]; activity: { active: boolean }; puffs: unknown[] };
    };
    // Where it stands today, and so how far round to turn it for today to be its closest pass, then its farthest.
    const AU = 1.495978707e11;
    const au = (c: { r_m: number[] }) => Math.hypot(...c.r_m) / AU;
    const E = Math.acos((1 - au(await see(0)) / 20) / 0.96);
    const M = E - 0.96 * Math.sin(E);
    const turned = [await see(2 * Math.PI - M), await see(M)];
    const near = au(turned[0]!) < au(turned[1]!) ? turned[0]! : turned[1]!;
    assert.ok(Math.abs(au(near) - 0.8) < 0.01, `${au(near)} AU`);
    assert.ok(near.activity.active && near.puffs.length > 0, "a coma and tails by the star");
    const far = await see(near === turned[0] ? 3 * Math.PI - M : Math.PI + M);
    assert.ok(Math.abs(au(far) - 39.2) < 0.01, `${au(far)} AU`);
    assert.ok(far.puffs.length < near.puffs.length, "and little or nothing out at the far end");
  } finally {
    await k.close();
  }
});
