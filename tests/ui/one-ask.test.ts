import assert from "node:assert/strict";
import { test } from "node:test";
import { OneAsk } from "../../packages/views/surface/src/one-ask.ts";

/** A slow answerer: each question waits until it is let go. */
function slow() {
  const out: { q: string; first: boolean; give: () => void }[] = [];
  return { out, run: (q: string) => (first: boolean) => new Promise<string>((res) => out.push({ q, first, give: () => res(q) })) };
}
const settle = () => new Promise((r) => setTimeout(r, 0));

test("a page refreshed while it waits keeps the answer on its way", async () => {
  const [ask, s, heard] = [new OneAsk(), slow(), [] as string[]];
  const once = () => void ask.ask("climb", s.run("climb"), (a) => heard.push(a));
  once(), once(), once();
  assert.equal(s.out.length, 1, "asked once, not at every refresh");
  s.out[0]!.give();
  await settle();
  assert.deepEqual(heard, ["climb"], "the first answer counts");
  // Once more, for what may have changed, and then it rests.
  assert.deepEqual(s.out.map((o) => o.first), [true, false]);
  s.out[1]!.give();
  await settle();
  assert.equal(s.out.length, 2);
  once();
  assert.equal(s.out.length, 3, "a later refresh asks afresh");
});

test("another question, or none, leaves the old answer unheard", async () => {
  const [ask, s, heard] = [new OneAsk(), slow(), [] as string[]];
  void ask.ask("a", s.run("a"), (a) => heard.push(a));
  void ask.ask("b", s.run("b"), (a) => heard.push(a));
  s.out[1]!.give();
  s.out[0]!.give();
  await settle();
  assert.deepEqual(heard, ["b"]);
  void ask.ask("a", s.run("a"), (a) => heard.push(a));
  ask.drop();
  s.out[2]!.give();
  await settle();
  assert.deepEqual(heard, ["b"]);
});

test("a question that failed can be asked again", async () => {
  const [ask, heard] = [new OneAsk(), [] as string[]];
  await assert.rejects(ask.ask("a", () => Promise.reject(new Error("lost")), () => {}));
  await ask.ask("a", () => Promise.resolve("a"), (a) => heard.push(a));
  assert.deepEqual(heard, ["a"]);
});
