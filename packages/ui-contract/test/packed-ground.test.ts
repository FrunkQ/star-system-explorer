// KR1 (speed plan): the session asks for a world's ground packed (KR5) and unpacks it. The tiles it hands out are the
// plain tiles number for number (as typed arrays of the kernel's width), and the reply is smaller. OT2: the session asks
// on the binary lane, so the channels arrive as raw bytes beside a small text.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Session } from "../src/session.ts";
import { gmSeat } from "../src/seat.ts";
import { sceneFromResolved } from "../src/make.ts";
import { nodeKernel } from "./node-kernel.ts";

const root = new URL("../../../", import.meta.url);
const text = (p: string) => readFileSync(new URL(p, root), "utf8");
const packs = [JSON.parse(text("packs/base-physics/pack.json")), JSON.parse(text("packs/base-time/pack.json"))];

test("a world's ground read packed is the plain ground, number for number", async () => {
  const k = nodeKernel();
  try {
    const s = await Session.open(k.client, gmSeat(), { id: "kestrel", seed: "k" }, packs);
    const a = await s.adopt({ import_v3: text("tests/fixtures/v3/synthetic-sol.json") });
    assert.ok(a.ok);
    const sys = a.result.systems[0]!;
    const r = await s.resolvedSystem(sys);
    assert.ok(r.ok);
    const earth = sceneFromResolved(r.result).subjects.find((b) => b.label === "Earth")!;
    const sizes: number[] = [];
    const raw = k.client.callRaw.bind(k.client);
    let laned = 0;
    k.client.callRaw = async (req: string, lanes?: ArrayBuffer[]) => {
      const mine: ArrayBuffer[] = [];
      const out = await raw(req, lanes ? mine : undefined);
      lanes?.push(...mine);
      laned += mine.length;
      if (/"op":"resolved_system"/.test(req) && /"tiles"/.test(req)) sizes.push(out.length + mine.reduce((a, b) => a + b.byteLength, 0));
      return out;
    };
    const got = await s.surfaceTiles(sys, earth.address);
    assert.ok(got.ok, JSON.stringify(got));
    k.client.callRaw = raw;
    const tiles = [0, 1, 2, 3, 4, 5].map((face) => ({ body: earth.address, face, level: 0, x: 0, y: 0 }));
    const plainText = await raw(JSON.stringify({ op: "resolved_system", system: sys, tiles_only: true, tiles }));
    const plain = JSON.parse(plainText) as { tiles: Record<string, unknown>[] };
    assert.equal(got.tiles.length, 6);
    const plainOf = (t: object) => Object.fromEntries(Object.entries(t).map(([k2, v]) => [k2, ArrayBuffer.isView(v) ? Array.from(v as Uint8Array) : v]));
    assert.deepEqual(got.tiles.map(plainOf), plain.tiles, "the same tiles as a plain read");
    assert.ok(laned > 0, "the tiles came on the binary lane");
    assert.ok(sizes.length >= 2 && sizes.reduce((x, y) => x + y, 0) < plainText.length, `packed replies are smaller: ${sizes} against ${plainText.length}`);
  } finally {
    await k.close();
  }
});
