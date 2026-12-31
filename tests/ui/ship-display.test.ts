// The ship's display for a whole flight (RG2), its pure half: what it says at each moment, from the kernel's own replies.
import { test } from "node:test";
import assert from "node:assert/strict";
import { SHIP_DISPLAY, chartedOnly, screenFor, type AscentPlan, type AscentSample, type FlightFiguresRead } from "../../packages/ui-contract/src/index.ts";
import { behindWorld, climbFrame, climbGates, climbLens, climbOf } from "../../packages/views/ship-display/src/climb.ts";
import { LIGHT_YEAR_M, cruiseFrame, cruiseGates, cruiseLens, orbitFrame, starFrame, starGates, wayOf } from "../../packages/views/ship-display/src/cruise.ts";
import { eyeOf, tube } from "../../packages/views/ship-display/src/tube.ts";

const YEAR = 365.25 * 86400;
const dist = (a: readonly number[], b: readonly number[]) => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!);

/** An invented climb: two stages, straight up then over, in orbit at 400 s. */
function plan(): AscentPlan {
  const telemetry: AscentSample[] = [];
  for (let t = -5; t <= 460; t += 5) {
    const f = Math.min(1, Math.max(0, t) / 400);
    telemetry.push({ t_s: t, altitude_m: 200e3 * f * (2 - f), speed_m_s: 7400 * f, vertical_m_s: 1000 * (1 - f), downrange_km: 1500 * f * f, orbit_speed_m_s: 400 + 7400 * f, accel_g: 1 + f, pitch_deg: 90 * (1 - f), mass_kg: t < 150 ? 1e6 - 4000 * Math.max(0, t) : 3e5 - 500 * (t - 150), q_pa: 1000, mach: 1, air_pa: 0, stage: t < 150 ? 0 : 1, engines: 5, thrust: 1, jet_m: 1, jet_deg: 1, phase: "climb" });
  }
  const stage = (name: string, propellant_kg: number) => ({ name, dry_kg: 1e4, propellant_kg, engines: [], length_m: 30, width_m: 8 });
  return {
    body: "Earth", label: "", mass_kg: 1e6, gravity_m_s2: 9.8, radius_m: 6.371e6, spin_m_s: 400, heading_deg: 90, hazards: [], verdict: "orbit", site: {}, air_at_pad: {},
    rocket: { name: "Two", stages: [stage("One", 6e5), stage("Two", 2e5)], payload_kg: 1e4, length_m: 60, width_m: 8 },
    ascent: {
      telemetry, dropped: [{ stage: 0, name: "One", t_s: 150, let_go: {}, track: [] }],
      events: [["ignition", -5], ["release", 0], ["max-q", 70], ["staging", 150], ["lit", 152], ["orbit", 400]].map(([kind, t_s]) => ({ kind, t_s, text: String(kind) })),
      outcome: { target_m: 200e3, orbit_speed_m_s: 7800, max_q_pa: 3e4, peak_g: 2, highest_m: 200e3 },
    },
  } as unknown as AscentPlan;
}

test("on the way up it says the speed still needed, the next step and how long to orbit, and counts to lift-off before it", () => {
  const c = climbOf(plan());
  assert.equal(climbFrame(c, "Two", -4).phase, "pad");
  assert.match(climbFrame(c, "Two", -4).clock, /LIFT-OFF IN 0:04/);
  const f = climbFrame(c, "Two", 100, "Earth");
  assert.equal(f.phase, "climb");
  assert.equal(f.clock, "ORBIT IN 5:00");
  assert.equal(f.next?.says, "STAGE IN");
  assert.equal(f.next?.in, "0:50");
  assert.match(f.left!.under[0]!.says, /STILL NEEDS 5\.55 km\/s/);
  assert.equal(f.left!.marks[0]!.v, 7800);
  // 100 s at 4 t a second of its 600 t: a third left, and it says that it is an estimate.
  const fuel = f.bars.find((b) => b.id === "stage")!;
  assert.ok(Math.abs(fuel.v - 1 / 3) < 0.01, String(fuel.v));
  assert.match(fuel.text!, /EST$/);
  assert.equal(climbFrame(c, "Two", 420).phase, "orbit");
  assert.equal(climbFrame(c, "Two", 420).clock, "ORBIT MADE");
});

test("falling back is an alert, from the figures of the moment alone", () => {
  const p = plan();
  p.ascent.telemetry = p.ascent.telemetry.map((s) => (s.t_s > 200 ? { ...s, vertical_m_s: -200, orbit_speed_m_s: 4000 } : s));
  const c = climbOf(p);
  assert.deepEqual(climbFrame(c, "Two", 100).alarms, []);
  assert.equal(climbFrame(c, "Two", 300).alarms[0]?.level, "danger");
});

test("the diamonds up stand on the real path ahead, in order, and end at orbit", () => {
  const c = climbOf(plan());
  for (const t of [0, 30, 150, 390]) {
    const g = climbGates(c, t, 5);
    assert.ok(g.length >= 1, `none at ${t}`);
    assert.ok(g.every((x, i) => x.t_s >= t && (!i || x.t_s >= g[i - 1]!.t_s)));
    assert.equal(g[g.length - 1]!.t_s, 400);
  }
  // A gate stays where it is as the craft comes up to it.
  const [a, b] = [climbGates(c, 30, 5), climbGates(c, 33, 5)];
  assert.ok(a.some((x) => b.some((y) => Math.abs(x.t_s - y.t_s) < 0.01)));
  // The eye looks up on the pad, and the way ahead is in its picture.
  const l = climbLens(c, 0);
  assert.ok(l.fwd[2] > 0.9);
  assert.ok(eyeOf(l, 1600, 900).point(a[1]!.corners[1])!.every(Number.isFinite));
  assert.ok(behindWorld(c, [0, 0, 10], [0, 0, -2 * 6.371e6]) && !behindWorld(c, [0, 0, 10], [0, 0, 1e6]));
});

const voyage = (more: Partial<FlightFiguresRead> = {}): FlightFiguresRead => ({
  construct: "s", at_s: 1000, words: "on its way", notes: [], target: { id: "mars", name: "Mars" }, voyage: { from_s: 0, to_s: 1e7 },
  figures: [
    { id: "dv_tanks", label: "", value: 5000, unit: "m/s", words: "", why: { inputs: [], words: "" } },
    { id: "dv_needed", label: "", value: 2500, unit: "m/s", of_tanks: 0.5, words: "", why: { inputs: [], words: "" } },
    { id: "speed_target", label: "", value: 4940, unit: "m/s", words: "", why: { inputs: [], words: "" } },
    { id: "range_target", label: "", value: 3.7e10, unit: "m", words: "", why: { inputs: [], words: "" } },
  ],
  burns: [{ name: "Leaving burn", kind: "burn", in_s: -900, length_s: 300, dv_m_s: 2500, share: 1 }, { name: "Capture burn", kind: "capture", in_s: 9e6, length_s: 300, dv_m_s: 2500, share: 0 }],
  ...more,
});

test("between worlds it says the speed, the distance, the next burn and the arrival, in the ship's own units", () => {
  const f = cruiseFrame(voyage(), "Beowulf");
  assert.equal(f.doing, "Coasting to Mars");
  assert.equal(f.left!.says, "4.94 km/s");
  assert.match(f.right!.says, /AU$/);
  assert.match(f.next!.says, /ARRIVAL BURN/);
  assert.match(f.clock, /^ARRIVES IN 115 DAYS/);
  assert.deepEqual(f.alarms, []);
  const short = voyage();
  short.figures[1] = { ...short.figures[1]!, short_m_s: 800 };
  assert.equal(cruiseFrame(short, "Beowulf").alarms[0]?.says, "NOT ENOUGH FUEL");
  const waits = voyage({ burns: voyage().burns!.map((b) => ({ ...b, in_s: b.in_s + 1e4, share: 0 })) });
  assert.equal(cruiseFrame(waits, "Beowulf").doing, "Waiting to leave");
  assert.equal(orbitFrame(voyage({ figures: [], round: { id: "e", name: "Earth", radius_m: 6.4e6, height_m: 4e5, speed_m_s: 7670 } }), "B").doing, "In orbit round Earth");
});

test("the way between worlds is framed whole, with its diamonds ahead of the ship", () => {
  const R = 1.5e11;
  const points = Array.from({ length: 81 }, (_, i) => ({ t_s: i * 100, r_m: [R * Math.cos((i * Math.PI) / 80), R * Math.sin((i * Math.PI) / 80), 0] as [number, number, number] }));
  const way = wayOf({ construct: "s", name: "", from_s: 0, to_s: 8000, runs: [{ from_s: 0, to_s: 8000, pen: "ink", recorded: true, mark: "", points, words: "" }], marks: [], ticks: [], tick_s: 1, notes: [] }, 2000)!;
  const eye = eyeOf(cruiseLens(way, 16 / 9, 1e7), 1600, 900);
  for (const p of [way.ship, way.end, ...points.slice(20).map((q) => q.r_m)]) {
    const s = eye.point(p)!;
    assert.ok(s[0] > 0 && s[0] < 1600 && s[1] > 0 && s[1] < 900, String(s));
  }
  const g = cruiseGates(way, 2000);
  assert.ok(g.length >= 5 && g.every((x) => x.t_s > 2000));
  assert.ok(g.every((x, i) => !i || dist(x.corners[0]!, x.corners[2]!) < dist(g[i - 1]!.corners[0]!, g[i - 1]!.corners[2]!)));
});

test("between the stars it reads both clocks, and a jump shows no place on the way", () => {
  const whole = 4 * LIGHT_YEAR_M;
  const star = (course: object): FlightFiguresRead => voyage({ figures: [], at_s: 2 * YEAR, star: { from: { id: "a", name: "Sun" }, to: { id: "b", name: "Tau Ceti" }, word_back_s: YEAR, course: { from_s: 0, to_s: 5 * YEAR, whole_m: whole, stretches: [{ kind: "push", from_s: 0, to_s: 2.5 * YEAR, push_m_s2: 9.8, aboard_s: 0 }, { kind: "brake", from_s: 2.5 * YEAR, to_s: 5 * YEAR, push_m_s2: 9.8, aboard_s: 1.8 * YEAR }], ...course } } });
  const f = starFrame(star({ gone_m: whole / 4, of_light: 0.8, aboard_s: 1.5 * YEAR, aboard_whole_s: 3.6 * YEAR, aboard_rate: 0.6 }), "Hail Mary");
  assert.equal(f.clock, "ARRIVES IN 2.1 YEARS ABOARD");
  assert.equal(f.about, "3.0 YEARS AT HOME");
  assert.equal(f.left!.says, "80.0% c");
  assert.equal(f.right!.says, "3 LY");
  assert.match(f.left!.under[0]!.says, /1 DAY HERE IS 1\.67 AT HOME/);
  assert.equal(`${f.next!.says} ${f.next!.in}`, "TURN OVER IN 110 DAYS", "by the crew's clock, as the arrival is");
  const jump = starFrame(star({ stretches: [] }), "Jumper");
  assert.equal(jump.doing, "In the jump");
  assert.equal(jump.left, null);
  assert.equal(jump.right, null);
  const g = starGates(3 * LIGHT_YEAR_M, whole);
  assert.ok(g.every((x, i) => x.left_m < 3 * LIGHT_YEAR_M && (!i || x.left_m < g[i - 1]!.left_m)));
  assert.ok(starGates(0.2 * LIGHT_YEAR_M, whole).some((x) => / AU$/.test(x.says)), "near the star they count in AU");
});

test("a place the crew's charts don't hold keeps its name back", () => {
  const f = voyage({ words: "leaving for Mars", light: { to: "earth", name: "Earth", home: true, range_m: 1, delay_s: 5, why: "" } });
  const seen = chartedOnly(f, (a) => a === "earth");
  assert.equal(seen.target!.name, "Uncharted");
  assert.ok(!JSON.stringify([seen.words, seen.target, seen.notes]).includes("Mars"));
  assert.ok(!JSON.stringify(cruiseFrame(seen, "B")).includes("Mars"));
  assert.equal(chartedOnly(f, () => true).target!.name, "Mars");
});

test("a screen left on the ship's display keeps it, but for a landing or a takeoff", () => {
  const kitScreen = () => null;
  assert.equal(screenFor({ sent: "players.orbit.screen.json", chosen: SHIP_DISPLAY, shown: { scope: "u:k/sys:sol" }, kitScreen }), SHIP_DISPLAY);
  assert.equal(screenFor({ sent: "players.land.screen.json", chosen: SHIP_DISPLAY, shown: { scope: "u:k/sys:sol", landing: {} } as never, kitScreen }), "players.land.screen.json");
  assert.equal(screenFor({ sent: "players.orbit.screen.json", chosen: "mine.x", shown: { scope: "u:k/sys:sol" }, kitScreen }), "players.orbit.screen.json");
});

test("the frame is laid out the same whatever is on it, and folds up on a narrow screen", () => {
  const k = tube(1600, 900, 0.4);
  assert.ok(!k.narrow && tube(390, 700).narrow);
  assert.equal(k.draw([[0, 0], null]), "");
  assert.ok(k.pieces([[0, 0], [10, 0], null, [20, 0], [30, 0]]).split("M").length === 3);
});

test("a chart that holds only the start of the way says so, and gives no place once the ship is past it", () => {
  const points = [0, 1000, 2000].map((t_s) => ({ t_s, r_m: [1e9 + t_s, 0, 0] as [number, number, number] }));
  const track = { construct: "s", name: "", from_s: 0, to_s: 90000, runs: [{ from_s: 0, to_s: 2000, pen: "ink" as const, recorded: true, mark: "", points, words: "" }], marks: [], ticks: [], tick_s: 1, notes: [] };
  assert.equal(wayOf(track, 500)!.whole, false);
  assert.equal(wayOf(track, 5000), null);
  assert.equal(wayOf({ ...track, to_s: 2000 }, 5000)!.whole, true);
  const v = voyage();
  const plan = (f: FlightFiguresRead) => cruiseFrame(f, "B").bars.find((b) => b.id === "plan")!.text!;
  assert.doesNotMatch(plan(v), /OVER/);
  const unsized = v.burns!.map((b, i) => (i ? { ...b, dv_m_s: null } : b));
  assert.match(plan({ ...v, burns: unsized }), /^OVER \d+% OF TANKS$/);
});
