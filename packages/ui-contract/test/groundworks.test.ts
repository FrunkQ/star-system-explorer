// Ground dug out and filled in, in the screens' terms: the tools' shapes, what a press says to the game master and to
// players, and one change as one Undo.
import { test } from "node:test";
import assert from "node:assert/strict";
import { bowed, commitGroundwork, commitGroundworks, LANDING_MARK, damSays, damShape, floodSays, GROUNDWORK, groundworkBack, lakeSide, madeGround, oneWork, nextGroundworkId, rockSays, spotSays, toolShape, type Dam, type Groundwork } from "../src/groundworks.ts";
import { redoEdit, undoEdit } from "../src/edit.ts";
import type { AppliedEdit, Workspace } from "../src/view.ts";
import type { ViewSession } from "../src/session.ts";

const p = (lat: number, lon: number, z: number) => ({ lat, lon, z });
const work = (id: string, more: Partial<Groundwork> = {}): Groundwork => ({ groundwork: `w/body:1/groundwork:${id}`, world: "w/body:1", id, shape: toolShape("dig", [p(1, 2, 30)], 40, 5)!, artificial: true, ...more });

test("a cut falls all the way along, a bank is level, and neither needs more than its line", () => {
  const line = [p(0, 0, 100), p(0, 0.01, 130), p(0, 0.02, 90)];
  assert.deepEqual(toolShape("cut", line, 20, 10)?.change, { to_m: [90, 90, 80] });
  assert.equal(toolShape("cut", line, 20, 10)?.only, "dig");
  assert.deepEqual(toolShape("bank", line, 20, 10)?.change, { to_m: [110, 110, 110] });
  assert.equal(toolShape("cut", line.slice(0, 1), 20, 10), null, "a line needs two points");
  assert.deepEqual(toolShape("dig", line.slice(0, 1), 20, 10)?.change, { by_m: -10 });
  assert.deepEqual(toolShape("level", line.slice(0, 1), 20, 0)?.change, { to_m: [100] });
  assert.equal(toolShape("raise", [], 20, 10), null);
});

test("loose ground holds a dug side: nowhere steeper than about 40 degrees", () => {
  const s = toolShape("dig", [p(0, 0, 0)], 20, 10)!;
  assert.ok((1.5 * 10) / s.side_m < Math.tan((41 * Math.PI) / 180));
});

test("a new work is laid after all that stand", () => {
  assert.equal(nextGroundworkId([]), "ground-1");
  assert.equal(nextGroundworkId([{ id: "ground-7" }, { id: "dam" }, { id: "ground-2" }]), "ground-8");
});

test("a press says artificial, dug out or filled in, by where it is pressed", () => {
  const works = [work("a", { name: "Trench" }), work("b")];
  const dug = spotSays(works, [{ work: 0, by_m: -5 }], { now_m: 25, was_m: 30 });
  assert.equal(dug.title, "Artificial: dug out, 5 m");
  assert.ok(dug.lines.some((l) => l.includes("Trench")));
  assert.equal(dug.work, 0);
  assert.equal(spotSays(works, [{ work: 0, by_m: -5 }, { work: 1, by_m: 12 }], { now_m: 37, was_m: 30 }).title, "Artificial: filled in, 7 m");
  assert.equal(spotSays(works, [], { now_m: 30, was_m: 30 }).title, "Natural ground");
  assert.equal(spotSays(works, [{ work: 0, by_m: -0.01 }], { now_m: 30, was_m: 30 }).title, "Natural ground", "the fade at its edge is not a work");
});

test("passed off as natural: players read a natural feature, the game master the truth", () => {
  const did = [{ work: 0, by_m: -40 }];
  const at = { now_m: -10, was_m: 30, sea: true };
  const gm = spotSays([work("a", { name: "Quarry", natural: "Old Hollow" })], did, at);
  assert.equal(gm.title, "Artificial: dug out, 40 m");
  assert.ok(gm.lines.some((l) => l.includes("Players are told it is a natural feature, Old Hollow")));
  // What the record tells players of it: no maker, its natural name, not artificial.
  const told = spotSays([work("a", { name: "Old Hollow", artificial: false })], did, at);
  assert.equal(told.title, "Old Hollow");
  assert.equal(told.work, undefined);
  assert.doesNotMatch(JSON.stringify(told), /rtificial|dug|was/);
});

test("rock moved reads as a person would say it", () => {
  assert.equal(rockSays(12345, 0), "digs out 12,000 m³");
  assert.equal(rockSays(0, 0), "moves no ground");
  assert.match(rockSays(100, 3.2e9), /digs out 100 m³, fills in 3\.2 km³/);
});

test("keeping a work is one Undo, and its Undo takes it away, never dated before it", async () => {
  const sent: Record<string, unknown>[] = [];
  const undo: AppliedEdit[] = [];
  const session = { send: async (i: { ask: Record<string, unknown> }) => (sent.push(i.ask), { status: "applied", event_id: `e${sent.length}` }) } as unknown as ViewSession;
  const ws = { noteApplied: (e: AppliedEdit) => undo.push(e) } as unknown as Workspace;
  const now = { world: "w/body:1", id: "ground-1", shape: work("x").shape };
  await commitGroundwork(session, ws, null, now, 5000);
  assert.equal(undo.length, 1);
  assert.equal(undo[0]!.field, GROUNDWORK);
  assert.deepEqual(groundworkBack(undo[0]!, 100).ask, { world: "w/body:1", id: "ground-1", withdraw: true, at_s: 5000 });
  // Redo is the Undo's own reverse: the work comes back as it was made.
  const e = undo[0]!;
  const redo = groundworkBack({ ...e, before: e.after, after: e.before }, 9000).ask as Record<string, unknown>;
  assert.deepEqual(redo.shape, now.shape);
  assert.equal(redo.at_s, 9000);
  // Passing it off and back is a change of its own.
  await commitGroundwork(session, ws, work("ground-1"), { ...now, natural: "" }, 6000);
  assert.equal(sent[1]!.natural, "");
  assert.equal("natural" in (groundworkBack(undo[1]!, 0).ask as object), false);
});

test("a pit's benches are one work: one mark on the map, said once, and undone with the deed they belong to", async () => {
  const bench = (id: string, wide: number, more: Partial<Groundwork> = {}) => work(id, { name: "Deep Cut mine pit", kind: "mine pit", shape: toolShape("dig", [p(1, 2, 30)], wide, 15)!, ...more });
  const pit = [bench("ground-1", 200), bench("ground-2", 150)];
  const other = work("ground-3", { kind: "mine pit", name: "Old pit", shape: toolShape("dig", [p(1.1, 2, 30)], 40, 5)! });
  assert.ok(oneWork(pit[0]!, pit[1]!) && !oneWork(pit[0]!, other) && !oneWork(work("a"), work("b")));
  const marks = madeGround([...pit, other, work("ground-4"), bench("ground-5", 30, { artificial: false })]);
  assert.deepEqual(marks.map((m) => [m.name, m.kind, m.lat_deg]), [["Deep Cut mine pit", "mine pit, artificial", 1], ["Old pit", "mine pit, artificial", 1.1]]);
  const says = spotSays(pit, [{ work: 0, by_m: -15 }, { work: 1, by_m: -15 }], { now_m: 0, was_m: 30 });
  assert.equal(says.lines.filter((l) => /Deep Cut/.test(l)).length, 1);

  const sent: string[] = [];
  const session = { send: async (i: { kind: string; op?: string; ask?: { id: string; withdraw?: boolean } }) => (sent.push(i.ask ? `${i.ask.id} ${i.ask.withdraw ? "gone" : "made"}` : i.kind), { status: "applied", event_id: `e${sent.length}` }) } as unknown as ViewSession;
  const ws = { undo: [] as AppliedEdit[], redo: [] as AppliedEdit[], noteApplied: (e: AppliedEdit, as = "edit") => void (as === "undo" ? ws.redo : ws.undo).push(e) };
  ws.noteApplied({ address: "w/body:1/site:@1", field: "presence", before: { value: null, display: "" }, after: { value: ["w/body:1/site:@1"], display: "" }, event_id: "e" });
  for (const g of pit) await commitGroundwork(session, ws, null, { world: g.world, id: g.id, shape: g.shape }, 5000, true);
  await commitGroundwork(session, ws, null, { world: other.world, id: other.id, shape: other.shape }, 5000);
  sent.length = 0;
  await undoEdit(session, ws as unknown as Workspace);
  assert.deepEqual(sent, ["ground-3 gone"], "a work of its own goes alone");
  await undoEdit(session, ws as unknown as Workspace);
  assert.deepEqual(sent.slice(1), ["ground-2 gone", "ground-1 gone", "withdraw"]);
  await redoEdit(session, ws as unknown as Workspace);
  assert.deepEqual(sent.slice(4), ["restore", "ground-1 made", "ground-2 made"]);
  assert.equal(ws.redo.length, 1);
});

test("a landing's mark is several works written at once, and one Undo takes them all away; one that was refused is not among them", async () => {
  const sent: string[] = [];
  const session = {
    send: async (i: { ask?: { id: string; withdraw?: boolean } }) => (sent.push(`${i.ask!.id} ${i.ask!.withdraw ? "gone" : "made"}`), i.ask!.id === "ground-1" ? { status: "refused", reason: "no" } : { status: "applied", event_id: `e${sent.length}` }),
  } as unknown as ViewSession;
  const ws = { undo: [] as AppliedEdit[], redo: [] as AppliedEdit[], noteApplied: (e: AppliedEdit, as = "edit") => void (as === "undo" ? ws.redo : ws.undo).push(e) };
  const drafts = ["ground-1", "ground-2", "ground-3"].map((id) => ({ world: "w/body:1", id, shape: toolShape("dig", [p(1, 2, 30)], 40, 5)!, kind: LANDING_MARK }));
  assert.deepEqual((await commitGroundworks(session, ws, drafts, 5000)).map((d) => d.id), ["ground-2", "ground-3"]);
  assert.deepEqual(ws.undo.map((e) => !!e.joined), [false, true]);
  sent.length = 0;
  await undoEdit(session, ws as unknown as Workspace);
  assert.deepEqual(sent, ["ground-3 gone", "ground-2 gone"]);
  assert.equal(ws.undo.length, 0);
});

/** A straight wall 200 m long running north on the equator of a world 6000 km in radius, its lake to the east. */
const R = 6e6;
const north = 200 / R / (Math.PI / 180);
const dam: Dam = {
  wall: [[0, 10], [north, 10]],
  length_m: 200,
  crest_m: 160,
  foot_m: 100,
  foot: [north / 2, 10],
  river: { flow_m3_s: 50 },
  lake: { level_m: 157, spills: false, runs_on: false, area_m2: 5e5, volume_m3: 1e7, deepest_m: 57, reaches_m: 2400, middle: [0, 10], cell_m: 20, rows: [[2, 1, 30], [3, 1, 120], [4, 2, 90]], holds: { filling_time_s: 2e5, foot_pressure_pa: 5e5, push_n_m: 1e7, fall_w: 2e7 } },
};

test("a dam bows toward its lake whichever way its wall is written", () => {
  const back: Dam = { ...dam, wall: [dam.wall[1]!, dam.wall[0]!] };
  assert.equal(lakeSide(dam, R), -1);
  assert.equal(lakeSide(back, R), 1);
  for (const d of [dam, back]) {
    const w = bowed(d, R);
    assert.deepEqual(w[0], d.wall[0]);
    const mid = w[Math.floor(w.length / 2)]!;
    const east_m = (mid[1] - 10) * (Math.PI / 180) * R;
    assert.ok(east_m > 25 && east_m < 40, `${east_m} m toward the lake`);
  }
});

test("a dam is kept as a wall filled up to its top, and says what it holds", () => {
  const s = damShape(dam);
  assert.deepEqual([s.change, s.only, s.freeboard_m], [{ to_m: [160] }, "fill", 3]);
  assert.equal(damSays(dam), "A wall 60 m high and 200 m long holds back a lake 57 m deep at the wall, 2.4 km long, 0.5 km². The river would take 2.3 days to fill it.");
  assert.match(damSays({ ...dam, lake: { ...dam.lake!, spills: true, runs_on: true } }, "methane"), /lake of methane 57 m deep.*more than 2\.4 km.*finds a gap/);
  assert.match(damSays({ ...dam, lake: undefined }), /holds nothing back/);
  const said = spotSays([work("ground-1", { shape: s, name: "Heron Dam" })], [{ work: 0, by_m: 42 }], { now_m: 160, was_m: 118 });
  assert.equal(said.title, "Artificial: a dam, 42 m high here");
  assert.ok(said.lines.some((l) => l.includes("Heron Dam")));
});

test("what a work is for is said to the game master", () => {
  const w = work("a", { kind: "spoil tip", name: "Tip 2" });
  assert.ok(spotSays([w], [{ work: 0, by_m: 9 }], { now_m: 39, was_m: 30 }).lines.some((l) => l.startsWith("Tip 2 (spoil tip)")));
});

test("a flood says when the lake tops the wall, how much goes over, and what it does to each place", () => {
  const dam: Dam = {
    wall: [[0, 0], [0, 0.01]], length_m: 400, crest_m: 160, foot_m: 100, foot: [0, 0.005],
    flood: {
      land_m2: 1e9, over_m3_s: 2439, over_deep_m: 2.27, over_after_s: 4 * 60 * 60, break_m3_s: 78000,
      spill: { cuts: [], places: [{ level_m: 90, deep_m: 2.5, after_s: 12 * 60 }, { level_m: 90, deep_m: 0, after_s: 14 * 60 }, null] },
      breaks: { cuts: [], places: [{ level_m: 110, deep_m: 22, after_s: 2 * 60 }, null, null] },
    },
  };
  assert.deepEqual(floodSays(dam, "spill", ["Greta Base", "landing zone", "radio tower"]), [
    "The lake tops the wall 4 hours after the rain starts. 2,400 m³ a second goes over it, 2.3 m deep.",
    "Greta Base: 2.5 m under water, 12 minutes later.",
    "Dry: landing zone.",
  ]);
  assert.deepEqual(floodSays(dam, "break", ["Greta Base"]), ["The wall gives way: 78,000 m³ a second at once.", "Greta Base: 22 m under water, 2 minutes later."]);
  assert.deepEqual(floodSays({ ...dam, flood: { ...dam.flood!, spill: undefined } }, "spill", []), ["The lake holds this rain: none goes over the wall."]);
  assert.deepEqual(floodSays({ ...dam, flood: undefined }, "spill", []), []);
});

test("a press on the lake a dam holds says the lake, not the bed under it", () => {
  const s = { line: [[0, 0], [0, 0.01]] as [number, number][], half_width_m: 4, edge_m: 1, crest_m: 160, freeboard_m: 3 };
  const at = { now_m: 118, was_m: 118, sea: true, lake: { work: 0, level_m: 157 } };
  const gm = spotSays([work("ground-1", { shape: s, name: "Heron Dam" })], [], at);
  assert.equal(gm.title, "Artificial: a lake, 39 m deep here");
  assert.deepEqual(gm.lines, ["Held back by Heron Dam.", "Its surface is 157 m above sea level."]);
  assert.equal(gm.work, 0, "the dam's own controls are reached from its lake");
  const told = spotSays([work("ground-1", { shape: s, artificial: false })], [], at);
  assert.equal(told.title, "A lake, 39 m deep here");
  assert.equal(told.work, undefined);
  assert.equal(spotSays([work("ground-1", { shape: s })], [], { ...at, lake: { work: 0, level_m: 110 } }).title, "Natural ground", "dry ground above the lake is ground");
});
