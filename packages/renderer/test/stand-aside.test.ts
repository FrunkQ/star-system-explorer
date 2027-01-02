import assert from "node:assert/strict";
import { test } from "node:test";
import { noneWaited, whileWaited } from "../src/stand-aside.ts";

const tick = () => new Promise((r) => setTimeout(r, 0));

test("slow reading waits until the last picture is done, and goes on when one fails", async () => {
  await noneWaited(); // nothing to wait for
  let first!: () => void;
  let second!: (e: Error) => void;
  const a = whileWaited(() => new Promise<void>((r) => (first = r)));
  const b = whileWaited(() => new Promise<void>((_, no) => (second = no)));
  let went = false;
  const read = noneWaited().then(() => (went = true));
  await tick();
  assert.equal(went, false, "held while both are drawn");
  first();
  await a;
  await tick();
  assert.equal(went, false, "held while one is left");
  second(new Error("no GPU"));
  await assert.rejects(b, /no GPU/);
  await read;
  assert.equal(went, true);
});
