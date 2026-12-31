import { test } from "node:test";
import assert from "node:assert/strict";
import { addCard, cardsFrom, withTravel } from "../src/bookmark.ts";
import { journeyHold, stopBefore } from "../src/journey.ts";
import { RIDE_RUN_S, rideAt, ridePlan, routeEvents, routeHere, routeSpan, runScale, stopCaption, undrawnAt, type RideEvent } from "../src/ride.ts";
import { arriveByOf, ridesRoute, travelFor, travelLine, withAlong } from "../src/travelogue.ts";
import { STILL_INSTRUMENTS, checkPostcard } from "../src/postcard.ts";

// Travelogues TL2 and TL3: the shutter keeps the route of the ship selected; the ride sweeps a screen's date along it,
// stopping at the flight log's own events.

const DAY = 86400;
// A flight of eight days with four events, as `flight_track` marks them (seconds from the universe's present).
const START = -961_280_841;
const events: RideEvent[] = [
  { at_s: START, kind: "launch", words: "launched", mark: "recorded" },
  { at_s: START + 162, kind: "split", words: "split: as-506-s-ic", mark: "recorded" },
  { at_s: START + 162, kind: "burn", words: "burn of 0.10 km/s", mark: "estimated" },
  { at_s: START + 3 * DAY, kind: "capture", words: "burn of 0.89 km/s", mark: "estimated" },
  { at_s: START + 8 * DAY + 10, kind: "landing", words: "landed", mark: "recorded" },
];
const span = { from_s: START, to_s: START + 8 * DAY };

test("the shutter keeps the route of the ship selected, over its track as drawn, and nothing else", () => {
  const tracks = new Map([["apollo-11", { from_s: span.from_s + 0.4, to_s: span.to_s }]]);
  assert.deepEqual(routeHere("apollo-11", tracks), { ship: "apollo-11", from_s: span.from_s, to_s: span.to_s });
  assert.equal(routeHere("u:sol/sys:sun/body:earth", tracks), null);
  assert.equal(routeHere(null, tracks), null);
  // A track with no length is no route; an id too long for the pointer gives none.
  assert.equal(routeHere("apollo-11", new Map([["apollo-11", { from_s: 5, to_s: 5 }]])), null);
  const long = "x".repeat(200);
  assert.equal(routeHere(long, new Map([[long, { from_s: 0, to_s: 10 }]])), null);
  // A card that keeps one reads it back from a save; a pointer that does not read is dropped, not the card.
  const kept = cardsFrom([{ schema: "sse.bookmark/2", id: "b1", name: "Apollo 11", scope: "u:sol/sys:sun", at_yr: 1, instrument: "sse.workspace.gm", selected: "apollo-11", route: routeHere("apollo-11", tracks) }])[0]!;
  assert.deepEqual(kept.route, { ship: "apollo-11", from_s: span.from_s, to_s: span.to_s });
  const bad = cardsFrom([{ schema: "sse.bookmark/2", id: "b1", name: "Apollo 11", scope: "u:sol/sys:sun", at_yr: 1, instrument: "sse.workspace.gm", selected: "apollo-11", route: { ship: "apollo-11", legs: [] } }])[0]!;
  assert.equal(bad.route, undefined);
});

test("Voyages, the flight chart, is a postcard screen", () => {
  assert.ok((STILL_INSTRUMENTS as readonly string[]).includes("sse.workspace.gm.voyages"));
  const r = checkPostcard({ schema: "sse.postcard/1", id: "p", name: "Beowulf to Mars", bookmark: { schema: "sse.bookmark/2", id: "b1", name: "Beowulf", scope: "u:x/sys:y", at_yr: 1, instrument: "sse.workspace.gm.voyages", selected: null, route: { ship: "c1" } }, world: { how: "here" } });
  assert.ok(r.ok, r.ok ? "" : r.why);
});

test("a route's events are the log's inside its dates, in order; its dates are its own or the track's", () => {
  const shuffled = [events[3]!, events[0]!, events[4]!, events[1]!];
  assert.deepEqual(
    routeEvents(shuffled, span.from_s, span.to_s).map((e) => e.kind),
    ["launch", "split", "capture"],
  );
  assert.deepEqual(routeSpan({ ship: "s" }, { from_s: 1, to_s: 9 }), { from_s: 1, to_s: 9 });
  assert.deepEqual(routeSpan({ ship: "s", from_s: 3 }, { from_s: 1, to_s: 9 }), { from_s: 3, to_s: 9 });
  assert.equal(routeSpan({ ship: "s", from_s: 9 }, { from_s: 1, to_s: 9 }), null);
});

test("the ride stops at each event, events at one second are one stop, and it starts waiting for Ride", () => {
  const p = ridePlan({ ship: "apollo-11", ...span, events, approach: travelFor({ by: "route" }, undefined) });
  assert.ok(p.ok);
  const plan = p.plan;
  // The start (with launch), the split and burn together, the capture; the end is not a rest; the landing is past it.
  assert.deepEqual(
    plan.stops.map((s) => s.events.map((e) => e.kind)),
    [["launch"], ["split", "burn"], ["capture"]],
  );
  assert.ok(plan.stops.every((s) => s.hold_s === null), "Go on by a press at each");
  // Nothing moves before Ride: the player holds at the start.
  assert.equal(journeyHold(plan, 5, 0), 0);
  const f0 = rideAt(plan, 0);
  assert.equal(f0.at_s, span.from_s);
  assert.equal(f0.stop?.index, 0);
  assert.equal(f0.hud, true, "HUD at stops");
  assert.match(stopCaption(f0.stop!, f0.words), /^Launched \(recorded\)$/);
  // Released once, it runs to the second stop and holds there.
  const second = plan.stops[1]!;
  assert.equal(journeyHold(plan, 1e6, 1), second.t);
  const f1 = rideAt(plan, second.t);
  assert.equal(f1.at_s, START + 162);
  assert.equal(stopCaption(f1.stop!, "captions"), "Split: as-506-s-ic (recorded) · Burn of 0.10 km/s (estimated)");
  assert.equal(stopCaption(f1.stop!, "names"), "Separation, Burn");
  // Between stops the date moves forward only, and the HUD is down.
  const mid = (second.t + plan.stops[2]!.t) / 2;
  const fm = rideAt(plan, mid);
  assert.ok(fm.at_s > START + 162 && fm.at_s < START + 3 * DAY, String(fm.at_s));
  assert.equal(fm.moving, true);
  assert.equal(fm.hud, false);
  let was = -Infinity;
  for (let t = 0; t <= plan.total_s; t += plan.total_s / 400) {
    const s = rideAt(plan, t).at_s;
    assert.ok(s >= was, `date went back at t=${t}`);
    was = s;
  }
  // The end is the route's last second, and Back up returns to the stop before.
  const end = rideAt(plan, plan.total_s);
  assert.equal(end.done, true);
  assert.equal(end.at_s, span.to_s);
  assert.deepEqual(stopBefore(plan, plan.stops[2]!.t + 0.5), { t: plan.stops[2]!.t, released: 2 });
});

test("a stretch the log has only times for is said to be not drawn, up to the second its path begins", () => {
  assert.deepEqual([0, 499, 500, 900, 999, 1000].map((s) => undrawnAt([[0, 500], [900, 1000]], s)), [true, true, false, true, true, false]);
  assert.equal(undrawnAt(undefined, 0), false);
});

test("a run's time grows slowly with its dates, at the pace chosen", () => {
  assert.equal(runScale(60), 0.5 + 0.25 * Math.log10(1 + 60 / 3600));
  assert.ok(runScale(365.25 * DAY) > 1.45 && runScale(365.25 * DAY) < 1.5);
  assert.equal(runScale(1e12), 2.5);
  const brisk = ridePlan({ ship: "s", ...span, events, approach: { along: true, stops: "each", pace: "brisk" } });
  const slow = ridePlan({ ship: "s", ...span, events, approach: { along: true, stops: "each", pace: "slow" } });
  assert.ok(brisk.ok && slow.ok);
  assert.ok(Math.abs(slow.plan.total_s / brisk.plan.total_s - RIDE_RUN_S.slow / RIDE_RUN_S.brisk) < 1e-9);
  // A pace in seconds fills that many.
  const timed = ridePlan({ ship: "s", ...span, events, approach: { along: true, stops: "each", go_on: { after_s: 1 }, pace: { total_s: 30 } } });
  assert.ok(timed.ok);
  assert.ok(Math.abs(timed.plan.total_s - 30) < 1e-6, String(timed.plan.total_s));
});

test("one smooth ride rests only at its start and runs through the events", () => {
  const p = ridePlan({ ship: "s", ...span, events, approach: { along: true, stops: "none" } });
  assert.ok(p.ok);
  assert.equal(p.plan.stops.length, 1);
  assert.equal(journeyHold(p.plan, 1e6, 1), p.plan.total_s);
  assert.equal(rideAt(p.plan, p.plan.total_s / 2).stop, null);
});

test("the end of a ride says what the log says of it", () => {
  const arrives = { at_s: span.to_s, kind: "arrive", words: "at rest at its star", mark: "planned" as const };
  const p = ridePlan({ ship: "s", ...span, events: [...events, arrives], approach: { along: true, stops: "none", words: "captions" } });
  assert.ok(p.ok);
  const f = rideAt(p.plan, p.plan.total_s);
  assert.equal(f.stop, null);
  assert.equal(stopCaption(f, f.words), "At rest at its star (planned)");
});

test("under reduced motion the date jumps from stop to stop, never sweeping", () => {
  const p = ridePlan({ ship: "s", ...span, events, approach: { along: true, stops: "each" }, reduced_motion: true });
  assert.ok(p.ok);
  const run = { t0: p.plan.stops[1]!.t, t1: p.plan.stops[2]!.t };
  const seen = new Set<number>();
  for (let i = 1; i < 20; i++) seen.add(rideAt(p.plan, run.t0 + ((run.t1 - run.t0) * i) / 20).at_s);
  assert.deepEqual([...seen].sort((a, b) => a - b), [START + 162, START + 3 * DAY]);
});

test("a route that cannot be ridden says why", () => {
  assert.deepEqual(ridePlan({ ship: "", ...span, events }), { ok: false, why: "the route names no ship" });
  assert.deepEqual(ridePlan({ ship: "s", from_s: 5, to_s: 5, events }), { ok: false, why: "the route has no dates to ride" });
});

test("a zoom then a ride is one way of arriving, kept through a change of start", () => {
  const route = { ship: "apollo-11", from_s: span.from_s, to_s: span.to_s };
  const base = cardsFrom([{ schema: "sse.bookmark/2", id: "b1", name: "Apollo 11", scope: "u:sol/sys:sun", at_yr: 1, instrument: "sse.workspace.gm", selected: "apollo-11", route }])[0]!;
  // Along the route alone rides; Then ride the route adds the ride after a zoom, and survives a new start.
  const along = travelFor({ by: "route" }, undefined)!;
  assert.equal(ridesRoute({ travel: along, route }), true);
  assert.equal(ridesRoute({ travel: along }), false, "no route, no ride");
  const zoom = withAlong(travelFor({ by: "zoom", from: "galaxy" }, undefined)!, true);
  assert.equal(zoom.along, true);
  assert.deepEqual(arriveByOf({ travel: zoom }), { by: "zoom", from: "galaxy" });
  assert.equal(travelFor({ by: "zoom", from: "cluster" }, zoom)!.along, true);
  assert.equal(withAlong(zoom, false).along, undefined);
  // A card that only rides, or arrives by a cut, has nothing to follow: the toggle leaves it.
  assert.deepEqual(withAlong(along, false), along);
  const list = withTravel(addCard([], base), "b1", zoom);
  assert.match(travelLine(list[0]!), /^Zoom in from our galaxy: .*, then along the route$/);
  assert.equal(travelLine({ ...base, travel: along }), "Along the route");
});

test("a route card sent outside takes its route: the campaign's own flight as a clip, a pack's as the pack named, else why (TL7)", async () => {
  const { routeForSending, flightEvents, flightClipFrom, FLIGHT_CLIP_MOST_BYTES } = await import("../src/index.ts");
  const route = { ship: "kestrel-1", from_s: 100, to_s: 900 };
  const log = { construct: "kestrel-1", name: "Kestrel One", pieces: [{ from_s: 0, state: { kind: "orbit" } }], events: [{ at_s: 50, kind: "launch" }, { at_s: 400, kind: "flyby", mark: "recorded" }, { at_s: 800, kind: "capture" }, { kind: "bad" }] };
  const own = routeForSending(route, log, { id: "sse.sol-today", version: "0.4.0" });
  assert.ok("flight" in own, "the campaign's own flight goes as a clip, even with a history pack in force");
  assert.equal(own.flight.events.length, 3, "events that do not read are dropped");
  assert.deepEqual(flightEvents(own.flight, route.from_s, route.to_s).map((e) => [e.kind, e.mark]), [["flyby", "recorded"], ["capture", ""]]);
  // A pack's flight is not in the record: no pieces come back for it, and the pack goes named instead of a copy.
  const empty = { construct: "voyager-2", name: "", pieces: [], events: [] };
  assert.deepEqual(routeForSending({ ship: "voyager-2" }, empty, { id: "sse.sol-today", version: "0.4.0" }), { pack: { id: "sse.sol-today", version: "0.4.0" } });
  // Another ship's log is never sent for this route.
  assert.ok("pack" in routeForSending({ ship: "voyager-2" }, log, { id: "sse.sol-today", version: "0.4.0" }));
  const none = routeForSending({ ship: "voyager-2" }, empty, null);
  assert.ok("why" in none && /cannot go with the card/.test(none.why));
  // One flight, not a history: a log past the cap is not one.
  const big = { ...log, pieces: Array.from({ length: 2000 }, (_, i) => ({ from_s: i, state: { kind: "orbit", note: "x".repeat(60) } })) };
  assert.ok(JSON.stringify(big).length > FLIGHT_CLIP_MOST_BYTES);
  assert.equal(flightClipFrom(big), null);
});
