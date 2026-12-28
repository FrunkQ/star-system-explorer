import { test } from "node:test";
import assert from "node:assert/strict";
import { makePictureTime } from "../src/picture-time.ts";

test("running, the picture time is the page's; held, it stands still", () => {
  let page = 1000;
  const t = makePictureTime(() => page);
  assert.equal(t.now(), 1000);
  page = 1500;
  assert.equal(t.now(), 1500);
  t.hold();
  page = 9000;
  assert.equal(t.held(), true);
  assert.equal(t.now(), 1500);
});

test("each step moves time on exactly and runs one frame of each motion waiting", async () => {
  let page = 0;
  const t = makePictureTime(() => page);
  t.hold(100);
  const seen: number[] = [];
  const again = (now: number) => {
    seen.push(now);
    if (seen.length < 3) t.frame(again);
  };
  t.frame(again);
  // A motion asked while held waits for the step: nothing runs yet.
  assert.deepEqual(seen, []);
  assert.equal(await t.step(1000 / 60), 100 + 1000 / 60);
  assert.deepEqual(seen, [100 + 1000 / 60]);
  await t.step(1000 / 60);
  await t.step(0);
  assert.deepEqual(seen, [100 + 1000 / 60, 100 + 2000 / 60, 100 + 2000 / 60]);
  // It asked no further frame: a fourth step runs nothing.
  await t.step(10);
  assert.equal(seen.length, 3);
});

test("a cancelled motion is not run; release carries on from the held time without a jump", async () => {
  let page = 0;
  const t = makePictureTime(() => page);
  t.hold(500);
  let ran = false;
  const cancel = t.frame(() => (ran = true));
  cancel();
  await t.step(20);
  assert.equal(ran, false);
  page = 10_000;
  t.release();
  assert.equal(t.held(), false);
  assert.equal(t.now(), 520);
  page = 10_100;
  assert.equal(t.now(), 620);
});

test("listeners hear hold, step and release", async () => {
  const t = makePictureTime(() => 0);
  const heard: boolean[] = [];
  const off = t.onchange((p) => heard.push(p.held()));
  t.hold();
  await t.step(1);
  t.release();
  off();
  t.hold();
  assert.deepEqual(heard, [true, true, false]);
});

test("a frame the screen still owes when time is held is run by the first step, not later", async () => {
  const g = globalThis as { requestAnimationFrame?: unknown };
  const was = g.requestAnimationFrame;
  const screen: (() => void)[] = [];
  g.requestAnimationFrame = (fn: () => void) => screen.push(fn);
  try {
    let page = 0;
    const t = makePictureTime(() => page);
    const seen: number[] = [];
    const again = (now: number) => {
      seen.push(now);
      t.frame(again);
    };
    t.frame(again);
    page = 300;
    t.hold();
    await t.step(0);
    assert.deepEqual(seen, [300]);
    // The slow page's own frame comes at last: it was already run.
    for (const fn of screen.splice(0)) fn();
    assert.deepEqual(seen, [300]);
    await t.step(250);
    assert.deepEqual(seen, [300, 550]);
  } finally {
    g.requestAnimationFrame = was;
  }
});
