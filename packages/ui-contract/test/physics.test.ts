// U3 acceptance, on change sets (track BE): open a real flow, change a setting, see the effect and the badge.
// Physics changes are items of one draft set, tried by the kernel (`try_changes`) before they can be adopted; a check
// the change moves is shown and adopted only once the GM confirms it ("That is what I mean"), never re-based. The
// campaign pack is built from the adopted sets and loaded by one intent through the same session every seat uses.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Session } from "../src/session.ts";
import { gmSeat, tableSeat } from "../src/seat.ts";
import { deriveScene, type DerivationDoc } from "../src/derivation.ts";
import { diffFlow, editFlow, flowColumns, providerOf, publishedText, type PackDoc } from "../src/physics.ts";
import { benchRef, declineRequest } from "../src/physics-edit.ts";
import { addTerm, adoptDraft, campaignPackId, campaignShell, changeLines, changeNumber, checkKey, checkRows, confirmDeparture, draftForm, draftParam, draftParamValue, openRequest, previewRequest, tryDraft, undoLastSet } from "../src/changes.ts";
import type { SystemScene } from "../src/scene.ts";
import { nodeKernel } from "./node-kernel.ts";
import { plainWorkspace } from "./workspace.ts";

const root = new URL("../../../", import.meta.url);
const json = (p: string) => JSON.parse(readFileSync(new URL(p, root), "utf8"));
const pack: PackDoc = json("packs/base-physics/pack.json");
const scene: SystemScene = json("packages/shell/src/documents/kestrel.scene.json");
const doc: DerivationDoc = json("packages/shell/src/documents/derivations.base.json");
const CLIMATE = "sse.base.planet-climate";
/** A workspace at the scene's own now. */
const freshWorkspace = () => plainWorkspace(scene.now_yr);
const TARN = "u:kestrel/sys:1/body:3";

test("flows draw left to right by depth", () => {
  const f = providerOf([pack], CLIMATE)!.doc;
  assert.deepEqual(flowColumns(f), [["sun"], ["teq"], ["surf"]]);
  const star = providerOf([pack], "sse.base.star-main-sequence")!.doc;
  assert.equal(flowColumns(star).flat().length, star.nodes.length);
});

test("a flow edit never touches the base flow and diffs cleanly", () => {
  const f = providerOf([pack], CLIMATE)!.doc;
  const g = editFlow(f, [{ node: "teq", param: "redistribution", before: 0.25, after: 0.5 }]);
  assert.equal(f.nodes[1]!.params!.redistribution, 0.25, "the base flow is never touched");
  assert.deepEqual(diffFlow(f, g), { params: [{ node: "teq", param: "redistribution", before: 0.25, after: 0.5 }], structure: [] });
  assert.throws(() => editFlow(f, [{ node: "nope", param: "x", before: 0, after: 1 }]));
});

test("open a real flow, change a setting, confirm the checks it moves, adopt, undo", async () => {
  const k = nodeKernel();
  try {
    const s = await Session.open(k.client, gmSeat(), scene.universe, [pack], k.scratch);
    const ws = freshWorkspace();
    const shipped = await deriveScene(s, scene, doc);
    const tarn0 = shipped.subjects.find((x) => x.address === TARN)!;
    const surf0 = tarn0.facts.find((f) => f.field === "surface_k")!;
    assert.equal(surf0.changed, false);
    assert.ok(!tarn0.stamps.includes("changed-physics"));
    const hash0 = await s.stateHash();
    const stack0 = s.stack().hash;

    // Open the flow from the value's why, with Tarn's real inputs.
    ws.openFlow(CLIMATE, { node: "teq", ref: { flow: CLIMATE, inputs: surf0.why!.inputs }, label: "Tarn" });
    assert.equal(ws.screen, "physics");
    const bench = benchRef(shipped, ws, CLIMATE)!;
    assert.equal(s.flowDoc(CLIMATE)!.pack, "sse.base-physics");

    // Change a setting: one item of the draft set; nothing changes yet. Back to the value in force: no item.
    assert.equal(draftParam(s, ws, CLIMATE, "teq", "redistribution", 0.5), true);
    assert.deepEqual(ws.changes!.draft!.items, [{ flow: CLIMATE, edits: [{ do: "set_param", node: "teq", param: "redistribution", value: 0.5 }] }]);
    assert.equal(draftParamValue(ws, CLIMATE, "teq", "redistribution"), 0.5);
    draftParam(s, ws, CLIMATE, "teq", "redistribution", 0.25);
    assert.equal(ws.changes!.draft, null, "the value in force again: the draft is empty");
    draftParam(s, ws, CLIMATE, "teq", "redistribution", 0.5);
    assert.equal(s.stack().campaign, null);

    const t = await tryDraft(s, ws, bench.ref);
    assert.ok(t.ok, t.ok ? "" : t.message);
    const teq = t.result.values.find((v) => v.flow === CLIMATE)!.values.find((v) => v.kind === "planet.equilibrium_temperature")!;
    assert.ok(teq.after! > teq.before! * 1.18 && teq.after! < teq.before! * 1.19, "f 1/4 → 1/2 raises T_eq by 2^¼");
    assert.equal(s.stack().hash, stack0, "trying restores nothing because it changes nothing");
    assert.equal(await s.stateHash(), hash0, "trying chronicles nothing");

    // The flow's own check against the real reference moves: shown, never re-based; adopting waits for the GM's word.
    const set = t.result.sets.at(-1)!;
    assert.ok(set.checks.length, "the climate flow's reference check moves");
    assert.ok(set.checks.every((c) => c.departs), "each moved check offers its departure");
    if (!set.applies) assert.equal((await adoptDraft(s, ws)).status, "refused", "an unconfirmed move is never adopted");
    for (const c of set.checks) confirmDeparture(ws, c, "Tidally locked worlds keep the heat on the day side");
    const t2 = await tryDraft(s, ws, bench.ref);
    assert.ok(t2.ok && t2.result.sets.at(-1)!.applies, t2.ok ? JSON.stringify(t2.result.sets.at(-1)) : t2.message);
    // The confirmed checks leave the answer; the card keeps each in its row, before that answer and after it.
    const items = ws.changes!.draft!.items;
    const known = new Map(set.checks.map((c) => [checkKey(c), c] as const));
    const first = items.filter((x) => !("departs" in x));
    const open = checkRows(set.checks, first, first, known, true);
    const ticked = checkRows(set.checks, items, first, known, false);
    const answered = checkRows(t2.result.sets.at(-1)!.checks, items, items, known, true);
    const unticked = checkRows([], first, items, known, false);
    assert.equal(open.length, set.checks.length);
    for (const rows of [ticked, answered, unticked]) assert.deepEqual(rows.map((r) => r.key), open.map((r) => r.key), "every check keeps its row");
    assert.deepEqual([open, ticked, answered, unticked].map((rows) => rows.filter((r) => r.on).length), [0, open.length, open.length, 0]);
    assert.deepEqual(answered.map((r) => [r.check.expected, r.check.now, r.check.tol]), open.map((r) => [r.check.expected, r.check.now, r.check.tol]), "with the same words");
    assert.ok(checkRows(set.checks, items, items, known, true).every((r) => !r.on), "one that moved elsewhere than was agreed is to confirm again");
    // The list of changes above the checks does not grow with a tick, and its lines keep their own items.
    const own = changeLines(t2.result.sets.at(-1)!.lines, items);
    assert.deepEqual(own, changeLines(set.lines, first));
    assert.deepEqual(own.map((l) => l.item), first);

    // Adopt: one intent, chronicled as one stack.adopt event; the campaign's own pack publishes the flow; values badged.
    const r = await adoptDraft(s, ws, "Keep the heat on the day side");
    assert.equal(r.status, "applied", r.status === "refused" ? r.reason : "");
    assert.equal(ws.changes!.adopted.length, 1);
    assert.equal(ws.changes!.draft, null, "the next edit starts a new draft");
    assert.notEqual(s.stack().hash, stack0);
    assert.equal(s.flowDoc(CLIMATE)!.pack, campaignPackId());
    assert.notEqual(await s.stateHash(), hash0, "adopting physics is chronicled");
    assert.equal(r.status === "applied" && (await s.history(s.universe.root)).some((e) => e.id === r.event_id && e.kind === "stack.adopt"), true);
    const changed = await deriveScene(s, scene, doc);
    const tarn1 = changed.subjects.find((x) => x.address === TARN)!;
    const surf1 = tarn1.facts.find((f) => f.field === "surface_k")!;
    assert.equal(surf1.changed, true);
    assert.ok(tarn1.stamps.includes("changed-physics"));
    assert.ok(Number(surf1.value) > Number(surf0.value));
    const star = changed.subjects.find((x) => x.kind === "star")!;
    assert.ok(!star.stamps.includes("changed-physics"), "the star's flow is untouched");
    const e = await s.explain(surf1.why!, "planet.equilibrium_temperature");
    assert.ok(e.ok && e.explanation.params.redistribution === 0.5);

    // Out of the setting's range: the kernel says so, and it can never be adopted.
    draftParam(s, ws, CLIMATE, "teq", "redistribution", 7);
    const bad = await tryDraft(s, ws, bench.ref);
    const badSet = bad.ok ? bad.result.sets.at(-1)! : null;
    assert.ok(!bad.ok || !badSet!.applies || bad.result.problems.length, "7 is outside the setting's range");
    assert.equal((await adoptDraft(s, ws)).status, "refused");
    assert.equal(ws.changes!.adopted.length, 1);

    // Undo: back to the shipped physics, same values as before.
    assert.equal((await undoLastSet(s, ws)).status, "applied");
    assert.equal(s.stack().campaign, null);
    assert.equal(s.stack().hash, stack0);
    const back = await deriveScene(s, scene, doc);
    assert.equal(back.subjects.find((x) => x.address === TARN)!.facts.find((f) => f.field === "surface_k")!.display, surf0.display);
  } finally {
    await k.close();
  }
});

test("players cannot change the physics: their request waits for the GM", async () => {
  const k = nodeKernel();
  try {
    const gm = await Session.open(k.client, gmSeat(), scene.universe, [pack], k.scratch);
    const built = await gm.tryChanges!({ adopted: [{ format: "sse.changes/1", said: "x", by: "gm", items: [{ flow: CLIMATE, edits: [{ do: "set_param", node: "teq", param: "redistribution", value: 0.2505 }] }] }] as never, campaign: campaignShell(gm) as never });
    assert.ok(built.ok && built.result.pack, built.ok ? JSON.stringify(built.result.sets) : built.message);
    const seat = { ...tableSeat(), may_send: ["adopt_physics" as const], auto_approve: [{ intent: "adopt_physics" as const, scope: ["u:kestrel"] }] };
    const s = await Session.open(k.client, seat, scene.universe, [pack], k.scratch);
    const r = await s.send({ kind: "adopt_physics", pack: (built.ok ? built.result.pack : null) as never, requests: ["x"] });
    assert.equal(r.status, "pending");
    assert.equal(s.stack().campaign, null);
    assert.equal((await Session.open(k.client, tableSeat(), scene.universe, [pack], k.scratch).then((t) => t.send({ kind: "adopt_physics", pack: null, requests: [] }))).status, "refused");
  } finally {
    await k.close();
  }
});

test("Orac's sample requests are valid and say they are samples", async () => {
  const k = nodeKernel();
  try {
    const s = await Session.open(k.client, gmSeat(), scene.universe, [pack], k.scratch);
    const ws = freshWorkspace();
    const { requests } = json("packages/shell/src/documents/orac.requests.json");
    for (const r of requests) {
      assert.equal(r.fixture, true);
      ws.fileRequest(r);
      const p = await previewRequest(s, ws, r, null);
      assert.ok(p.ok, `${r.id}: ${p.problems.join("; ")}`);
      // Opened, it is the draft: the GM's to try, confirm and adopt like their own.
      openRequest(ws, r);
      assert.deepEqual(ws.changes!.draft!.items, [{ flow: r.flow, edits: r.edits.map((e: { node: string; param: string; after: number }) => ({ do: "set_param", node: e.node, param: e.param, value: e.after })) }]);
      assert.equal(ws.changes!.draft!.by, "orac");
      assert.equal(ws.requests.find((x) => x.id === r.id)!.status, "opened");
      declineRequest(ws, r.id);
      assert.equal(ws.requests.find((x) => x.id === r.id)!.status, "declined");
    }
  } finally {
    await k.close();
  }
});

test("add a term (+c): a Number at 0 carries the output's unit and changes nothing; at 10 K it adds 10 K", async () => {
  const k = nodeKernel();
  try {
    const s = await Session.open(k.client, gmSeat(), scene.universe, [pack, json("packs/base-reference/pack.json")], k.scratch);
    const ws = freshWorkspace();
    const block = "sse.climate.equilibrium_temperature";
    const f = await s.formOfBlock!({ block });
    assert.ok(f.ok && f.result.form);
    const form = f.result.form as import("../src/changes.ts").BlockForm;
    addTerm(ws, block, form, { letter: "c", name: "tidal heating", value: 0, grade: "assumed" });
    const made = ws.changes!.draft!.items.find((it) => "make" in it && it.number) as { number: { unit: string; value: number } };
    assert.equal(made.number.unit, Object.values(form.outputs)[0]!.unit, "the term takes the output's unit");
    const ref = { flow: CLIMATE, inputs: { albedo: { unit: "one", value: 0.25 }, distance: { unit: "au", value: 1.523679 }, luminosity: { unit: "l_sun", value: 1 }, optical_depth: { unit: "one", value: 0 } } } as never;
    const t0 = await tryDraft(s, ws, ref);
    assert.ok(t0.ok && t0.result.sets.at(-1)!.problems.length === 0, t0.ok ? JSON.stringify(t0.result.sets.at(-1)!.problems) : t0.message);
    const teq0 = t0.ok ? t0.result.values[0]!.values.find((v) => v.kind === "planet.equilibrium_temperature")! : null;
    assert.ok(Math.abs(teq0!.after! - teq0!.before!) < 1e-9 * teq0!.before!, "at 0 nothing changes");
    changeNumber(ws, block, draftForm(ws, block)!, "c", 10);
    const t1 = await tryDraft(s, ws, ref);
    const teq1 = t1.ok ? t1.result.values[0]!.values.find((v) => v.kind === "planet.equilibrium_temperature")! : null;
    assert.ok(teq1 && Math.abs(teq1.after! - teq1.before! - 10) < 1e-6, JSON.stringify(teq1));
    assert.match(draftForm(ws, block)!.formula, /\) \+ c$/);
  } finally {
    await k.close();
  }
});

test("RB7: a flow that reads a climate is shown for a world, and the kernel fills it in", async () => {
  const k = nodeKernel();
  try {
    const s = await Session.open(k.client, gmSeat(), scene.universe, [pack, json("packs/base-climate/pack.json")], k.scratch);
    const flow = "sse.base.world-climate";
    const doc = s.flowDoc(flow)!.doc;
    const ws = freshWorkspace();
    assert.equal(benchRef(scene, ws, flow), null, "without the flow's inputs nobody guesses a world");
    const bench = benchRef(scene, ws, flow, doc)!;
    assert.deepEqual(bench.ref.inputs, {});
    assert.deepEqual(bench.ref.world, { fixture: "Earth" }, "a sample system has no worlds in the kernel: Earth stands in");
    const real = benchRef({ ...scene, fixture: false }, ws, flow, doc)!;
    assert.equal(real.ref.world!.system, scene.system);
    ws.selection = TARN;
    assert.equal(benchRef({ ...scene, fixture: false }, ws, flow, doc)!.ref.world!.body, TARN, "the selected world");
    // A named fixture stands in for the world here: this kernel holds no system.
    const at = async (fixture: string) => {
      const r = await s.derive({ flow, inputs: {}, world: { fixture } });
      assert.ok(r.ok, r.ok ? "" : r.message);
      return r.values;
    };
    const earth = await at("Earth");
    assert.ok(Math.abs(earth["climate.world_mean_temperature"]!.value - 288) < 3);
    const rain = publishedText("climate.world_mean_rain", earth["climate.world_mean_rain"]!);
    assert.equal(rain.unit, "m a year");
    assert.ok(rain.value > 0.6 && rain.value < 1.5, String(rain.value));
    // Drafting the latitude moves the numbers read there, on the same world.
    draftParam(s, ws, flow, "place", "latitude", 80);
    const t = await tryDraft(s, ws, { flow, inputs: {}, world: { fixture: "Earth" } });
    assert.ok(t.ok, t.ok ? "" : t.message);
    const v = t.result.values.find((x) => x.flow === flow)!.values.find((x) => x.kind === "climate.latitude_mean_temperature")!;
    assert.ok(v.after! < v.before! - 20, "the far north is colder than the equator");
    const none = await s.derive({ flow, inputs: {} });
    assert.ok(!none.ok && /which world/.test(none.message));
  } finally {
    k.close?.();
  }
});

test("a flow that only tags may leave its empty lists out", () => {
  const pack = { format: "sse.pack/2", id: "a", version: "0.1.0", kind: [], kernel_range: "^0.1", licence: "x", provides: { flows: [{ format: "sse.flow/1", id: "f", version: "0.1.0", nodes: [] }] } } as unknown as PackDoc;
  assert.deepEqual(providerOf([pack], "f")?.doc.publishes, []);
  assert.deepEqual(flowColumns(providerOf([pack], "f")!.doc).flat().filter(Boolean), []);
});
