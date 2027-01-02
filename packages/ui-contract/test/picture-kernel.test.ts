// The picture kernel (WP5): a second kernel draws the worlds, so an edit never waits for one being drawn. Both kernels
// run every write in one order, so what the second answers is byte for byte what one kernel alone would have answered.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import type { KernelClient } from "../../kernel-client/src/index.ts";
import { Session } from "../src/session.ts";
import { gmSeat } from "../src/seat.ts";
import { sceneFromResolved } from "../src/make.ts";
import { nodeKernel } from "./node-kernel.ts";

const root = new URL("../../../", import.meta.url);
const text = (p: string) => readFileSync(new URL(p, root), "utf8");
const packs = [JSON.parse(text("packs/base-physics/pack.json")), JSON.parse(text("packs/base-time/pack.json"))];

/** The Solar System open, with a picture kernel or without: what each kernel is asked, and Earth. */
async function sol(two: boolean, pool?: number) {
  const k = nodeKernel();
  const asked: [string[], string[]] = [[], []];
  /** Set, a picture read waits for it before it reaches the kernel. */
  const gate = { held: undefined as Promise<void> | undefined, answer: undefined as ((req: string) => string | Promise<string> | undefined) | undefined };
  const listen = (client: KernelClient, i: 0 | 1) => {
    const raw = client.callRaw.bind(client);
    client.callRaw = async (req, lanes) => {
      const q = JSON.parse(req) as { op: string; tiles?: unknown[] };
      asked[i].push(q.tiles ? "ground" : q.op);
      if (q.tiles) await gate.held;
      return (i === 1 ? gate.answer?.(req) : undefined) ?? raw(req, lanes);
    };
    return client;
  };
  let second: KernelClient | undefined;
  const s = await Session.open(listen(k.client, 0), gmSeat(), { id: "kestrel", seed: "k" }, packs, undefined, two ? () => (second = listen(k.scratch(pool), 1)) : undefined);
  const a = await s.adopt({ import_v3: text("tests/fixtures/v3/synthetic-sol.json") });
  assert.ok(a.ok);
  const system = a.result.systems[0]!;
  const r = await s.resolvedSystem(system);
  assert.ok(r.ok);
  const world = (label: string) => sceneFromResolved(r.result).subjects.find((b) => b.label === label)!.address;
  const earth = world("Earth");
  const edit = (value: number) => s.send({ kind: "set_value", address: earth, field: "body.mass", value, at_yr: 0 });
  return { k, s, asked, gate, system, earth, world, edit, pictures: () => second! };
}

/** A world's ground as one hash of every byte (a failed comparison of the tiles themselves would print them all). */
const hashOf = (ground: unknown) => {
  const h = createHash("sha256");
  h.update(JSON.stringify(ground, (_, v: unknown) => (ArrayBuffer.isView(v) ? (h.update(new Uint8Array(v.buffer, v.byteOffset, v.byteLength)), v.byteLength) : v)));
  return h.digest("hex");
};

test("an edit is carried out while a world is being drawn, and the world drawn after it is the one a single kernel draws", async () => {
  const [one, two] = await Promise.all([sol(false), sol(true)]);
  try {
    let release!: () => void;
    two.gate.held = new Promise<void>((r) => (release = r));
    const before = two.s.surfaceTiles(two.system, two.earth);
    while (!two.asked[1].includes("ground")) await new Promise((r) => setTimeout(r, 5));
    const done = await two.edit(5.5e24);
    assert.equal(done.status, "applied", "the edit did not wait for the ground");
    const after = two.s.surfaceTiles(two.system, two.earth);
    const later = two.edit(5.7e24);
    release();
    await Promise.all([before, after, later]);
    for (const mass of [5.5e24, 5.7e24]) assert.equal((await one.edit(mass)).status, "applied");
    assert.equal(await one.s.stateHash(), await two.s.stateHash());
    assert.equal(hashOf(await two.s.surfaceTiles(two.system, two.earth)), hashOf(await one.s.surfaceTiles(one.system, one.earth)));
    assert.ok(!two.asked[0].includes("ground"), "the first kernel draws nothing");
    const writes = (ops: string[]) => ops.filter((op) => /^(load_stack|open_universe|set_caller|send_intent|adopt)$/.test(op));
    assert.deepEqual(writes(two.asked[1]), writes(two.asked[0]), "every write reaches both kernels, in one order");
  } finally {
    await Promise.all([one.k.close(), two.k.close()]);
  }
});

test("with kernels to work for it, the picture kernel draws two worlds at once, an edit among them: each as one kernel draws it", async () => {
  const [one, two] = await Promise.all([sol(false), sol(true, 2)]);
  try {
    const draw = (x: typeof one) => ["Earth", "Moon"].map((w) => x.s.surfaceTiles(x.system, x.world(w)).then(hashOf));
    const before = Promise.all(draw(two));
    while (two.asked[1].filter((op) => op === "ground").length < 2) await new Promise((r) => setTimeout(r, 5));
    assert.equal((await two.edit(5.5e24)).status, "applied");
    const after = await Promise.all(draw(two));
    await before;
    assert.equal((await one.edit(5.5e24)).status, "applied");
    assert.deepEqual(after, await Promise.all(draw(one)));
    assert.equal(await one.s.stateHash(), await two.s.stateHash());
  } finally {
    await Promise.all([one.k.close(), two.k.close()]);
  }
});

test("a picture kernel that answers a write differently is asked nothing more", async (t) => {
  const { k, s, asked, gate, system, earth, edit } = await sol(true);
  try {
    const said = t.mock.method(console, "error", () => {});
    gate.answer = (req) => (req.includes('"send_intent"') ? '{"type":"error","code":"stub","message":"stub"}' : undefined);
    assert.equal((await edit(5.5e24)).status, "applied");
    const ground = await s.surfaceTiles(system, earth);
    assert.ok(ground.ok);
    assert.equal(said.mock.callCount(), 1);
    assert.ok(asked[0].includes("ground") && !asked[1].includes("ground"), "the first kernel draws the world");
  } finally {
    await k.close();
  }
});

for (const [when, op, pool] of [["while it draws a world", '"tiles"', 0], ["while it draws two, with kernels to work for it", '"tiles"', 2], ["in the middle of a write", '"send_intent"', 0]] as const)
  test(`a picture kernel that stops ${when} leaves nothing unanswered: the first kernel draws the world`, async (t) => {
    const { k, s, asked, gate, system, earth, world, edit, pictures } = await sol(true, pool || undefined);
    try {
      const said = t.mock.method(console, "error", () => {});
      let stopped = 0;
      pictures().stop = () => void stopped++;
      // As the worker leaves it: the call is never answered, and the page is told the kernel stopped.
      gate.answer = (req) => (req.includes(op) ? (pictures().onCrash!("out of memory"), new Promise<string>(() => {})) : undefined);
      const [ground, other, done] = await Promise.all([s.surfaceTiles(system, earth), s.surfaceTiles(system, world("Moon")), edit(5.5e24)]);
      assert.ok(ground.ok && other.ok);
      assert.equal(done.status, "applied");
      assert.ok((await s.surfaceTiles(system, earth)).ok);
      assert.ok(asked[0].includes("ground"), "the first kernel draws the world");
      assert.equal(said.mock.callCount(), 1);
      assert.match(String(said.mock.calls[0]!.arguments[0]), /stopped .*out of memory/);
      assert.equal(stopped, 1, "its memory is given back");
    } finally {
      await k.close();
    }
  });
