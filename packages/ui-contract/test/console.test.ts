// Consoles (CN1): what a role keeps on its screen, and that nothing it has not been told of ever goes there.
import { test } from "node:test";
import assert from "node:assert/strict";
import { audiencesOf, consolesFrom, emptyConsoles, isNew, itemFor, keepFrom, onConsole, putOn, seenKeys, takeOff, type ConsoleSources } from "../src/console.ts";
import { makePlaceCard, type Card } from "../src/bookmark.ts";
import type { PlayerScene } from "../src/player-scene.ts";
import type { TagsRead } from "../src/tags.ts";

const SYS = "u:k/sys:tarn";
const IV = `${SYS}/body:iv`;
const WRECK = `${SYS}/craft:wreck`;
const names: Record<string, string> = { [SYS]: "Tarn", [IV]: "Tarn IV", [WRECK]: "The Sallow Wreck" };
const scene = (audience: string, scope: string, knows: string[]): PlayerScene =>
  ({ audience, scope, subjects: knows.filter((a) => a === scope || a.startsWith(`${scope}/`)).map((address) => ({ address, view: "v", tags: [], facts: [{ field: "name.common", value: names[address] }] })) }) as unknown as PlayerScene;
const known: Record<string, string[]> = { gm: [SYS, IV, WRECK], everyone: [SYS, IV], sensors: [SYS, IV, WRECK] };
const tags = {
  things: { [IV]: { name: "Tarn IV", on: [{ tag: "hook.beacon", by: "gm", tier: "obvious" }] }, [WRECK]: { name: "The Sallow Wreck", on: [{ tag: "hook.beacon", by: "gm", tier: "secret" }] } },
  tags: [{ id: "hook.beacon", label: "beacon", pack: "campaign" }],
  groups: [],
  tiers: ["obvious", "secret"],
} as unknown as TagsRead;
const card = (selected: string, name: string, n: Card[] = []) => makePlaceCard(n, { scope: SYS, instrument: "sse.workspace.gm", selected }, name);
const planet = card(IV, "The blue world");
const wreck = card(WRECK, "Where she lies", [planet]);
const src = (who = known): ConsoleSources => ({ bookmarks: [planet, wreck], tags, look: (a, s) => scene(a, s, who[a] ?? []) });

test("put on, take off, everyone but one; the same thing is never there twice", () => {
  let c = putOn(emptyConsoles(), "pilot", { postcard: "b1" });
  c = putOn(c, "pilot", { postcard: "b1" });
  c = putOn(c, "everyone", { tag: "hook.beacon" });
  assert.deepEqual(c.items.map((i) => i.id), ["e1", "e2"]);
  assert.deepEqual(onConsole(c, "pilot").map((i) => i.id), ["e1", "e2"], "its own, then everyone's");
  assert.deepEqual(onConsole(c, "table").map((i) => i.id), ["e2"]);
  c = keepFrom(c, "e2", ["pilot"]);
  assert.deepEqual(onConsole(c, "pilot").map((i) => i.id), ["e1"]);
  assert.deepEqual(onConsole(c, "table").map((i) => i.id), ["e2"]);
  assert.deepEqual(keepFrom(c, "e1", ["table"]), c, "a role's own entry is nobody else's to be kept from");
  assert.deepEqual(takeOff(c, "e1").items.map((i) => i.id), ["e2"]);
  assert.deepEqual(consolesFrom(JSON.parse(JSON.stringify(c))), c, "kept with the campaign as it was");
  assert.deepEqual(consolesFrom({ schema: "sse.consoles/1", items: [{ id: "e1" }, null, { id: "e2", to: "x", tag: "a", postcard: "b" }] }).items, []);
});

test("a postcard of a thing its role has not been told of waits, and not a word of it goes", () => {
  const item = { id: "e1", to: "everyone", postcard: wreck.id };
  const r = itemFor(item, "everyone", src())!;
  assert.equal(r.entry, null);
  assert.deepEqual(r.waiting, [{ address: WRECK, name: "The Sallow Wreck" }]);
  const told = itemFor(item, "sensors", src())!;
  assert.deepEqual(told.waiting, []);
  assert.equal(told.entry?.title, "Where she lies");
  assert.equal(told.entry?.shown && "scope" in told.entry.shown && told.entry.shown.selected, WRECK);
});

test("a tag lists what its role knows, keeps filling, and holds back the rest by name for the GM alone", () => {
  const item = { id: "e1", to: "everyone", tag: "hook.beacon" };
  const r = itemFor(item, "everyone", src())!;
  assert.equal(r.entry?.title, "Beacon");
  assert.deepEqual(r.entry?.rows?.map((x) => [x.name, x.where]), [["Tarn IV", "Tarn"]]);
  assert.ok(!JSON.stringify(r.entry).includes("allow"), "neither the wreck's name nor its address");
  assert.ok(!JSON.stringify(r.entry).includes(WRECK));
  assert.deepEqual(r.waiting.map((w) => w.name), ["The Sallow Wreck"]);
  const after = itemFor(item, "everyone", src({ ...known, everyone: known.gm! }))!;
  assert.deepEqual(after.entry?.rows?.map((x) => x.name), ["Tarn IV", "The Sallow Wreck"]);
  assert.deepEqual(after.waiting, []);
});

test("while the kernel is being asked nothing is said either way", () => {
  assert.equal(itemFor({ id: "e1", to: "everyone", tag: "hook.beacon" }, "everyone", { ...src(), look: () => null }), null);
  assert.equal(itemFor({ id: "e1", to: "everyone", postcard: "b1" }, "everyone", { ...src(), look: () => null }), null);
});

test("who is told: everyone, or with a role left out each of the others by itself", () => {
  const seats = [{ id: "table", audience: "everyone" }, { id: "pilot", audience: "pilot" }, { id: "sensors", audience: "sensors" }, { id: "gm2", audience: "gm" }];
  assert.deepEqual(audiencesOf({ id: "e1", to: "pilot", tag: "a" }, seats), ["pilot"]);
  assert.deepEqual(audiencesOf({ id: "e1", to: "everyone", tag: "a" }, seats), ["everyone"]);
  assert.deepEqual(audiencesOf({ id: "e1", to: "everyone", tag: "a", except: ["pilot"] }, seats), ["sensors"], "never everyone: the pilot would hear");
});

test("a tab is new until it is opened, and again when its tag fills", () => {
  const e = itemFor({ id: "e1", to: "everyone", tag: "hook.beacon" }, "everyone", src())!.entry!;
  const seen = new Set(seenKeys(e));
  assert.equal(isNew(e, new Set()), true);
  assert.equal(isNew(e, seen), false);
  assert.equal(isNew(itemFor({ id: "e1", to: "everyone", tag: "hook.beacon" }, "sensors", src())!.entry!, seen), true);
});
