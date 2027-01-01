import { test } from "node:test";
import assert from "node:assert/strict";
import { orbitLoop, orbitWay } from "../src/orbit-way.ts";

const near = (a: readonly number[], b: readonly number[]) => a.forEach((x, i) => assert.ok(Math.abs(x - b[i]!) < 1e-9, `${a} is not ${b}`));

test("a moon of a world on its side is drawn going over and under it", () => {
  // At x, moving straight up: its orbit stands on edge.
  const o = { phase_deg: 77, r_m: [4e8, 0, 0] as [number, number, number], v_m_s: [0, 0, 3600] as [number, number, number], period_s: 1000, at_s: 50 };
  near(orbitWay(o, 50), [1, 0, 0]);
  near(orbitWay(o, 300), [0, 0, 1]);
  near(orbitWay(o, 800), [0, 0, -1]);
  const ring = orbitLoop(o, 8);
  near(ring[0]!, ring[8]!);
  for (const p of ring) assert.ok(Math.abs(p[1]) < 1e-9);
});

test("one that goes backwards runs on backwards", () => {
  const o = { phase_deg: 0, r_m: [4e8, 0, 0] as [number, number, number], v_m_s: [0, -900, 0] as [number, number, number], period_s: 1000, at_s: 0 };
  near(orbitWay(o, 250), [0, -1, 0]);
});

test("with no place by date it keeps its phase, flat", () => {
  near(orbitWay({ phase_deg: 90 }), [0, 1, 0]);
  near(orbitWay({ phase_deg: 0, period_s: 1000, at_s: 0 }, 250), [0, 1, 0]);
});
