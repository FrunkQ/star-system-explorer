// PQ3 (picture quality plan): the kernel's albedo sets a world's brightness in True. On the catalogued Solar System,
// every world with ground is drawn with a mean reflectance at 550 nm within 10% of the kernel's own mean albedo for
// its bare ground, and the icy moons the plan names land where the kernel puts them: Callisto dark, Europa bright.
// The table of the kernel's mean beside the catalogue's measured geometric albedo is printed for the package log.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Session } from "../../ui-contract/src/session.ts";
import { gmSeat } from "../../ui-contract/src/seat.ts";
import { readSol, solBatches, solSourceText } from "../../ui-contract/src/sol.ts";
import { sampleColour, SURFACE_COVERS } from "../../ui-contract/src/index.ts";
import { nodeKernel } from "../../ui-contract/test/node-kernel.ts";
import { forgetGroundOptics, readGroundOptics, withGround } from "../src/ground-optics.ts";

const text = (p: string) => readFileSync(new URL(`../../../${p}`, import.meta.url), "utf8");
const lin = (c: number) => (c / 255 <= 0.04045 ? c / 255 / 12.92 : Math.pow((c / 255 + 0.055) / 1.055, 2.4));

test("PQ3: each Solar System world's drawn ground is as bright as the kernel's albedo says", async () => {
  const k = nodeKernel();
  forgetGroundOptics();
  try {
    const packs = ["base-physics", "base-time", "base-reference"].map((p) => JSON.parse(text(`packs/${p}/pack.json`)));
    const s = await Session.open(k.client, gmSeat(), { id: "pq3", seed: "pq3" }, packs);
    const sys = "u:pq3/sys:sol";
    const sheet = readSol(JSON.parse(text("packs/base-sol/pack.json")))!;
    const { batches, addresses } = solBatches(sheet, sys);
    for (const b of batches) {
      const r = await s.send({ kind: "set_values", edits: b.edits, at_yr: 0, evidence: "catalogued", source: solSourceText(sheet, b.source) });
      assert.equal(r.status, "applied", `${b.source}: ${JSON.stringify(r)}`);
    }
    const measured = new Map<string, number>();
    for (const e of batches.flatMap((b) => b.edits)) if (e.field === "body.albedo_geometric") measured.set(e.address, e.value as number);
    const o = await readGroundOptics(s);
    const rows: string[] = ["| World | Kernel mean albedo | Drawn mean at 550 nm | Measured geometric albedo |", "|---|---|---|---|"];
    const drawn = new Map<string, { kernel: number; drawn: number }>();
    for (const [id, address] of Object.entries(addresses)) {
      const r = await s.surfaceTiles(sys, address);
      if (!r.ok || r.kind === "cloud-deck") continue;
      const tiles = r.tiles.filter((t) => t.key.level === 0);
      if (!tiles.length) continue;
      const laid = withGround(tiles, o);
      let ka = 0;
      let da = 0;
      let n = 0;
      laid.forEach((t, ti) => {
        for (let i = 0; i < t.material.length; i++) {
          if ((SURFACE_COVERS[t.cover[i]!] ?? "none") !== "none") continue;
          ka += tiles[ti]!.albedo[i]! / 1000;
          da += lin(sampleColour(t, i, 1)[1]);
          n++;
        }
      });
      if (n < 1) continue;
      const m = { kernel: ka / n, drawn: da / n };
      drawn.set(id, m);
      const g = measured.get(address);
      rows.push(`| ${id} | ${m.kernel.toFixed(3)} | ${m.drawn.toFixed(3)} | ${g === undefined ? "none" : g.toFixed(2)} |`);
    }
    console.log(rows.join("\n"));
    assert.ok(drawn.size >= 10, `worlds with ground: ${[...drawn.keys()].join(", ")}`);
    for (const [id, m] of drawn) assert.ok(Math.abs(m.drawn - m.kernel) <= 0.1 * m.kernel + 0.005, `${id}: drawn ${m.drawn.toFixed(3)} against the kernel's ${m.kernel.toFixed(3)}`);
    // Absolute, not a ratio: Callisto's lagged ice is dark, Europa's clean ice bright (the plan's "done when").
    assert.ok(drawn.get("callisto")!.drawn < 0.4, `Callisto drawn ${drawn.get("callisto")!.drawn}`);
    assert.ok(drawn.get("ganymede")!.drawn < 0.45, `Ganymede drawn ${drawn.get("ganymede")!.drawn}`);
    assert.ok(drawn.get("europa")!.drawn > 0.7, `Europa drawn ${drawn.get("europa")!.drawn}`);
  } finally {
    forgetGroundOptics();
    await k.close();
  }
});
