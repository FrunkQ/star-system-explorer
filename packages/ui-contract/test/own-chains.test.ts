// CT2: a chain of the campaign's own, as the screen makes, runs and says it: drafted from a block through the one
// command, adopted like any change, run when its start point is reached, and said on the card.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Session } from "../src/session.ts";
import { gmSeat } from "../src/seat.ts";
import { adoptDraft, draftOf } from "../src/changes.ts";
import { chainId, chainItems, draftChain, inputsToFeed, ownRowsOf, ownValues, reachStart, type OwnThing } from "../src/own-chains.ts";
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
