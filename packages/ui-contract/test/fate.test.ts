// U4 part 2 in Node: the chart's scene becomes the ageing model's system;
// looking ahead runs on a branch, so the main line's state hash holds until
// the branch is kept; each snapshot draws as a scene (engulfed planets off
// the chart, their moons with them; the star's new state on its card); ages
// past the horizon are marked one plausible future; keeping with "move now"
// changes the main line.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Session } from "../src/session.ts";
import { gmSeat } from "../src/seat.ts";
import { deriveScene } from "../src/derivation.ts";
import type { SystemScene } from "../src/scene.ts";
import { beltsMoved, deathOf, fateEvents, lightDisagrees, sceneAt, snapshotAge, specFromScene, starWords, Z_SUN, type LookedAhead } from "../src/fate.ts";
import { LOOK_AHEAD_MOMENT_S, readLiveStar, starGiven, type StarReader } from "../../renderer/src/live-star.ts";
import { nodeKernel } from "./node-kernel.ts";

const json = (p: string) => JSON.parse(readFileSync(new URL(`../../../${p}`, import.meta.url), "utf8"));
const kestrel: SystemScene = json("packages/shell/src/documents/kestrel.scene.json");

test("the chart's system as the ageing model reads it", () => {
  const r = specFromScene(kestrel);
  assert.ok("spec" in r);
  const { spec, assumed } = r;
  assert.equal(spec.star_mass, 0.82);
  assert.ok(Math.abs(spec.z - Z_SUN * 10 ** -0.08) < 1e-12);
  assert.equal(spec.age_myr, 4610);
  assert.deepEqual(spec.planets.map((p) => p.name), ["Ember", "Sable", "Tarn", "Vault", "Hollow"], "planets only; moons ride with them");
  assert.equal(spec.planets.find((p) => p.name === "Tarn")!.oceans, true);
  assert.ok(assumed.some((a) => /coplanar/.test(a)));
  assert.deepEqual(specFromScene({ ...kestrel, subjects: [] }), { error: "no star in this system" });
});

test("TP11: a world and its moon wear the warmth the kernel gives them at each date, and nothing else", () => {
  const [tarn, moon] = [kestrel.subjects.find((s) => s.label === "Tarn")!, kestrel.subjects.find((s) => s.label === "Tarn a")!];
  const k = (value: number) => ({ field: "surface_k", label: "Surface", value, unit: "K", display: `${value} K`, editable: true, source: "derived" as const });
  const scene = { ...kestrel, subjects: kestrel.subjects.map((s) => (s === tarn || s === moon ? { ...s, facts: [...s.facts.filter((f) => f.field !== "surface_k"), k(290)] } : s)) };
  const star = { phase: "main sequence", luminosity: 1, radius_rsun: 1, teff: 5800, mass: 0.8, colour: "yellow", rgb: [255, 255, 255] as [number, number, number] };
  const planets = [{ name: "Tarn", address: tarn.address, a_au: 1, e: 0, i_deg: 0, engulfed: false }];
  const climates = [tarn, moon].map((s, i) => ({ address: s.address, starlight: [1, 2], t_surface_k: [290, 345 + i], pressure_bar: [1, 1] }));
  const run = { type: "looked_ahead", now_myr: 4610, target_myr: 9000, horizon_myr: 1e4, events: [], snapshots: [4610, 9000].map((age_myr) => ({ age_myr, at_s: 0, star, planets })), climates } as unknown as LookedAhead;
  const warm = (r: LookedAhead) => [tarn, moon].map((s) => sceneAt(scene, r, r.snapshots[1]!).subjects.find((x) => x.address === s.address)!.facts.find((f) => f.field === "surface_k")!);
  assert.deepEqual(warm(run).map((f) => [f.value, f.editable]), [[345, false], [346, false]]);
  assert.match(warm(run)[0]!.display, /345|72/);
  assert.deepEqual(warm({ ...run, climates: undefined }).map((f) => f.value), [290, 290], "a system with no record keeps today's");
});

test("Kestrel aged to 40 Gyr on a branch: events, snapshots, plausible futures, keep", async () => {
  const k = nodeKernel();
  try {
    const s = await Session.open(k.client, gmSeat(), kestrel.universe, [json("packs/base-physics/pack.json"), json("packs/base-time/pack.json")]);
    const scene = await deriveScene(s, kestrel, json("packages/shell/src/documents/derivations.base.json"));
    const h0 = await s.stateHash();
    const prepared = specFromScene(scene);
    assert.ok("spec" in prepared);
    const r = await s.lookAhead(prepared.spec, 40_000);
    assert.ok(r.ok, JSON.stringify(r));
    const a = r.result;
    assert.equal(await s.stateHash(), h0, "the main line does not move while looking");
    const kinds = a.events.map((e) => e.kind);
    for (const k of ["leaves_main_sequence", "red_giant", "engulfed", "planetary_nebula"]) assert.ok(kinds.includes(k), k);
    // The last snapshot: a white dwarf; the inner planets gone, the outer ones still there.
    const last = a.snapshots.at(-1)!;
    assert.equal(last.star.phase, "white dwarf");
    const end = sceneAt(scene, a, last);
    // Rested on, an age is its own moment; while the look ahead runs, one picture stands for all the time around it.
    assert.equal(end.star_then?.stands_s, undefined);
    const mid = Math.floor(a.snapshots.length / 2);
    const years = (a.snapshots[mid + 1]!.age_myr - a.snapshots[mid - 1]!.age_myr) * 5e5;
    assert.ok(years > 0 && Math.abs(sceneAt(scene, a, a.snapshots[mid]!, true).star_then!.stands_s! / 31557600 / years - 1) < 1e-3);
    const names = end.subjects.map((x) => x.label);
    assert.ok(!names.includes("Tarn") && !names.includes("Tarn a"), "an engulfed planet and its moon leave the chart");
    assert.ok(names.includes("Vault") && names.includes("Hasp"), "outer planets and their moons stay");
    assert.ok(end.subjects[0]!.stamps.includes("plausible-future"));
    assert.match(end.subjects[0]!.subtitle!, /white dwarf/);
    // The star True draws is the one at each date, read by the kernel: today's, a giant's and the white dwarf's differ.
    const star = end.subjects[0]!.address;
    assert.equal(scene.star_then, undefined, "nothing on the main line");
    const seen = [];
    for (const snap of [a.snapshots[0]!, a.snapshots.reduce((x, y) => (y.star.radius_rsun > x.star.radius_rsun ? y : x)), last]) {
      const r = await readLiveStar(s as unknown as StarReader, scene.system, star, starGiven(sceneAt(scene, a, snap), star), "system");
      assert.ok(typeof r !== "string", String(r));
      assert.equal(r.teff, snap.star.teff);
      assert.equal(r.age_s, LOOK_AHEAD_MOMENT_S);
      seen.push(r);
    }
    assert.ok(seen[1]!.radius > 50 * seen[0]!.radius && seen[1]!.teff < 4500, "a cool giant");
    assert.ok(seen[2]!.radius < 0.05 * seen[0]!.radius, "a white dwarf");
    assert.ok(end.subjects.every((x) => x.facts.every((f) => !f.editable)), "a look-ahead scene cannot be edited");
    assert.ok(end.span_yr[1] >= 40e9);
    // Its light on the chart is the model's own (worked out from mass and age); typed otherwise, the panel says so.
    assert.equal(lightDisagrees(scene, a), null);
    const light0 = Number(scene.subjects[0]!.facts.find((f) => f.field === "luminosity_sun")!.value);
    assert.ok(Math.abs(a.snapshots[0]!.star.luminosity / light0 - 1) < 0.01, `chart ${light0}, model ${a.snapshots[0]!.star.luminosity}: one star, one light`);
    const typed = structuredClone(scene);
    const light = typed.subjects[0]!.facts.find((f) => f.field === "luminosity_sun")!;
    light.value = Number(light.value) / 1.26;
    assert.match(lightDisagrees(typed, a)!, /^Kestrel has [\d.]+ times the Sun's light on the chart, but the ageing model gives a star of its mass and age [\d.]+\. .*start warmer here/);
    // The belt goes out with the planets: both keep distance × mass (Jeans 1924).
    const belt = (x: SystemScene) => x.subjects.find((q) => q.kind === "belt")!.band_au!;
    const vault = (x: SystemScene) => x.subjects.find((q) => q.label === "Vault")!.orbit!;
    const wider = a.snapshots[0]!.star.mass / last.star.mass;
    assert.ok(wider > 1.3);
    assert.ok(Math.abs(belt(end)[0] / belt(scene)[0] / wider - 1) < 1e-9 && Math.abs(belt(end)[1] / belt(scene)[1] / wider - 1) < 1e-9, `the belt widened ${belt(end)[0] / belt(scene)[0]} for ${wider}`);
    assert.ok(Math.abs(vault(end).a_au / vault(scene).a_au / wider - 1) < 0.02);
    // What it throws off starts where the giant's surface was, is watched for its first years, and fades away.
    const died = a.snapshots.findIndex((x) => x.star.phase === "white dwarf");
    const shed = a.snapshots.map((x) => sceneAt(scene, a, x).shed);
    assert.ok(shed.slice(0, died).every((x) => !x), "nothing before the death");
    const giant_m = a.snapshots[died - 1]!.star.radius_rsun * 6.957e8;
    assert.equal(shed[died]!.age_s, 0);
    assert.ok(Math.abs(shed[died]!.radius_m / giant_m - 1) < 1e-3, "it leaves from the giant's surface");
    const first = shed.filter((x) => x && x.age_s < 10 * 31_557_600);
    assert.ok(first.length > 15, `${first.length} steps in its first ten years`);
    for (let i = 1; i < first.length; i++) assert.ok(first[i]!.radius_m > first[i - 1]!.radius_m && first[i]!.radius_m < 1.4 * first[i - 1]!.radius_m, "it goes out by small steps");
    assert.ok(first.every((x) => x!.lines.some((l) => l.power_w > 0) && x!.seed === first[0]!.seed), "the kernel's own light, one pattern");
    assert.equal(shed.at(-1), undefined, "gone in the end");
    assert.match(snapshotAge(a, died), /as it throws off its outer layers$/);
    assert.match(snapshotAge(a, died + 20), / (d|yr) after it threw off its outer layers$/);
    assert.equal(snapshotAge(a, 0), "4.61 Gyr");
    const marks = fateEvents(a, scene);
    assert.ok(marks.length < a.events.length, "cooling steps and simultaneous engulfings share marks on the ruler");
    assert.ok(marks.some((m) => /^Engulfed: Ember, Sable, Tarn$/.test(m.label)), marks.map((m) => m.label).join("; "));
    // The first snapshot is within the horizon: no plausible-future stamp.
    assert.ok(!sceneAt(scene, a, a.snapshots[0]!).subjects[0]!.stamps.includes("plausible-future"));
    // A black hole gives off no light: no surface temperature or colour is claimed for it.
    const hole = sceneAt(scene, a, { ...last, star: { ...last.star, phase: "black hole", colour: "orange", teff: 3900 } });
    assert.equal(hole.subjects[0]!.subtitle, "black hole");
    assert.ok(!hole.subjects[0]!.facts.some((f) => f.field === "teff_k"));
    assert.equal(starWords({ phase: "giant", colour: "red" }), "giant, red");
    // Keep it and move now: the main line changes.
    const kept = await s.commitLookAhead(a.branch, 9_000);
    assert.ok(kept.ok, JSON.stringify(kept));
    assert.notEqual(await s.stateHash(), h0);
    const again = await s.commitLookAhead(a.branch);
    assert.ok(!again.ok && again.code === "unknown_branch");
  } finally {
    await k.close();
  }
});

test("worlds a collapse sets loose are seen leaving, and the belt with them", async () => {
  // Kestrel's planets ten times as far out, round a star of 20 Suns: it leaves a black hole of a quarter of its mass.
  const big: SystemScene = structuredClone(kestrel);
  for (const s of big.subjects) {
    if (s.kind === "moon") continue;
    if (s.orbit) s.orbit.a_au *= 10;
    if (s.band_au) s.band_au = [10 * s.band_au[0], 10 * s.band_au[1]];
    for (const f of s.facts) if (f.field === "mass_sun") f.value = 20;
  }
  const k = nodeKernel();
  try {
    const s = await Session.open(k.client, gmSeat(), big.universe, [json("packs/base-physics/pack.json"), json("packs/base-time/pack.json")]);
    const spec = specFromScene(big);
    assert.ok("spec" in spec);
    const r = await s.lookAhead({ ...spec.spec, age_myr: 2 }, 15);
    assert.ok(r.ok, JSON.stringify(r));
    const a = r.result;
    const boom = deathOf(a)!;
    assert.equal(boom.how, "collapse");
    const out = a.events.find((e) => e.kind === "unbound" && e.subjects[0]!.endsWith("body:4"))!;
    const v = out.numbers.speed_away_kms!;
    assert.ok(v > 20 && v < 400, `${v} km/s`);
    const at = a.snapshots.findIndex((x) => x.age_myr >= boom.age_myr);
    const where = a.snapshots.slice(at).map((x) => ({ yr: (x.age_myr - boom.age_myr) * 1e6, it: sceneAt(big, a, x).subjects.find((q) => q.label === "Vault") }));
    const seen = where.filter((w) => w.it);
    assert.ok(seen.length > 10 && seen.length < where.length, "seen going for a while, then gone");
    for (const { yr, it } of seen) {
      assert.equal(it!.leaving!.speed_kms, v);
      const want = Math.hypot(out.numbers.orbit_au!, (yr * 31_557_600 * v * 1e3) / 1.495978707e11);
      assert.ok(Math.abs(it!.orbit!.a_au / want - 1) < 1e-6, `${it!.orbit!.a_au} AU, not ${want}, after ${yr} years`);
    }
    assert.equal(beltsMoved(a, at).share, null, "more than half the mass went at once");
    assert.ok(!sceneAt(big, a, a.snapshots[at]!).subjects.some((q) => q.kind === "belt"));
    assert.ok(sceneAt(big, a, a.snapshots[at - 1]!).subjects.some((q) => q.kind === "belt"));
  } finally {
    await k.close();
  }
});

test("a belt round a star that loses less than half its mass at once goes to Blaauw's wider orbit", () => {
  const star = (mass: number) => ({ mass, radius_rsun: 0.001 }) as never;
  const run = { snapshots: [{ age_myr: 1, star: star(4) }, { age_myr: 2, star: star(3) }], events: [{ kind: "supernova", age_myr: 2, subjects: [], numbers: { mass_before: 4, remnant_mass: 3 } }] } as unknown as LookedAhead;
  assert.ok(Math.abs(beltsMoved(run, 1).share! - 3 / 2) < 1e-12);
});
