// TP2: the flight door. The screens count flight dates as seconds from the universe's present; the kernel counts
// universe seconds. Only real dates cross: a course's burns, hazards and slingshot pass count from its departure and
// must arrive as they left (a logged course once came back with its burns 13.8 billion years out, and the ship was
// no longer placed on its way).
import { test } from "node:test";
import assert from "node:assert/strict";
import { PRESENT_S, crossesFlightDoor, flightIntentOut, flightReplyIn, flightRequestOut, fromPresent, sincePresent } from "../src/present.ts";
import { decodeExact } from "../src/json.ts";

test("a request's dates go out as universe seconds; offsets from a departure stay as they are", () => {
  const course = { kind: "hohmann", depart_s: 6_400_000, arrive_s: 9_000_000, burns: [{ at_s: 0, dv_m_s: 3000 }, { at_s: 2_600_000, dv_m_s: 2500 }], hazards: [{ kind: "belt", text: "", at_s: 40_000 }], via: { body: "x", name: "X", at_s: 1_000_000, closest_m: 1e7 } };
  const out = flightRequestOut({
    op: "log_flight",
    construct: "c",
    at_s: 100,
    piece: { from_s: 6_400_000, to_s: 9_000_000, state: { course: { course } } },
    event: { at_s: 9_000_000, kind: "stop", planned_at_s: 9_000_000 },
    nav: { t0_s: 5, bodies: [{ at_s: 7 }] },
  }) as Record<string, any>;
  assert.equal(out.at_s, PRESENT_S + 100n);
  assert.equal(out.piece.from_s, PRESENT_S + 6_400_000n);
  assert.equal(out.piece.to_s, PRESENT_S + 9_000_000n);
  assert.equal(out.event.at_s, PRESENT_S + 9_000_000n);
  assert.equal(out.event.planned_at_s, PRESENT_S + 9_000_000n);
  const c = out.piece.state.course.course;
  assert.equal(c.depart_s, PRESENT_S + 6_400_000n, "a course's departure is a date wherever it sits");
  assert.equal(c.arrive_s, PRESENT_S + 9_000_000n);
  assert.deepEqual(c.burns.map((b: { at_s: number }) => b.at_s), [0, 2_600_000], "burns count from the departure");
  assert.equal(c.hazards[0].at_s, 40_000);
  assert.equal(c.via.at_s, 1_000_000);
  assert.equal(out.nav.t0_s, PRESENT_S + 5n);
  assert.equal(out.nav.bodies[0].at_s, 7, "a nested at_s outside a log piece or event is not a date");
});

test("a committed flight's legs are dated pieces: their ends are dates, their courses' burns are offsets", () => {
  const out = flightRequestOut({
    op: "commit_flight",
    construct: "c",
    at_s: 0,
    legs: [
      { from_s: 100, to_s: 9_000_000, state: { course: { course: { kind: "planned", from_s: 100, depart_s: 200, burns: [{ at_s: 0 }] } } } },
      { from_s: 9_000_000, to_s: 50_000_000, state: { between_stars: { leg: { from: "a", to: "b", means: "jump", at_s: 3 } } } },
    ],
  }) as Record<string, any>;
  assert.equal(out.legs[0].from_s, PRESENT_S + 100n);
  assert.equal(out.legs[0].to_s, PRESENT_S + 9_000_000n);
  assert.equal(out.legs[1].to_s, PRESENT_S + 50_000_000n);
  assert.equal(out.legs[0].state.course.course.depart_s, PRESENT_S + 200n, "a departure is a date wherever it sits");
  assert.equal(out.legs[0].state.course.course.from_s, 100, "inside a leg's course, from_s is the course's own");
  assert.equal(out.legs[0].state.course.course.burns[0].at_s, 0);
  assert.equal(out.legs[1].state.between_stars.leg.at_s, 3);
});

test("an adrift piece's epoch is a date, both ways; where it is (parsecs) is not", () => {
  const piece = { from_s: 100, to_s: 900, state: { adrift: { at_pc: [1.5, -2, 0.25], v_km_s: [30, 0, 0], epoch_s: 100, from: "a", to: "b" } } };
  const out = flightRequestOut({ op: "log_flight", construct: "c", at_s: 0, piece }) as Record<string, any>;
  assert.equal(out.piece.state.adrift.epoch_s, PRESENT_S + 100n);
  assert.deepEqual(out.piece.state.adrift.at_pc, [1.5, -2, 0.25]);
  assert.deepEqual(out.piece.state.adrift.v_km_s, [30, 0, 0]);
  const back = flightReplyIn(decodeExact(`{"type":"flight_now","at_pc":[1.5,-2,0.25],"piece":{"state":{"adrift":{"at_pc":[1.5,-2,0.25],"epoch_s":${PRESENT_S + 100n}}}}}`)) as Record<string, any>;
  assert.equal(back.piece.state.adrift.epoch_s, 100);
  assert.deepEqual(back.at_pc, [1.5, -2, 0.25]);
});

test("a reply's dates come back from the present, exactly; offsets are untouched", () => {
  const at = PRESENT_S + 848_966_472n;
  const text = `{"type":"flight_is","at_s":${at},"piece":{"from_s":${at + 1n}},"course":{"depart_s":${Number(at)},"burns":[{"at_s":2977.6}]},"gaps":[[${at},${at + 488n}]]}`;
  const r = flightReplyIn(decodeExact(text)) as Record<string, any>;
  assert.equal(r.at_s, 848_966_472, "to the second");
  assert.equal(r.piece.from_s, 848_966_473);
  assert.ok(Math.abs(r.course.depart_s - 848_966_472) <= 64, "a kernel double, to its grain");
  assert.equal(r.course.burns[0].at_s, 2977.6);
  assert.deepEqual(r.gaps, [[848_966_472, 848_966_960]], "bare dates in a list too");
  // Round trip: what came in goes out as the same second.
  assert.equal(fromPresent(sincePresent(at)), at);
});

test("only flight ops without a fixture cross the door", () => {
  assert.ok(crossesFlightDoor({ op: "ships_at", at_s: 0 }));
  assert.ok(!crossesFlightDoor({ op: "ships_at", at_s: 0, fixture: "f" }));
  assert.ok(!crossesFlightDoor({ op: "set_campaign_now", at_s: "1" }));
});

test("a flight write carried by an intent crosses the same door; the intent itself stays in the screen's terms", () => {
  const intent = { kind: "write", op: "commit_flight", ask: { construct: "c", at_s: 100, legs: [{ from_s: 100, to_s: 900, mark: "planned" }] } };
  const out = flightIntentOut({ op: "send_intent", seat: "gm", intent, at_s: 100n }) as { at_s: bigint; intent: { ask: { at_s: bigint; legs: { from_s: bigint; to_s: bigint }[] } } };
  assert.equal(out.at_s, PRESENT_S + 100n);
  assert.equal(out.intent.ask.at_s, PRESENT_S + 100n);
  assert.deepEqual([out.intent.ask.legs[0]!.from_s, out.intent.ask.legs[0]!.to_s], [PRESENT_S + 100n, PRESENT_S + 900n]);
  assert.equal(intent.ask.at_s, 100, "the logged intent is untouched");
  // Any other write, or any other request, is not a flight's.
  assert.equal(flightIntentOut({ op: "send_intent", intent: { kind: "write", op: "set_kept", ask: { at_s: 0 } } }), null);
  assert.equal(flightIntentOut({ op: "commit_flight", at_s: 1 }), null);
  // A player's screen replays the same intent: its dates cross the same door, to the same seconds.
  const again = flightIntentOut({ op: "replay", request: { op: "send_intent", seat: "gm", intent, at_s: 100n } }) as { op: string; request: unknown };
  assert.equal(again.op, "replay");
  assert.deepEqual(again.request, out);
});
