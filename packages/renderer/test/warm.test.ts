// True prepared ahead (stage/warm.ts): one piece each time the page is quiet, nothing on a device that would not gain.
import assert from "node:assert/strict";
import { test } from "node:test";
import { PIECES, prepareTrue, type WarmHost } from "../src/stage/warm.ts";

function host(o: { able?: boolean; quiets?: number; fails?: string } = {}) {
  const log: string[] = [];
  let left = o.quiets ?? Infinity;
  const h: WarmHost = {
    quiet: async () => (log.push("quiet"), left-- > 0),
    able: () => o.able ?? true,
    tier: async () => (log.push("tier"), "high"),
    worker: () => ({ ask: async (q) => (log.push(`${q.piece} ${q.tier}`), { piece: q.piece, ok: q.piece !== o.fails, ms: 1 }), close: () => void log.push("close") }),
  };
  return { h, log };
}

test("each piece waits for the page to be quiet, and the ground is asked at the device's tier and the one under it", async () => {
  const { h, log } = host();
  const done = await prepareTrue(h);
  assert.deepEqual(done.map((d) => d.piece), [...PIECES, "ground"]);
  assert.deepEqual(log, ["quiet", "quiet", "system basic", "quiet", "world basic", "quiet", "globe basic", "quiet", "tier", "ground high", "quiet", "ground basic", "close"]);
});

test("no worker is started on a device that draws in software", async () => {
  const { h, log } = host({ able: false });
  assert.deepEqual(await prepareTrue(h), []);
  assert.deepEqual(log, ["quiet"]);
});

test("it stops, and lets the worker go, when the page leaves or the device cannot build in the background", async () => {
  const gone = host({ quiets: 2 });
  assert.equal((await prepareTrue(gone.h)).length, 1);
  assert.equal(gone.log.at(-1), "close");
  const cannot = host({ fails: "system" });
  assert.deepEqual(await prepareTrue(cannot.h), []);
  assert.deepEqual(cannot.log, ["quiet", "quiet", "system basic", "close"]);
});
