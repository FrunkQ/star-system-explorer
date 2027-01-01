// What leaves the GM's machine for each role: a send never names what a role does not know, and says so to the GM.
import { test } from "node:test";
import assert from "node:assert/strict";
import { campaignGrounds, pickGround } from "../src/grounds.ts";
import type { Groundwork } from "../src/groundworks.ts";
import { landingMoved, ORBIT_SCREEN, type LandingShow } from "../src/landing.ts";
import type { PartyShip } from "../src/party.ts";
import type { PlayerFact, PlayerScene } from "../src/player-scene.ts";
import { forAudience, partyFor, knowsAllPlaced, maySee, playersGet, sendFix, type Look } from "../src/players-see.ts";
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

test("a landing that has moved on from a hidden thing takes its words along, and old ones that name it are not sent", () => {
  const named: Look = (who, scope) => scene(who, scope, { [TARN]: [], ...(who === "everyone" ? {} : { [WRECK]: [{ field: "name", value: SECRET }] }) });
  const land = (lat_deg: number, label: string) => ({ body: TARN, label: "Tarn", system: SYS, phase: "down", lander: "x", hour_deg: 0, world: { radius_m: 1, star_k: 1, sun_radius: 1 }, site: { lat_deg, lon_deg: 20, label } });
  const old = send({ selected: TARN, title: `Tarn, landing at ${SECRET}`, site: { lat_deg: 10, lon_deg: 20 }, landing: land(10, SECRET) as never });
  const moved = landingMoved(old, land(-20, ""));
  assert.match(moved.title!, /^Tarn, landing at 20° S, 20° E/);
  assert.deepEqual(moved.site, { lat_deg: -20, lon_deg: 20 });
  // Should words from before still ride with it, whoever does not know the thing gets neither them nor the photograph.
  const stale = { ...moved, title: old.title!, photo: { picture: "x", audience: "gm", taken: "", what: `Beside ${SECRET}` } };
  const out = forAudience(stale, "everyone", named) as ShownPlace;
  assert.ok(!JSON.stringify(out).includes(SECRET), JSON.stringify(out));
  assert.equal(out.title, moved.title);
  assert.deepEqual(forAudience(stale, "crew", named), stale);
});

test("the game master standing in a hollow someone is not told of is not said to be under the ground", () => {
  const room: Groundwork = { groundwork: `${TARN}/groundwork:room`, world: TARN, id: "room", artificial: true, name: "", shape: { line: [[1, 0]], half_width_m: 9, side_m: 0, change: { to_m: [-20] }, only: "dig", under: { high_m: 5 } } };
  const s = send({ selected: TARN, landing: { body: TARN, label: "Tarn", works: [room], pose: { x_m: 1, y_m: 2, yaw: 0, pitch: 0, drone: false, below_m: 20 } } as never });
  const pose = (works: Groundwork[]) => ((forAudience(s, "everyone", look, () => works) as ShownPlace).landing as unknown as LandingShow).pose;
  assert.equal(pose([room])!.below_m, 20);
  assert.deepEqual(pose([]), { x_m: 1, y_m: 2, yaw: 0, pitch: 0, drone: false });
});

test("each role is sent the ground it knows of, and nothing says that some was left out", () => {
  const pit = (id: string, lat: number, to_m?: number): Groundwork => ({ groundwork: `${TARN}/groundwork:${id}`, world: TARN, id, artificial: true, name: id, shape: { line: [[lat, 0]], half_width_m: 5, side_m: 5, change: to_m === undefined ? { by_m: -9 } : { to_m: [to_m] } } as never });
  const wall: Groundwork = { ...pit("wall", 1, 40), name: "", shape: { line: [[1, 0], [1, 1]], half_width_m: 5, side_m: 5, change: { to_m: [40] }, freeboard_m: 2 } as never };
  const breaks = (n: number) => ({ cuts: [], places: Array.from({ length: n }, (_, i) => ({ level_m: i, deep_m: i, after_s: i })) });
  const dam = { crest_m: 40, flood: { breaks: breaks(2) } } as never;
  const table = [pit("open", 2), wall, pit("first", 3, 1), pit("second", 4, 1)];
  const s = send({ selected: TARN, landing: { body: TARN, label: "Tarn", works: table, dams: { wall: dam } } as never });
  const sees = (list: Groundwork[] | null, who = "crew") => forAudience(s, who, look, () => list) as ShownPlace | null;
  const land = (x: ShownPlace | null) => x!.landing as unknown as LandingShow;

  assert.ok(!("works" in land(sees([], "everyone"))), "hidden again since it was made up: the ground goes too");
  assert.deepEqual(sees(table), s);
  assert.equal(sees(null), null, "nothing goes while it is being read");
  const less = land(sees([pit("open", 2)]));
  assert.deepEqual(less.works!.map((w) => w.id), ["open"]);
  assert.ok(!("dams" in less), "a wall they do not know of holds no lake");
  assert.ok(!("works" in land(sees([]))));
  // A wall passed off as natural has another id, and its flood speaks only of the places they know.
  const told = land(sees([{ ...wall, id: "1", artificial: false }, pit("second", 4, 1)]));
  assert.deepEqual(Object.keys(told.dams!), ["1"]);
  assert.deepEqual(told.dams!["1"]!.flood!.breaks.places.map((p) => p!.level_m), [1]);
  assert.ok(!("works" in land(forAudience(s, "crew", look) as ShownPlace)), "with no way to ask, the ground as it was");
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

test("the party's ship is told to each role with no word of a place it does not know", () => {
  const ferry: PartyShip = {
    ship: `${SYS}/ship:9`, name: "Ferry", nav: "sse.ship.kestrel", at: WRECK,
    voyage: { from: TARN, to: WRECK, days: 3 },
    flight: { id: "f", ship: `${SYS}/ship:9`, from: TARN, stops: [WRECK], depart_s: 0, arrive_s: 9, legs: [{ from: TARN, to: WRECK, from_s: 0, leave_s: 1, to_s: 9 }] },
  };
  const out = partyFor(ferry, "everyone", look)!;
  assert.ok(!JSON.stringify(out).includes(WRECK), JSON.stringify(out));
  assert.deepEqual(out, { ship: ferry.ship, name: "Ferry", nav: ferry.nav, at: TARN }, "at the nearest place they know");
  const crew = partyFor(ferry, "crew", look)!;
  assert.equal(crew.at, WRECK);
  assert.deepEqual([crew.voyage, crew.flight!.stops, crew.flight!.legs], [ferry.voyage, [WRECK], []]);
  assert.deepEqual(partyFor({ ...ferry, note: "the duke pays" } as PartyShip, "crew", look), crew, "a new kind of word about it stays with the game master");
  assert.equal(partyFor(ferry, "gm", look), ferry);
  assert.equal(partyFor(ferry, "everyone", () => null), undefined, "still being asked");
  assert.equal(partyFor(null, "everyone", look), null);
});

test("a send that arrives short names the one press that puts it right", () => {
  const blind: Look = (who, scope) => (who === "fog" ? scene(who, scope, {}) : look(who, scope));
  const fix = (over: Partial<ShownPlace>, who: string) => sendFix(send(over), who, blind);
  assert.deepEqual(fix({ selected: TARN }, "fog"), { do: "share" }, "everyone has it: share that");
  assert.deepEqual(fix({ selected: WRECK }, "fog"), { do: "tell", things: [SYS, WRECK] }, "a secret is told by name, never shared by the way");
  assert.deepEqual(fix({ selected: WRECK }, "everyone"), { do: "tell", things: [WRECK] });
  assert.deepEqual(fix({ selected: TARN }, "everyone"), { do: "orbits", things: [TARN] }, "only what they have heard of");
  assert.equal(fix({ selected: TARN }, "crew"), null);
  assert.equal(sendFix({ off: true }, "fog", blind), null);
});
