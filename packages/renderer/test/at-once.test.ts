// How much runs at once on machines of other sizes (ui-contract at-once.ts): this one (10 cores, 16 GB, 2,048 graphics threads,
// 16 GB for the card) at 100, 75, 50, 25, 10 and 5%, never under one core, one thread or the memory one kernel needs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { cardShare, kernelsFor, threadsFrom, inTurn } from "../../ui-contract/src/index.ts";
import { BAKE_BUDGET, cubeBytes, faceWithin } from "../src/texture-ladder.ts";

const SHARES = [1, 0.75, 0.5, 0.25, 0.1, 0.05];
const cores = SHARES.map((f) => Math.max(1, Math.floor(10 * f)));
const memory = SHARES.map((f) => Math.max(2, 16 * f)); // the page with one kernel holds 1.9 GB
const threads = SHARES.map((f) => Math.max(1, Math.floor(2048 * f)));

test("kernels follow the cores and the memory, whichever allows fewer", () => {
  assert.deepEqual(cores.map((c, i) => kernelsFor({ cores: c, memory_gb: memory[i] })), [6, 4, 2, 1, 1, 1], "both smaller");
  assert.deepEqual(cores.map((c) => kernelsFor({ cores: c, memory_gb: 16 })), [6, 6, 4, 2, 1, 1], "fewer cores");
  assert.deepEqual(memory.map((m) => kernelsFor({ cores: 10, memory_gb: m })), [6, 4, 2, 1, 1, 1], "less memory");
  for (const c of cores) for (const m of memory) assert.ok(kernelsFor({ cores: c, memory_gb: m }) <= Math.max(1, c), "never more than cores");
  assert.equal(kernelsFor({ cores: 64, memory_gb: 32 }), 6, "more workers than four gain nothing");
});

test("a machine that does not say gets one kernel", () => {
  assert.equal(kernelsFor({}), 1);
  assert.equal(kernelsFor({ cores: 10 }), 1);
  assert.equal(kernelsFor({ memory_gb: 16 }), 1);
});

test("the card's work follows its threads and memory", () => {
  assert.deepEqual(threads.map((n) => cardShare({ threads: n }).jobs), [3, 3, 2, 1, 1, 1]);
  assert.deepEqual(SHARES.map((f) => cardShare({ memory_gb: 16 * f }).jobs), [3, 3, 3, 3, 1, 1]);
  // A part of the sky's strands is 384 by 96 pixels: whole at 100%, and as long a draw on any smaller card.
  const draws = threads.map((n) => Math.min(384 * 96, cardShare({ threads: n }).pixels) / n);
  assert.ok(draws.every((d) => d <= 24 && d >= 18), String(draws));
  assert.equal(threadsFrom(1.7158), 2089);
});

test("a card not measured and not told is given what it was before", () => {
  const all = cardShare({});
  assert.deepEqual(all, { jobs: 3, pixels: Infinity, bakes: Infinity });
  assert.ok(faceWithin(BAKE_BUDGET["gpu-high"]) === 2048 && faceWithin(all.bakes) === 4096);
});

test("a baked world fits in a small card's share", () => {
  for (const f of SHARES) {
    const { bakes } = cardShare({ memory_gb: 16 * f });
    assert.ok(cubeBytes(faceWithin(bakes)) * 1.5 <= bakes);
  }
  assert.equal(faceWithin(cardShare({ memory_gb: 0.8 }).bakes), 1024);
  assert.equal(faceWithin(0), 64, "never none");
});

test("in turn: never more than allowed at a time, in order, and a failure gives its turn back", async () => {
  let most = 2, now = 0, top = 0;
  const turn = inTurn(() => most);
  const ended: number[] = [];
  const work = (i: number) => turn(async () => {
    top = Math.max(top, ++now);
    await new Promise((r) => setTimeout(r, 2));
    now--;
    if (i === 1) throw new Error("lost");
    ended.push(i);
  });
  const all = await Promise.allSettled([0, 1, 2, 3, 4, 5].map(work));
  assert.deepEqual([top, ended, all.filter((r) => r.status === "rejected").length], [2, [0, 2, 3, 4, 5], 1]);
  (most = 1), (top = 0);
  await Promise.all([6, 7, 8].map(work));
  assert.equal(top, 1);
});
