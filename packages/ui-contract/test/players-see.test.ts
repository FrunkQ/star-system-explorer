// What leaves the GM's machine for each role: a send never names what a role does not know, and says so to the GM.
import { test } from "node:test";
import assert from "node:assert/strict";
import { campaignGrounds, pickGround } from "../src/grounds.ts";
import { ORBIT_SCREEN } from "../src/landing.ts";
import type { PlayerFact, PlayerScene } from "../src/player-scene.ts";
import { forAudience, knowsAllPlaced, maySee, playersGet, type Look } from "../src/players-see.ts";
import type { Shown, ShownPlace } from "../src/seat.ts";

const SYS = "u:k/sys:0";
const TARN = `${SYS}/body:3`;
const WRECK = `${TARN}/ship:1`;
const SECRET = "Sallow Wreck";
const orbit: PlayerFact = { field: "orbit.semi_major_axis", band: [1e11, 2e11] };
const scene = (audience: string, scope: string, xs: Record<string, PlayerFact[]>): PlayerScene => ({ audience, scope, subjects: Object.entries(xs).map(([address, facts]) => ({ address, view: "v", facts, tags: [] })) });
/** Everyone knows the world and not the wreck on it; `crew` knows both. */
const look: Look = (who, scope) => {
  const all: Record<string, PlayerFact[]> = { [SYS]: [], [TARN]: who === "everyone" ? [] : [orbit], ...(who === "everyone" ? {} : { [WRECK]: [] }) };
  return scene(who, scope, Object.fromEntries(Object.entries(all).filter(([a]) => a.startsWith(scope))));
};
const send = (over: Partial<ShownPlace>): ShownPlace => ({ scope: SYS, instrument: "sse.workspace.gm", part: "sse.view.chart", title: SECRET, ...over }) as ShownPlace;
const got = (s: Shown, who = "everyone") => forAudience(s, who, look);

test("a send of a thing only the GM knows of leaves without a word of it", () => {
  const s = send({ selected: WRECK, world: WRECK, pose: { about: WRECK } as never, photo: { picture: "x", audience: "gm", taken: "", what: SECRET } });
  const out = got(s)!;
  assert.ok("scope" in out && out.scope === SYS && out.selected === null, JSON.stringify(out));
  assert.ok(!JSON.stringify(out).includes(WRECK) && !JSON.stringify(out).includes(SECRET), JSON.stringify(out));
  assert.deepEqual(got(s, "crew"), s, "a role that knows it gets it whole");
  assert.deepEqual(got(s, "gm"), s);
  // Framed on it with nothing picked: the camera alone would point at it.
  assert.ok(!JSON.stringify(got(send({ selected: null, pose: { about: WRECK } as never }))).includes(WRECK));
});

test("a landing goes without what stands there unknown, and a place that is a secret shows nothing", () => {
  const s = send({ selected: TARN, landing: { body: TARN, label: "Tarn", built: [{ id: WRECK, name: SECRET }, { id: TARN, name: "known" }] } as never });
  const out = got(s) as ShownPlace;
  assert.deepEqual((out.landing as unknown as { built: { id: string }[] }).built.map((b) => b.id), [TARN]);
  assert.deepEqual(got(send({ scope: WRECK })), { off: true });
});

for (const field of ["name", "name.common"]) test(`a landing named after a hidden thing (its ${field}) goes by where it is`, () => {
  const named: Look = (who, scope) => scene(who, scope, { [TARN]: [], ...(who === "everyone" ? {} : { [WRECK]: [{ field, value: SECRET }] }) });
  const s = (label: string) => send({ selected: TARN, title: `Tarn, landing at ${label}`, landing: { body: TARN, label: "Tarn", system: SYS, phase: "down", lander: "x", hour_deg: 0, world: { radius_m: 1, star_k: 1, sun_radius: 1 }, site: { lat_deg: 10, lon_deg: 20, label } } as never });
  for (const label of [SECRET, `Beside ${SECRET}`, "Sallow"]) {
    const out = forAudience(s(label), "everyone", named)!;
    assert.ok(!JSON.stringify(out).includes("Sallow"), JSON.stringify(out));
    assert.match((out as ShownPlace).title!, /^Tarn, landing at 10° N, 20° E/);
    assert.deepEqual(forAudience(s(label), "crew", named), s(label), "whoever knows it is told");
  }
  assert.deepEqual(forAudience(s("Low Plain"), "everyone", named), s("Low Plain"));
});

test("a role that has found a world but not the system it is in is shown the world, and the system is not named", () => {
  // Fog of war: `scout` starts knowing nothing, and is then told of one world.
  const fog = (known: string[]): Look => (who, scope) => (who === "gm" ? look("gm", scope) : scene(who, scope, Object.fromEntries(known.filter((a) => a.startsWith(scope)).map((a) => [a, []]))));
  const s = send({ selected: null });
  assert.deepEqual(forAudience(s, "scout", fog([])), { off: true });
  const out = forAudience(s, "scout", fog([TARN]))!;
  assert.ok("scope" in out && out.scope === SYS, JSON.stringify(out));
  assert.ok(!JSON.stringify(out).includes(SECRET), "its name stays back");
});

test("nothing goes while what a role knows is still being asked, and what nobody lists is no secret", () => {
  assert.equal(forAudience(send({ selected: WRECK }), "everyone", () => null), null);
  assert.equal(maySee(look, "everyone", SYS, "u:k/galaxy:9"), true);
  assert.deepEqual(got({ off: true, card: "Back soon" }), { off: true, card: "Back soon" });
});

test("the GM is told when a send shows its players little or nothing", () => {
  assert.match(playersGet(send({ selected: WRECK }), "everyone", look)!, /do not know what you picked/);
  assert.match(playersGet(send({ selected: TARN }), "everyone", look)!, /star alone/, "they know the world, not its orbit");
  assert.equal(playersGet(send({ selected: TARN }), "crew", look), null);
  assert.match(playersGet(send({ part: undefined, screen: ORBIT_SCREEN, selected: null }), "everyone", look)!, /no world is picked/);
  assert.equal(playersGet(send({ part: undefined, screen: ORBIT_SCREEN, selected: TARN }), "everyone", look), null);
});

test("a postcard taken on the ground waits behind a held screen only for a role that knows all that stands there", () => {
  assert.equal(knowsAllPlaced(look, "everyone", TARN), false);
  assert.equal(knowsAllPlaced(look, "crew", TARN), true);
  const card = { id: "c", name: "On Tarn", scope: SYS, world: TARN, selected: TARN, at_yr: 1, instrument: "sse.workspace.gm.surface", site: { lat_deg: 1, lon_deg: 2 } };
  const list = campaignGrounds([card as never], () => "data:image/jpeg;base64,x");
  assert.equal(list.length, 1, "a ground card is a postcard");
  const pick = (who: string) => pickGround(list, 0, (_s, _a, ground) => !ground || knowsAllPlaced(look, who, ground));
  assert.equal(pick("everyone"), null);
  assert.equal(pick("crew")?.id, "c");
});
