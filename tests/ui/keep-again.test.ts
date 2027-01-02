// An autosave that can't read the campaign asks again, and says so if it goes on (2 Jan 2027: it gave up without a word,
// and the campaign stayed unkept until the next change).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readToKeep } from "../../packages/shell/src/campaign-store.ts";

const run = async (answers: (string | null | Error)[], wanted: () => boolean = () => true) => {
  const [waits, said]: [number[], number[]] = [[], []];
  let asked = 0;
  const got = await readToKeep(
    async () => {
      const a = answers[Math.min(asked++, answers.length - 1)]!;
      if (a instanceof Error) throw a;
      return a;
    },
    wanted,
    () => said.push(asked),
    async (ms) => void waits.push(ms),
  );
  return { got, asked, waits, said };
};

test("a record read at once is kept with no wait and no word", async () => {
  assert.deepEqual(await run(["save"]), { got: "save", asked: 1, waits: [], said: [] });
});

test("a record that can't be read, or throws, is asked for again", async () => {
  assert.deepEqual(await run([null, new Error("busy"), "save"]), { got: "save", asked: 3, waits: [600, 1200], said: [] });
});

test("the person is told once, at the third failure, and it goes on trying", async () => {
  const r = await run([null, null, null, null, null, null, null, "save"]);
  assert.equal(r.got, "save");
  assert.deepEqual(r.said, [3]);
  assert.deepEqual(r.waits, [600, 1200, 2400, 4800, 9600, 10000, 10000]);
});

test("an older save gives way once a newer change has its own", async () => {
  let left = 3;
  const r = await run([null], () => left-- > 0);
  assert.equal(r.got, null);
  assert.ok(r.asked <= 2);
});
