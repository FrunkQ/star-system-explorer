// UR3, the one want list: most wanted first, stale notes forgotten, a want let go before its turn never read.
import { test } from "node:test";
import assert from "node:assert/strict";
import { WANT_STALE_MS, WantList, WantLoader } from "../src/want-list.ts";

test("the list gives the most wanted first and forgets what is no longer drawn", () => {
  const l = new WantList();
  l.note({ id: "far", priority: 3, at: 0 });
  l.note({ id: "near", priority: 90, at: 1000 });
  l.note({ id: "held", priority: 40, at: Infinity });
  assert.deepEqual(l.wanted(1000).map((w) => w.id), ["near", "held", "far"]);
  l.note({ id: "far", priority: 200, at: 1000 });
  assert.equal(l.wanted(1000)[0]!.id, "far", "noted again larger, it goes first");
  assert.deepEqual(l.wanted(1001 + WANT_STALE_MS).map((w) => w.id), ["held"]);
  assert.equal(l.get("near", 1001 + WANT_STALE_MS), undefined);
});

test("the loader reads one at a time, in order, and never reads what was let go", async () => {
  const l = new WantLoader();
  const read: string[] = [];
  let open = 0;
  let most = 0;
  const ask = (id: string) => async () => {
    read.push(id);
    most = Math.max(most, ++open);
    await new Promise((r) => setTimeout(r, 2));
    open--;
    return id;
  };
  const small = l.want("small", 1, ask("small"));
  const gone = l.want("gone", 5, ask("gone"));
  const big = l.want("big", 9, ask("big"));
  const bad = l.want("bad", 7, async () => Promise.reject(new Error("no")));
  gone.drop();
  assert.equal(await gone.answer, null);
  assert.equal(await big.answer, "big");
  assert.equal(await bad.answer, null, "a read that fails lets the next go on");
  assert.equal(await small.answer, "small");
  assert.deepEqual(read, ["big", "small"]);
  assert.equal(most, 1);
});
