// SF1: a craft's readings go through the pack's own flow in the kernel, and the strongest feeling picks its face. The
// flow is the thing being taught, so what a person changes in it is what they see.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Session } from "../src/session.ts";
import { gmSeat } from "../src/seat.ts";
import { sceneFromResolved } from "../src/make.ts";
import { CraftMoods, faceFor, facesHere, feelingsOf, heldSpells, landingReadings, landingSpells, moodFlows, spaceReadings, spellAt, stirred, type CraftReadings, type MoodReader } from "../src/craft-mood.ts";
import { toTouchdown } from "../../renderer/src/index.ts";
import { nodeKernel } from "./node-kernel.ts";

const root = new URL("../../../", import.meta.url);
const text = (p: string) => readFileSync(new URL(p, root), "utf8");
const json = (p: string) => JSON.parse(text(p));
const FACES = json("store-packs/ships-with-faces/pack.json");
const base = [json("packs/base-physics/pack.json"), json("packs/base-time/pack.json")];
const REST: CraftReadings = { "craft.heating": 0, "craft.height": 4e5, "craft.falling_speed": 0, "craft.felt_g": 0, "craft.propellant_left": 1, "craft.arrived": 0, "craft.damage": 0 };

test("without the pack nothing has a face to pull", () => {
  assert.equal(facesHere(base), null);
  const f = facesHere([...base, FACES])!;
  assert.equal(Object.keys(f.expressions).length, 23);
  // A later pack's face of the same name wins, and the rest stay.
  const over = facesHere([FACES, { provides: { other: { faces: { format: "sse.faces/1", expressions: { dead: { label: "Gone" } } } } } }])!;
  assert.deepEqual([over.expressions.dead!.label, over.expressions.happy!.label], ["Gone", "Happy"]);
});

test("the strongest feeling picks the face, and a weak one shows none", () => {
  const f = facesHere([FACES])!;
  assert.equal(faceFor({ "feeling.fright": 0.9, "feeling.strain": 0.6 }, f), "terrified");
  assert.equal(faceFor({ "feeling.fright": 0.3, "feeling.strain": 0.6 }, f), "gritted");
  assert.equal(faceFor({ "feeling.fright": 0.01 }, f), null);
  assert.equal(faceFor({ "feeling.hurt": 1, "feeling.fright": 1 }, f), "dead", "of two as strong, the one listed first");
});

test("no face flickers by, and the last is kept however short", () => {
  const s = (from_s: number, face: string) => ({ from_s, face });
  assert.deepEqual(heldSpells([s(0, "a"), s(5, "b"), s(5.4, "a"), s(9, "c"), s(9.1, "d")], 1), [s(0, "a"), s(9.1, "d")]);
  assert.equal(spellAt([s(0, "a"), s(9, "d")], 8.9), "a");
  assert.equal(spellAt([s(0, "a"), s(9, "d")], Infinity), "d");
});

test("a landing frightens a craft on the way down and gladdens it once it is down, and asks the kernel little", async () => {
  const k = nodeKernel();
  try {
    const s = await Session.open(k.client, gmSeat(), { id: "kestrel", seed: "k" }, [...base, FACES], k.scratch);
    const reader = s as unknown as MoodReader;
    const flows = moodFlows(reader);
    assert.deepEqual(flows.map((f) => f.id), ["fan.ships-with-faces.mood"]);
    // The pack's own worked cases, as the flow editor runs them.
    for (const t of FACES.provides.flows[0].tests) {
      const got = await feelingsOf(reader, flows, Object.fromEntries(Object.entries(t.inputs as Record<string, { value: number }>).map(([k, v]) => [`craft.${k}`, v.value])) as unknown as CraftReadings);
      for (const [k, w] of Object.entries(t.expect as Record<string, { value: number; tol: number }>)) assert.ok(Math.abs(got[k]! - w.value) <= w.tol, `${t.name}: ${k} is ${got[k]}`);
    }
    const faces = facesHere(s.stack().base)!;
    // Absolute: 0.55 MW/m² is two thirds of the way from 0.05 to 0.8.
    const felt = await feelingsOf(reader, flows, { ...REST, "craft.heating": 5.5e5 });
    assert.ok(Math.abs(felt["feeling.fright"]! - 2 / 3) < 1e-9, JSON.stringify(felt));
    assert.equal(faceFor(await feelingsOf(reader, flows, REST), faces), "asleep");
    assert.equal(faceFor(await feelingsOf(reader, flows, { ...REST, "craft.propellant_left": 0.05 }), faces), "worn-out");

    const a = await s.adopt({ import_v3: text("tests/fixtures/v3/synthetic-sol.json") });
    assert.ok(a.ok);
    const sys = a.result.systems[0]!;
    const r = await s.resolvedSystem(sys);
    assert.ok(r.ok);
    const earth = sceneFromResolved(r.result).subjects.find((b) => b.label === "Earth")!;
    const p = await s.planDescent({ system: sys, body: earth.address, lat_deg: 20, lon_deg: 30, lander: "capsule" });
    assert.ok(p.ok);
    const before = await s.stateHash();
    const told = landingReadings(p.plan, toTouchdown(p.plan.descent));
    assert.ok(told.some((x) => x.r["craft.falling_speed"] > 50), "it is said to be falling");
    let asks = 0;
    const counted: MoodReader = { flows: () => reader.flows(), flowDoc: (f) => reader.flowDoc(f), derive: (ref) => (asks++, reader.derive(ref)) };
    const spells = await landingSpells(counted, faces, told);
    const seen = spells.map((x) => x.face);
    assert.ok(seen.includes("terrified"), JSON.stringify(spells));
    const how = { landed: ["content", "happy", "overjoyed"], "landed-on-a-bad-site": ["content", "happy", "overjoyed"], "hard-landing": ["dizzy"], crash: ["dead"] }[p.plan.descent.outcome.result] ?? [];
    assert.ok(how.includes(seen.at(-1)!), `${p.plan.descent.outcome.result} ends ${seen.at(-1)}`);
    assert.ok(asks < told.length / 2 && asks < 200, `${asks} asks for ${told.length} samples`);
    // It is a matter of drawing: the campaign is as it was.
    assert.equal(await s.stateHash(), before);
    console.log(`# ${told.length} samples, ${asks} asks: ${spells.map((x) => `${Math.round(x.from_s)}s ${x.face}`).join(", ")}`);
  } finally {
    await k.close();
  }
});

test("in space each craft is asked about once until something changes for it", async () => {
  const faces = facesHere([FACES])!;
  let asks = 0;
  const doc = FACES.provides.flows[0];
  const k: MoodReader = { flows: () => [doc.id], flowDoc: () => ({ doc }), derive: async (ref) => (asks++, { ok: true, values: { "feeling.joy": { value: ref.inputs.arrived!.value }, "feeling.sleep": { value: 1 - ref.inputs.arrived!.value } } }) };
  const near = { r_m: [7e6, 0, 0] as [number, number, number], v_m_s: [0, 7500, 0] as [number, number, number] };
  const free = spaceReadings({ near, kind: "orbit" }, 6.371e6)!;
  assert.deepEqual([free["craft.height"], free["craft.falling_speed"], free["craft.arrived"]], [629000, -0, 0]);
  const m = new CraftMoods();
  assert.equal((await m.of(k, faces, new Map([["a", free], ["b", free]]), "h1")).get("a"), "asleep");
  assert.equal(asks, 2);
  await m.of(k, faces, new Map([["a", { ...free, "craft.height": 630000 }], ["b", free]]), "h1");
  assert.equal(asks, 2, "a kilometre up or down is nothing to it");
  const held = spaceReadings({ near, kind: "docked", held: { on: "b", berth: null } }, 6.371e6)!;
  assert.equal((await m.of(k, faces, new Map([["a", held], ["b", free]]), "h1")).get("a"), "overjoyed");
  assert.equal(asks, 3);
  await m.of(k, faces, new Map([["a", held], ["b", free]]), "h2");
  assert.equal(asks, 5, "a change of physics asks for all of them again");
  assert.ok(!stirred(free, { ...free }) && stirred(free, held));
});
