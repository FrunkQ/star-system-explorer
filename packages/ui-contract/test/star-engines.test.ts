import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { apartDrawing, engineOf, neighboursChange, newEngine, pathsOnMap, readStarEngines, STAR_ENGINES, type PathPoint } from "../src/star-engines.ts";

const point = (at_s: number, apart: [number, number, number]): PathPoint => ({ at_s, free_here: [at_s, 0, 0], pushed_here: [at_s + apart[0], apart[1], apart[2]], apart, apart_pc: Math.hypot(...apart), faster_kms: 0 });

test("an engine is read out of a design, and nothing else is", () => {
  const e = engineOf({ look: "gold", form: { type: "shkadov-thruster", settings: { coverage: 60, note: "x" }, runs: { from_s: "5" } } })!;
  assert.deepEqual(e, { type: "shkadov-thruster", settings: { coverage: 60 }, runs: { from_s: "5" } });
  assert.equal(engineOf({ form: { type: "soletta" } }), null);
  assert.equal(engineOf({ design: "lab" }), null);
  assert.equal(newEngine("caplan-thruster", "7").runs.from_s, "7");
});

test("the engines' names and starting figures are the ships pack's, which draws their shapes", () => {
  const pack = JSON.parse(readFileSync(new URL("../../../packs/base-ships/pack.json", import.meta.url), "utf8"));
  const kinds = pack.provides.other.built_forms.types as { id: string; name: string; settings: { id: string; v: number }[] }[];
  for (const e of STAR_ENGINES) {
    const k = kinds.find((x) => x.id === e.type)!;
    assert.equal(e.name, k.name);
    for (const [id, v] of Object.entries(e.start)) assert.equal(v, k.settings.find((x) => x.id === id)?.v, `${e.type} ${id}`);
  }
});

test("both paths go round the centre system in the map's own unit", () => {
  const r = readStarEngines({ system: "u:a/sys:1", engines: [], path: [point(0, [0, 0, 0]), point(1, [0, 2, 0])] } as never)!;
  const m = pathsOnMap(r, { x: 10, y: 0, z: 0 }, "pc")!;
  assert.deepEqual(m.free[1], { x: 11, y: 0, z: 0 });
  assert.deepEqual(m.pushed[1], { x: 11, y: 2, z: 0 });
  assert.equal(pathsOnMap(r, { x: 0, y: 0, z: 0 }, "furlong"), null);
});

test("the drawing of what the engine did fills its reach, and a push of nothing stays at the middle", () => {
  const d = apartDrawing([point(0, [0, 0, 0]), point(1, [3, 4, 9])]);
  assert.equal(d.reach_pc, 5);
  assert.deepEqual(d.points[1], { across: 0.8, up: 0.6, at_s: 1 });
  assert.deepEqual(apartDrawing([point(0, [0, 0, 0])]).points[0], { across: 0, up: 0, at_s: 0 });
});

test("neighbours are told apart by address", () => {
  const n = (a: string) => ({ address: a, distance_pc: 1 });
  assert.deepEqual(neighboursChange({ free: [n("a"), n("b")], pushed: [n("b"), n("c")] }), { left: [n("a")], met: [n("c")], kept: 1 });
});
