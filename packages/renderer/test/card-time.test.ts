import { test } from "node:test";
import assert from "node:assert/strict";
import { cardTime } from "../src/card-time.ts";

const renderer = (passes: [string, number][]) => ({ backend: { timestampQueryPool: { render: { timestamps: new Map(passes) } } } });

test("a picture's card time is every pass drawn since the last read over the pictures, not the last one's share", () => {
  // Three pictures of 18 ms (a scene and a finish each) read together; three.js answers with the last picture alone.
  const three = renderer([1, 2, 3].flatMap((f): [string, number][] => [[`scene:f${f}`, 15], [`finish:f${f}`, 3]]));
  assert.equal(cardTime(three, 18, 3), 18);
  assert.equal(cardTime({ backend: {} }, 18, 3), 18);
  assert.equal(cardTime(renderer([]), 0, 1), null);
});
