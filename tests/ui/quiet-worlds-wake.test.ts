// VE3: a world with nothing erupting was never asked again, so a geyser that wakes on another date was never drawn
// (found on Triton, looked at in 2026 and then in 2000).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readEruptions, trueEruptions } from "../../packages/views/body/src/true-store.ts";

test("a quiet world is asked again once its answer has run out, and no sooner", async () => {
  const asked: number[] = [];
  const plume = { id: "g", kind: "sunlit" };
  const session = {
    pictureKey: async () => "same",
    readEruptions: async (_s: string, _b: string, at_s: number) => {
      asked.push(at_s);
      return { ok: true, read: { at_s, plumes: at_s > 500 ? [plume] : [], floors: [], resting: 1, holds_s: [100, 100] } };
    },
  };
  const read = (at_s: number) => readEruptions({ session } as never, "s", "b", at_s);
  await read(0);
  await read(50);
  assert.deepEqual(asked, [0]);
  assert.equal(trueEruptions.get("s|b"), undefined);
  await read(1000);
  assert.deepEqual(asked, [0, 1000]);
  assert.equal(trueEruptions.get("s|b")?.plumes.length, 1);
  await read(0);
  assert.equal(trueEruptions.get("s|b"), undefined, "and quiet again on the earlier date");
});
