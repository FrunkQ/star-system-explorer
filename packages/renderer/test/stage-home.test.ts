// Flight 16's two catches (LP5), flown by the kernel from the pack's own designs: the booster back to the arms it left,
// and the ship down into the same ones. Where each is at every second, the arms round it, and every camera on it.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test, { after } from "node:test";
import type { AscentPlan, DescentPlan, HopPlan, Part, PartsPalette } from "../../ui-contract/src/index.ts";
import { nodeKernel } from "../../ui-contract/test/node-kernel.ts";
import { CAUGHT_FILM, cutFilm, LANDING_FILM } from "../src/landing-film.ts";
import { flameAt, MOST_JETS } from "../src/launch-fire.ts";
import { catchStands, launchScene, launchStands, padFor } from "../src/launch-scene.ts";
import { stagedRocket } from "../src/rocket-stages.ts";
import type { BuildRecipe } from "../src/ship-build.ts";
import { armsShut, bodiesWithHome, hangsAt, homeAsk, homeEnds, homeFrom, homeView } from "../src/stage-home.ts";
import { cutsSent, directFilm, homeMoments, sentCuts, withHome } from "../src/film-director.ts";
import { ascentAt, cutTakeoff, HOME_FILM, TAKEOFF_CAMERAS, takeoffClock } from "../src/takeoff-film.ts";

const read = (p: string) => JSON.parse(readFileSync(new URL(`../../../${p}`, import.meta.url), "utf8"));
const pack = read("store-packs/spaceflight-parts/pack.json").provides.other as { designs: { id: string; lander?: Record<string, unknown>; made: { build: BuildRecipe } }[] };
const base = read("packs/base-parts/pack.json").provides.other.palette as PartsPalette;
const palette: PartsPalette = { ...base, parts: [...base.parts, ...["parts", "rockets", "craft-parts", "studies"].flatMap((f) => read(`store-packs/spaceflight-parts/builds/${f}.json`).parts as Part[])] };
const design = (id: string) => pack.designs.find((d) => d.id === id)!;
const stack = design("starship-v3-stack").made.build;
const rocket = stagedRocket(stack, palette)!;
const pad = padFor(rocket, "catch");
const site = { lat_deg: 25.9971, lon_deg: -97.1581 };
const published = read("tests/launch/starship-flight-16.json");

const kernel = nodeKernel();
after(() => kernel.close());
const call = async <T>(q: Record<string, unknown>): Promise<T> => (await kernel.client.call({ fixture: "Earth", quick: true, ...site, ...q } as never)) as unknown as T;
const up = (await call<{ ascent: AscentPlan }>({ op: "plan_ascent", rocket: rocket.flown })).ascent;
const asked = homeAsk(up, rocket, pad, { system: "", body: "", ...site })!;
const { system: _s, body: _b, to, ...hop } = asked.ask;
const back = (await call<{ hop: HopPlan }>({ op: "plan_hop", ...hop, to_lat_deg: to!.lat_deg, to_lon_deg: to!.lon_deg })).hop;
const home = homeFrom(up, asked.stage, back)!;
const scene = launchScene(rocket, stack, "catch", palette, {}, { hi: 3, lo: 1 })!;
const dist = (a: readonly number[], b: readonly number[]) => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!);

test("Starship reaches orbit and its booster is caught, both when SpaceX said they would be", () => {
  assert.equal(up.verdict, "orbit");
  assert.equal(back.verdict, "caught");
  assert.ok(Math.abs(home.from_s - published.published_s.let_go) < 5, `let go at ${home.from_s} s`);
  assert.ok(Math.abs(homeEnds(home) - published.published_s.caught) < 5, `caught at ${homeEnds(home)} s`);
});

test("the few flames drawn for its many engines stand all round it", () => {
  const f = flameAt(up, rocket.jets, ascentAt(up.ascent.telemetry, 12))!;
  assert.equal(f.jets.length, MOST_JETS);
  // Six of nine once stood on one side: engines of one ring differ in the last figure of how far out they are.
  const reach = Math.max(...f.jets.map(([y, z]) => Math.hypot(y, z)));
  const ring = f.jets.filter(([y, z]) => Math.hypot(y, z) > 0.95 * reach).map(([y, z]) => Math.atan2(z, y)).sort((x, y) => x - y);
  const gaps = ring.map((w, i) => (ring[i + 1] ?? ring[0]! + 2 * Math.PI) - w);
  assert.ok(ring.length >= 5 && Math.max(...gaps) < (1.4 * 2 * Math.PI) / ring.length, `gaps ${gaps.map((g) => g.toFixed(2))}`);
  assert.ok(f.jets.some(([y, z]) => Math.hypot(y, z) < 0.3 * reach), "and one in its middle");
});

test("the booster goes from the climb to the arms without a jump, and hangs in them by its fins", () => {
  const key = `stage-${asked.stage}`;
  const at = (t: number) => bodiesWithHome(up, rocket, home, scene.foot_z, scene.end_z, t).find((b) => b.key === key)!;
  const long = rocket.bodies.find((b) => b.key === key)!.to_m;
  let was = at(home.from_s - 0.1);
  for (let t = home.from_s; t < homeEnds(home) + 5; t += 0.1) {
    const now = at(t);
    // Its nose end, so a turn too quick to believe shows as well: under 2,500 m/s of way and 30 degrees a second.
    const nose = (b: typeof now) => b.at.map((v, i) => v + b.nose[i]! * long);
    assert.ok(dist(nose(now), nose(was)) < 250 + 0.052 * long, `at ${t.toFixed(1)} s: ${dist(nose(now), nose(was)).toFixed(1)} m in a tenth`);
    assert.ok(Math.abs(Math.hypot(...now.nose) - 1) < 1e-6);
    was = now;
  }
  assert.ok(dist(was.at, [0, 0, scene.end_z]) < 0.5, `over the mount: ${was.at.map((v) => v.toFixed(2))}, ${scene.end_z}`);
  assert.ok(was.nose[2] > 0.9999, "upright");
  const fittings = rocket.home[0]!.how.held_m + scene.end_z - scene.ground_z;
  assert.ok(Math.abs(fittings - pad.moves.catch!.rail_m) < 0.05, "what holds it lies on the rails");
  assert.ok(scene.end_z > scene.foot_z + 5, "clear of the mount");
});

test("the arms stand open until it is between them, then shut and stay", () => {
  const ends = homeEnds(home);
  assert.equal(armsShut(home, ends - 20), 0);
  assert.equal(armsShut(home, ends + 60), 1);
  assert.equal(armsShut(null, 1e4), 0);
  const arm = scene.things.findIndex((t) => t.id === `pad/${pad.moves.catch!.arms[0]!.key}`);
  assert.ok(arm > 0);
  const [open, shut] = [ends - 20, ends].map((t) => launchStands(scene, up, t, home)[arm]!);
  assert.ok(dist(open.axes[1], shut.axes[1]) > 0.3);
});

test("every shot of the film with a flight home is in it, and every camera stands over the ground", () => {
  const cuts = cutTakeoff(HOME_FILM, up, home);
  assert.deepEqual(cuts.map((c) => c.shot.id), HOME_FILM.map((s) => s.id));
  assert.ok(takeoffClock(cuts).length_s < 150);
  const place = { plan: up, rocket, foot_z: scene.foot_z, ground_z: 3, clear_m: pad.clear_m - pad.stand_m, pad_m: pad.radius_m, ways: pad.flame, ground: () => 3, home, end_z: scene.end_z };
  for (const camera of TAKEOFF_CAMERAS)
    for (let t = home.from_s; t < homeEnds(home) + 5; t += 7) {
      const v = homeView(camera, place, t, 0.5);
      assert.ok([...v.eye, ...v.forward, ...v.up, v.fov_deg].every(Number.isFinite), `${camera} at ${t}`);
      assert.ok(v.eye[2] > 3 && v.fov_deg > 0.4 && v.fov_deg < 90, `${camera} at ${t}: ${v.eye[2]}, ${v.fov_deg}`);
    }
});

test("the ship comes down into the same arms: held by its fittings, with everything else out of its way", async () => {
  const ship = design("starship-v3");
  const caught = ship.made.build.parts.find((p) => p.caught)!.caught!;
  assert.equal(caught.rocket, "starship-v3-stack");
  const waits = padFor(rocket, "catch", caught.held_m);
  const hang = hangsAt(rocket, waits, caught.held_m);
  const s = launchScene(rocket, stack, "catch", palette, {}, { hi: 3, lo: 1 }, undefined, caught.held_m)!;
  assert.ok(!s.things.some((t) => t.id.startsWith("rocket/")), "nothing stands on the pad it comes to");
  assert.ok(Math.abs(s.end_z - 3 - hang) < 1e-6 && hang > waits.stand_m + 5);
  assert.ok(Math.abs(hang + caught.held_m - waits.moves.catch!.rail_m) < 1e-6);
  const down = (await call<{ descent: DescentPlan }>({ op: "plan_descent", lander: ship.lander, deck: { name: "the arms", rated_kg: Math.max(...rocket.flown.stages.map((x) => x.dry_kg)), radius_m: 4, height_m: hang } })).descent;
  // The test world's own sea lies over this spot, and the arms keep the ship out of it.
  assert.deepEqual(down.hazards.filter((h) => h.level === "danger").map((h) => h.kind), []);
  assert.equal(down.descent.outcome.result, "landed");
  const tel = down.descent.telemetry;
  const end = tel.at(-1)!.t_s;
  const ids = (list: typeof LANDING_FILM) => cutFilm(list, tel, 0, null).map((c) => c.shot.id);
  assert.equal(ids(CAUGHT_FILM).at(-1), "down");
  assert.ok(!ids(CAUGHT_FILM).includes("final"), "nothing comes between the fall and the arms");
  assert.equal(catchStands(s, end, end).length, s.things.length);
  const arm = s.things.findIndex((t) => t.id === `pad/${waits.moves.catch!.arms[1]!.key}`);
  assert.ok(dist(catchStands(s, end, end - 30)[arm]!.axes[1], catchStands(s, end, Infinity)[arm]!.axes[1]) > 0.3);
});

test("the rules cut its way home too: beside it, then a spark through a long lens, and the arms as they close", async () => {
  const { shotFlows, shotRulesHere, shotsSay } = await import("../../ui-contract/src/index.ts");
  const { Session } = await import("../../ui-contract/src/session.ts");
  const { gmSeat } = await import("../../ui-contract/src/seat.ts");
  const film = read("packs/base-film/pack.json");
  const session = (await Session.open(kernel.client, gmSeat(), { id: "kestrel", seed: "k" }, [read("packs/base-physics/pack.json"), read("packs/base-time/pack.json"), film], kernel.scratch)) as never;
  const hand = cutTakeoff(HOME_FILM, up, home);
  const way = homeMoments(hand, up, home, { cloud: null, glow_m: null, size_m: 72, empty: true, reach: (t) => armsShut(home, t) })!;
  const flows = shotFlows(session);
  const by = directFilm(way.at, (await shotsSay(session, flows, way.told))!, shotRulesHere([film])!, flows, 1, [], "home")!;
  assert.deepEqual(by.map((c) => `${c.shot.camera} ${c.shot.id}`), ["home low_clear", "track low_clear", "pad nearly_down", "tower taken"]);
  const cuts = withHome(hand, way, by);
  // The climb before it and the hanging there after it are as they were, and no moment is lost between.
  assert.deepEqual(cuts.slice(0, way.from), hand.slice(0, way.from));
  assert.deepEqual(cuts.at(-1), hand.at(-1));
  for (let i = 1; i < cuts.length; i++) assert.ok(Math.abs(cuts[i]!.from_s - cuts[i - 1]!.to_s) < 1e-6, `${i}`);
  assert.ok(Math.abs(takeoffClock(cuts).length_s - takeoffClock(hand).length_s) < 5);
  // A seat cuts the same film from what it is sent.
  const sent = cutsSent(sentCuts(by), by[0]!.from_s, TAKEOFF_CAMERAS)!;
  assert.deepEqual(sent.map((c) => c.shot.camera), by.map((c) => c.shot.camera));
  assert.equal(cutsSent(sentCuts(by), by[0]!.from_s), null);
});
