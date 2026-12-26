// Ground dug out and filled in, in the screens' terms: the tools' shapes, what a press says to the game master and to
// players, and one change as one Undo.
import { test } from "node:test";
import assert from "node:assert/strict";
import { commitGroundwork, GROUNDWORK, groundworkBack, nextGroundworkId, rockSays, spotSays, toolShape, type Groundwork } from "../src/groundworks.ts";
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
