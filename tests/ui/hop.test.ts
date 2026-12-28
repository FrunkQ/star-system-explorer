// HP1: a hop's words and the leg it hands to `commit_flight`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { backWords, fillWords, hopDangers, hopLeg, hopReachWords, hopWords, setsOutAgain, standsThere, type HopPlan, type HopSample } from "../../packages/ui-contract/src/hop.ts";
import { stageWords, type Flight, type FlightNow } from "../../packages/ui-contract/src/flight.ts";
import { hopBurns, hopBurnWords, hopDrawing, hopFuel, hopMomentWords } from "../../packages/ui-contract/src/hop-picture.ts";
import type { LandingSite } from "../../packages/ui-contract/src/landing.ts";

const plan: HopPlan = {
  body: "u:k/sys:sun/body:mars",
  label: "Mars",
  from: {} as LandingSite,
  reserve: 0.1,
  distance_km: 100.4,
  verdict: "landed",
  fill: { put_in_kg: 6900, burns_kg: 6210, reserve: 0.1 },
  hazards: [
    { kind: "thrust", level: "ok", source: "hop", why: "pushes 2 times its weight" },
    { kind: "propellant", level: "caution", source: "hop", why: "comes down with little left" },
    { kind: "slope", level: "danger", source: "site", why: "20° across the site" },
  ],
  hop: { outcome: { result: "landed", duration_s: 298, highest_m: 22_400, propellant_used_kg: 6210, propellant_left_kg: 690, why: [] }, events: [], telemetry: [] },
  leg: { duration_s: 298, state: { kind: "hop", body: "u:k/sys:sun/body:mars", lat_deg: 1, lon_deg: 2, to_lat_deg: 1, to_lon_deg: 3.7, path: [] } },
};

test("a hop reads in plain words", () => {
  assert.match(hopWords(plan), /^100 km in 5 min, up to 22(\.4)? km high\.$/);
  assert.match(fillWords(plan, 3000), /^Needs 6\.90? t in the tanks: put in 3\.90? t more\.$/);
  assert.match(fillWords(plan, 20_000), /is enough, with 10 ?% of it kept back\.$/);
  assert.equal(fillWords({ ...plan, fill: null }, 0), "Its tanks are too small for this trip.");
  assert.match(hopReachWords({ distance_km: 180.3, anywhere: false, propellant_kg: 4100 }), /^On the 4\.10? t aboard it could go about 180 km\.$/);
  assert.equal(hopReachWords({ distance_km: 0, anywhere: false, propellant_kg: 0 }), "Its tanks are empty.");
  // Worst first, and what is in order goes unsaid.
  assert.deepEqual(hopDangers(plan).map((h) => h.kind), ["slope", "propellant"]);
});

test("in flight, a hop names its one world once", () => {
  const f = { id: "flight:1", ship: "s", from: "mars", stops: ["mars"], course: "hop", legs: [{ from: "mars", to: "mars", leave_s: 1000, to_s: 1600, course: "hop" }] } as unknown as Flight;
  const now = { stage: "waiting", at: "mars", leg: 0, share: 0, next: { kind: "leave", at_s: 1000, place: "mars" } } as FlightNow;
  assert.equal(stageWords(f, now, 1000, () => "Mars"), "Hopping to another place on Mars: lands in 10 min.");
  assert.equal(stageWords(f, now, 400, () => "Mars"), "At Mars: hops to another place there in 10 min.");
});

test("the leg keeps the kernel's own path and says when, where by name, and what is left", () => {
  const leg = hopLeg(plan, 1000.4, { "fuel.propellant": 690 }, { to: "u:k/sys:sun/body:mars/feature:@happy-valley" }) as unknown as { from_s: number; to_s: number; state: Record<string, unknown>; tanks: unknown };
  assert.deepEqual([leg.from_s, leg.to_s], [1000, 1298]);
  assert.equal(leg.state.to_place, "u:k/sys:sun/body:mars/feature:@happy-valley");
  assert.equal(leg.state.place, undefined);
  assert.deepEqual(leg.tanks, { "fuel.propellant": 690 });
  assert.equal(hopLeg({ ...plan, leg: undefined }, 0, {}), null);
});

// Up for 100 s, over, and down for 100 s with a pause just before the ground, 50 km along and 10 km up at the highest.
const moment = (t_s: number, downrange_km: number, height_m: number, thrust: number): HopSample => ({ t_s, downrange_km, height_m, thrust, speed_m_s: 200, vertical_m_s: 0, pitch_deg: 45, mass_kg: 12_000, engines: 1, accel_g: 0.2, phase: "" });
const flown: NonNullable<HopPlan["hop"]> = {
  outcome: { result: "landed", duration_s: 400, highest_m: 10_000, propellant_used_kg: 3000, propellant_left_kg: 5000, why: [] },
  events: [
    { t_s: 100, kind: "cutoff", text: "" },
    { t_s: 300, kind: "brake", text: "" },
  ],
  telemetry: [moment(0, 0, 1000, 1), moment(90, 9, 5500, 1), moment(110, 11, 6500, 0), moment(200, 25, 11_000, 0), moment(290, 39, 6500, 0), moment(310, 41, 5500, 0.9), moment(390, 49.9, 1200, 0), moment(395, 49.95, 1100, 0.8), moment(400, 50, 1000, 0.8)],
};

test("a hop is drawn to one scale, thick where its engines burn", () => {
  const p = hopDrawing(flown, 512, 400)!;
  const [a, z] = [p.points[0]!, p.points[p.points.length - 1]!];
  assert.ok(Math.abs(z.x - a.x - 500) < 1e-9, "the 50 km fill the width");
  const top = Math.min(...p.points.map((s) => s.y));
  assert.ok(Math.abs(a.y - top - 100) < 1e-9, "10 km up is a fifth of 50 km along");
  // The engines stop and start when the kernel says so, not at the nearest kept moment.
  assert.deepEqual(p.marks.map((m) => [m.label, m.t_s]), [["Engines off at 100 s", 100], ["Engines on at 5 min 0 s", 300]]);
  assert.deepEqual([p.marks[0]!.x, p.marks[1]!.x], [106, 406]);
  assert.deepEqual(p.spans.map((s) => s.burning), [true, false, true, false, true]);
  // Too tall for its box, it is drawn smaller and stays in the middle.
  const low = hopDrawing(flown, 512, 90)!;
  assert.ok(low.height <= 91 && Math.abs(low.points[0]!.x + low.points[8]!.x - 512) < 1e-9);
  // The trip back goes the other way, and its words change sides.
  const back = hopDrawing(flown, 512, 400, true)!;
  assert.ok(back.points[0]!.x > back.points[8]!.x);
  assert.ok(back.marks[0]!.x > 256 && back.marks[0]!.lx > back.marks[0]!.x - 1);
  assert.equal(hopDrawing({ ...flown, telemetry: [] }, 512, 400), null);
});

test("its burns and its fuel in words", () => {
  assert.equal(hopBurns(flown).length, 2);
  assert.equal(hopBurnWords(flown), "Burns 100 s to leave, coasts 3 min 20 s, burns 95 s to stop.");
  assert.match(hopMomentWords(flown.telemetry[3]!, 1000), /^3 min 20 s: 10(\.0)? km up, 200 m\/s, coasting, 12(\.0)? t in all\.$/);
  const both: HopPlan = { ...plan, hop: flown, fill_back: { put_in_kg: 6000, burns_kg: 5400, reserve: 0.1 }, back: { cargo_kg: 0, propellant_kg: 5000, heading_deg: 270, verdict: "landed", hazards: [], hop: { ...flown, outcome: { ...flown.outcome, propellant_used_kg: 2000, propellant_left_kg: 3000 } }, leg: plan.leg } };
  assert.deepEqual(hopFuel(both, 8000, 10_000).map((f) => [f.kind, f.kg, f.share]), [["out", 3000, 0.3], ["back", 2000, 0.2], ["left", 3000, 0.3], ["room", 2000, 0.2]]);
  assert.match(backWords(both, 8000), /^Gets back with 3(\.0+)? t left\.$/);
  assert.match(backWords({ ...both, back: undefined }, 4000), /^Not enough to get back: that needs 6(\.0+)? t in the tanks, 2(\.0+)? t more\.$/);
  assert.equal(backWords({ ...both, back: undefined, fill_back: null }, 4000), "Its tanks are too small to get there and back.");
  assert.equal(backWords({ ...both, back: undefined }, 8000), "Cannot land back where it started.");
  assert.equal(backWords(plan, 0), "");
  const far = (distance_km: number) => ({ distance_km, anywhere: false, propellant_kg: 8200 });
  assert.match(hopReachWords(far(498), far(110)), /could go about 498 km, or 110 km and still get back\.$/);
  assert.match(hopReachWords(far(498), far(0)), /498 km, but not get back\.$/);
  assert.equal(setsOutAgain(1000, 2), 8200);
  assert.deepEqual([standsThere(plan), standsThere({ ...plan, distance_km: 0 })], [false, true]);
});
