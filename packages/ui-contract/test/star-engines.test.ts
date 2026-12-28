import assert from "node:assert/strict";
import { test } from "node:test";
import { apartDrawing, engineOf, neighboursChange, newEngine, pathsOnMap, readStarEngines, withEngine, type PathPoint } from "../src/star-engines.ts";

const point = (t_myr: number, apart: [number, number, number]): PathPoint => ({ t_myr, free_here: [t_myr, 0, 0], pushed_here: [t_myr + apart[0], apart[1], apart[2]], apart, apart_pc: Math.hypot(...apart), faster_kms: 0 });

test("an engine written into a design leaves the rest of the design alone", () => {
  const design = { look: "gold", form: { type: "shkadov-thruster", settings: { coverage: 60, panels: 8 }, tilt: 3 } };
  const e = engineOf(design)!;
  assert.equal(e.form.settings.coverage, 60);
  const to = withEngine(e.design, { ...e.form, settings: { ...e.form.settings, coverage: 90 }, runs: { from_s: 5, off: false } });
  assert.deepEqual(to, { look: "gold", form: { type: "shkadov-thruster", settings: { coverage: 90, panels: 8 }, tilt: 3, runs: { from_s: 5 } } });
  assert.equal(engineOf({ form: { type: "soletta" } }), null);
  assert.equal(engineOf({ design: "lab" }), null);
  assert.equal(newEngine("caplan-thruster", 7).settings.mass_flow_kg_s, 1e14);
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
  assert.deepEqual(d.points[1], { across: 0.8, up: 0.6, t_myr: 1 });
  assert.deepEqual(apartDrawing([point(0, [0, 0, 0])]).points[0], { across: 0, up: 0, t_myr: 0 });
});

test("neighbours are told apart by address", () => {
  const n = (a: string) => ({ address: a, distance_pc: 1 });
  assert.deepEqual(neighboursChange({ free: [n("a"), n("b")], pushed: [n("b"), n("c")] }), { left: [n("a")], met: [n("c")], kept: 1 });
});
