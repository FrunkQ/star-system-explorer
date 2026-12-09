// The rest of the system in True (Alex, 7 Dec 2026: from the Moon "i cant see teh earth"; "all system can be there").
// A frame lays out only its centre and what circles it; system-3d bodies.ts `restOfSystem` places every other body at
// its true place from the centre, in the frame's display units, so Earth hangs about 2 degrees across over the Moon.
import { test } from "node:test";
import assert from "node:assert/strict";
import { CENTRE_DRAWN, layout, layoutReal, restOfSystem, type Body3D } from "../../packages/views/system-3d/src/bodies.ts";

const AU = 1.495978707e11;
const body = (id: string, parent: string | null, a_m: number | null, phase_deg: number, radius_m: number, extra: Partial<Body3D> = {}): Body3D => ({ id, parent, name: id, a_m, phase_deg, phase_known: true, mark: null, radius_m, ...extra });
const sol = [
  body("sun", null, null, 0, 6.957e8, { star: true }),
  body("venus", "sun", 0.723 * AU, 200, 6.0518e6),
  body("earth", "sun", AU, 30, 6.371e6),
  body("moon", "earth", 3.844e8, 120, 1.7374e6),
  body("mars", "sun", 1.524 * AU, 90, 3.3895e6),
  body("phobos", "mars", 9.376e6, 10, 1.1e4),
];
const deg = (rad: number) => (rad * 180) / Math.PI;

test("from the Moon (Readable), Earth is where it truly is and about 2 degrees across", () => {
  const lay = layout(sol, "moon")!;
  const rest = restOfSystem(sol, lay, false);
  const ids = rest.map((r) => r.b.id).sort();
  // Everything else in the system, star and all: the Moon frame lays out only the Moon.
  assert.deepEqual(ids, ["earth", "mars", "phobos", "sun", "venus"]);
  const earth = rest.find((r) => r.b.id === "earth")!;
  const d = Math.hypot(...earth.local);
  // In units where the Moon is CENTRE_DRAWN across its true radius: Earth's distance in Moon radii.
  assert.ok(Math.abs((d * 1.7374e6) / CENTRE_DRAWN / 3.844e8 - 1) < 1e-9, `${d}`);
  // Angular diameter seen from the Moon's centre: 2 atan(R/d), about 1.9 degrees (the Moon from Earth is about 0.5).
  const across = deg(2 * Math.atan(earth.radius / d));
  assert.ok(across > 1.85 && across < 1.95, `${across}`);
  // Opposite the Moon's own place round Earth.
  const t = (120 * Math.PI) / 180;
  assert.ok(Math.abs(earth.local[0] / d + Math.cos(t)) < 1e-9 && Math.abs(earth.local[1] / d + Math.sin(t)) < 1e-9);
  // The Sun is about half a degree across from there too.
  const sun = rest.find((r) => r.b.id === "sun")!;
  const sunAcross = deg(2 * Math.atan(sun.radius / Math.hypot(...sun.local)));
  assert.ok(sunAcross > 0.52 && sunAcross < 0.54, `${sunAcross}`);
});

test("from Earth (Readable) the Moon stays the frame's; the Sun, planets and their moons are the rest", () => {
  const lay = layout(sol, "earth")!;
  const ids = restOfSystem(sol, lay, false).map((r) => r.b.id).sort();
  assert.deepEqual(ids, ["mars", "phobos", "sun", "venus"]);
});

test("from the star, Readable leaves moons with their log-placed planets; Real draws them at their true places", () => {
  assert.deepEqual(restOfSystem(sol, layout(sol, "sun")!, false), []);
  const lay = layoutReal(sol, "sun")!;
  const rest = restOfSystem(sol, lay, true);
  assert.deepEqual(rest.map((r) => r.b.id).sort(), ["moon", "phobos"]);
  // Real: the Moon sits beside Earth's node, 384,400 km off on Real's own scale.
  const moon = rest.find((r) => r.b.id === "moon")!;
  const earth = lay.nodes.find((n) => n.id === "earth")!;
  const gap = Math.hypot(moon.local[0] - earth.local[0], moon.local[1] - earth.local[1], moon.local[2] - earth.local[2]);
  assert.ok(Math.abs(gap / lay.dist(3.844e8) - 1) < 1e-6, `${gap}`);
  assert.ok(Math.abs(moon.radius / lay.dist(1.7374e6) - 1) < 1e-9);
});

test("a world with no moons in Real is drawn at Readable's centre size, not ten units a metre", () => {
  const lay = layoutReal(sol, "moon")!;
  assert.ok(Math.abs(lay.dist(1.7374e6) - CENTRE_DRAWN) < 1e-12, `${lay.dist(1.7374e6)}`);
  const earth = restOfSystem(sol, lay, true).find((r) => r.b.id === "earth")!;
  const across = deg(2 * Math.atan(earth.radius / Math.hypot(...earth.local)));
  assert.ok(across > 1.85 && across < 1.95, `${across}`);
});

test("a body whose place is spread for display is left out, and so is what circles it", () => {
  const spread = sol.map((b) => (b.id === "mars" ? { ...b, phase_known: false } : b));
  const ids = restOfSystem(spread, layout(spread, "moon")!, false).map((r) => r.b.id).sort();
  assert.deepEqual(ids, ["earth", "sun", "venus"]);
});
