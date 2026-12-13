// The Window from a moon (ERISE3, Alex 7 Dec 2026 "Earth from the Moon"): NAV carries no moons, so a moon is offered
// under its planet and asked of the kernel as the planet plus the moon's place round it, on the 3D chart's phase rule.
import { test } from "node:test";
import assert from "node:assert/strict";
import { moonOffset, windowFroms } from "../src/window.ts";
import type { SystemScene } from "../src/scene.ts";

const scene = {
  system: "u:x/sys:1",
  subjects: [
    { address: "s", kind: "star", label: "Sun", facts: [] },
    { address: "s/e", kind: "planet", label: "Earth", parent: "s", facts: [], orbit: { a_au: 1, phase_deg: 0 } },
    { address: "s/e/m", kind: "moon", label: "Moon", parent: "s/e", facts: [], orbit: { a_au: 0.00257, phase_deg: 90, period_s: 2360592, at_s: 0 } },
    { address: "s/j", kind: "planet", label: "Jupiter", parent: "s", facts: [], orbit: { a_au: 5.2, phase_deg: 0 } },
  ],
} as unknown as SystemScene;

test("moons are offered under their planet", () => {
  const f = windowFroms(scene, [
    { address: "s/e", label: "Earth" },
    { address: "s/j", label: "Jupiter" },
  ]);
  assert.deepEqual(
    f.map((x) => [x.address, x.label, x.planet ?? null]),
    [
      ["s/e", "Earth", null],
      ["s/e/m", "Moon, round Earth", "s/e"],
      ["s/j", "Jupiter", null],
    ],
  );
});

test("a moon's place turns at its own rate from its phase", () => {
  const a = moonOffset(scene, "s/e/m", 0)!;
  assert.ok(Math.abs(a[0]) < 1e-12 && Math.abs(a[1] - 0.00257) < 1e-12 && a[2] === 0);
  // A quarter of its period later it is a quarter turn on.
  const b = moonOffset(scene, "s/e/m", 2360592 / 4)!;
  assert.ok(Math.abs(b[0] + 0.00257) < 1e-9 && Math.abs(b[1]) < 1e-9, String(b));
  assert.equal(moonOffset(scene, "s/x", 0), null);
});
