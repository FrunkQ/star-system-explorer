// Going to a postcard from anywhere (packages/shell/src/postcards/arrive.ts), and framing a flight's route for a
// card's front (route-frame.ts): the pure parts.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { fliesLanding, PRESENT_S, STARTER_IDS, weatherDay, type Card, type PackDoc, type Postcard } from "../../packages/ui-contract/src/index.ts";
import { arrival, aboutShip, cardHere, howToOpen, namedFor } from "../../packages/shell/src/postcards/arrive.ts";
import { frameRoute, orbitPath, type V3 } from "../../packages/shell/src/postcards/route-frame.ts";

const pack = (id: string) => JSON.parse(readFileSync(new URL(`../../store-packs/${id}/pack.json`, import.meta.url), "utf8")) as PackDoc & { provides: { other: { postcard_sets: { cards: Postcard[] }[]; groups: Parameters<typeof namedFor>[1][] } } };
const bug = pack("another-bug-hunt");
const hail = pack("hail-mary");
const cards = (p: typeof bug) => p.provides.other.postcard_sets[0]!.cards;

test("every card of a pack that brings systems opens in a campaign of any universe", () => {
  for (const p of [bug, hail]) {
    for (const c of cards(p)) {
      const b = cardHere(c.bookmark as Card, "mine", [p], STARTER_IDS);
      assert.match(b.scope, /^u:mine\/sys:/, c.id);
      assert.ok(howToOpen(b.scope, [p], STARTER_IDS), c.id);
      assert.ok(!JSON.stringify(b).includes("u:kestrel/"), `${c.id} still names the universe it was taken in`);
    }
  }
  assert.deepEqual(howToOpen("u:mine/sys:samsa", [bug], STARTER_IDS), { command: "pack_system", id: "samsa" });
  assert.deepEqual(howToOpen("u:mine/sys:tau-ceti", [hail], STARTER_IDS), { command: "pack_system", id: "tau_ceti" });
  assert.deepEqual(howToOpen("u:mine/sys:sol", [], STARTER_IDS), { command: "sol" });
  assert.deepEqual(howToOpen("u:mine/sys:alpha-centauri", [], STARTER_IDS), { command: "starter", id: "alpha_centauri" });
  // Without the pack nothing here can open it, and the card is left as it was.
  assert.equal(howToOpen("u:mine/sys:samsa", [], STARTER_IDS), null);
  assert.equal(cardHere(cards(bug)[0]!.bookmark as Card, "mine", [], STARTER_IDS), cards(bug)[0]!.bookmark);
});

test("each ground card of the bug hunt is named for a thing of the pack's set", () => {
  const group = bug.provides.other.groups[0]!;
  const named = cards(bug).filter((c) => c.bookmark.site && !fliesLanding(c.bookmark as Card)).map((c) => namedFor(c, group)?.name);
  assert.deepEqual(named, ["radio tower", "Heron Station", "Greta Base", "landing zone", "the ship in the hills", "Greta Base"]);
});

const session = (facts: Record<string, Record<string, unknown>>, p: PackDoc) => ({ stack: () => ({ base: [p], added: [] }), resolvedSystem: async () => ({ ok: true, result: { facts } }) }) as never;

test("what a card shows that is not here is said, and not once it is", async () => {
  const c = cards(hail).find((x) => x.id.endsWith("card-blip-a"))!;
  const b = c.bookmark as Card;
  assert.deepEqual((await arrival(session({}, hail), c, b, hail.id)).lacks, { what: "ships", names: ["Blip-A"] });
  const put = { "u:kestrel/sys:tau-ceti/ship:@card-fan-hail-mary-card-blip-a-1-0": { name: "Blip-A", "construct.design": { design: "fan.hail-mary.blip-a" } } };
  const there = await arrival(session(put, hail), c, b, hail.id);
  assert.equal(there.lacks, null);
  assert.equal(there.to.selected, Object.keys(put)[0]);
  assert.equal(there.to.pose?.about, Object.keys(put)[0]);
  assert.equal(there.to.route?.ship, Object.keys(put)[0], "a ride follows the one put down here");
  // A world's own card lacks nothing, and its camera is left alone.
  const w = cards(hail).find((x) => x.id.endsWith("card-erid"))!;
  assert.deepEqual(await arrival(session({}, hail), w, w.bookmark as Card, hail.id), { to: w.bookmark, lacks: null });
  assert.equal(aboutShip(b, null), b);
});

test("a ground card looks at the thing it is named for, where that stands on this campaign's ground", async () => {
  const world = "u:kestrel/sys:samsa/body:5";
  const place = (name: string, lat: number, lon: number) => ({ "thing.level": "place", "feature.kind": "site", "name.common": `Samsa VI colony ${name}`, "place.lat": (lat * Math.PI) / 180, "place.lon": (lon * Math.PI) / 180 });
  const facts = { [world]: { "body.radius": 6.2e6 }, [`${world}/feature:@a`]: place("Heron Station", 10, 20), [`${world}/feature:@b`]: place("landing zone", 9.9, 20) };
  const c = cards(bug).find((x) => x.id.endsWith("card-heron-station"))!;
  assert.equal((await arrival(session({ [world]: facts[world]! }, bug), c, c.bookmark as Card, bug.id)).lacks?.what, "set");
  const { to, lacks } = await arrival(session(facts, bug), c, c.bookmark as Card, bug.id);
  assert.equal(lacks, null);
  // From the south, where the rest of the set is, looking north and down.
  assert.ok(to.site!.lat_deg < 10 && to.site!.lat_deg > 9.99, String(to.site!.lat_deg));
  assert.equal(to.site!.arrive!.heading_deg! % 360, 0);
  assert.ok(to.site!.arrive!.pitch_deg! < 0 && to.site!.arrive!.height_m > 20);
});

test("a landing card comes down on this campaign's own pad, as the storm it asks for is overhead", async () => {
  const world = "u:kestrel/sys:samsa/body:5";
  const pad = [9.9, 20];
  const facts = { [world]: { "body.radius": 6.2e6 }, [`${world}/feature:@b`]: { "thing.level": "place", "feature.kind": "site", "name.common": "Samsa VI colony landing zone", "place.lat": (pad[0]! * Math.PI) / 180, "place.lon": (pad[1]! * Math.PI) / 180 } };
  const c = cards(bug).find((x) => x.id.endsWith("card-landing-drop"))!;
  const b = c.bookmark as Card;
  assert.ok(fliesLanding(b) && b.site!.lander === "sse.starship-parts.dunlin");
  // A storm born 6 days on that crosses the pad 6 days after.
  const at_s = PRESENT_S;
  const day0 = weatherDay(at_s);
  const track = [[day0 + 6, pad[0], pad[1]! + 30], [day0 + 12, pad[0], pad[1]], [day0 + 15, pad[0], pad[1]! - 15]];
  const storm = { id: "s1", kind: "tropical-cyclone", lat_deg: pad[0], lon_deg: pad[1]! + 30, size_km: 600, strength: 50, born: day0 + 6, ends: day0 + 15, why: "", track };
  const k = (storms: object[]) => ({ ...(session(facts, bug) as object), weather: async () => ({ ok: true, data: storms }) }) as never;
  const { to, lacks } = await arrival(k([storm]), c, b, bug.id, at_s, at_s - 86400n * 365n);
  assert.equal(lacks, null);
  assert.ok(Math.abs(to.site!.lat_deg - pad[0]!) < 1e-6 && Math.abs(to.site!.lon_deg - pad[1]!) < 1e-6);
  assert.equal(to.site!.arrive, undefined, "it lands, it is not an eye put over the ground");
  assert.ok(Math.abs(to.at_s! / 86400 - 12) < 0.2, String(to.at_s));
  // With no storm in reach it lands on the card's own date.
  assert.equal((await arrival(k([]), c, b, bug.id, at_s, null)).to.at_yr, b.at_yr);
  // Without the pad it is offered first.
  assert.equal((await arrival(session({ [world]: facts[world]! }, bug), c, b, bug.id, at_s, null)).lacks?.what, "set");
});

test("a route fills the picture and leaves a corner for the craft", () => {
  const AU = 1.496e11;
  // Half an ellipse from 1 AU to 5.2 AU.
  const [a, e] = [3.1 * AU, 2.1 / 3.1];
  const path = Array.from({ length: 60 }, (_, i): V3 => {
    const f = (i / 59) * Math.PI;
    const r = (a * (1 - e * e)) / (1 + e * Math.cos(f));
    return [r * Math.cos(f), r * Math.sin(f), 0];
  });
  const { camera, craft } = frameRoute(path, [path[0]!, path.at(-1)!], { width: 640, height: 640 });
  const at = path.map((p) => camera.put(p));
  for (const p of at) assert.ok(p.x > 0 && p.x < 640 && p.y > 0 && p.y < 640, "the whole route is in the picture");
  const wide = Math.max(...at.map((p) => p.x)) - Math.min(...at.map((p) => p.x));
  const high = Math.max(...at.map((p) => p.y)) - Math.min(...at.map((p) => p.y));
  assert.ok(Math.max(wide, high) > 380, `it fills it: ${wide} by ${high} px`);
  assert.ok(craft.x >= 0 && craft.y >= 0 && craft.x + craft.w <= 640 && craft.y + craft.h <= 640 && craft.w > 120);
  const inside = at.filter((p) => p.x > craft.x && p.x < craft.x + craft.w && p.y > craft.y && p.y < craft.y + craft.h).length;
  assert.ok(inside <= 6, `${inside} of 60 points of the route run through the craft's corner`);
  // A circular orbit's path comes back round at one distance.
  const v = Math.sqrt(1.327e20 / AU);
  const ring = orbitPath([AU, 0, 0], [0, v, 0], 2 * Math.PI * Math.sqrt(AU ** 3 / 1.327e20))!;
  for (const p of ring) assert.ok(Math.abs(Math.hypot(...p) / AU - 1) < 1e-3);
});

test("the base set, made in the sample campaign's own Sol, opens this campaign's", () => {
  const set = JSON.parse(readFileSync(new URL("../../packs/base-presentation/postcards.json", import.meta.url), "utf8")) as { cards: Postcard[] };
  assert.ok(set.cards.length >= 3);
  for (const c of set.cards) {
    const b = cardHere(c.bookmark as Card, "mine", [], STARTER_IDS);
    assert.equal(b.scope, "u:mine/sys:sol", c.id);
    assert.match(b.pose!.about, /^u:mine\/sys:sol\/body:(earth|moon|(venus|saturn)\/(ship|station):\w+)$/);
    assert.ok(!JSON.stringify(b).includes("@"), `${c.id} names nothing of the sample's`);
  }
});
