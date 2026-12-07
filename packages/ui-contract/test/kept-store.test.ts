// KR2c, the one screen store: an answer is handed out again only under the stamp it was read at; a new stamp reads
// again; reads under way are shared; a refusal is not kept; the oldest goes first past the cap.
import { test } from "node:test";
import assert from "node:assert/strict";
import { KeptStore } from "../src/kept-store.ts";

test("kept under its stamp, read again under a new one", async () => {
  const s = new KeptStore("test-a");
  let reads = 0;
  const read = () => Promise.resolve(++reads);
  assert.equal(await s.read("mars", "1", read), 1);
  assert.equal(await s.read("mars", "1", read), 1, "same stamp: the kept answer");
  assert.equal(await s.read("mars", "2", read), 2, "a new stamp reads again");
  assert.equal(s.last("mars"), 2);
  assert.equal(s.get("mars", "1"), undefined, "the old stamp's answer is gone");
});

test("reads under way are shared; a refusal is not kept", async () => {
  const s = new KeptStore("test-b");
  let reads = 0;
  let open!: (v: string) => void;
  const slow = () => (reads++, new Promise<string>((r) => (open = r)));
  const a = s.read("venus", "1", slow);
  const b = s.read("venus", "1", slow);
  open("ok");
  assert.deepEqual([await a, await b, reads], ["ok", "ok", 1]);
  const no = new KeptStore("test-c");
  await no.read("x", "1", () => Promise.resolve("refused"), { keep: (v) => v !== "refused" });
  assert.equal(no.has("x", "1"), false);
});

test("the oldest goes first past the cap", async () => {
  const s = new KeptStore("test-d", 2);
  s.put("a", "1", 1);
  s.put("b", "1", 2);
  s.get("a", "1");
  s.put("c", "1", 3);
  assert.equal(s.has("b", "1"), false, "b was the least recently used");
  assert.equal(s.has("a", "1") && s.has("c", "1"), true);
});
