// DR3c: the drive door's settled(level). Kernel quiet, then the picture of the view in front, then quiet again.
import { test } from "node:test";
import assert from "node:assert/strict";
import { doorSettled, kernelQuiet, type AskCount } from "../src/door-settled.ts";
import { fixedPort, portHost, type SettleLevel, type ViewPort } from "../src/view-port.ts";
import { poseOfGlobe } from "../src/pose.ts";

const frame = () => new Promise<void>((r) => setTimeout(r, 1));

/** A session's ask count that a test moves by hand. */
function asks(): AskCount & { set(n: number): void } {
  let n = 0;
  const ws = new Set<(n: number) => void>();
  return {
    get asking() {
      return n;
    },
    watchAsking(l) {
      ws.add(l);
      return () => void ws.delete(l);
    },
    set(next) {
      n = next;
      for (const l of [...ws]) l(n);
    },
  };
}

/** A port whose picture reaches each level when the test says. */
function gatedPort(): ViewPort & { reach(level: SettleLevel): void } {
  const order: SettleLevel[] = ["rough", "proper", "rest"];
  let at = -1;
  const waits: { level: SettleLevel; res: () => void }[] = [];
  const base = fixedPort(() => poseOfGlobe("sol/earth", 0, 0, 6.371e6));
  return {
    ...base,
    settled: (level) => (order.indexOf(level) <= at ? Promise.resolve() : new Promise<void>((res) => waits.push({ level, res }))),
    reach(level) {
      at = order.indexOf(level);
      for (const w of waits.splice(0)) (order.indexOf(w.level) <= at ? w.res() : waits.push(w));
    },
  };
}

test("kernelQuiet answers at once with nothing asked, and when the last ask ends", async () => {
  const k = asks();
  await kernelQuiet(k);
  k.set(2);
  let quiet = false;
  const q = kernelQuiet(k).then(() => (quiet = true));
  k.set(1);
  await frame();
  assert.equal(quiet, false, "one ask still running");
  k.set(0);
  await q;
  assert.equal(quiet, true);
});

test("settled waits for the kernel, then the view's picture at the level asked", async () => {
  const k = asks();
  const port = gatedPort();
  k.set(1);
  let got: Awaited<ReturnType<typeof doorSettled>> | null = null;
  const s = doorSettled(k, "proper", { port: () => port, frame, timeout_ms: 5000 }).then((r) => (got = r));
  await frame();
  port.reach("rough");
  await frame();
  assert.equal(got, null, "the kernel is still asking and the picture is only rough");
  k.set(0);
  await frame();
  assert.equal(got, null, "the kernel is quiet but the picture is only rough");
  port.reach("proper");
  await s;
  assert.equal(got!.settled, true);
  assert.equal(got!.level, "proper");
});

test("settled past its time says what it is still waiting on, never hangs", async () => {
  const k = asks();
  k.set(1);
  const r1 = await doorSettled(k, "rough", { port: () => null, frame, timeout_ms: 30 });
  assert.equal(r1.settled, false);
  assert.equal(!r1.settled && r1.waiting, "kernel");
  k.set(0);
  const r2 = await doorSettled(k, "rest", { port: () => gatedPort(), frame, timeout_ms: 30 });
  assert.equal(!r2.settled && r2.waiting, "picture");
  assert.match(!r2.settled ? r2.why : "", /not yet rest/);
});

test("a view that shows no camera (a chart drawn flat) is settled once the kernel is", async () => {
  const k = asks();
  const h = portHost();
  assert.equal(h.port.hasCamera?.(), null, "not told yet");
  const early = doorSettled(k, "rest", { port: () => h.port, frame, timeout_ms: 5000 });
  await frame();
  h.attach(null);
  assert.equal(h.port.hasCamera?.(), false);
  const r = await early;
  assert.equal(r.settled, true, "a settled asked before the view said it is flat is answered when it says so");
  assert.equal((await doorSettled(k, "rest", { port: () => h.port, frame, timeout_ms: 5000 })).settled, true);
});

test("a picture that asks the kernel again is waited for too", async () => {
  const k = asks();
  const port = gatedPort();
  port.reach("proper");
  let n = 0;
  // The first frame after the picture is in starts another ask; it ends a little later.
  const frameAsks = async () => {
    await frame();
    if (++n === 2) {
      k.set(1);
      setTimeout(() => k.set(0), 20);
    }
  };
  let quietAt = 0;
  k.watchAsking!((a) => a === 0 && n >= 2 && (quietAt = Date.now()));
  const r = await doorSettled(k, "proper", { port: () => port, frame: frameAsks, timeout_ms: 5000 });
  assert.equal(r.settled, true);
  assert.ok(quietAt > 0 && Date.now() >= quietAt, "waited for the picture's own ask to be answered");
});

test("a running clock that keeps asking does not hold settled up: only the asks made before it", async () => {
  // A session's numbered asks: drained() waits for those open when it is called, not for nought open.
  let next = 0;
  const open = new Set<number>();
  const drainers: { upTo: number; res: () => void }[] = [];
  const watchers = new Set<(n: number) => void>();
  const firstOpen = () => [...open][0] ?? Infinity;
  const ask = (ms: number) => {
    const id = ++next;
    open.add(id);
    for (const w of [...watchers]) w(open.size);
    setTimeout(() => {
      open.delete(id);
      for (const w of [...watchers]) w(open.size);
      for (const d of drainers.splice(0)) (firstOpen() <= d.upTo ? drainers.push(d) : d.res());
    }, ms);
  };
  const k: AskCount = {
    get asking() {
      return open.size;
    },
    watchAsking(l) {
      watchers.add(l);
      return () => void watchers.delete(l);
    },
    drained: () => {
      const upTo = next;
      return firstOpen() > upTo ? Promise.resolve() : new Promise((res) => drainers.push({ upTo, res }));
    },
  };
  // A new ask every 5 ms, each taking 15: never nought open.
  const tick = setInterval(() => ask(15), 5);
  ask(15);
  try {
    const r = await doorSettled(k, "proper", { port: () => gatedPort(), frame, timeout_ms: 2000 });
    assert.equal(r.settled, false, "the picture never came, so not settled");
    const port = gatedPort();
    port.reach("proper");
    const r2 = await doorSettled(k, "proper", { port: () => port, frame, timeout_ms: 2000 });
    assert.equal(r2.settled, true, "settled while the clock goes on asking");
    assert.ok(open.size > 0, "asks still open as it settled");
  } finally {
    clearInterval(tick);
  }
});
