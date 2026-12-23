// CT2 for Orac: a chain of the campaign's own through the same door as the screen: checked by the kernel, refused in
// its words, and opened as the draft on accept.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Session } from "../../ui-contract/src/session.ts";
import { gmSeat } from "../../ui-contract/src/seat.ts";
import { draftOf } from "../../ui-contract/src/index.ts";
import { nodeKernel } from "../../ui-contract/test/node-kernel.ts";
import { plainWorkspace } from "../../ui-contract/test/workspace.ts";
import { chainTarget, loadStarts, startEntries } from "../src/orac-chains.ts";

const root = new URL("../../../", import.meta.url);
const packs = ["base-physics", "base-reference"].map((p) => JSON.parse(readFileSync(new URL(`packs/${p}/pack.json`, root), "utf8")));
const universe = JSON.parse(readFileSync(new URL("packages/shell/src/documents/kestrel.scene.json", root), "utf8")).universe;
const made = { kind: "", doc: null };
const leaving = { name: "How hard to leave", from: "sse.planet.escape_velocity", starts: "page.built", to: "planet" };

test("Orac drafts a chain that starts by itself; the kernel's refusals go back; accept opens the draft", async () => {
  const k = nodeKernel();
  try {
    const s = await Session.open(k.client, gmSeat(), universe, packs, k.scratch);
    const ws = plainWorkspace();
    const t = chainTarget(s, ws);
    assert.deepEqual((await t.check({}, made)).problems, ["a chain needs a name", "from must be a flow or block id from the catalogue"]);
    assert.ok((await t.check({ ...leaving, starts: "world.placed" }, made)).problems.length, "a start point nothing in the app reaches is refused");
    assert.ok((await t.check({ ...leaving, reads: { mass: "no.such.fact" } }, made)).problems.length, "an unknown fact is refused");
    const good = await t.check({ ...leaving, when: { if: "range", field: "body.mass", above: 1e24 } }, made);
    assert.deepEqual(good.problems, []);
    assert.equal(draftOf(ws).items.length, 0, "nothing is drafted before accept");
    assert.equal(await t.accept(good.value!, made as never), null);
    assert.equal(draftOf(ws).items.length, 2);

    const [e] = startEntries(await loadStarts(s));
    assert.match(e!.full!, /page\.built: /);
    assert.doesNotMatch(e!.full!, /^world\.placed/m);
    assert.match(e!.full!, /flow sse\.base\.planet-heat: .* if /);
  } finally {
    await k.close();
  }
});
