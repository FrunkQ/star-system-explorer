// The device's speed, asked by whoever comes late (device.ts): True's preparing waited 20 s for a measuring long over.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Capabilities, ProbeResult } from "../src/probe.ts";

const caps = { backend: "webgpu", compute: true, half_float: true, textures_3d: true, max_texture: 8192, timestamps: false, adapter: "a card", memory_gb: null, screen_px: 1, pixel_ratio: 1, reduced_motion: false, save_data: false } as Capabilities;
const result = { schema: "sse.render-probe/1", key: "", backend: "webgl2", method: "readback", scenes_ms: { fill: 1, march: 1, geometry: 1 }, factors: { fill: 1, march: 1, geometry: 1 }, steady: true } as unknown as ProbeResult;
/** A page of its own: the speed is kept once a page. */
const page = (n: number) => import(`../src/device.ts?page=${n}`) as Promise<typeof import("../src/device.ts")>;
const soon = <T>(p: Promise<T>) => Promise.race([p, new Promise<"waiting">((r) => setTimeout(() => r("waiting"), 200))]);

test("a measuring that is over, with nothing to show for it, is not waited for", async () => {
  const d = await page(1);
  await d.deviceSpeed(caps, async () => null);
  await new Promise((r) => setTimeout(r, 5));
  assert.deepEqual(await soon(d.speedSettled(caps)), { speed: null, backend: "webgpu" });
});

test("a speed the views had measured their own way is found, and the way with it", async () => {
  const d = await page(2);
  await d.deviceSpeed({ ...caps, backend: "webgl2" }, async () => result);
  await new Promise((r) => setTimeout(r, 5));
  const got = await soon(d.speedSettled(caps));
  assert.ok(got !== "waiting" && got.speed?.factors.fill === 1);
  assert.equal(got.backend, "webgl2");
  // Asked that way, it is the kept one: nothing is measured twice.
  assert.ok(await d.deviceSpeed({ ...caps, backend: "webgl2" }));
});

test("a measuring under way is waited for", async () => {
  const d = await page(3);
  let end!: (r: ProbeResult) => void;
  const got = d.speedSettled(caps, () => new Promise((r) => (end = r)));
  assert.equal(await soon(got), "waiting");
  end(result);
  assert.equal((await got).backend, "webgpu");
});

test("a speed kept from an earlier visit is found whichever way it was measured, and nothing is measured again", async () => {
  const { probeKey, PROBE_STORE } = await import("../src/probe.ts");
  const store = new Map([[PROBE_STORE, JSON.stringify({ ...result, key: probeKey({ ...caps, backend: "webgl2" }, navigator.userAgent) })]]);
  const was = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) } });
  try {
    const d = await page(4);
    const got = await d.speedSettled(caps, () => assert.fail("measured again"));
    assert.equal(got.backend, "webgl2");
    assert.ok(got.speed);
  } finally {
    if (was) Object.defineProperty(globalThis, "localStorage", was);
    else delete (globalThis as { localStorage?: unknown }).localStorage;
  }
});

test("each kind of drawing is measured once, one after the other, and neither stands in the other's way", async () => {
  const d = await page(5);
  const asked: string[] = [];
  let busy = 0;
  const measure = async (c: Capabilities) => {
    asked.push(c.backend!);
    assert.equal(++busy, 1, "never two at once");
    await new Promise((r) => setTimeout(r, 5));
    busy--;
    return { ...result, backend: c.backend } as ProbeResult;
  };
  let told = 0;
  d.onPlacementChange(() => told++);
  const gl = { ...caps, backend: "webgl2" } as Capabilities;
  assert.equal(await d.deviceSpeed(caps, measure), null);
  assert.equal(await d.deviceSpeed(gl, measure), null);
  assert.equal(await d.deviceSpeed(gl, measure), null);
  await new Promise((r) => setTimeout(r, 50));
  assert.deepEqual(asked, ["webgpu", "webgl2"]);
  assert.equal(told, 2, "a view hears of its own");
  for (const c of [gl, caps, gl]) assert.equal((await d.deviceSpeed(c, measure))?.backend, c.backend);
  assert.equal(asked.length, 2);
});
