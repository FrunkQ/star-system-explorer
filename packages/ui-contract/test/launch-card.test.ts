import { test } from "node:test";
import assert from "node:assert/strict";
import { approachFrom, approachQuery, checkApproach } from "../src/approach.ts";
import { cardsFrom } from "../src/bookmark.ts";
import { landingLinkSite } from "../src/landing.ts";
import { parsePlaceHash, placeHash, siteLaunchOf } from "../src/place.ts";
import { arriveByOf, canLaunch, fliesAt, isTravelogue, travelFor, travelLine, withLanding } from "../src/travelogue.ts";

// A postcard that launches a rocket, and one that goes on to another by itself (LP6).

const PAD = { lat_deg: 25.9971, lon_deg: -97.1581 };
const LAUNCH = { rocket: "design:starship-v3-stack", pad: "catch", heading_deg: 106.5 };
const card = (site: object, travel?: object) =>
  cardsFrom([{ schema: "sse.bookmark/2", id: "b1", name: "Pad 2", scope: "u:sol/sys:sun", at_yr: 0, at_s: 1, instrument: "sse.workspace.gm.surface", scale: "world", world: "u:sol/sys:sun/body:earth", selected: "u:sol/sys:sun/body:earth", view: { style: "true" }, site, ...(travel ? { travel } : {}) }])[0]!;

test("a card of a site with a rocket on it can launch it, and only such a card", () => {
  const b = card({ ...PAD, launch: LAUNCH }, { ends: "launch" });
  assert.deepEqual(b.site!.launch, LAUNCH, "the save file keeps what is launched");
  assert.equal(fliesAt(b), "launch");
  assert.ok(isTravelogue(b));
  assert.deepEqual(arriveByOf(b), { by: "launch" });
  assert.equal(travelLine(b), "Watch the launch");
  assert.equal(fliesAt(card(PAD, { ends: "launch" })), null, "no rocket, no launch");
  assert.equal(canLaunch(card(PAD)), false);
  assert.equal(fliesAt(card({ ...PAD, launch: LAUNCH }, { ends: "landing" })), "landing", "the pad can be landed at too");
  assert.equal(fliesAt(card({ ...PAD, launch: LAUNCH })), null, "a rocket standing there leaves only when the card says so");
});

test("a zoom to the pad can end with the launch", () => {
  const zoom = travelFor({ by: "zoom", from: "galaxy" }, undefined)!;
  assert.equal(withLanding(zoom, true, "launch").ends, "launch");
  assert.match(travelLine(card({ ...PAD, launch: LAUNCH }, withLanding(zoom, true, "launch"))), /then up on the rocket/);
});

test("the link to the pad says which rocket, which pad and which way", () => {
  const at = { scale: "world" as const, system: "u:sol/sys:sun", world: "u:sol/sys:sun/body:earth", screen: "surface", site: { ...PAD, launch: LAUNCH } };
  assert.deepEqual(parsePlaceHash(placeHash(at))!.site!.launch, LAUNCH);
  assert.deepEqual(landingLinkSite({ system: "u:sol/sys:sun", body: "u:sol/sys:sun/body:earth", site: PAD, phase: "choose", lander: "capsule", world: { radius_m: 6.4e6, star_k: 5772, sun_radius: 0.0047 }, launch: { id: LAUNCH.rocket, look: "catch", heading_deg: 106.5 } })!.launch, LAUNCH);
  for (const rocket of [undefined, 7, "starship", "design:", "design:a b", `rocket:${"x".repeat(97)}`, "script:x"]) assert.equal(siteLaunchOf({ rocket }), null, String(rocket));
  assert.deepEqual(siteLaunchOf({ rocket: "rocket:a", pad: "<b>", heading_deg: 400 }), { rocket: "rocket:a" }, "what cannot be read is left out");
});

test("a card names the one it goes on to, in the file and in a link, and keeps it when its arrival is changed", () => {
  const t = { ends: "launch", next: { card: "sse.sol-today.flight-16.orbit" } };
  assert.equal(checkApproach(t), null);
  assert.deepEqual(approachFrom(t)!.next, t.next);
  assert.match(approachQuery(approachFrom(t)!), /next=sse\.sol-today\.flight-16\.orbit/);
  assert.ok(checkApproach({ next: "somewhere" }));
  assert.ok(checkApproach({ next: { card: "" } }));
  assert.deepEqual(travelFor({ by: "zoom", from: "web" }, approachFrom(t)!)!.next, t.next);
});
