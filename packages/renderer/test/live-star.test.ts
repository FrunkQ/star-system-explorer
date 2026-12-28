import { test } from "node:test";
import assert from "node:assert/strict";
import { carriedStar, drawLiveStar, flareProfile, flaresAt, keptStar, LOOK_AHEAD_MOMENT_S, partnerOf, readingStar, readLiveStar, readStarAges, starGiven, starKey, starStorms, spotsOf, turnAt, type LiveStar, type StarReader } from "../src/live-star.ts";

const DAY = 86400;
const sun = (over: Partial<LiveStar> = {}): LiveStar => ({
  address: "sys/star",
  teff: 5772,
  mass: 1.989e30,
  radius: 6.957e8,
  lum: 3.828e26,
  age_s: 1e9,
  activity: { rotation_period_s: 25.4 * DAY, cycle: { period_s: 11 * 365.25 * DAY } },
  moment: { cycle_phase: 0.2, spot_coverage: 0.002, xray_w: 2e20 },
  flares: [{ at_s: 1e9 + 3600, rise_s: 600, decay_s: 1800, peak_w: 4e20, energy_j: 5e24 }],
  ...over,
});

test("a flare rises in a straight line to its peak, then falls away exponentially and ends", () => {
  const f = sun().flares[0]!;
  assert.equal(flareProfile(f, f.at_s - 700), 0);
  assert.equal(flareProfile(f, f.at_s - 300), 0.5);
  assert.equal(flareProfile(f, f.at_s), 1);
  assert.ok(Math.abs(flareProfile(f, f.at_s + 1800) - Math.exp(-1)) < 1e-12);
  assert.equal(flareProfile(f, f.at_s + 1800 * 4), 0, "gone once below a fiftieth");
});

test("the star turns once in its own rotation period and flares sit over its spots at their strength now", () => {
  const s = sun();
  // The star's frame turns once a spin from age zero (SG7: the frame the kernel places regions in).
  assert.equal(turnAt(s, 0), 0);
  assert.ok(Math.abs(turnAt(s, 25.4 * DAY * 0.25) - 90) < 1e-6);
  assert.ok(Math.abs(((turnAt(s, s.age_s + 25.4 * DAY * 0.25) - turnAt(s, s.age_s) + 360) % 360) - 90) < 1e-3);
  assert.equal(turnAt(sun({ activity: {} }), s.age_s + DAY), 0, "no spin known: no turn");
  const spots = spotsOf(s);
  assert.equal(flaresAt(s, spots, s.age_s).length, 0, "quiet before the flare");
  const at = flaresAt(s, spots, s.flares[0]!.at_s);
  assert.equal(at.length, 1);
  assert.equal(at[0]!.strength, 2, "peak power over the star's X-ray power");
  if (spots.length) assert.equal(at[0]!.lat_deg, spots[0]!.lat_deg);
});

test("drawn at a moment: a disc that changes as the star turns, the same picture for the same moment", () => {
  const s = sun({ moment: { cycle_phase: 0.25, spot_coverage: 0.02, xray_w: 2e20 } });
  const pic = (t: number) => {
    const o = { width: 64, data: new Uint8ClampedArray(64 * 64 * 4) };
    drawLiveStar(o, s, t);
    return o.data;
  };
  const a = pic(s.age_s);
  assert.equal(a[(32 * 64 + 32) * 4 + 3], 255, "the middle is on the disc");
  assert.equal(a[3], 0, "the corner is space");
  assert.deepEqual(pic(s.age_s), a);
  assert.notDeepEqual(pic(s.age_s + 5 * DAY), a, "spots carried round with the spin");
});

test("read from the kernel: facts and activity, or why there is nothing true to draw", async () => {
  const reader = (facts: Record<string, Record<string, unknown>>): StarReader => ({
    resolvedSystem: async () => ({ ok: true, result: { facts: facts as never } }),
    readActivity: async (ask) => ({ ok: true, stars: [{ activity: { regime: "solar" }, moment: { xray_w: 1 }, flares: { flares: [] }, asked: ask } as never] }),
  });
  const got = await readLiveStar(reader({ sys: { "system.age": 1e17 }, "sys/s": { "star.effective_temperature": 5772, "body.mass": 2e30, "body.radius": 7e8 } }), "sys", "sys/s");
  assert.ok(typeof got !== "string");
  assert.equal(got.age_s, 1e17);
  assert.equal(got.activity.regime, "solar");
  assert.match(String(await readLiveStar(reader({}), "sys", "sys/s")), /nothing true to draw/);
});

test("in a look ahead the star is read as it is then, never from the kernel's present facts", async () => {
  const YR = 365.25 * DAY;
  const facts = { sys: { "system.age": 4.6e9 * YR }, "sys/s": { "star.effective_temperature": 5772, "body.mass": 2e30, "body.radius": 7e8 }, "sys/p": { "orbit.host": "sys/s", "orbit.semi_major_axis": 1.5e11 } };
  let asked: Record<string, unknown> = {};
  const reader: StarReader = {
    resolvedSystem: async () => ({ ok: true, result: { facts: facts as never } }),
    readActivity: async (ask) => ((asked = { ...(ask.stars[0] as object), at_s: ask.at_s }), { ok: true, stars: [{ activity: {}, moment: {} } as never] }),
  };
  const subjects = [{ address: "sys/s", facts: [{ field: "teff_k", value: 5770 }, { field: "mass_sun", value: 1 }, { field: "radius_sun", value: 1 }] }] as never;
  const then = { address: "sys/s", age_myr: 12_100, phase: "giant", mass_sun: 0.9, radius_sun: 150, teff_k: 3100, luminosity_sun: 1870 };
  const given = starGiven({ subjects, star_then: then }, "sys/s");
  const giant = await readLiveStar(reader, "sys", "sys/s", given, "system");
  assert.ok(typeof giant !== "string");
  assert.equal(giant.teff, 3100);
  assert.equal(giant.age_s, LOOK_AHEAD_MOMENT_S, "every age is drawn at the same moment of the star's clock, so its surface carries over");
  assert.equal(asked.age_s, 12.1e9 * YR, "while the kernel is told its true age");
  assert.ok(giant.radius > 1e11 && giant.mass < 1.8e30, "its own size and mass then");
  assert.equal(asked.teff_k, 3100, "its activity is asked for the star it is then");
  assert.equal(asked.at_s, LOOK_AHEAD_MOMENT_S);
  assert.equal(asked.targets, undefined, "today's orbits are not aimed at");
  assert.equal(readingStar("sys/s", given, given.at_age_s)!.teff, 3100, "and so is the bare star shown meanwhile");
  // Its present is untouched, and the two are kept apart; so are two ages, and an edited star.
  const now = starGiven({ subjects }, "sys/s");
  const today = await readLiveStar(reader, "sys", "sys/s", now, "system");
  assert.ok(typeof today !== "string" && today.teff === 5772 && today.age_s === 4.6e9 * YR);
  const keys = [now, given, { ...given, at_age_s: 1 }, { ...now, teff_k: 6000 }].map((g) => starKey("sys", "sys/s", g));
  assert.equal(new Set(keys).size, 4);
  // Another star of the system is not aged: it keeps its own facts.
  assert.equal(starGiven({ subjects, star_then: { ...then, address: "sys/other" } }, "sys/s").at_age_s, undefined);
  // Until an age's own surface is read it wears its neighbour's, at its own size and heat; a star too unlike it does not.
  const at = (age_myr: number, radius_sun: number, teff_k: number) => starGiven({ subjects, star_then: { ...then, age_myr, radius_sun, teff_k } }, "sys/s");
  const spotted = { ...giant, regions: { regions: [] } as never };
  const next = carriedStar(spotted, "sys/s", at(12_101, 160, 3080))!;
  assert.equal(next.teff, 3080);
  assert.ok(next.radius > giant.radius && next.reading);
  assert.equal(next.regions, spotted.regions, "its neighbour's surface");
  assert.equal(carriedStar(spotted, "sys/s", at(12_105, 0.013, 190_000))!.regions, undefined, "a white dwarf wears no giant's spots");
  assert.equal(carriedStar(today as LiveStar, "sys/s", at(4_600, 1, 5772))!.regions, undefined, "nor does an age wear the live star's, on another clock");
});

test("every age of a look ahead is read before it is shown, from the one in view on, in background reads", async () => {
  const YR = 365.25 * DAY;
  const asked: { ages: number[]; at_s?: number; background?: boolean }[] = [];
  const reader: StarReader = {
    resolvedSystem: async () => ({ ok: true, result: { facts: {} } }),
    readActivity: async (ask, o) => {
      asked.push({ ages: ask.stars.map((s) => Math.round((s as { age_s: number }).age_s / YR / 1e6)), at_s: ask.at_s, background: o?.background });
      return { ok: true, stars: ask.stars.map(() => ({ activity: {}, moment: {} }) as never) };
    },
  };
  const ages = Array.from({ length: 20 }, (_, i) => ({ address: "ages/s", age_myr: 1000 + i, phase: i === 19 ? "black hole" : "giant", mass_sun: 1, radius_sun: 10 + i, teff_k: 4000, luminosity_sun: 23 }));
  let told = 0;
  await readStarAges(reader, "ages", ages, 1010, () => told++, () => false);
  assert.deepEqual(asked.flatMap((a) => a.ages), [10, 11, 12, 13, 14, 15, 16, 17, 18, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0].map((i) => 1000 + i));
  assert.ok(asked.every((a) => a.background && a.at_s === LOOK_AHEAD_MOMENT_S));
  assert.equal(told, 3);
  const key = (i: number) => starKey("ages", "ages/s", starGiven({ subjects: [], star_then: ages[i]! }, "ages/s"));
  assert.ok(ages.every((_, i) => keptStar(key(i)) !== undefined));
  assert.match(String(keptStar(key(19))), /black hole/);
  await readStarAges(reader, "ages", ages, 1000, () => told++, () => false);
  assert.equal(asked.length, 3, "nothing is read twice");
});

test("a star that has become a black hole is not drawn as a glowing star", async () => {
  const reader: StarReader = { resolvedSystem: async () => ({ ok: true, result: { facts: {} } }), readActivity: async () => assert.fail("nothing to read") };
  const given = starGiven({ subjects: [], star_then: { address: "sys/s", age_myr: 9.7, phase: "black hole", mass_sun: 5.5, radius_sun: 2.3e-5, teff_k: 3900, luminosity_sun: 0 } }, "sys/s");
  assert.equal(readingStar("sys/s", given), null);
  assert.match(String(await readLiveStar(reader, "sys", "sys/s", given)), /black hole/);
});

test("GP5: a star is read with its nearest partner star, whichever way round the orbit is written", async () => {
  const facts = {
    sys: { "system.age": 1e17 },
    "sys/a": { "body.kind": "star", "star.effective_temperature": 3700, "body.mass": 1e30, "body.radius": 3e8 },
    "sys/hole": { "body.kind": "star", "body.mass": 1.6e31, "orbit.host": "sys/a", "orbit.semi_major_axis": 1.8e9 },
    "sys/far": { "body.kind": "star", "star.effective_temperature": 5000, "body.mass": 1.6e30, "orbit.host": "sys/a", "orbit.semi_major_axis": 3e13 },
    "sys/a/body:1": { "body.kind": "planet", "body.mass": 6e24, "orbit.host": "sys/a", "orbit.semi_major_axis": 1e9 },
  };
  // A black hole has no surface temperature: it is still a partner; a planet, closer, is not.
  assert.deepEqual(partnerOf(facts as never, "sys/a"), { semi_major_axis_m: 1.8e9, mass_kg: 1.6e31 });
  assert.deepEqual(partnerOf(facts as never, "sys/far"), { semi_major_axis_m: 3e13, mass_kg: 1e30 });
  assert.equal(partnerOf({ "sys/a": facts["sys/a"] } as never, "sys/a"), null);
  let asked: unknown = null;
  const reader: StarReader = {
    resolvedSystem: async () => ({ ok: true, result: { facts: facts as never } }),
    readActivity: async (ask) => ((asked = ask.stars[0]), { ok: true, stars: [{ activity: {}, moment: {} } as never] }),
  };
  assert.ok(typeof (await readLiveStar(reader, "sys", "sys/a")) !== "string");
  assert.deepEqual((asked as { partner?: unknown }).partner, { semi_major_axis_m: 1.8e9, mass_kg: 1.6e31 });
});

test("a picture every span of star time shows a flare that peaked between pictures, however brief", () => {
  const s = sun({ flares: [{ at_s: 1e9 + 100, rise_s: 10, decay_s: 20, peak_w: 2e20, energy_j: 1e24 }] });
  const spots = spotsOf(s);
  assert.equal(flaresAt(s, spots, 1e9 + 2000).length, 0, "long gone at that instant");
  assert.equal(flaresAt(s, spots, 1e9 + 2000, 2160)[0]!.strength, 1, "but it peaked within the last picture's span");
});

test("the star's storms on their way to a moon are the ones that meet its planet, soonest first, from today", async () => {
  const facts = {
    "sys/star": { "star.effective_temperature": 5772, "star.luminosity": 3.8e26, "body.mass": 1.989e30, "body.radius": 6.957e8, "system.age": 1e17 },
    "sys/a": { "orbit.host": "sys/star", "orbit.semi_major_axis": 1.496e11, "orbit.period": 3.156e7, "body.radius": 6.4e6, "body.mass": 6e24 },
    "sys/a/m": { "orbit.host": "sys/a", "orbit.semi_major_axis": 3.8e8, "orbit.period": 2.36e6, "body.radius": 1.7e6, "body.mass": 7e22 },
    "sys/b": { "orbit.host": "sys/star", "orbit.semi_major_axis": 2.3e11, "orbit.period": 5.9e7, "body.radius": 3.4e6, "body.mass": 6e23 },
  };
  let asked: { at_s: number; stars: { targets?: { address?: string; id?: string }[] }[] } | null = null;
  const reader: StarReader = {
    resolvedSystem: async () => ({ ok: true, result: { facts: facts as never } }),
    readActivity: async (ask) => {
      asked = ask as never;
      const now = (ask as { at_s: number }).at_s;
      const thrown = (days: number) => ({ at_s: now, energy_j: 1e25, ejection: { speed_m_s: 8e5, hits: [{ target: "sys/a", arrives_s: now + days * DAY, warning_s: 1.8e5 }] } });
      return { ok: true, stars: [{ flares: { flares: [thrown(30), { at_s: now, energy_j: 1e25 }, thrown(2), thrown(-5)] } } as never] };
    },
  };
  const storms = (await starStorms(reader, "sys", "sys/a/m", 100))!;
  assert.deepEqual(storms.map((s) => Math.round(s.in_days)), [2, 30], "over ones and flares with no ejection are left out");
  assert.deepEqual([storms[0]!.speed_m_s, storms[0]!.flare_j], [8e5, 1e25]);
  assert.equal(asked!.stars[0]!.targets!.length, 1, "only the planet it circles is aimed at");
  assert.match(JSON.stringify(asked!.stars[0]!.targets), /sys\/a"/);
  assert.equal(await starStorms(reader, "sys", "sys/none", 0), null);
});
