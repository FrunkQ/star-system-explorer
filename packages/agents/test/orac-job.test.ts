// ND5: a job of several parts is one change. A step in a shipped flow, a block of its own and the rows of data they
// read are checked together, accepted together and taken back together; one bad part keeps all of it from Accept.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Session } from "../../ui-contract/src/session.ts";
import { gmSeat } from "../../ui-contract/src/seat.ts";
import { nodeKernel } from "../../ui-contract/test/node-kernel.ts";
import { plainWorkspace } from "../../ui-contract/test/workspace.ts";
import { jobTarget } from "../src/orac-job.ts";
import { runOrac } from "../src/orac.ts";
import type { Ask } from "../src/loop.ts";

const root = new URL("../../../", import.meta.url);
/** The packs the app itself opens with (documents/stack.json), so a job that passes here can be done on screen. */
const packs = (JSON.parse(readFileSync(new URL("packages/shell/src/documents/stack.json", root), "utf8")).packs as string[])
  .filter((p) => p.includes("/base-"))
  .map((p) => JSON.parse(readFileSync(new URL(p.replace(/\.json$/, "/pack.json"), root), "utf8")));
const universe = JSON.parse(readFileSync(new URL("packages/shell/src/documents/kestrel.scene.json", root), "utf8")).universe;
const FLOW = "sse.base-light.surface-colour";
const fence = (o: unknown) => "```json\n" + JSON.stringify(o) + "\n```";

/** A made-up dye in a star's air: its row, its source and the step that takes its light. */
const dye = (element: string) => [
  { rows: "sources", put: [{ id: "dye-notes", text: "Made up for this test", status: "authored" }] },
  { rows: "substances", put: [{ id: "x1", formula: { [element]: 1 }, names: { physics: "a dye", plain: "dye", story: "dye" }, optical: { absorption: [{ id: "x1.red", kind: "table", lambda_nm: [560, 580, 750, 780], sigma: { v: [0, 1e-22, 1e-22, 0], unit: "m2" }, at_k: 6000, src: "dye-notes" }] } }] },
  {
    flow: FLOW,
    edits: [
      { do: "add_node", id: "gas", atom: "sse.gas.light_through" },
      { do: "wire", from: "waves.wavelengths", to: "gas.wavelengths" },
      { do: "wire", from: "glow.B", to: "gas.light" },
      { do: "wire", from: "air.layer", to: "gas.layer" },
      { do: "wire", from: "gas.light", to: "seen.light" },
    ],
  },
];
const make = (parts: unknown) => fence({ note: "One job.", make: [{ kind: "job", title: "A dye in the star's air", doc: { parts } }] });

test("Orac's job: a bad part sends the whole of it back; the mended one is accepted whole and undone whole", async () => {
  const k = nodeKernel();
  try {
    const s = await Session.open(k.client, gmSeat(), universe, packs, k.scratch);
    const ws = plainWorkspace();
    const steps = () => s.flowDoc(FLOW)!.doc.nodes.map((n) => n.id);
    const shipped = steps();
    assert.ok(!shipped.includes("gas"), "the shipped flow has no gas step");
    const sheet = () => JSON.stringify(s.stack().campaign?.provides?.reference ?? {});

    const told: string[] = [];
    const replies = [make(dye("zz")), make(dye("xe"))];
    const ask: Ask = async (turns) => (told.push(turns.at(-1)!.content), { ok: true, text: replies.shift()!, tokens_in: 1, tokens_out: 1 });
    const r = await runOrac({ request: "Put this paper's dye in", targets: [jobTarget(s, ws)], catalogue: [], ask });
    assert.match(told[1]!, /zz/, "he is told which part is wrong");
    assert.equal(r.passed.length, 1);
    const { target, value: v } = r.passed[0]!.value!;
    assert.match(target.summary(v), /^One change in 3 parts, accepted together or not at all\. .*added x1/);
    assert.deepEqual(steps(), shipped, "nothing changes before Accept");

    const plain = JSON.parse(JSON.stringify(v));
    assert.equal(await target.accept(plain), null);
    assert.ok(steps().includes("gas"));
    assert.match(sheet(), /"x1"/);
    assert.equal(ws.changes!.adopted.length, 1, "one entry, whatever its parts");

    const undo = target.undo!(plain)!;
    assert.equal(await undo(), null);
    assert.deepEqual(steps(), shipped);
    assert.doesNotMatch(sheet(), /"x1"/);
    assert.equal(ws.changes!.adopted.length, 0);
  } finally {
    await k.close();
  }
});

test("a job says in words which part is missing something", async () => {
  const k = nodeKernel();
  try {
    const s = await Session.open(k.client, gmSeat(), universe, packs, k.scratch);
    const t = jobTarget(s, plainWorkspace());
    const says = async (parts: unknown) => (await t.check({ parts }, { kind: "job", doc: null })).problems.join("\n");
    assert.match(await says([]), /at least one part/);
    assert.match(await says([{ colour: "green" }]), /part 1 is none of make, flow, rows, fill, set/);
    assert.match(await says([{ flow: FLOW, edits: [] }]), /part 1 \(flow\) needs edits/);
    assert.match(await says([dye("xe")[2], { rows: "substances" }]), /part 2 \(rows\) needs put/);
    assert.match(await says([{ flow: FLOW, edits: [{ do: "wire", from: "nowhere.light", to: "seen.light" }] }]), /nowhere/);
  } finally {
    await k.close();
  }
});
