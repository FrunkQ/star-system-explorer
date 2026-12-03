// The sky store's reads are pictures: they run behind every click and edit (the session's `#picture` queue), so a
// press made while a sky is coming waits for one read at most, never for the whole sky (walk "cut it open", 3 Dec:
// the Body screen's stars, glow and galaxies held the cutaway's world stack for about 30 s on one core).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Session } from "../src/session.ts";
import { gmSeat } from "../src/seat.ts";
import { nodeKernel } from "./node-kernel.ts";

const root = new URL("../../../", import.meta.url);
const text = (p: string) => readFileSync(new URL(p, root), "utf8");
const packs = [JSON.parse(text("packs/base-physics/pack.json")), JSON.parse(text("packs/base-time/pack.json"))];

test("a sky read asked behind waits for the asks made after it; one asked plainly keeps its turn", async () => {
  const k = nodeKernel();
  try {
    const s = await Session.open(k.client, gmSeat(), { id: "kestrel", seed: "k" }, packs);
    const order: string[] = [];
    const raw = k.client.callRaw.bind(k.client);
    k.client.callRaw = async (req: string) => {
      const q = JSON.parse(req) as { op: string; limit_mag?: number; behind?: unknown };
      if (q.op === "sky_from_here") order.push(`${q.limit_mag}${"behind" in q ? " (behind sent to the kernel)" : ""}`);
      return raw(req);
    };
    const a = s.skyFromHere({ limit_mag: 1, band: "V" });
    const b = s.skyFromHere({ limit_mag: 2, band: "V", behind: true });
    const c = s.skyFromHere({ limit_mag: 3, band: "V" });
    const all = await Promise.all([a, b, c]);
    for (const r of all) assert.ok(r.ok, JSON.stringify(r));
    assert.deepEqual(order, ["1", "3", "2"], "the picture read goes after the plain ask made later");
  } finally {
    await k.close();
  }
});
