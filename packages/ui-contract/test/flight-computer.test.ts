// The flight computer's screens (TV15, TV20): places in list order, the leg a course is committed as, a GM's Move,
// and the strip and path pictures laid out from the kernel's figures.
import { test } from "node:test";
import assert from "node:assert/strict";
import { courseSpan, hardestWords, leavesWords, legOfCourse, mayFly, moveState, pathGeometry, placesInOrder, stripGeometry, verdictWord, type PlaceRow } from "../src/flight-computer.ts";
import type { CourseRow } from "../src/route.ts";

const DAY = 86400;
const place = (kind: string, can: "yes" | "cost" | "no", extra: Partial<PlaceRow> = {}): PlaceRow => ({ kind, name: kind, target: { body: "body:mars" }, default_aim: "hold", verdict: { can, words: "" }, ...extra });

test("a world's places list orbits first, then things there, the ground, the air, L-points, a point", () => {
  const rows = [place("point", "yes"), place("l_point", "no", { name: "L4" }), place("ground", "cost"), place("low_orbit", "yes"), place("l_point", "yes", { name: "L1" }), place("construct", "yes")];
  const out = placesInOrder({ body: "body:mars", name: "Mars", from: "body:earth", places: rows });
  assert.deepEqual(out.map((r) => r.name), ["low_orbit", "construct", "ground", "L4", "L1", "point"]);
  assert.deepEqual(placesInOrder(null), []);
  assert.equal(verdictWord({ can: "no", words: "" }), "Out of reach");
});

test("a GM's Move puts the ship in an orbit, docked or landed; an L-point cannot be moved to", () => {
  assert.deepEqual(moveState(place("sync_orbit", "yes", { target: { body: "body:mars", r_m: 2.04e7 } }), 100.4), { kind: "orbit", around: "body:mars", elements: { a_m: 2.04e7, e: 0, epoch_s: 100 } });
  assert.deepEqual(moveState(place("construct", "yes", { target: { body: "body:mars", id: "c1" } }), 0), { kind: "docked", to: "c1" });
  assert.deepEqual(moveState(place("ground", "cost"), 0), { kind: "landed", body: "body:mars", lat_deg: 0, lon_deg: 0 });
  assert.equal(moveState(place("ground", "no"), 0), null);
  assert.equal(moveState(place("l_point", "yes"), 0), null);
});

const row = (over: Partial<CourseRow> = {}): CourseRow => ({
  family: "cheapest",
  plain: "Cheapest",
  real_name: "Hohmann transfer",
  facts: { burns: "2", time: "", best_for: "", why: "" },
  offered: true,
  leaves_s: 40 * DAY,
  time_s: 260 * DAY,
  fuel_share: 0.3,
  dv_m_s: 5600,
  hardest: { g: 0.46, for_s: 600, what: "capture burn" },
  risk: { level: "safe", worst: "" },
  breaks: [],
  weightless_s: 0,
  thrust_s: 0,
  strip: {
    spans: [
      { kind: "wait", from_s: 0, to_s: 40 * DAY },
      { kind: "burn", from_s: 40 * DAY, to_s: 40 * DAY + 600, g: 0.2 },
      { kind: "coast", from_s: 40 * DAY + 600, to_s: 300 * DAY - 600 },
      { kind: "burn", from_s: 300 * DAY - 600, to_s: 300 * DAY, g: 0.46 },
    ],
    hazards: [{ at_s: 150 * DAY, kind: "belt", text: "belt" }],
    fuel_left: [
      [0, 1],
      [300 * DAY, 0.7],
    ],
  },
  ...over,
});

test("a chosen course is committed as one planned leg: wait, then the course's own time", () => {
  const leg = legOfCourse(row(), undefined, "body:earth", "body:mars", 0, 40) as { from_s: number; to_s: number; state: { course: { course: Record<string, unknown> } } };
  assert.equal(leg.from_s, 0);
  assert.equal(leg.to_s, 300 * DAY);
  const l = leg.state.course.course;
  assert.equal(l.course, "lambert");
  assert.equal(l.wait_days, 40);
  assert.equal(l.home_days, 300);
  assert.equal(l.propellant_left_t, 40);
  // A torch row flies as a torch; a course that should have left already leaves now.
  const t = legOfCourse(row({ family: "hard_burn", leaves_s: -5 }), undefined, "a", "b", 0, 0) as { state: { course: { course: Record<string, unknown> } } };
  assert.equal(t.state.course.course.course, "torch");
  assert.equal(t.state.course.course.wait_days, 0);
  // A slingshot carries its pass: the world and the time after leaving (TV16).
  const via = { body: "body:venus", name: "Venus", at_s: 1.6e7, closest_m: 7.3e6, v_in_m_s: 6368, v_out_m_s: 6417, turn_deg: 63, dv_m_s: 27 };
  const s = legOfCourse(row({ family: "slingshot" }), { kind: "flyby", via } as never, "a", "b", 0, 0) as { state: { course: { course: Record<string, unknown> } } };
  assert.equal(s.state.course.course.course, "flyby");
  assert.deepEqual(s.state.course.course.via, { body: "body:venus", at_s: 1.6e7 });
});

test("the strip lays spans along time with burns as tall as their push, and the fuel line falls", () => {
  const g = stripGeometry(row(), 300, 40, 0);
  assert.equal(g.spans.length, 4);
  assert.ok(Math.abs(g.spans[2]!.x - 40) < 0.1, String(g.spans[2]!.x));
  assert.equal(g.spans[3]!.height, 36);
  assert.ok(g.spans[1]!.height < g.spans[3]!.height);
  assert.ok(g.spans[1]!.width >= 6, "a burn is never thinner than 6 px");
  assert.ok(g.spans[3]!.x + g.spans[3]!.width <= 300, "the last burn stays in the box");
  assert.equal(g.hazards[0]!.x, 150);
  assert.equal(g.fuel, "M 0 2 L 300 13.4");
  assert.equal(g.startLabel, "wait 40 d");
  assert.equal(g.endLabel, "day 300");
});

test("the path picture fits the farthest point in the square, sun at the centre, y up", () => {
  const ends = { from_at_leave_m: [1, 0, 0] as [number, number, number], to_at_leave_m: [0, 1.5, 0] as [number, number, number], to_at_arrive_m: [-1.5, 0, 0] as [number, number, number] };
  const p = pathGeometry([[1, 0, 0], [0, 1.2, 0], [-1.5, 0, 0]], ends, 112);
  assert.ok(Math.abs(p.from![0] - 89.333) < 0.01 && p.from![1] === 56);
  assert.equal(p.toArrive![0], 6);
  assert.ok(p.toLeave![1] < 56, "y is up");
  assert.equal(p.orbits.length, 2);
  assert.ok(p.path.startsWith("M 89.3 56 L 56"));
  assert.deepEqual(pathGeometry(undefined, undefined, 100).orbits, []);
});

test("words for times, pushes and leaving; a player flies only when the GM hands over the controls", () => {
  assert.equal(courseSpan(5 * 3600), "5 hours");
  assert.equal(courseSpan(259 * DAY), "259 days");
  assert.equal(courseSpan(3000 * DAY), "8 years");
  assert.equal(leavesWords(10, 0), "now");
  assert.equal(leavesWords(43 * DAY, 0), "in 43 days");
  assert.equal(hardestWords({ g: 0.456, for_s: 1, what: "capture burn" }), "0.46 g, capture burn");
  assert.equal(hardestWords({ g: 5, for_s: 180, what: "" }), "5 g for 3 min");
  assert.equal(mayFly({ authority: "gm" }, null), true);
  assert.equal(mayFly({ authority: "player" }, {}), false);
  assert.equal(mayFly({ authority: "player" }, { flight_controls: true }), true);
});
