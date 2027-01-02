import assert from "node:assert/strict";
import { test } from "node:test";
import { KeptRead } from "../src/kept-read.ts";

const beat = () => new Promise((r) => setTimeout(r, 0));
/** Reads answered by hand, and everything the view was told. */
function desk() {
  const kept = new KeptRead();
  const out: { answer: (a: string) => void; fail: () => void }[] = [];
  const told: (string | null)[] = [];
  let busy = false;
  const ask = (place: string | null) => kept.read<string>(place, () => new Promise((answer, no) => out.push({ answer, fail: () => no(new Error("no")) })), (a) => told.push(a), (b) => (busy = b));
  return { ask, out, told, busy: () => busy };
}

test("asked again about the same place, the old answer stands until the new one is in", async () => {
  const d = desk();
  d.ask("cape");
  assert.deepEqual([d.told, d.busy()], [[null], true]);
  d.out[0]!.answer("clear");
  await beat();
  assert.deepEqual([d.told, d.busy()], [[null, "clear"], false]);
  d.ask("cape");
  await beat();
  assert.deepEqual([d.told, d.busy()], [[null, "clear"], true], "nothing is blanked while it is read");
  d.out[1]!.answer("cloudy");
  await beat();
  assert.deepEqual(d.told, [null, "clear", "cloudy"]);
});

test("another place blanks it at once, and the first place's late answer is not heard", async () => {
  const d = desk();
  d.ask("cape");
  d.ask("starbase");
  assert.deepEqual(d.told, [null, null]);
  d.out[0]!.answer("clear at the cape");
  await beat();
  assert.deepEqual([d.told, d.busy()], [[null, null], true]);
  d.out[1]!.answer("fog");
  await beat();
  assert.deepEqual([d.told, d.busy()], [[null, null, "fog"], false]);
});

test("a clock that runs faster than the reads still has answers, one read at a time", async () => {
  const d = desk();
  for (let i = 0; i < 10; i++) d.ask("cape");
  assert.equal(d.out.length, 1);
  d.out[0]!.answer("first");
  await beat();
  assert.deepEqual([d.told, d.out.length, d.busy()], [[null, "first"], 2, true], "the first is heard, then only the newest is asked");
  d.out[1]!.answer("last");
  await beat();
  assert.deepEqual([d.told, d.out.length, d.busy()], [[null, "first", "last"], 2, false]);
});

test("a read that fails leaves what was known, and nowhere keeps nothing", async () => {
  const d = desk();
  d.ask("cape");
  d.out[0]!.answer("clear");
  await beat();
  d.ask("cape");
  await beat();
  d.out[1]!.fail();
  await beat();
  assert.deepEqual([d.told, d.busy()], [[null, "clear"], false]);
  d.ask(null);
  assert.deepEqual([d.told, d.busy()], [[null, "clear", null], false]);
});
