// CT2: a chain of the campaign's own, as the screen makes, runs and says it: drafted from a block through the one
// command, adopted like any change, run when its start point is reached, and said on the card.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Session } from "../src/session.ts";
import { gmSeat } from "../src/seat.ts";
import { adoptDraft, draftOf } from "../src/changes.ts";
import { chainId, chainItems, draftChain, draftStarts, inputsToFeed, ownRowsOf, ownValues, reachStart, setValues, type OwnThing } from "../src/own-chains.ts";
import { WORLD_RESOLVED, PAGE_BUILT } from "../src/flow-starts.ts";
import { nodeKernel } from "./node-kernel.ts";
import { plainWorkspace } from "./workspace.ts";

const root = new URL("../../../", import.meta.url);
const json = (p: string) => JSON.parse(readFileSync(new URL(p, root), "utf8"));
const packs = ["base-physics", "base-reference", "base-climate", "base-light"].map((p) => json(`packs/${p}/pack.json`));
const universe = JSON.parse(readFileSync(new URL("packages/shell/src/documents/kestrel.scene.json", root), "utf8")).universe;
const E = "u:t/sys:x/body:e";
const things: OwnThing[] = [
  { thing: "u:t/sys:x/star:a", kind: "star", facts: { "body.mass": { value: 1.989e30 }, "body.radius": { value: 6.957e8 } } },
  { thing: E, kind: "planet", parent: "u:t/sys:x/star:a", facts: { "body.mass": { value: 5.9722e24 }, "body.radius": { value: 6.371e6 } } },
  { thing: "u:t/sys:x/body:q", kind: "planet", parent: "u:t/sys:x/star:a", facts: { "body.mass": { value: 1e24 } } },
] as OwnThing[];

test("a chain made from a block runs where it starts, says what it gave, and says why it does not start", async () => {
  const k = nodeKernel();
  try {
    const s = await Session.open(k.client, gmSeat(), universe, packs, k.scratch);
    const ws = plainWorkspace();
    ws.ownFrom = () => ({ things });
    // With none of its own the campaign asks the kernel nothing.
    let asked = 0;
    const own = s.ownChains.bind(s);
    s.ownChains = (a) => (asked++, own(a));
    await reachStart(s, ws, PAGE_BUILT);
    assert.equal(asked, 0);

    draftChain(ws, { id: chainId("How hard to leave"), from: "sse.planet.escape_velocity", starts: PAGE_BUILT, to: "planet" });
    assert.equal(draftOf(ws).items.length, 2);
    const r = await adoptDraft(s, ws);
    assert.equal(r.status, "applied", JSON.stringify(r));

    await reachStart(s, ws, WORLD_RESOLVED);
    assert.equal(asked, 0, "it starts elsewhere");
    await reachStart(s, ws, PAGE_BUILT);
    const [v] = ownValues(ownRowsOf(ws, E));
    assert.equal(v?.flow, "local.how-hard-to-leave");
    assert.equal(v!.text, "11.2 km/s", "Earth's escape velocity");
    assert.match(ownRowsOf(ws, "u:t/sys:x/body:q")[0]!.held!, /radius.* is not known here/);
    assert.deepEqual(ownRowsOf(ws, "u:t/sys:x/star:a"), [], "planets only");
  } finally {
    await k.close();
  }
});

test("changing the start of a chain in the draft replaces what the draft said of it", () => {
  const ws = plainWorkspace();
  draftChain(ws, { id: "local.a", from: "sse.planet.escape_velocity" });
  draftChain(ws, { id: "local.a", starts: WORLD_RESOLVED, to: "moon" });
  const items = draftOf(ws).items;
  assert.equal(items.length, 2, "the making stays, the start is replaced");
  assert.deepEqual(items[1], chainItems({ id: "local.a", starts: WORLD_RESOLVED, to: "moon" })[0]);
  assert.deepEqual(inputsToFeed({ inputs: [{ name: "m", kind: "body.mass" }, { name: "x", kind: "my.thing" }, { name: "h", kind: "orbit.host_mass" }] } as never, { "orbit.host_mass": "parent.body.mass" }), [{ name: "m", reads: "body.mass" }, { name: "x", reads: null }, { name: "h", reads: "parent.body.mass" }]);
});

test("what a chain gave is said in units a person reads", () => {
  const said = (value: number, dim: string, cls: string) => ownValues([{ flow: "local.a", thing: "x", inputs: {}, values: { "local.a.it": { value, dim } } } as never], cls)[0]!.text;
  assert.equal(said(3.828e26, "m^2 kg s^-3", "star"), "1 L☉");
  assert.equal(said(7.589e17, "s", "star"), "24 Gyr");
  assert.equal(said(0.31, "1", "planet"), "0.31");
  assert.equal(said(1361, "kg s^-3", "planet"), "1,360 W/m²");
});

test("a chain that sets a fact is said on the card with why and what it was", () => {
  const rows = [{ flow: "local.warm-it", thing: "x", inputs: {}, values: {}, sets: { "body.albedo": { value: 0.65, was: 0.3, because: "mass above 1e24 kg" }, "body.mass": { value: 5.9722e24 } } }];
  const said = setValues(rows as never, "planet");
  assert.equal(said[0]!.says, "Set by your chain warm it, because mass above 1e24 kg. Without it, 0.3.");
  assert.match(said[0]!.label, /: 0\.65$/);
  assert.match(said[1]!.label, /^Mass: 5\.97 × 10²⁴ kg$/);
  assert.equal(said[1]!.says, "Set by your chain warm it. Without it, not known.");
});

test("a shipped flow's starts are changed in the draft, previewed, adopted and given back", async () => {
  const k = nodeKernel();
  try {
    const s = await Session.open(k.client, gmSeat(), universe, packs, k.scratch);
    const ws = plainWorkspace();
    const BULK = "sse.base.planet-bulk";
    const starts = [{ at: "world.resolved", when: { if: "range", field: "body.mass", above: 5e24 } }];
    const seen = await s.startsPreview({ flow: BULK, starts, things });
    assert.ok(seen.ok);
    assert.equal(seen.rows.find((r) => r.thing === E)!.then, true);
    assert.equal(seen.rows.find((r) => r.thing.endsWith("body:q"))!.then, false);

    draftStarts(ws, { flow: BULK, starts: ["page.built"] });
    draftStarts(ws, { flow: BULK, starts });
    assert.equal(draftOf(ws).items.length, 1, "the later one replaces the earlier");
    const r = await adoptDraft(s, ws);
    assert.equal(r.status, "applied", JSON.stringify(r));
    const row = async () => {
      const x = await s.flowStarts({ flow: BULK });
      assert.ok(x.ok);
      return x.result.flows[0]!;
    };
    assert.deepEqual((await row()).shipped?.map((x) => x.at), ["world.placed", "page.built"]);
    assert.equal((await row()).shown_only, true);
    assert.match((await row()).not_at!["light.asked"]!, /nothing asks for what it gives/);
  } finally {
    await k.close();
  }
});

test("a world worked out again is read again, and its picture's key is a new one", async () => {
  const k = nodeKernel();
  try {
    const s = await Session.open(k.client, gmSeat(), universe, packs, k.scratch);
    let heard = 0;
    s.watch(() => heard++, ["system"]);
    const before = s.stamp("system");
    const r = await s.redoWorld(`${s.universe.root}/sys:x/body:0`);
    assert.ok(r.ok, JSON.stringify(r));
    assert.notEqual(s.stamp("system"), before);
    assert.equal(heard, 1);
    assert.equal(s.systemsKept, 0);
    assert.equal((await s.redoWorld("u:elsewhere/sys:x")).ok, false, "another universe's world is not ours to redo");
  } finally {
    await k.close();
  }
});
