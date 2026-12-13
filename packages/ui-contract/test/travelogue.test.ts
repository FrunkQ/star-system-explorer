import { test } from "node:test";
import assert from "node:assert/strict";
import { approachFrom, approachQuery, checkApproach, splitApproach } from "../src/approach.ts";
import { addBookmark, bookmarksFrom, routeFrom, travelFrom, withTravel, TRAVEL_MOST_BYTES } from "../src/bookmark.ts";
import { journeyPlan } from "../src/journey.ts";
import { roomCam, roomRungsFor } from "../src/journey-play.ts";
import { arriveByOf, arriveWords, cardEnd, cardRung, dialsOf, isTravelogue, travelFor, travelLine, withDial, zoomFroms } from "../src/travelogue.ts";

// Travelogues (TL1, TL4, GZ3): a postcard's optional travel part, the "Arrive by" row and the chart room's levels.

// A Globe card of Earth as a save file holds it (the date follows the campaign's).
const card = () => bookmarksFrom([{ schema: "sse.bookmark/2", id: "b1", name: "Earth, Globe", scope: "u:sol", at_yr: null, instrument: "sse.workspace.gm.body", scale: "world", view: { style: "true" }, selected: "u:sol/earth" }])[0]!;

test("a card without a travel part is a still that opens by a cut", () => {
  const b = card();
  assert.equal(isTravelogue(b), false);
  assert.deepEqual(arriveByOf(b), { by: "cut" });
  assert.equal(travelLine(b), "Cut: it simply opens");
});

test("Arrive by sets and takes off the travel part, and the card's own record is untouched", () => {
  let list = addBookmark([], card());
  const t = travelFor({ by: "zoom", from: "galaxy" }, undefined)!;
  list = withTravel(list, "b1", t);
  const b = list[0]!;
  assert.equal(isTravelogue(b), true);
  assert.deepEqual(arriveByOf(b), { by: "zoom", from: "galaxy" });
  assert.equal(b.travel?.style, "true");
  assert.equal(b.selected, "u:sol/earth");
  // Cut takes it off (Update to where I am keeps it: bookmark.test.ts).
  assert.equal(withTravel(list, "b1", null)[0]!.travel, undefined);
  assert.equal(travelFor({ by: "cut" }, t), null);
});

test("the travel part rides the save file and a bad one is dropped, never the card", () => {
  const list = withTravel(addBookmark([], card()), "b1", travelFor({ by: "zoom", from: "system" }, undefined));
  const back = bookmarksFrom(JSON.parse(JSON.stringify(list)));
  assert.deepEqual(back[0]!.travel, list[0]!.travel);
  const bad = bookmarksFrom([{ ...list[0], travel: { from: "nowhere" } }]);
  assert.equal(bad.length, 1);
  assert.equal(bad[0]!.travel, undefined);
  assert.equal(travelFrom({ from: "web", words: "captions", stops: [{ rung: "galaxy", words: "x".repeat(TRAVEL_MOST_BYTES) }] }), null);
});

test("a journey may start at another card, and ride a route, in the record and the link", () => {
  assert.equal(checkApproach({ from: { card: "b2" } }), null);
  assert.notEqual(checkApproach({ from: { card: "" } }), null);
  assert.notEqual(checkApproach({ along: "yes" }), null);
  const a = approachFrom({ from: { card: "b2" }, along: true })!;
  const q = approachQuery(a);
  assert.match(q, /from=card:b2/);
  assert.match(q, /along=1/);
  const back = splitApproach(`#chart/world/u:sol?${q}`).approach!;
  assert.deepEqual(back.from, { card: "b2" });
  assert.equal(back.along, true);
  // The plan itself starts once that card's place is open: the shell resolves it to a rung first.
  assert.equal(journeyPlan({ to: "world", approach: { from: { card: "b2" } } }).ok, false);
});

test("a route pointer is a ship and two dates, and nothing more", () => {
  assert.deepEqual(routeFrom({ ship: "s1", from_s: 0, to_s: 86400 }), { ship: "s1", from_s: 0, to_s: 86400 });
  assert.equal(routeFrom({ ship: "s1", from_s: 10, to_s: 5 }), null);
  assert.equal(routeFrom({ ship: "s1", legs: [] }), null);
  assert.equal(routeFrom({ ship: "" }), null);
});

test("a card's own level and the levels it can be zoomed into from", () => {
  assert.equal(cardRung(card()), "world");
  assert.equal(cardRung({ scale: "system", instrument: "sse.workspace.gm", selected: null }), "system");
  assert.equal(cardRung({ scale: "world", instrument: "sse.workspace.gm.surface", selected: "u:sol/earth" }), "site");
  const from = zoomFroms(card());
  assert.ok(from.includes("system") && from.includes("galaxy") && from.includes("web"));
  assert.ok(!from.includes("world") && !from.includes("stars"), "not its own level, nor a held one");
});

test("the dials: one smooth zoom turns the HUD and words off with it", () => {
  const t = travelFor({ by: "zoom", from: "web" }, undefined)!;
  assert.deepEqual(dialsOf(t), { stops: "each", hud: "at_stops", words: "captions", pace: "stately" });
  const smooth = withDial(t, "stops", "none");
  assert.deepEqual(dialsOf(smooth), { stops: "none", hud: "never", words: "none", pace: "stately" });
  assert.equal(withDial(t, "pace", "brisk").pace, "brisk");
  // Changing the level keeps the dials as they were.
  assert.equal(travelFor({ by: "zoom", from: "system" }, withDial(t, "pace", "slow"))!.pace, "slow");
});

test("the card's back says how it arrives in words", () => {
  const b = { ...card(), travel: travelFor({ by: "zoom", from: "system" }, undefined)! };
  assert.equal(travelLine(b), "Zoom in from the system: 2 levels, stopping at each, stately");
  assert.equal(arriveWords({ by: "card", card: "b2" }, () => "Kestrel's Tarn"), "From the postcard Kestrel's Tarn");
  assert.equal(arriveWords({ by: "route" }), "Along the route");
});

test("the journey ends on the card's own camera width", () => {
  const end = cardEnd({ about: "u:sol/earth", eye_dir: [1, 0, 0], eye_m: 1e7, up: [0, 0, 1], fov_deg: 90, exposure: { mode: "eye", ev: 0 }, keep: [0, 0, 1, 1] })!;
  assert.ok(Math.abs(end.width_m - 2e7) < 1);
  assert.equal(cardEnd(undefined), undefined);
  const p = journeyPlan({ to: "world", approach: { from: "system" }, end });
  assert.ok(p.ok);
  if (p.ok) assert.deepEqual(p.plan.path.map((e) => e.rung), ["system", "world"]);
});

test("the chart room draws the levels from the system down, and shows the one nearer the card at a seam", () => {
  assert.deepEqual(roomRungsFor("site", ["system", "world", "site"]), ["system", "world", "site"]);
  assert.deepEqual(roomRungsFor("world", ["system", "world", "site"]), ["system", "world"]);
  const v = (entry: number, opacity: number) => ({ entry, rung: "system" as const, width_m: 1, eye_dir: [1, 0, 0] as [number, number, number], up: [0, 0, 1] as [number, number, number], opacity });
  const room = (e: number) => e >= 2;
  assert.equal(roomCam({ views: [v(1, 1)] }, room), null);
  assert.equal(roomCam({ views: [v(2, 1), v(3, 0.2)] }, room)!.entry, 2);
  assert.equal(roomCam({ views: [v(2, 1), v(3, 0.7)] }, room)!.entry, 3);
});
