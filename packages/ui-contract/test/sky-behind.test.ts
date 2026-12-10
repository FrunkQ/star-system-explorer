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

// The sky's long reads (fainter stars, glow, galaxies) are the backdrop's: they also wait for the world pictures asked
// after them, so a world's face (or its "no surface" answer) never waits for a whole sky. On CI's software GPU it waited
// 35 s behind the glow and the galaxies, and the chart's note never came (9 Dec 2026, system3d e2e).
test("a backdrop sky read waits for the picture reads asked after it, and for the plain asks", async () => {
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
    const first = s.skyFromHere({ limit_mag: 1, band: "V" });
    const a = s.skyFromHere({ limit_mag: 2, band: "V", behind: "backdrop" });
    const b = s.skyFromHere({ limit_mag: 3, band: "V", behind: true });
    const c = s.skyFromHere({ limit_mag: 4, band: "V" });
    const all = await Promise.all([first, a, b, c]);
    for (const r of all) assert.ok(r.ok, JSON.stringify(r));
    assert.deepEqual(order, ["1", "4", "3", "2"], "plain, then the picture, then the backdrop");
  } finally {
    await k.close();
  }
});

test("the sky store asks its first stars with the pictures and the rest of its sky as the backdrop", () => {
  const src = text("packages/ui-contract/src/sky-store.ts");
  assert.match(src, /behind: limit === SKY_STEPS\[0\] \? true : \("backdrop" as const\)/);
  for (const what of ["skyGlow", "galaxies: true", "nebulae: true"]) {
    const line = src.split("\n").find((l) => l.includes(what) && l.includes("behind"));
    assert.ok(line?.includes('behind: "backdrop"'), `${what} is the backdrop's`);
  }
});

// A world's picture is several asks in a row, each asked once the last answer is in. The backdrop waits a moment after
// each, so it never starts a long read in the gap between two asks of one chain (9 Dec 2026: a world with no surface
// waited 18 s for its few answers, one backdrop read in each gap).
test("a chain of picture asks, each asked when the last is answered, keeps its place ahead of the backdrop", async () => {
  const k = nodeKernel();
  try {
    const s = await Session.open(k.client, gmSeat(), { id: "kestrel", seed: "k" }, packs);
    const order: string[] = [];
    const raw = k.client.callRaw.bind(k.client);
    k.client.callRaw = async (req: string) => {
      const q = JSON.parse(req) as { op: string; limit_mag?: number };
      if (q.op === "sky_from_here") order.push(String(q.limit_mag));
      return raw(req);
    };
    const chain = (async () => {
      for (const m of [1, 2, 3]) assert.ok((await s.skyFromHere({ limit_mag: m, band: "V", behind: true })).ok);
    })();
    const back = s.skyFromHere({ limit_mag: 9, band: "V", behind: "backdrop" });
    await Promise.all([chain, back]);
    assert.deepEqual(order, ["1", "2", "3", "9"], "the backdrop read waits for the whole chain");
  } finally {
    await k.close();
  }
});
