import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { checkIntroduction, packIntros } from "../src/pack-intro.ts";

const history = JSON.parse(readFileSync(new URL("../../../store-packs/sol-today/pack.json", import.meta.url), "utf8"));
const contents = JSON.parse(readFileSync(new URL("../../../crates/sse-pack/pack-contents.json", import.meta.url), "utf8"));
const built = new Set(["sol"]);

test("History of spaceflight introduces itself: well formed, with a walk that can be played", () => {
  assert.deepEqual(checkIntroduction(history.provides.other.introduction), []);
  const [p, ...rest] = packIntros([history], built);
  assert.equal(rest.length, 0);
  assert.equal(p!.pack, "sse.sol-today");
  assert.equal(p!.headline, "History of spaceflight");
  assert.equal(p!.walk?.id, "history-of-spaceflight");
  assert.deepEqual(p!.opens, { screen: "postcards" }, "a pack with postcards starts on them");
  assert.ok(p!.postcards >= 10);
  // It opens the level's list first (the level line, UF1b), then Postcards in it.
  assert.deepEqual(p!.walk?.steps.slice(0, 2).map((s) => s.id), ["list", "postcards"]);
});

test("introduction is a neutral key of the pack contents table: never physics, read by screens", () => {
  assert.ok(contents.neutral.includes("introduction"));
  const row = contents.keys.find((k: { key: string }) => k.key === "introduction");
  assert.equal(row.physics, false);
  assert.equal(row.read_by, "screens");
});

const pack = (id: string, introduction: unknown, label?: string) => ({ id, version: "1.0.0", provides: { other: { ...(label ? { about: { label } } : {}), introduction } } });
const walk = { schema: "sse.guide/1", id: "my-pack", title: "My pack", steps: [{ id: "a", caption: "Press it." }] };

test("only added packs with a well-formed introduction are offered, top of the stack first", () => {
  const got = packIntros([pack("a.one", { what: "One." }, "One"), { id: "a.none", provides: {} }, pack("a.bad", { how: ["x"] }), pack("a.two", { what: "Two.", walk })], built);
  assert.deepEqual(got.map((p) => p.pack), ["a.two", "a.one"]);
  assert.equal(got[1]!.headline, "One");
  assert.equal(got[0]!.headline, "a.two", "no label: the id");
});

test("a malformed introduction says what is wrong", () => {
  assert.ok(checkIntroduction({}).some((e) => /what/.test(e)));
  assert.ok(checkIntroduction({ what: "x", how: Array(7).fill("y") }).some((e) => /at most 6/.test(e)));
  assert.ok(checkIntroduction({ what: "x", opens: { link: "https://example.com" } }).some((e) => /not a link/.test(e)));
  assert.ok(checkIntroduction({ what: "x", walk: { ...walk, steps: [] } }).some((e) => /^walk: /.test(e)));
});

test("a walk is dropped, not the introduction, when it cannot be played here or takes an app walk's id", () => {
  assert.equal(packIntros([pack("p", { what: "x", walk: { ...walk, needs: ["globe-bands"] } })], built)[0]!.walk, null);
  assert.equal(packIntros([pack("p", { what: "x", walk })], built, new Set(["my-pack"]))[0]!.walk, null);
  assert.equal(packIntros([pack("p", { what: "x", needs: ["globe-bands"] })], built).length, 0, "an introduction that needs something unbuilt is held");
});

test("a pack with postcards is offered even with no introduction, opening on its postcards", () => {
  const sets = [{ schema: "sse.postcards/1", id: "s", title: "S", cards: [{}, {}] }];
  const p = { id: "a.cards", version: "1.0.0", provides: { other: { about: { label: "Cards", text: "Two places." }, postcard_sets: sets } } };
  const [got] = packIntros([p], built);
  assert.equal(got!.what, "Two places.");
  assert.equal(got!.postcards, 2);
  assert.deepEqual(got!.opens, { screen: "postcards" });
  assert.equal(packIntros([{ ...p, provides: { other: { about: { label: "Cards" } } } }], built).length, 0, "no postcards, no introduction: nothing");
});
