// The tools that work under the ground: what each makes where it is pressed, and what is said of it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { caveNear, caveStretch, hollowMade, hollowSays, hollowShape, HOLLOW_START, isHollowTool, type CaveLine, type HollowMade } from "../src/hollows.ts";
import { DUG_FOR_M, dugFor, LANDING_MARK, type Groundwork } from "../src/groundworks.ts";
import { roundPose } from "../src/landing.ts";

const cave = (id: string, y: number, floor_m = 60): CaveLine => ({ id, points: [0, 100, 200].map((x) => ({ x, y, floor_m: floor_m - x / 100, half_m: 5, high_m: 8 })) });
const caves = [cave("a", 0), cave("b", 300, 40)];
const at = (x: number, y: number) => ({ x, y, z: 100 });
const made = (r: ReturnType<typeof hollowMade>): HollowMade => {
  assert.ok("points" in r, "why" in r ? r.why : "");
  return r;
};

test("the nearest cave is found by its walls, and only within reach", () => {
  const on = caveNear(caves, 150, 4, 0)!;
  assert.equal(on.cave.id, "a");
  assert.deepEqual([on.x, on.y, on.floor_m], [150, 0, 58.5]);
  assert.equal(caveNear(caves, 150, 6, 0), null);
  assert.equal(caveNear(caves, 150, 290, 10)!.cave.id, "b");
  assert.equal(caveNear([{ id: "room", points: [{ x: 9, y: 9, floor_m: 1, half_m: 4, high_m: 3 }] }], 12, 9, 0)!.x, 9, "a round room is a cave too");
});

test("a stretch follows the cave round its points and stops at its end", () => {
  assert.deepEqual(caveStretch(caveNear(caves, 100, 0, 0)!, 60).map((p) => p.x), [70, 100, 130]);
  assert.deepEqual(caveStretch(caveNear(caves, 190, 0, 0)!, 60).map((p) => p.x), [160, 190, 200]);
});

test("a tunnel goes in at the ground, runs deep, and goes on from a cave's floor where it meets one", () => {
  const size = { ...HOLLOW_START.tunnel, deep_m: 25 };
  assert.deepEqual(made(hollowMade("tunnel", [at(0, 50), at(60, 50)], caves, size)).points, [{ x: 0, y: 50, floor_m: 100 }, { x: 60, y: 50, floor_m: 75 }]);
  const into = made(hollowMade("tunnel", [at(100, 50), at(100, 2)], caves, size));
  assert.deepEqual(into.points[1], { x: 100, y: 0, floor_m: 59 });
  assert.match(into.says, /starts at the ground and ends in a cave/);
  assert.deepEqual(hollowMade("tunnel", [at(0, 50)], caves, size), { why: "" }, "one point is no tunnel yet");
});

test("two caves are joined floor to floor, and only caves are", () => {
  const j = made(hollowMade("join", [at(50, 10), at(50, 290)], caves, HOLLOW_START.join));
  assert.deepEqual(j.points, [{ x: 50, y: 0, floor_m: 59.5 }, { x: 50, y: 300, floor_m: 39.5 }]);
  assert.match((hollowMade("join", [at(50, 150)], caves, HOLLOW_START.join) as { why: string }).why, /Start on a cave/);
  assert.match((hollowMade("join", [at(50, 0), at(50, 150)], caves, HOLLOW_START.join) as { why: string }).why, /second place/);
});

test("widening needs a cave and more room than it has", () => {
  const w = made(hollowMade("widen", [at(100, 0)], caves, { wide_m: 16, high_m: 10, deep_m: 40 }));
  assert.deepEqual([w.points.map((p) => p.x), w.half_m, w.high_m], [[80, 100, 120], 8, 10]);
  assert.deepEqual(w.was, { half_m: 5, high_m: 8 }, "what was there is no rock to dig");
  assert.match((hollowMade("widen", [at(100, 0)], caves, { wide_m: 8, high_m: 6, deep_m: 40 }) as { why: string }).why, /10 m wide and 8 m high there already/);
  assert.match((hollowMade("widen", [at(100, 150)], caves, HOLLOW_START.widen) as { why: string }).why, /No cave/);
});

test("a shaft comes down on the cave under it, straight from where it is pressed; a room sits on the cave's floor", () => {
  const s = made(hollowMade("shaft", [at(150, 3)], caves, HOLLOW_START.shaft));
  assert.deepEqual([s.points, s.high_m, s.open], [[{ x: 150, y: 3, floor_m: 58.5 }], 41.5, true]);
  assert.equal(made(hollowMade("shaft", [at(150, 150)], caves, HOLLOW_START.shaft)).points[0]!.floor_m, 70);
  assert.deepEqual(made(hollowMade("chamber", [at(150, 3)], caves, HOLLOW_START.chamber)).points, [{ x: 150, y: 0, floor_m: 58.5 }]);
});

test("it is kept as a groundwork that digs nothing at the surface", () => {
  const shape = hollowShape(made(hollowMade("shaft", [at(150, 3)], caves, HOLLOW_START.shaft)), (x, y) => ({ lat: y, lon: x }));
  assert.deepEqual(shape, { line: [[3, 150]], half_width_m: 3, side_m: 0, change: { to_m: [58.5] }, only: "dig", under: { high_m: 41.5, open: true } });
});

test("the game master reads what it is; players told it is natural hear only of a cave", () => {
  const w: Groundwork = { groundwork: "w/groundwork:a", world: "w", id: "a", artificial: true, kind: "tunnel", name: "Adit 2", natural: "The Gullet", shape: { line: [[0, 0], [0, 1]], half_width_m: 2.5, side_m: 0, change: { to_m: [60, 60] }, only: "dig", under: { high_m: 4 } } };
  const gm = hollowSays(w, 3, 40);
  assert.equal(gm.title, "Artificial: a tunnel, 5 m wide");
  assert.deepEqual(gm.lines, ["Adit 2.", "Players are told it is a natural feature, The Gullet.", "Its floor is 40 m under the ground here, and it is 4 m high."]);
  assert.equal(gm.work, 3);
  const { kind: _kind, natural: _natural, ...told } = { ...w, artificial: false, name: "The Gullet" };
  const player = hollowSays(told, 0, 40);
  assert.equal(player.title, "The Gullet");
  assert.doesNotMatch(JSON.stringify(player), /rtificial|Adit|tunnel/);
});

test("the tools are told apart from those that shape the ground, and players are sent how far down the game master stands", () => {
  assert.ok(isHollowTool("shaft") && !isHollowTool("dig"));
  const pose = { x_m: 1, y_m: 2, yaw: 0, pitch: 0, drone: false };
  assert.deepEqual(roundPose({ ...pose, below_m: 40 }), { ...pose, below_m: 40 });
  assert.deepEqual(roundPose(pose), pose);
});

test("what is dug is taken to be for the cave it goes on from, or for a secret close by, and else for nothing", () => {
  const R = 1e6;
  const m = 180 / Math.PI / R;
  const tunnel = (y: number, from: number, to: number) => ({ line: [[y * m, from * m], [y * m, to * m]] as [number, number][], half_width_m: 5, side_m: 0, change: { to_m: [0, 0] }, only: "dig" as const, under: { high_m: 4 } });
  const work = (y: number, made_for?: string, kind = "tunnel") => ({ shape: tunnel(y, -100, 100), kind, ...(made_for ? { made_for } : {}) });
  const at = (id: string, y: number, gm_only = true) => ({ id, lat_deg: y * m, lon_deg: 0, ...(gm_only ? { gm_only } : {}) });
  const dig = tunnel(0, -50, 50);
  assert.equal(dugFor(dig, R, [work(8, "mine")], [at("wreck", 10)]), "mine", "their walls meet");
  assert.equal(dugFor(dig, R, [work(12, "mine")], []), undefined, "two metres of rock between them");
  const across = { ...dig, line: [[-300 * m, 0], [300 * m, 0]] as [number, number][] };
  assert.equal(dugFor(across, R, [work(0, "mine")], []), "mine", "it crosses");
  assert.equal(dugFor(dig, R, [work(0, "ship", LANDING_MARK)], []), undefined, "a landing's mark is wide and is nobody's cave");
  assert.equal(dugFor(dig, R, [work(0)], [at("far", 150), at("near", -90), at("known", 6, false)]), "near");
  assert.equal(dugFor(dig, R, [], [at("known", 6, false), at("away", 5 + DUG_FOR_M + 1)]), undefined);
});
