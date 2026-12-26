// YD19's words and small rules on the screens' side. Run: node --test packages/ui-contract/test/ship-states.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { changeProgress, craftStateOf, designById, letsGo, stateIdOf, stateName, statesFor, stateWay, stretchPart, type PartsPalette, type ShipState } from "../src/index.ts";
import { factEditWords } from "../src/constructs.ts";

test("a craft's kept state is read, and how far a change has got", () => {
  assert.equal(craftStateOf(null), null);
  assert.equal(craftStateOf({ from: "a" }), null);
  const c = craftStateOf({ state: "turning", from: "let-out", since_s: 1000, s: 600 });
  assert.deepEqual(c, { state: "turning", from: "let-out", since_s: 1000, s: 600 });
  assert.equal(changeProgress(c, 1000), 0);
  assert.equal(changeProgress(c, 1300), 0.5);
  assert.equal(changeProgress(c, 99999), 1);
  assert.equal(changeProgress(craftStateOf({ state: "turning" }), 0), 1, "set by hand: it is there");
});

test("a row looks on Explore, sets on Edit and begins the change on Play; a player's looks", () => {
  assert.deepEqual([stateWay("explore", true), stateWay("build", true), stateWay("run", true), stateWay("run", false), stateWay(undefined, true)], ["look", "set", "begin", "look", "look"]);
});

test("a change that lets a part go is one way, and says which", () => {
  const a: ShipState = { id: "a" };
  const b: ShipState = { id: "b", mounts: { lander: "released", boom: { let_out_m: 5 } } };
  assert.deepEqual(letsGo(a, b), ["lander"]);
  assert.deepEqual(letsGo(b, b), []);
});

test("states stay true to the build when parts are taken off", () => {
  const states: ShipState[] = [
    { id: "a", to: [{ state: "b", s: 5 }, { state: "gone", s: 5 }] },
    { id: "b", mounts: { lander: "released", root: "released" }, poses: { wing: "stowed", lost: "stowed" } },
  ];
  assert.deepEqual(statesFor(states, [{ key: "root" }, { key: "wing", on: "root" }]), [{ id: "a", to: [{ state: "b", s: 5 }] }, { id: "b", poses: { wing: "stowed" } }]);
});

test("names and ids", () => {
  assert.equal(stateName({ id: "let-out" }), "Let out");
  assert.equal(stateIdOf("Let out", ["let-out"]), "let-out-2");
  const said = factEditWords([{ address: "x", field: "construct.state", value: { state: "turning", from: "let-out" } }] as never, new Map(), () => "State");
  assert.equal(said, "Changed: State let-out → turning");
});

test("a design is found among the campaign's own first, then a pack's", async () => {
  const theirs = { format: "sse.design/1", id: "x", name: "Theirs", class: "ship", made: { of: "y" } };
  const packs = [{ id: "p", provides: { other: { designs: [theirs] } } }];
  const session = (designs: unknown[]) => ({ designs: async () => ({ ok: true as const, designs: designs as never }), stack: () => ({ base: packs }) });
  assert.equal((await designById(session([]), "x"))?.name, "Theirs");
  assert.equal((await designById(session([{ id: "x", name: "Mine", design: { ...theirs, name: "Mine" } }]), "x"))?.name, "Mine");
  assert.equal(await designById(session([]), "z"), null);
});

test("every solar panel and radiator of the base parts folds, and a stretched part keeps its hinge at its root", () => {
  const pack = JSON.parse(readFileSync(new URL("../../../packs/base-parts/pack.json", import.meta.url), "utf8"));
  const palette = pack.provides.other.palette as PartsPalette;
  const flat = palette.parts.filter((p) => p.kind === "solar" || p.kind === "radiator");
  assert.ok(flat.length > 1);
  for (const p of flat) assert.equal(p.motion?.kind, "hinge", p.id);
  const leg = palette.parts.find((p) => p.kind === "legs" && p.scale.stretch) ?? palette.parts.find((p) => p.kind === "legs")!;
  const long = stretchPart(leg, { length_m: leg.shape.length_m * 2 }).part;
  assert.ok(Math.abs(long.motion!.at![0] / long.shape.length_m - leg.motion!.at![0] / leg.shape.length_m) < 1e-9);
});
