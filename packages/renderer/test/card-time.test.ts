import { test } from "node:test";
import assert from "node:assert/strict";
import { cardClock, cardTime } from "../src/card-time.ts";

const renderer = (passes: [string, number][]) => ({ backend: { timestampQueryPool: { render: { timestamps: new Map(passes) } } } });

test("a picture's card time is every pass drawn since the last read over the pictures, not the last one's share", () => {
  // Three pictures of 18 ms (a scene and a finish each) read together; three.js answers with the last picture alone.
  const three = renderer([1, 2, 3].flatMap((f): [string, number][] => [[`scene:f${f}`, 15], [`finish:f${f}`, 3]]));
  assert.equal(cardTime(three, 18, 3), 18);
  assert.equal(cardTime({ backend: {} }, 18, 3), 18);
  assert.equal(cardTime(renderer([]), 0, 1), null);
});

test("the clock reads the pictures drawn while it was reading together, and says nothing on a device that cannot time", async () => {
  const pool = renderer([["scene:f1", 12]]);
  const asked: ((d: unknown) => void)[] = [];
  const r = { backend: { ...pool.backend, trackTimestamp: true }, resolveTimestampsAsync: () => new Promise<unknown>((res) => asked.push(res)) };
  const clock = cardClock(r);
  clock.drawn();
  clock.drawn();
  clock.drawn();
  assert.equal(asked.length, 1, "one read at a time");
  assert.equal(clock.ms, null);
  asked[0]!(12);
  await new Promise((res) => setTimeout(res, 0));
  assert.equal(clock.ms, 12);
  pool.backend.timestampQueryPool.render.timestamps.set("scene:f2", 12).set("scene:f3", 12);
  clock.drawn();
  assert.equal(asked.length, 2);
  asked[1]!(12);
  await new Promise((res) => setTimeout(res, 0));
  assert.equal(clock.ms, 12, "36 ms over three pictures");
  const none = cardClock({ backend: {}, resolveTimestampsAsync: () => assert.fail("asked of a device that cannot") });
  none.drawn();
  assert.equal(none.ms, null);
});

test("pictures whose card time also went on things kept for later (ground baked while landing) are not told", async () => {
  const pool = renderer([["scene:f1", 90]]);
  const asked: ((d: unknown) => void)[] = [];
  const clock = cardClock({ backend: { ...pool.backend, trackTimestamp: true }, resolveTimestampsAsync: () => new Promise<unknown>((res) => asked.push(res)) });
  const answer = async (ms: number) => {
    pool.backend.timestampQueryPool.render.timestamps.clear();
    pool.backend.timestampQueryPool.render.timestamps.set("scene", ms);
    asked.shift()!(ms);
    await new Promise((res) => setTimeout(res, 0));
  };
  clock.drawn(true);
  clock.drawn(true);
  await answer(90);
  assert.equal(clock.ms, null);
  clock.drawn();
  await answer(100);
  assert.equal(clock.ms, null, "read together with one that baked");
  clock.drawn();
  await answer(8);
  assert.equal(clock.ms, 8);
  clock.drawn(true);
  assert.equal(clock.ms, null, "baking again: the time before is not this one's either");
});
