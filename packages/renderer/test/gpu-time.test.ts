// A graphics start-up that never answers must not leave a view with no picture (2 Dec 2026: CI's Chrome reported
// WebGPU present but broken, and the globe's canvas was never made). gpu-time.ts bounds the wait.
import { test } from "node:test";
import assert from "node:assert/strict";
import { inTime } from "../src/gpu-time.ts";

test("an answer in time is passed through", async () => {
  assert.equal(await inTime(Promise.resolve("webgl2"), 50), "webgl2");
});

test("a start-up that never answers gives null after the limit", async () => {
  const t0 = Date.now();
  assert.equal(await inTime(new Promise<string>(() => {}), 40), null);
  assert.ok(Date.now() - t0 < 1000, "it does not wait past the limit");
});

test("a failed start-up gives null", async () => {
  assert.equal(await inTime(Promise.reject(new Error("no adapter")), 50), null);
});

test("a late answer still arrives, to move the view up", async () => {
  let late: string | null = null;
  let answer!: (v: string) => void;
  const p = new Promise<string>((r) => (answer = r));
  assert.equal(await inTime(p, 20, (v) => (late = v)), null);
  answer("webgpu");
  await p;
  assert.equal(late, "webgpu");
});
