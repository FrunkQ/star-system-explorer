// SL1 in Node: the sample Sol's Earth and Moon, adopted, give landmarks from their named landscape, a descent
// planned to any site (a sea site lands with its danger shown, a capsule on the airless Moon is shown failing, not
// refused), and the ground round a site at the kernel's fact floor (finer is refused, and the refusal names the
// floor). Players get none of it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Session } from "../src/session.ts";
import { gmSeat, tableSeat } from "../src/seat.ts";
import { sceneFromResolved } from "../src/make.ts";
import { landingLinkSite, landingSeaOf, landingShowOf, landingTimeOf, landingTitle, landingEnd, landingEndWords, landmarkOrder, landerHeightOf, landerOverhead, lampRadiance, orbitTitle, groundGrant, ORBIT_SCREEN, roundPose, suggestLander } from "../src/landing.ts";
import { nodeKernel } from "./node-kernel.ts";
import { caveOpenings, floorFromRefusal, levelFor, patchKeys, readPatch, groundHeightAt } from "../../renderer/src/index.ts";

const root = new URL("../../../", import.meta.url);
const text = (p: string) => readFileSync(new URL(p, root), "utf8");
const packs = [JSON.parse(text("packs/base-physics/pack.json")), JSON.parse(text("packs/base-time/pack.json"))];

test("the lander a world's air suggests", () => {
  assert.equal(suggestLander(0), "turnstone");
  assert.equal(suggestLander(1.4e-5), "turnstone", "Triton's trace of air");
  for (const bar of [0.006, 1.013, 1.5, 92]) assert.equal(suggestLander(bar), "kittiwake");
});

test("a drop ship overhead is suggested to fly the drop", () => {
  const pack = (p: string) => JSON.parse(text(p)).provides.other;
  const flown = pack("packs/base-parts/pack.json").designs.filter((d: { lander?: unknown }) => d.lander);
  flown.push(...pack("store-packs/starship-parts/pack.json").designs);
  const set = pack("store-packs/another-bug-hunt/pack.json").groups[0].things;
  assert.equal(landerOverhead(flown, [], set)?.id, "sse.starship-parts.dunlin", "the colony's own drop ship, not the ship that cannot land");
  assert.equal(landerOverhead(flown, [], set.filter((t: { height_km?: number }) => !t.height_km)), null, "nothing in the set is in orbit");
  // One put in orbit in the campaign: by the design it names, or by its build read back with its keys in another order.
  assert.equal(landerOverhead(flown, [{ design: "not-one-that-lands" }, { design: "kittiwake" }], [])?.id, "kittiwake");
  const turned = Object.fromEntries(Object.entries(flown[0].made.build).reverse());
  assert.equal(landerOverhead(flown, [{ build: { format: "sse.build/1", parts: [] } }, { build: turned }], [])?.id, flown[0].id);
  assert.equal(landerOverhead(flown, [], []), null);
});

test("landmarks, descents and the ground round a site on the sample Earth and Moon", async () => {
  const k = nodeKernel();
  try {
    const s = await Session.open(k.client, gmSeat(), { id: "kestrel", seed: "k" }, packs);
    const a = await s.adopt({ import_v3: text("tests/fixtures/v3/synthetic-sol.json") });
    assert.ok(a.ok, JSON.stringify(a));
    const sys = a.result.systems[0]!;
    const r = await s.resolvedSystem(sys);
    assert.ok(r.ok);
    const subs = sceneFromResolved(r.result).subjects;
    const earth = subs.find((b) => b.label === "Earth")!;
    const moon = subs.find((b) => b.label === "Moon")!;

    const lm = await s.surfaceLandmarks(sys, earth.address);
    assert.ok(lm.ok, JSON.stringify(lm).slice(0, 300));
    assert.ok(lm.landmarks.length >= 3 && lm.total >= lm.landmarks.length);
    const ordered = landmarkOrder(lm.landmarks);
    assert.ok(ordered[0]!.remarkable.length > 0, "the remarkable come first");
    assert.ok(ordered.every((l) => Number.isFinite(l.lat_deg) && Number.isFinite(l.lon_deg) && l.original_name));

    // A sea site: the lander gets down, with the water shown as a danger, never refused.
    const ocean = lm.landmarks.find((l) => l.kind === "ocean")!;
    const sea = await s.planDescent({ system: sys, body: earth.address, lat_deg: ocean.lat_deg, lon_deg: ocean.lon_deg, lander: "capsule" });
    assert.ok(sea.ok, JSON.stringify(sea).slice(0, 300));
    assert.equal(sea.plan.verdict, "landed-on-a-bad-site");
    assert.ok(sea.plan.hazards.some((h) => h.kind === "liquid" && h.level === "danger"));
    assert.ok(sea.plan.descent.telemetry.length > 10 && sea.plan.descent.events.some((e) => e.kind === "touchdown"));

    // A capsule on the airless Moon cannot stop: shown, with why.
    const mc = await s.planDescent({ system: sys, body: moon.address, lat_deg: 20, lon_deg: 30, lander: "capsule" });
    assert.ok(mc.ok);
    assert.equal(mc.plan.verdict, "still-descending");
    assert.ok(mc.plan.descent.outcome.needs_engines);
    // Nothing stands on the ground after it, and the screen says where it is instead.
    assert.equal(landingEnd(mc.plan), "up");
    const said = (p: typeof mc.plan) => landingEndWords(p, (m) => `${Math.round(m)} m`, (v) => `${Math.round(v)} m/s`);
    const last = mc.plan.descent.telemetry.at(-1)!;
    assert.ok(last.altitude_m > 1000 && said(mc.plan)!.includes(`${Math.round(last.altitude_m)} m up`), said(mc.plan)!);
    assert.equal(landingEnd(sea.plan), "stands");
    assert.equal(said(sea.plan), null);
    const crashed = { ...sea.plan, verdict: "crash" };
    assert.equal(landingEnd(crashed), "lost");
    assert.ok(said(crashed)!.includes("Nothing whole is left"));

    // The ground round a site at the fact floor: Earth's level 9 at 76 m, finer refused naming the floor.
    const t0 = await s.surfaceTiles(sys, earth.address);
    assert.ok(t0.ok);
    const L = levelFor(t0.tiles[0]!.spacing_m, 100);
    assert.equal(L, 9);
    const keys = patchKeys(20, 30, 6000, L, 6.371e6);
    assert.ok(keys.length >= 1 && keys.length <= 4, `${keys.length} tiles`);
    const got = await s.surfaceTilesAt(sys, earth.address, keys);
    assert.ok(got.ok && got.tiles.length === keys.length, JSON.stringify(got).slice(0, 300));
    near(got.tiles[0]!.spacing_m, 76.27, 0.05);
    const p = readPatch(got.tiles, 20, 30, 6.371e6, 6000, 158);
    assert.equal(p.missing, 0);
    const sp = await s.planDescent({ system: sys, body: earth.address, lat_deg: 20, lon_deg: 30, lander: "capsule" });
    assert.ok(sp.ok);
    // The patch's floor under the site and the kernel's judged site height agree to within the site's relief.
    const floorAt = p.floor_m[Math.floor(p.n / 2) * p.n + Math.floor(p.n / 2)]!;
    assert.ok(Math.abs(floorAt - sp.plan.site.height_m) < Math.max(200, sp.plan.site.relief_m), `${floorAt} vs ${sp.plan.site.height_m}`);
    assert.ok(Number.isFinite(groundHeightAt(p, 123, -456)));
    const finer = await s.surfaceTilesAt(sys, earth.address, [{ ...keys[0]!, level: L + 2, x: keys[0]!.x * 4, y: keys[0]!.y * 4 }]);
    assert.ok(finer.ok && finer.tiles.length === 0);
    assert.equal(floorFromRefusal(finer.refused[0]!.why), L);

    const player = await Session.open(k.client, tableSeat(), { id: "kestrel", seed: "k" }, packs);
    assert.equal((await player.planDescent({ system: sys, body: earth.address, lat_deg: 0, lon_deg: 0, lander: "capsule" })).ok, false);
    // A hop is the GM's to plan too (HP1): it would tell of ground the seat has not seen.
    assert.equal((await player.planHop!({ system: sys, body: earth.address, lat_deg: 0, lon_deg: 0, craft: "capsule" })).ok, false);
    assert.equal((await player.surfaceLandmarks(sys, earth.address)).ok, false);
    assert.equal((await player.surfaceTilesAt(sys, earth.address, keys)).ok, false);
    // While the table watches a landing on Earth, the seat may ask its own kernel for that world's ground, and no
    // other (this test's seat has its own universe with nothing adopted, so the kernel, not the gate, answers).
    const asked = (r: { ok: boolean; code?: string }) => (r.ok ? "ok" : r.code);
    player.grantLanding({ system: sys, body: earth.address });
    assert.notEqual(asked(await player.surfaceTilesAt(sys, earth.address, keys)), "not_gm", "the watched world's ground");
    assert.notEqual(asked(await player.planDescent({ system: sys, body: earth.address, lat_deg: 0, lon_deg: 0, lander: "capsule" })), "not_gm", "its descent");
    assert.equal(asked(await player.surfaceLandmarks(sys, earth.address)), "not_gm", "never its landmarks");
    assert.equal(asked(await player.surfaceTiles(sys, moon.address)), "not_gm", "never another world");
    player.grantLanding(null);
    assert.equal(asked(await player.surfaceTilesAt(sys, earth.address, keys)), "not_gm", "the grant ends with the landing");
  } finally {
    await k.close();
  }
});

test("lava tube openings near a landing site on the sample Moon (TRUE6)", async () => {
  const k = nodeKernel();
  try {
    const s = await Session.open(k.client, gmSeat(), { id: "kestrel", seed: "k" }, packs);
    const a = await s.adopt({ import_v3: text("tests/fixtures/v3/synthetic-sol.json") });
    assert.ok(a.ok);
    const sys = a.result.systems[0]!;
    const r = await s.resolvedSystem(sys);
    assert.ok(r.ok);
    const moon = sceneFromResolved(r.result).subjects.find((b) => b.label === "Moon")!;
    // The Moon's lava plains hold tube fields (the kernel's survey); land at each field's centre and look round.
    const sv = JSON.parse(await k.client.callRaw(JSON.stringify({ op: "survey_surface", system: sys, body: moon.address, quick: true, limit: 1 }))) as { survey: { tubes: { dir: [number, number, number] }[] } };
    assert.ok(sv.survey.tubes.length > 0, "the Moon has tube fields");
    let found: { lat: number; lon: number; caves: unknown } | null = null;
    let passages = 0;
    for (const f of sv.survey.tubes.slice(0, 4)) {
      const lat = (Math.asin(f.dir[2]) * 180) / Math.PI;
      const lon = (Math.atan2(f.dir[1], f.dir[0]) * 180) / Math.PI;
      const c = await s.surveyCaves({ system: sys, body: moon.address, lat_deg: lat, lon_deg: lon, radius_km: 25 });
      assert.ok(c.ok, JSON.stringify(c).slice(0, 300));
      passages += ((c.caves as { passages?: unknown[] }).passages ?? []).length;
      if (!found && caveOpenings(c.caves).length) found = { lat, lon, caves: c.caves };
    }
    assert.ok(passages > 0, "some passages on the Moon's near ground");
    assert.ok(found, "some fallen roof among them");
    const o = caveOpenings(found.caves);
    assert.ok(o.every((x) => x.width_m > 0 && x.depth_a_m > 0 && ["skylight", "pit chain", "rille"].includes(x.kind)), JSON.stringify(o[0]));
    // The same world at every look: the same site gives the same openings.
    const again = await s.surveyCaves({ system: sys, body: moon.address, lat_deg: found.lat, lon_deg: found.lon, radius_km: 25 });
    assert.ok(again.ok);
    assert.deepEqual(caveOpenings(again.caves), o);
    const player = await Session.open(k.client, tableSeat(), { id: "kestrel", seed: "k" }, packs);
    assert.equal((await player.surveyCaves({ system: sys, body: moon.address, lat_deg: 0, lon_deg: 0 })).ok, false);
  } finally {
    await k.close();
  }
});

function near(a: number, b: number, tol: number) {
  assert.ok(Math.abs(a - b) <= tol, `${a} vs ${b}`);
}

test("a landing sent to the table is read back only when it is one", () => {
  const world = { radius_m: 6.371e6, pressure_bar: 1, t_k: 288, air: null, star_k: 5772, sun_radius: 0.0047, tilt_deg: 23.4 };
  const show = { system: "u/sys:sol", body: "u/sys:sol/planet:3", label: "Earth", site: { lat_deg: 10.5, lon_deg: 75.97, label: "" }, lander: "capsule", phase: "flying", flight_s: 24, fly_u: 0.4, hour_deg: -30, world };
  assert.deepEqual(landingShowOf(JSON.parse(JSON.stringify(show))), show);
  assert.ok(landingShowOf({ ...show, lander: { ship: { id: "x" } } }), "a ship as the lander");
  assert.equal(landingShowOf(null), null);
  assert.equal(landingShowOf({ ...show, phase: "walking" }), null, "an unknown moment");
  assert.equal(landingShowOf({ ...show, site: { lat_deg: "10" } }), null, "a site without numbers");
  assert.equal(landingShowOf({ ...show, world: { ...world, radius_m: 0 } }), null, "a world without a size");
});

test("the GM's pose is rounded for the wire", () => {
  assert.deepEqual(roundPose({ x_m: 1.23456, y_m: -0.004, yaw: 1.5707963, pitch: -0.05, drone: true }), { x_m: 1.23, y_m: -0, yaw: 1.571, pitch: -0.05, drone: true });
});

test("the sea at a site from the weather report, with the tide now", () => {
  const data = { sea: { liquid: "water", wave_m: 1.8, period_s: 7.5, wind_m_s: -6, fetch_km: 900, line: "Waves about 1.8 m", tides: { by: [{ raiser: "moon 1", range_m: 0.54, period_h: 12.42 }, { raiser: "star", range_m: 0.25, period_h: 12 }] } } };
  const s = landingSeaOf(data, 0)!;
  assert.equal(s.tide_m, 0.4, "both high together at time 0");
  assert.equal(s.wind_m_s, -6);
  assert.equal(landingSeaOf(data, 6.21 * 3600)!.tide_m < 0, true, "half a lunar tide on: lower");
  assert.equal(landingSeaOf({ sea: null }, 0), null);
  assert.equal(landingSeaOf({}, 0), null);
});

test("the Land screen's own link and title carry the landing (LR5b)", () => {
  const show = {
    system: "s", body: "s/planet:4", label: "Mars", site: { lat_deg: 20.43012, lon_deg: -108.71, label: "Dribeque Planitia" },
    lander: { ship: "traveller.far_trader" }, phase: "choose", flight_s: 24, hour_deg: 0,
    world: { radius_m: 3.39e6, star_k: 5772, sun_radius: 0.004 },
  };
  assert.deepEqual(landingLinkSite(show), { lat_deg: 20.4301, lon_deg: -108.71, time: "midday", lander: "party" });
  assert.equal(landingTitle(show, "Mars"), "Mars, landing at Dribeque Planitia, midday");
  assert.equal(landingTimeOf(-82.5), "dawn");
  assert.equal(landingTimeOf(180), "night");
  assert.equal(landingTimeOf(40), null, "14:40 is no quick hour");
  const capsule = { ...show, lander: "capsule", hour_deg: 40, site: { lat_deg: -3, lon_deg: 12, label: "" } };
  assert.deepEqual(landingLinkSite(capsule), { lat_deg: -3, lon_deg: 12 }, "a kernel template is no craft to name");
  assert.deepEqual(landingLinkSite({ ...capsule, lander: { mass_kg: 1 }, design: "turnstone" }), { lat_deg: -3, lon_deg: 12, lander: "turnstone" });
  assert.equal(landingTitle(capsule, "Mars"), "Mars, landing at 3° S, 12° E");
  assert.equal(landingLinkSite({ nope: 1 }), null);
});

test("LR4: an orbit is named for the party's ship, and a seat reads only a known world's map", () => {
  assert.equal(orbitTitle("Mars", { name: "Beowulf", at: "u:k/sys:sol/body:4" }, "u:k/sys:sol/body:4"), "Beowulf in orbit of Mars");
  assert.equal(orbitTitle("Mars", { name: "Beowulf", at: "u:k/sys:sol/body:3" }, "u:k/sys:sol/body:4"), "In orbit of Mars");
  const mars = "u:k/sys:sol/body:4";
  const shown = { scope: "u:k/sys:sol", screen: ORBIT_SCREEN, selected: mars };
  assert.deepEqual(groundGrant(shown, (a) => a === mars), { system: "u:k/sys:sol", body: mars });
  assert.equal(groundGrant(shown, () => false), null, "a world the table does not know is not read");
  assert.equal(groundGrant({ scope: "u:k/sys:sol", selected: mars }, () => true), null, "a plain send of a world grants nothing");
  assert.equal(groundGrant(null, () => true), null);
});

test("LR6: a lander's height from its mass, and its lamps against the star's light", () => {
  assert.ok(Math.abs(landerHeightOf(15000) - 6.69) < 0.05, "a 15 t lander stands about 7 m");
  assert.ok(Math.abs(landerHeightOf(840000) - 25.6) < 0.1, "a far trader about 25 m");
  assert.equal(landerHeightOf(0), 0);
  assert.equal(landerHeightOf(10), 2, "never smaller than a person can stand by");
  const au = 1.495978707e11;
  const atEarth = lampRadiance(25, 1, au);
  const atMars = lampRadiance(25, 1, 1.524 * au);
  assert.ok(atEarth > 0.01 && atEarth < 0.5, `faint against sunlight at Earth: ${atEarth}`);
  assert.ok(Math.abs(atMars / atEarth - 1.524 * 1.524) < 1e-9, "brighter against a fainter sun");
  assert.equal(lampRadiance(25, 0, au), 0);
});
