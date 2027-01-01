import { test } from "node:test";
import assert from "node:assert/strict";
import { approachFrom, approachQuery, checkApproach, splitApproach } from "../src/approach.ts";
import { addCard, cardsFrom, routeFrom, travelFrom, withTravel, TRAVEL_MOST_BYTES } from "../src/bookmark.ts";
import { journeyPlan } from "../src/journey.ts";
import { roomCam, roomRungsFor } from "../src/journey-play.ts";
import { arriveByOf, arriveWords, canLand, cardEnd, fliesLanding, cardRung, dialsOf, isTravelogue, playTravel, readyLights, readyWords, screenJourney, travelFor, travelKey, travelLine, waitingTravel, withDial, withLanding, zoomFroms } from "../src/travelogue.ts";
import { GM_PEER, PlayerReplica, memoryRoom } from "../src/p2p.ts";
import type { Board } from "../src/board.ts";

// Travelogues (TL1, TL4, GZ3): a postcard's optional travel part, the "Arrive by" row and the chart room's levels.

// A Globe card of Earth as a save file holds it (the date follows the campaign's).
const card = () => cardsFrom([{ schema: "sse.bookmark/2", id: "b1", name: "Earth, Globe", scope: "u:sol", at_yr: null, instrument: "sse.workspace.gm.body", scale: "world", view: { style: "true" }, selected: "u:sol/earth" }])[0]!;

test("a card without a travel part is a still that opens by a cut", () => {
  const b = card();
  assert.equal(isTravelogue(b), false);
  assert.deepEqual(arriveByOf(b), { by: "cut" });
  assert.equal(travelLine(b), "Cut: it simply opens");
});

test("Arrive by sets and takes off the travel part, and the card's own record is untouched", () => {
  let list = addCard([], card());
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
  const list = withTravel(addCard([], card()), "b1", travelFor({ by: "zoom", from: "system" }, undefined));
  const back = cardsFrom(JSON.parse(JSON.stringify(list)));
  assert.deepEqual(back[0]!.travel, list[0]!.travel);
  const bad = cardsFrom([{ ...list[0], travel: { from: "nowhere" } }]);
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
  assert.ok(from.includes("stars") && !from.includes("world"), "not its own level");
});

test("the dials: one smooth zoom turns the HUD and words off with it", () => {
  const t = travelFor({ by: "zoom", from: "web" }, undefined)!;
  assert.deepEqual(dialsOf(t), { stops: "each", hud: "at_stops", words: "captions", pace: "stately", path: "straight", mark: "on" });
  const smooth = withDial(t, "stops", "none");
  assert.deepEqual(dialsOf(smooth), { stops: "none", hud: "never", words: "none", pace: "stately", path: "straight", mark: "off" });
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

// A card of the Land screen as "Take a postcard" keeps it: the site, the hour and the craft.
const site = () => cardsFrom([{ schema: "sse.bookmark/2", id: "b2", name: "The drop", scope: "u:sol", at_yr: 5, instrument: "sse.workspace.gm.surface", scale: "world", view: { style: "true" }, selected: "u:sol/earth", site: { lat_deg: 10, lon_deg: 20, time: "dawn", lander: "turnstone" } }])[0]!;

test("a card of a landing site can fly its landing, and keeps that in the save file", () => {
  const list = withTravel(addCard([], site()), "b2", travelFor({ by: "landing" }, undefined));
  const b = cardsFrom(JSON.parse(JSON.stringify(list)))[0]!;
  assert.equal(isTravelogue(b), true);
  assert.equal(fliesLanding(b), true);
  assert.deepEqual(arriveByOf(b), { by: "landing" });
  assert.equal(travelLine(b), "Fly the landing");
  assert.equal(b.site?.lander, "turnstone");
  // An eye over the ground is no landing, and neither is a globe, whatever the travel part says.
  assert.equal(canLand({ ...b, site: { ...b.site!, arrive: { height_m: 40 } } }), false);
  assert.equal(fliesLanding({ ...card(), travel: b.travel! }), false);
});

test("a zoom to a site can end with the landing, and says so", () => {
  const zoom = travelFor({ by: "zoom", from: "system" }, undefined)!;
  assert.equal(fliesLanding({ ...site(), travel: zoom }), false);
  const both = withLanding(zoom, true);
  assert.equal(fliesLanding({ ...site(), travel: both }), true);
  assert.match(travelLine({ ...site(), travel: both }), /^Zoom in from the system.*, then down in the lander$/);
  // Another start keeps it; unticked, only the zoom is left.
  assert.equal(travelFor({ by: "zoom", from: "galaxy" }, both)!.ends, "landing");
  assert.deepEqual(withLanding(both, false), zoom);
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

// --- dropped on a channel (TL5) ---

test("a Show step sends a travelogue with its way of arriving, and a cut card without one", async () => {
  const { showOf } = await import("../src/playbook.ts");
  const zoom = { ...card(), travel: travelFor({ by: "zoom", from: "galaxy" }, undefined)! };
  const preset = { id: "p1", title: "Arrive at Earth", to: "everyone" as const, steps: [{ show: { bookmark: "b1" } }] };
  const sent = showOf(preset, preset.steps[0]!, [zoom])!;
  assert.ok("scope" in sent && sent.travel?.from === "galaxy" && sent.play === undefined);
  const cut = showOf(preset, preset.steps[0]!, [card()])!;
  assert.ok("scope" in cut && cut.travel === undefined);
  // From another card or along a route waits for TL2 and TL3: the screens get the card alone.
  const other = showOf(preset, preset.steps[0]!, [{ ...card(), travel: travelFor({ by: "card", card: "b2" }, undefined)! }])!;
  assert.ok("scope" in other && other.travel === undefined);
});

test("a players' screen zooms through the levels it draws, and fades below them", () => {
  const sent = { scope: "u:sol", scale: "world", instrument: "sse.workspace.gm.body", selected: "u:sol/earth" };
  assert.deepEqual(screenJourney({ ...sent, travel: { from: "web" } }), { from: "web", to: "galaxy" });
  assert.deepEqual(screenJourney({ ...sent, travel: { from: "cluster" } }), { from: "cluster", to: "galaxy" });
  assert.equal(screenJourney({ ...sent, travel: { from: "galaxy" } }), null, "nothing above the place to zoom through on a screen");
  assert.equal(screenJourney({ ...sent, travel: { from: "system" } }), null, "the system level is not on players' screens yet");
  assert.equal(screenJourney(sent), null);
});

test("a ready report names its send by place and way, not by its words or the GM's Play", () => {
  const s = { scope: "u:sol", selected: "u:sol/earth", travel: { from: "web" as const } };
  assert.equal(travelKey(s), travelKey({ ...s, title: "Another name", play: 3 } as typeof s));
  assert.notEqual(travelKey(s), travelKey({ ...s, selected: "u:sol/mars" }));
  assert.notEqual(travelKey(s), travelKey({ ...s, travel: { from: "galaxy" } }));
});

test("the Switchboard's lights: one per screen, from its last word on this send", () => {
  const screens = [{ id: "a", name: "Big screen" }, { id: "b", name: "Tablet" }, { id: "c", name: "Phone" }];
  const lights = readyLights(screens, { a: { key: "k1", state: "ready" }, b: { key: "k0", state: "ready" }, c: { key: "k1", state: "getting" } }, "k1");
  assert.deepEqual(lights.map((l) => l.state), ["ready", "waiting", "getting"], "a word about an older send is no word");
  assert.match(readyWords(lights), /^1 of 3 screens ready/);
  assert.equal(readyWords(lights.map((l) => ({ ...l, state: "ready" as const }))), "All 3 screens are ready.");
});

test("Play starts every waiting travelogue on the board once, and nothing else", () => {
  const place = { scope: "u:sol", title: "Earth", travel: { from: "web" as const } };
  const board = { over: [], lines: { everyone: { source: place }, "role:crew": { source: { scope: "u:sol", title: "Mars" } } }, screens: {}, signal: {}, redirects: {} } as unknown as Board;
  assert.equal(waitingTravel(board).length, 1);
  const played = playTravel(board, 7);
  assert.equal((played.lines.everyone!.source as { play?: number }).play, 7);
  assert.equal((played.lines["role:crew"]!.source as { play?: number }).play, undefined);
  assert.equal(waitingTravel(played).length, 0);
  assert.equal((playTravel(played, 8).lines.everyone!.source as { play?: number }).play, 7, "a second Play does not restart it");
});

test("a players' screen tells the GM's machine how ready it is, and only the GM's machine", async () => {
  const room = memoryRoom();
  const gm = room.hub(GM_PEER);
  const other = room.hub("player-2");
  const heard: unknown[] = [];
  const overheard: unknown[] = [];
  gm.onMessage((m) => heard.push(m));
  other.onMessage((m) => overheard.push(m));
  const replica = new PlayerReplica(room.hub("player-1"), () => Promise.reject(new Error("no manifest here")), { kernel: "", app: "test", now: () => 0 });
  replica.ready("scr-1", "k1", "ready");
  await new Promise((r) => setTimeout(r, 0));
  assert.deepEqual(heard, [{ t: "ready", from: "player-1", to: GM_PEER, screen: "scr-1", key: "k1", state: "ready" }]);
  assert.deepEqual(overheard, []);
});
