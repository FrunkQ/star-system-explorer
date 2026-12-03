// The giant lab (parity P4, row A7): its rows as data, each giant made by the kernel and read by the weather, and its
// air copyable as the Air box's clip.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Session } from "../src/session.ts";
import { gmSeat } from "../src/seat.ts";
import { hydrogenAir, labCells, labClip, labKey, LAB_BASE_AGE_MYR, LAB_ROWS, readAirClip } from "../src/index.ts";
import { nodeKernel } from "./node-kernel.ts";

const base = JSON.parse(readFileSync(new URL("../../../packs/base-physics/pack.json", import.meta.url), "utf8"));

test("the rows: every mix sums to one, every cell is keyed apart, each sweeps one dial", () => {
  const keys = new Set<string>();
  for (const { row, ask } of labCells()) {
    const sum = Object.values(ask.gases).reduce((s, x) => s + x, 0);
    // A cell grown from its star's metals carries no mix of its own: the kernel grows it.
    assert.ok(ask.star_feh !== undefined ? sum === 0 : Math.abs(sum - 1) < 1e-12, `${ask.label}: ${sum}`);
    assert.ok(ask.t_k !== undefined || ask.age_myr !== undefined, `${ask.label} sets a temperature or an age`);
    const k = labKey(row, ask.label);
    assert.ok(!keys.has(k), `${k} twice`);
    keys.add(k);
  }
  assert.deepEqual(
    LAB_ROWS.map((r) => r.id),
    ["cooled", "methane-on", "methane-amount", "depth", "chemistry", "age", "star-metals", "by-chance"],
  );
  assert.deepEqual(hydrogenAir({ ch4: 0.1 }), { h2: 0.9 * 0.86, he: 0.9 * 0.14, ch4: 0.1 });
});

test("every lab giant is made by the kernel and read by the weather; nothing in the universe moves", async () => {
  const k = nodeKernel();
  try {
    const s = await Session.open(k.client, gmSeat(), { id: "lab", seed: "lab" }, [base]);
    const h0 = await s.stateHash();
    const asks = labCells();
    const r = await s.labGiants(asks.map((a) => a.ask), { base_age_myr: LAB_BASE_AGE_MYR });
    assert.ok(r.ok, JSON.stringify(r));
    assert.deepEqual(r.result.refused, []);
    assert.equal(r.result.cells.length, asks.length);
    const of = (label: string) => r.result.cells.find((c) => c.label === label)!;
    // The methane row: no methane deck at 140 K, one at 60 K.
    const methane = (label: string) => of(label).decks.some((d) => d.gases.includes("ch4"));
    assert.ok(!methane("140 K, 2.3% CH₄"), JSON.stringify(of("140 K, 2.3% CH₄").decks));
    assert.ok(methane("60 K, 2.3% CH₄"), JSON.stringify(of("60 K, 2.3% CH₄").decks));
    // Every giant set by its temperature reaches it with starlight to spare (its own heat alone never overshoots), and
    // the ice giants' decks condense from their own air, not the temperature table.
    for (const c of r.result.cells) assert.ok(!c.said.some((x) => /own heat alone/.test(x)), `${c.label}: ${c.said.join(" ")}`);
    for (const c of r.result.cells.filter((c) => /CH₄, 76 K$/.test(c.label))) {
      assert.ok(c.decks.length && c.decks.every((d) => d.from_mix), `${c.label}: ${JSON.stringify(c.decks)}`);
    }
    // The age row: a 10 Myr giant is warmer than today's.
    assert.ok(of("10 Myr old").t_k > of("4.6 Gyr old").t_k + 50);
    // The weather reads one by its conditions, with no system or body.
    const w = await s.weather({ want: "field", conditions: of("4% CH₄, 76 K").conditions, tile: [0, 0, 0, 0], n: 2 });
    assert.ok(w.ok, JSON.stringify(w));
    assert.equal(await s.stateHash(), h0, "nothing is written");
    // Its air as the Air box's clip: the mix at the 1 bar level, with its temperatures, read back the same.
    const clip = labClip(of("4% CH₄, 76 K"))!;
    assert.equal(clip.pressure_pa, null);
    assert.ok(Math.abs(clip.mix.find((g) => g.gas === "ch4")!.share - 0.04) < 1e-12);
    assert.equal(clip.t_k, 76);
    assert.deepEqual(readAirClip(JSON.stringify(clip)), clip);
    // TC1: a metal-poor star's giant says it has too little heavy material; a metal-rich one's makes colour.
    assert.ok(of("[Fe/H] −1.5").colour_why_not?.some((n) => n.id === "metal_poor"), JSON.stringify(of("[Fe/H] −1.5").colour_why_not));
    assert.ok(!of("[Fe/H] +0.5").colour_why_not?.some((n) => n.id === "metal_poor"));
    assert.ok((of("[Fe/H] +0.5").colourants ?? []).length > 0);
    // Five identical airs draw five different amounts of chromophore, each inside what the air allows.
    const chromo = ["A", "B", "C", "D", "E"].map((n) => of(`Jovian ${n}`).colourants?.find((k) => k.id === "chromophore")?.optical_depth ?? 0);
    assert.ok(Math.max(...chromo) > 1.3 * Math.min(...chromo) && Math.min(...chromo) > 0, JSON.stringify(chromo));
  } finally {
    await k.close();
  }
});
