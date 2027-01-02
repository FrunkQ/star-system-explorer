// The sky store's reads are pictures: they run behind every click and edit (the session's `#picture` queue), so a
// press made while a sky is coming waits for one read at most, never for the whole sky (walk "cut it open", 3 Dec:
// the Body screen's stars, glow and galaxies held the cutaway's world stack for about 30 s on one core).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Session } from "../src/session.ts";
import { SkyStore } from "../src/sky-store.ts";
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

// A world's picture is several asks in a row, each asked once the last answer is in. The backdrop waits a moment after
// any other ask, so it never starts a long sky read in the gap between two asks of one chain (9 Dec 2026, system3d
// e2e: a world with no surface waited 18 s for its few one-line answers, one sky read in each gap).
test("a chain of asks, each asked when the last is answered, keeps its place ahead of the backdrop", async () => {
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
      for (const m of [1, 2, 3]) assert.ok((await s.skyFromHere({ limit_mag: m, band: "V" })).ok);
    })();
    // The backdrop's read is a star step (the store reads stars to 6.5 at most). A whole-sky star read to 9 walks about
    // two million systems from a Sun-like place in the disc (5 GB natively, past the wasm's 4 GB); it fitted only while
    // this universe's Sun stood 26 kpc out in the thin outer disc (10 Dec 2026).
    const back = s.skyFromHere({ limit_mag: 5, band: "V", behind: true });
    await Promise.all([chain, back]);
    assert.deepEqual(order, ["1", "2", "3", "5"], "the backdrop read waits for the whole chain");
  } finally {
    await k.close();
  }
});

// The Grand Zoom ends on a system's own sky, so it reads it before it sets off. Left to the backdrop's lane that waited
// behind every picture of the way, and the last seconds of the zoom had no stars (27 Dec 2026).
test("a sky wanted soon is read once, in its turn, with no brighter step first, and kept for the next to ask", async () => {
  const k = nodeKernel();
  try {
    const s = await Session.open(k.client, gmSeat(), { id: "kestrel", seed: "k" }, packs);
    const asked: { limit_mag?: number; behind?: boolean }[] = [];
    // Its turn is the clicks' own: two parts asked at once and a click would wait behind both.
    let going = 0, most = 0;
    const reader = Object.assign(Object.create(s) as typeof s, {
      skyFromHere: (a: Parameters<typeof s.skyFromHere>[0]) => {
        asked.push(a);
        most = Math.max(most, ++going);
        return s.skyFromHere(a).finally(() => void going--);
      },
    });
    const store = new SkyStore();
    const sky = await store.until(reader, null, 5.5, true);
    assert.ok(sky.points.n > 0);
    assert.ok(asked.length > 0 && asked.every((a) => !a.behind), "not behind the pictures");
    assert.equal(most, 1, "one part at a time");
    assert.equal(new Set(asked.map((a) => a.limit_mag)).size, 1, "one step only");
    const n = asked.length;
    assert.equal(await store.until(reader, null, 5.5), sky, "the same sky for the next to ask");
    assert.equal(asked.length, n);
  } finally {
    await k.close();
  }
});

// A system open in True is already reading its sky behind every picture when the zoom asks for it. The zoom's wish waited on
// that slow read, which runs only once nothing else is asked, and the zoom was not ready after minutes (29 Dec 2026).
test("a sky wanted soon does not wait on the same sky being read behind the pictures", { timeout: 5000 }, async () => {
  const sky = (limit: number) => ({ points: { n: 1, address: [`star:${limit}`], dir: [1, 0, 0], distance_pc: [1], light_time_yr: [1], teff_k: [5000], luminosity_lsun: [1], double: [false], pinned: [false], mag: { V: [1] } }, sun_mag: { V: -26.76 }, limit_mag: limit, observer: { xyz_pc: [8000, 0, 0] } });
  const behind: { limit: number; go: () => void }[] = [];
  const reader = {
    universe: { id: "kestrel", seed: "k" },
    skyFromHere: (a: Record<string, unknown>) =>
      new Promise<{ ok: true; sky: unknown }>((res) => {
        const limit = Number(a.limit_mag);
        const go = () => res({ ok: true, sky: sky(limit) });
        if (a.behind) behind.push({ limit, go });
        else go();
      }),
  };
  const store = new SkyStore();
  const heard: number[] = [];
  store.read(reader, "u:kestrel/sys:0", (k) => void heard.push(k.limit_mag));
  assert.deepEqual(behind.map((b) => b.limit), [4], "the backdrop has asked for its first part");
  const soon = await store.until(reader, "u:kestrel/sys:0", 5.5, true);
  assert.equal(soon.limit_mag, 5.5);
  // The slow read ends later, and its brighter step is not put over what came in.
  for (let i = 0; i < behind.length; i++) {
    behind[i]!.go();
    await new Promise((r) => setTimeout(r, 0));
  }
  assert.deepEqual(heard, [5.5, 6.5], "deeper each time");
});

// The system picture asks for its brightest stars ahead of the world pictures, and for the whole sky once the worlds in
// view are read: the second waits for the first, rather than read the same stars beside it.
test("only the brightest step goes first, once, and a whole sky asked meanwhile picks up after it", { timeout: 5000 }, async () => {
  const sky = (limit: number) => ({ points: { n: 1, address: [`star:${limit}`], dir: [1, 0, 0], distance_pc: [1], light_time_yr: [1], teff_k: [5000], luminosity_lsun: [1], double: [false], pinned: [false], mag: { B: [1], V: [1] } }, sun_mag: { B: -26, V: -26 } });
  const asked: string[] = [];
  const reader = {
    universe: { id: "kestrel", seed: "k" },
    skyFromHere: async (a: Record<string, unknown>) => {
      asked.push(`${a.limit_mag} ${a.behind}`);
      await new Promise((r) => setTimeout(r, 0));
      return { ok: true as const, sky: sky(Number(a.limit_mag)) };
    },
  };
  const store = new SkyStore();
  store.read(reader, "u:kestrel/sys:0", () => {}, { upTo: 4, first: true });
  await store.until(reader, "u:kestrel/sys:0", 6.5);
  assert.deepEqual([...new Set(asked)], ["4 first", "5.5 true", "6.5 true"]);
  assert.equal(asked.length, 3 * 8, "no part read twice");
});
