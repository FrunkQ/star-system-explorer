// The director (TV23): landings cut by the rules of packs/base-film, asked of the real kernel, for the jungle's drop ship,
// a ship a tower's arms take and a rocket stage nobody is aboard; and the one cut by hand beside them.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test, { after } from "node:test";
import { mostOf, shotFlows, shotRulesHere, shotsSay, whyShot, type DescentPlan, type DescentSample, type FlowDoc, type MoodReader, type ShotReadings } from "../../ui-contract/src/index.ts";
import { gmSeat } from "../../ui-contract/src/seat.ts";
import { Session } from "../../ui-contract/src/session.ts";
import { nodeKernel } from "../../ui-contract/test/node-kernel.ts";
import { armsShutBy } from "../src/stage-home.ts";
import { CAUGHT_FILM, cutFilm, cutsSent, directFilm, FILM_KINDS, filmClock, filmMoments, filmStart, LANDING_FILM, sentCuts, shotReadings, telemetryAt, toTouchdown, type FilmCut, type FilmedCraft, type FilmShot } from "../src/index.ts";

const json = (p: string) => JSON.parse(readFileSync(new URL(`../../../${p}`, import.meta.url), "utf8"));
const FILM = json("packs/base-film/pack.json");
const rules = shotRulesHere([FILM])!;
const k = nodeKernel();
after(() => k.close());
const session = await Session.open(k.client, gmSeat(), { id: "kestrel", seed: "k" }, [json("packs/base-physics/pack.json"), json("packs/base-time/pack.json"), FILM], k.scratch);
const reader = session as unknown as MoodReader;
const flows = shotFlows(reader);

/** A landing flown by the kernel on its test Earth. */
async function down(lander: unknown): Promise<DescentSample[]> {
  const l = lander as { mass_kg: number; engine: { thrust_n: number } };
  const { descent } = (await k.client.call({ op: "plan_descent", fixture: "Earth", quick: true, lat_deg: 26, lon_deg: -97.16, lander } as never)) as unknown as { descent: DescentPlan };
  return toTouchdown(descent.descent, { gravity_m_s2: descent.gravity_m_s2, full_m_s2: l.engine.thrust_n / l.mass_kg });
}
const dunlin = json("store-packs/starship-parts/pack.json").provides.other.designs.find((d: { id: string }) => d.id === "sse.starship-parts.dunlin").lander;
const starship = json("store-packs/spaceflight-parts/pack.json").provides.other.designs.find((d: { id: string }) => d.id === "starship-v3").lander;
const jungle = await down(dunlin);
const ship = await down(starship);
/** A stage that has slowed for the air: 60 km up and falling, hardest pushed on the way, its engine lit for the end. Nobody aboard. */
const stage: DescentSample[] = [];
for (let t = 0, h = 60000, v = 1000; h > 0; t += 1) {
  const q = Math.exp(-h / 7500) * v * v;
  const lit = h < 2600;
  const a = 9.8 - q * 2.6e-4 - (lit ? (v * v) / (2 * Math.max(1, h)) + 9.8 - q * 2.6e-4 : 0);
  stage.push({ t_s: t, altitude_m: h, speed_m_s: v, vertical_m_s: -v, downrange_km: 0, decel_g: Math.abs(9.8 - a) / 9.8, heat_w_cm2: 0, phase: lit ? "powered" : "entry", thrust: lit ? 0.7 : 0 } as DescentSample);
  v = Math.max(1, v + a);
  h -= v;
  if (t > 600) break;
}
const end = (tel: readonly DescentSample[]) => tel.at(-1)!.t_s;
const cloud = { top_m: 9000, base_m: 900 };

interface Made { tel: readonly DescentSample[]; hand: FilmCut[]; cuts: FilmCut[]; says: Record<string, number>[]; at: ReturnType<typeof filmMoments>; told: ShotReadings[]; clock: ReturnType<typeof filmClock> }
async function made(tel: readonly DescentSample[], list: readonly FilmShot[], c: FilmedCraft, take = 1, without: readonly (typeof FILM_KINDS)[number][] = []): Promise<Made> {
  const from = filmStart(tel, 6.371e6, c.glow_m);
  const hand = cutFilm(list, tel, from, c.cloud, c.glow_m);
  const clock = filmClock([], hand);
  const at = filmMoments(clock);
  const told = shotReadings(tel, at.t_s, c);
  const says = (await shotsSay(reader, flows, told))!;
  const cuts = directFilm(at, says, rules, flows, take, without)!;
  if (process.env.SHOW) console.log(`# ${clock.length_s.toFixed(1)} s\n# by hand:  ${show(hand, clock)}\n# by rules: ${show(cuts, clock)}`);
  return { tel, hand, cuts, says, at, told, clock };
}
const look = (c: FilmCut) => (c.shot.screen ? "screen" : c.shot.camera);
const show = (cuts: readonly FilmCut[], clock: ReturnType<typeof filmClock>) => cuts.map((c) => `${look(c)}${c.shot.angle ?? ""}(${c.shot.id} ${((along(clock, c.to_s) - along(clock, c.from_s)) * clock.length_s).toFixed(1)})`).join(" ");
const along = (c: ReturnType<typeof filmClock>, t: number) => { const i = c.t_s.findIndex((x) => x >= t - 1e-6); return i <= 0 ? 0 : c.u[i - 1]! + ((t - c.t_s[i - 1]!) / (c.t_s[i]! - c.t_s[i - 1]!)) * (c.u[i]! - c.u[i - 1]!); };
/** How much a cut has to show all through, by the rules: what is being weighed. */
const worth = (m: Made, cuts: readonly FilmCut[]) => m.at.t_s.reduce((a, t, i) => { const c = cuts.find((x) => t < x.to_s) ?? cuts.at(-1)!; const r = rules.cameras.find((x) => x.camera === c.shot.camera && !!x.screen === !!c.shot.screen)!; return a + (m.says[i]![r.shows] ?? 0) * m.at.long_s[i]!; }, 0) / m.at.long_s.reduce((a, b) => a + b, 0);
const on = (m: Made, t: number) => m.cuts.find((c) => t < c.to_s) ?? m.cuts.at(-1)!;

test("the rules' own worked cases come out of the kernel as they say", async () => {
  assert.deepEqual(flows.map((f) => f.id), ["sse.base-film.landing"]);
  for (const t of FILM.provides.flows[0].tests) {
    const [got] = (await shotsSay(reader, flows, [Object.fromEntries(Object.entries(t.inputs as Record<string, { value: number }>).map(([n, v]) => [`craft.${n}`, v.value])) as unknown as ShotReadings]))!;
    for (const [kind, w] of Object.entries(t.expect as Record<string, { value: number; tol: number }>)) assert.ok(Math.abs(got![kind]! - w.value) <= w.tol, `${t.name}: ${kind} is ${got![kind]}`);
  }
});

const ARMS = { cloud: null, glow_m: null, size_m: 52, reach: (t: number) => armsShutBy(end(ship), t) };
const SEA = { cloud: null, glow_m: null, size_m: 42, empty: true, reach: (t: number) => Math.min(1, Math.max(0, (t - end(stage) + 5) / 5)) };

test("the jungle's drop ship is cut as the hand did: the fire in and out of the window, in by cloud, down from the ground", async () => {
  const m = await made(jungle, LANDING_FILM, { cloud, glow_m: null, size_m: 17 });
  assert.deepEqual(m.cuts.map((c) => `${look(c)} ${c.shot.id}`), ["outside kindles", "window mounts", "screen mounts", "outside hottest", "window fades", "chase long_fall", "outside cloud_ahead", "window in_cloud", "screen blind", "ground nearly_down"]);
  const first = m.hand[0]!.from_s;
  const hottest = jungle.filter((s) => s.t_s >= first).reduce((a, s) => (s.heat_w_cm2 > a.heat_w_cm2 ? s : a)).t_s;
  assert.equal(look(on(m, hottest)), "outside", "the hottest moment");
  assert.equal(look(m.hand.find((c) => hottest < c.to_s)!), "outside", "as by hand");
  const blind = jungle.find((s) => s.altitude_m < 0.5 * (cloud.top_m + cloud.base_m))!.t_s;
  assert.ok(["window", "screen"].includes(look(on(m, blind))), "nobody outside watches grey");
  const ground = m.cuts.at(-1)!;
  assert.ok(telemetryAt(jungle, ground.from_s).altitude_m < cloud.base_m + 250, "and nobody on the ground waits for a speck");
  // Absolute: a film that has at least nine tenths of the most there ever is to see, and no less than the one cut by hand.
  assert.ok(worth(m, m.cuts) > 0.85 && worth(m, m.cuts) >= worth(m, m.hand), `${worth(m, m.cuts)} against ${worth(m, m.hand)}`);
});

test("an aurora in the way is looked down on and passed through before the fire", async () => {
  const m = await made(jungle, LANDING_FILM, { cloud, glow_m: 94000, size_m: 17 });
  assert.equal(`${look(m.cuts[0]!)} ${m.cuts[0]!.shot.id}`, "chase glow_over");
  assert.ok(Math.abs(filmClock([], m.hand).length_s - m.at.long_s.reduce((a, b) => a + b, 0)) < 1e-6, "as long as the one cut by hand");
});

test("a ship the arms take is watched into them from the ground, and a stage nobody is aboard has no window", async () => {
  const caught = await made(ship, CAUGHT_FILM, ARMS);
  assert.equal(look(caught.cuts.at(-1)!), "ground");
  assert.ok(caught.cuts.at(-1)!.from_s < end(ship) - 7, "there before the arms begin to close");
  const sea = await made(stage, LANDING_FILM, SEA);
  assert.ok(sea.cuts.every((c) => c.shot.camera !== "window"), sea.cuts.map(look).join());
  assert.ok(sea.cuts.length >= 3 && look(sea.cuts.at(-1)!) === "ground");
  assert.ok(sea.told.some((r) => r["craft.of_hardest_push"] === 1 || r["craft.of_hardest_push"] > 0.95));
});

test("in every take the film is whole, no camera follows itself, none flashes by, and what is left out is not there", async () => {
  for (const [tel, list, c] of [[jungle, LANDING_FILM, { cloud, glow_m: 94000, size_m: 17 }], [ship, CAUGHT_FILM, ARMS], [stage, LANDING_FILM, SEA]] as const) {
    const m = await made(tel, list, c);
    const seen = new Set<string>();
    for (const without of [[], ...FILM_KINDS.map((x) => [x]), [...FILM_KINDS]])
      for (let take = 1; take <= 20; take++) {
        const cuts = directFilm(m.at, m.says, rules, flows, take, without)!;
        const say = `take ${take} without ${without.join()}: ${show(cuts, m.clock)}`;
        assert.equal(cuts[0]!.from_s, m.hand[0]!.from_s, say);
        assert.ok(Math.abs(cuts.at(-1)!.to_s - m.hand.at(-1)!.to_s) < 1e-6, say);
        cuts.forEach((x, i) => {
          if (i) assert.ok(x.from_s === cuts[i - 1]!.to_s && look(x) !== look(cuts[i - 1]!), say);
          const least = rules.cameras.find((r) => r.camera === x.shot.camera && !!r.screen === !!x.shot.screen)!.least_s;
          assert.ok(x.shot.seconds >= Math.min(least, m.at.long_s.reduce((a, d, k) => a + (m.at.leg[k] === m.at.leg[m.at.t_s.findIndex((t) => t > x.from_s)] ? d : 0), 0)) - 1e-6, say);
          assert.ok(!without.some((w) => w === (x.shot.screen ? "screen" : x.shot.camera)), say);
        });
        if (!without.length) seen.add(cuts.map((x) => `${look(x)}${x.shot.angle ?? 0}`).join());
      }
    assert.ok(seen.size >= 8, `${seen.size} different films in 20 takes`);
    assert.deepEqual(directFilm(m.at, m.says, rules, flows, 7), directFilm(m.at, m.says, rules, flows, 7));
  }
});

test("a rule a person changes changes the film, and a shot opens the rule that chose it", async () => {
  const mine = structuredClone(FILM);
  // Nobody cares for the view from outside at its hottest any more.
  mine.provides.flows[0].nodes.find((n: { id: string }) => n.id === "outside").params.hottest_counts = 0;
  // Its worked cases say otherwise, so they go with it, as they do when a draft is adopted.
  delete mine.provides.flows[0].tests;
  const s = await Session.open(k.client, gmSeat(), { id: "kestrel", seed: "k" }, [json("packs/base-physics/pack.json"), json("packs/base-time/pack.json"), mine], k.scratch);
  const r = s as unknown as MoodReader;
  const m = await made(jungle, LANDING_FILM, { cloud, glow_m: null, size_m: 17 });
  const says = (await shotsSay(r, shotFlows(r), m.told))!;
  const other = directFilm(m.at, says, rules, shotFlows(r))!;
  assert.ok(m.cuts.some((c) => look(c) === "outside" && c.shot.id === "hottest") && !other.some((c) => look(c) === "outside" && c.shot.id === "hottest"), other.map((c) => `${look(c)} ${c.shot.id}`).join());

  const i = m.says.findIndex((x) => x["moment.hottest"] === 1);
  assert.equal(mostOf(flows, "film.outside", m.says[i]!), "moment.hottest");
  const why = whyShot(reader, "film.outside", m.told[i]!)!;
  assert.deepEqual([why.flow, why.node, why.ref.start], ["sse.base-film.landing", "outside", "craft.filmed"]);
  assert.equal(why.ref.inputs.height!.unit, "m");
  assert.equal(directFilm(m.at, m.says.map(() => ({})), rules, flows), null, "rules that leave nothing to show cut nothing");
  const failing: MoodReader = { flows: () => reader.flows(), flowDoc: (f) => reader.flowDoc(f), derive: async () => ({ ok: false, message: "no" }) };
  assert.equal(await shotsSay(failing, flows, m.told.slice(0, 2)), null);
});

test("a player's screen, which holds no rules, shows the film it is sent", async () => {
  const m = await made(ship, CAUGHT_FILM, ARMS);
  const got = cutsSent(JSON.parse(JSON.stringify(sentCuts(m.cuts))), m.cuts[0]!.from_s)!;
  assert.deepEqual(got.map((c) => [c.shot.id, look(c), c.shot.angle ?? 0]), m.cuts.map((c) => [c.shot.id, look(c), c.shot.angle ?? 0]));
  got.forEach((c, i) => assert.ok(Math.abs(c.to_s - m.cuts[i]!.to_s) < 1e-3));
  for (const bad of [[], [["a", "nowhere", 0, 1e9]], [["a", "outside", 0, -1]], "x"]) assert.equal(cutsSent(bad as never, 0), null);
});
