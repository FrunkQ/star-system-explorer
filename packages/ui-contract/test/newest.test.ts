import assert from "node:assert/strict";
import { test } from "node:test";
import { newestOnly } from "../src/newest.ts";

test("asked many times while one read runs, only the newest is read after it", async () => {
  const read: number[] = [];
  const ask = newestOnly();
  const tick = () => new Promise((r) => setTimeout(r, 1));
  for (let i = 0; i < 20; i++) ask(async () => (read.push(i), tick()));
  await tick(), await tick(), await tick();
  assert.deepEqual(read, [0, 19]);
  ask(async () => Promise.reject(new Error("no")));
  await tick();
  ask(async () => void read.push(20));
  await tick();
  assert.deepEqual(read, [0, 19, 20], "one that fails does not stop the next");
});
