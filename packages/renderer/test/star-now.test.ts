import { test } from "node:test";
import assert from "node:assert/strict";
import { glarePsf, glareProfile, glowReach, drawGlow, flareGlow, haloReachDeg, GLOW_REACH_DEG, HALO_STRENGTH, FLARE_GLOW_MAX } from "../src/star-glow.ts";
import { churningGranules, granuleBlur, limbLumps } from "../src/star-churn.ts";
import { addEjections, ejectionShare, ejectionsAt, flareBoost, patchRadiusDeg, shownFlares, FLASHES_PER_SECOND_MAX } from "../src/star-events.ts";
import { drawStar, granuleCount, granulesShown } from "../src/star.ts";
import { flarePlace, targetsFromFacts, turnAt, type Flare, type LiveStar } from "../src/live-star.ts";
import { drawStarNow } from "../src/star-now.ts";

const DAY = 86400;
const R_SUN = 6.957e8;
const sun = (over: Partial<LiveStar> = {}): LiveStar => ({
  address: "sys/star",
  teff: 5772,
  mass: 1.989e30,
  radius: R_SUN,
  lum: 3.828e26,
  age_s: 1e9,
  activity: { rotation_period_s: 25.4 * DAY, cycle: { period_s: 11 * 365.25 * DAY } },
  moment: { cycle_phase: 0.2, spot_coverage: 0.002, xray_w: 2e20 },
  flares: [],
  ...over,
});
const flare = (at_s: number, energy_j: number, over: Partial<Flare> = {}): Flare => ({ at_s, rise_s: 30, decay_s: 300, peak_w: energy_j / 315, energy_j, ...over });

test("the glow is the CIE glare equation: steep near the star, under white by 5°; the halo draws a share of it, faint at its edge", () => {
  // CIE 146:2002 at 1° for a 25-year-old, p = 0.5: 10 + (5 + 0.05)(1 + (25/62.5)^4) + 0.00125.
  const age = 1 + (25 / 62.5) ** 4;
  assert.ok(Math.abs(glarePsf(1) - (10 + 5.05 * age + 0.00125)) < 1e-9);
  assert.ok(glarePsf(0.01) === glarePsf(0.1), "held at the equation's smallest angle");
  const p = glareProfile(0.27, 96);
  for (let k = 1; k < p.length; k++) assert.ok(p[k]! <= p[k - 1]! + 1e-12, "falls away from the star");
  const white = glowReach(p, 1);
  assert.ok(white > 3 && white < 6, `outshines a lit white surface out to ${white}°`);
  // The halo draws a share of the equation (HALO_STRENGTH, Alex 2 Dec): at the picture's edge it is faint.
  assert.ok(HALO_STRENGTH * Math.PI * glarePsf(GLOW_REACH_DEG, undefined, false) < 0.03, "faint at the edge of the picture");
  // A flare that doubles the star's light pushes the glow further out.
  assert.ok(glowReach(p, 1, GLOW_REACH_DEG, 2) > white);
});

test("a flare from afar brightens the halo: none when quiet, more for a bigger flare, never past its cap", () => {
  assert.equal(flareGlow(1), 1, "a quiet star's halo is its own");
  const small = flareGlow(1 + 1e-5);
  const big = flareGlow(1 + 1e-4);
  assert.ok(small > 1 && big > small, `${small} ${big}`);
  assert.equal(flareGlow(2), 1 + FLARE_GLOW_MAX);
});

test("the glow picture is clear over the disc, brightest at its edge, nothing at the square's edge", () => {
  const o = { width: 64, data: new Uint8ClampedArray(64 * 64 * 4) };
  drawGlow(o, { teff_k: 5772, disc_deg: 2 });
  const at = (x: number, y: number) => o.data[(y * 64 + x) * 4 + 3]!;
  assert.equal(at(32, 32), 0, "the disc is drawn by the face, not the glow");
  assert.ok(at(32 + 8, 32) > at(32 + 20, 32), "brighter near the star");
  assert.equal(at(0, 0), 0);
  assert.ok(at(63, 32) < 8, "faded to almost nothing at the edge");
});

test("seen large (the close-up) the halo reaches past the limb, so what stands over it still has room", () => {
  assert.equal(haloReachDeg(0.25), GLOW_REACH_DEG, "a star seen small keeps the glare's own reach");
  // At half a radius over the Sun its outline is 41.8 degrees: the halo reaches 2.5 outlines on its plane, under 70.
  const disc = (Math.asin(1 / 1.5) * 180) / Math.PI;
  const reach = haloReachDeg(disc);
  const rad = Math.PI / 180;
  assert.ok(Math.abs(Math.tan(reach * rad) / Math.tan(disc * rad) - 2.5) < 1e-9, `${reach}`);
  assert.ok(reach < 70);
  // The glare's own reach alone would end inside that disc: nothing over the limb could be drawn.
  assert.ok(GLOW_REACH_DEG < disc);
  // The glow picture keeps its disc clear at its true place on the plane, and glows just outside it.
  const n = 128;
  const o = { width: n, data: new Uint8ClampedArray(n * n * 4) };
  drawGlow(o, { teff_k: 5772, disc_deg: disc, reach_deg: reach });
  const at = (x: number) => o.data[(64 * n + x) * 4 + 3]!;
  const limbPx = 64 + 64 / 2.5;
  assert.equal(at(64 + 10), 0, "clear well inside the disc");
  assert.ok(at(Math.ceil(limbPx) + 1) > 0, "glowing just past the limb");
});

test("cells churn: the same moment gives the same cells; a moment later most have barely moved and a few are new", () => {
  const life = 600;
  const a = churningGranules("sys/star", 20, 1e6, life);
  assert.deepEqual(churningGranules("sys/star", 20, 1e6, life).pts, a.pts);
  assert.ok(a.n >= granuleCount(20) && a.n <= granuleCount(20) + 12, "the star's count, and the few part way in");
  const dt = life / 20;
  const b = churningGranules("sys/star", 20, 1e6 + dt, life);
  let jumped = 0;
  for (let i = 0; i < a.n; i++) {
    const d = Math.hypot(a.pts[i * 3]! - b.pts[i * 3]!, a.pts[i * 3 + 1]! - b.pts[i * 3 + 1]!, a.pts[i * 3 + 2]! - b.pts[i * 3 + 2]!);
    if (d > 0.1 * a.spacing) jumped++;
    assert.ok(a.amp![i]! >= 0 && a.amp![i]! <= 1);
  }
  // About dt/life of the cells are reborn elsewhere; the rest drift a little.
  assert.ok(jumped / a.n < 0.12, `${jumped} of ${a.n} jumped`);
  assert.ok(jumped > 0, "some cells were reborn");
});

test("a picture spanning many cell lives shows their average: contrast falls as one over the square root", () => {
  assert.equal(granuleBlur(600, 60), 1);
  assert.ok(Math.abs(granuleBlur(600, 2400) - 0.5) < 1e-12);
});

test("the limb is lifted by the cells by the scale height: round on the Sun, lumpy on a red supergiant", () => {
  // The Sun: H about 150 km on 696,000 km.
  assert.ok(limbLumps({ pressure_scale_height_m: 1.5e5 }, R_SUN) < 3e-4);
  assert.equal(limbLumps(null, R_SUN), 0);
  // A Betelgeuse-like star, about 900 solar radii with a scale height of a few hundredths of it.
  const radius = 900 * R_SUN;
  const lumps = limbLumps({ pressure_scale_height_m: 0.03 * radius }, radius);
  const edge = (lumpy: number) => {
    const n = 128;
    const o = { width: n, data: new Uint8ClampedArray(n * n * 4) };
    drawStar(o, { teff_k: 3600, spots: [], lon_deg: 0, lat_deg: 7, light: "visible", corona_h: 0.1, granules: churningGranules("sys/bg", 6, 0, 1e7), lumps: lumpy }, 0.8);
    // The disc's edge along 64 bearings: the furthest opaque pixel from the centre.
    const radii: number[] = [];
    for (let k = 0; k < 64; k++) {
      const a = (k / 64) * 2 * Math.PI;
      let r = 0;
      for (let s = 0; s < n / 2; s += 0.25) {
        const x = Math.floor(n / 2 + s * Math.cos(a));
        const y = Math.floor(n / 2 + s * Math.sin(a));
        if (o.data[(y * n + x) * 4 + 3]! > 127) r = s;
      }
      radii.push(r);
    }
    const mean = radii.reduce((p, q) => p + q, 0) / radii.length;
    return Math.sqrt(radii.reduce((p, q) => p + (q - mean) ** 2, 0) / radii.length) / mean;
  };
  assert.ok(edge(0) < 0.01, "round without lumps");
  assert.ok(edge(lumps) > 0.01, `lumpy: ${edge(lumps)}`);
});

test("never more than three flashes a second, each lasting a third of a second; nothing flashes under reduced motion", () => {
  const clock = DAY / 4;
  const t0 = 1e9;
  // Twenty flares within one second of the screen's clock.
  const flares = Array.from({ length: 20 }, (_, i) => flare(t0 + (i * clock) / 20, 1e24 * (1 + i)));
  const s = sun({ flares });
  const onsets = new Set<number>();
  for (let step = 0; step <= 40; step++) {
    const t = t0 - clock * 0.1 + (step * clock) / 20;
    for (const f of shownFlares(s, t, clock)) onsets.add(f.index);
  }
  assert.ok(onsets.size <= FLASHES_PER_SECOND_MAX + 1, `${onsets.size} flares began within about a second`);
  // A brief flare (a 300 s fall is a fiftieth of a screen frame) stays up for at least a third of a second.
  const one = sun({ flares: [flare(t0, 1e25)] });
  const third = clock / FLASHES_PER_SECOND_MAX;
  assert.ok(shownFlares(one, t0 + 0.9 * third, clock).length === 1, "still showing near a third of a second on");
  assert.equal(shownFlares(one, t0, clock, true).length, 0, "reduced motion");
  assert.ok(flareBoost(one, [{ flare: { ...one.flares[0]!, light: { parts: [{ kind: "thermal", t_k: 1e4, area_m2: 1e18 }] } }, index: 0, k: 1 }]) > 1.1);
});

test("a flare's patch is the kernel's area on the star; with an ejection it goes off where the ejection leaves", () => {
  // An X-class solar flare: about 3e13 m² of 10,000 K (0.25°).
  const r = patchRadiusDeg(2.8e13, R_SUN);
  assert.ok(r > 0.2 && r < 0.3, `${r}`);
  const s = sun();
  const f = flare(s.age_s + DAY, 1e26, { ejection: { speed_m_s: 1e6, mass_kg: 1e13, direction: [0, 1, 0], half_width_rad: Math.PI / 6 } });
  const at = flarePlace(s, f)!;
  assert.ok(Math.abs(at.lat_deg) < 1e-9);
  // Seen at the peak the place on the turning star, carried round by the turn the way its planets go (sse-activity
  // space_lon_deg), lies at the ejection's longitude in space (90°).
  assert.ok(Math.abs(((at.lon_deg + turnAt(s, f.at_s) + 360) % 360) - 90) < 1e-9);
});

test("an ejection's front leaves at its speed, fades as the fourth power of distance and is hidden behind the star", () => {
  const s = sun();
  const f = flare(s.age_s, 1e26, { ejection: { speed_m_s: 1e6, mass_kg: 1e13, direction: [1, 0, 0], half_width_rad: Math.PI / 6 } });
  const live = sun({ flares: [f] });
  assert.equal(ejectionsAt(live, s.age_s - 1, 50).length, 0, "not before the flare");
  const later = ejectionsAt(live, s.age_s + R_SUN / 1e6, 50)[0]!;
  assert.ok(Math.abs(later.r - 2) < 1e-9, "one stellar radius out after R/v");
  const far = ejectionsAt(live, s.age_s + (3 * R_SUN) / 1e6, 50)[0]!;
  assert.ok(Math.abs(ejectionShare(later) / ejectionShare(far) - 16) < 1e-6, "twice as far, a sixteenth as bright");
  assert.ok(ejectionShare(later) < 1e-7, "far fainter than the star to the eye");
  // Drawn: the cone points along x in the star's frame, which is the viewer's right at longitude 90°.
  const o = { width: 64, data: new Uint8ClampedArray(64 * 64 * 4) };
  addEjections(o, [{ ...later, lon_deg: 90, lat_deg: 0 }], 4, [1, 1, 1], 0);
  const lit = (x0: number, x1: number) => {
    let v = 0;
    for (let y = 0; y < 64; y++) for (let x = x0; x < x1; x++) v += o.data[(y * 64 + x) * 4 + 3]!;
    return v;
  };
  assert.ok(lit(40, 64) > 0, "seen on the right");
  assert.equal(lit(0, 24), 0, "nothing on the left");
});

test("the star now: face, glow and words together, the same picture for the same moment", () => {
  const s = sun({ activity: { rotation_period_s: 25.4 * DAY, convection: { granules_across: 8, granule_lifetime_s: 1e5, granule_size_m: 1e8, pressure_scale_height_m: 0.02 * R_SUN, supergranule_size_m: 1e9, supergranule_lifetime_s: 1e6, speed_m_s: 2000, sound_speed_m_s: 7000, network_cells: 10 } }, flares: [flare(1e9 + 60, 1e27, { ejection: { speed_m_s: 2e6, mass_kg: 1e14, direction: [0, 1, 0], half_width_rad: 0.5 } })] });
  const draw = () => {
    const face = { width: 64, data: new Uint8ClampedArray(64 * 64 * 4) };
    const halo = { width: 64, data: new Uint8ClampedArray(64 * 64 * 4) };
    const got = drawStarNow(face, halo, s, { t: 1e9 + 2000, clock: DAY / 4, span: DAY / 40, disc_deg: 1 });
    return { face: face.data, halo: halo.data, got };
  };
  const a = draw();
  assert.deepEqual(draw().face, a.face);
  assert.equal(a.got.shown.length, 1);
  assert.equal(a.got.ejections.length, 1);
  assert.ok(a.got.words.some((w) => w.includes("coronagraph")));
  assert.ok(a.got.words.some((w) => w.includes("glare")));
  assert.ok(a.halo.some((v) => v > 0));
});

test("spots drift by latitude: the equator keeps pace with the turn, high latitudes fall behind (VP-S4)", async () => {
  const { rateShare, spotsAt, spotsOf } = await import("../src/live-star.ts");
  assert.equal(rateShare(0), 1);
  // Snodgrass and Ulrich at 60°: 14.713 − 2.396 × 0.75 − 1.787 × 0.5625 = 11.91°/day, against 14.71 at the equator.
  assert.ok(Math.abs(rateShare(60) * 14.713 - 11.91) < 0.01);
  const s = sun({ moment: { cycle_phase: 0.2, spot_coverage: 0.02, xray_w: 2e20 } });
  const now = spotsOf(s);
  assert.deepEqual(spotsAt(s, s.age_s), now, "at the star's present, as the kernel places them");
  const later = spotsAt(s, s.age_s + 25.4 * DAY);
  now.forEach((sp, i) => {
    const lag = (((sp.lon_deg - later[i]!.lon_deg) % 360) + 360) % 360;
    assert.ok(lag >= 0 && lag < 90, "a spot falls behind, never ahead");
    if (Math.abs(sp.lat_deg) > 20) assert.ok(lag > 1, `a spot at ${sp.lat_deg.toFixed(0)}° lags ${lag.toFixed(1)}°`);
  });
});

test("the hidden-disc corona: a millionth of the disc, streamers along the equator when quiet, round at the peak (VP-S3)", async () => {
  const { baumbach, coronaShape, cycleActivity, drawCorona } = await import("../src/star-corona.ts");
  assert.ok(baumbach(1) > 3e-6 && baumbach(1) < 5e-6, "about four millionths at the limb");
  assert.ok(baumbach(2) < baumbach(1) / 50);
  assert.ok(coronaShape(Math.PI / 2, 0) < 0.3 && coronaShape(0, 0) === 1, "quiet: dark poles");
  assert.equal(coronaShape(Math.PI / 2, 1), 1, "peak: round");
  // Phase 0.25 from the cycle's minimum is cycle_phase 0 in the kernel's convention (minimum at 0.75).
  const quiet = sun({ activity: { rotation_period_s: 25.4 * DAY, cycle: { period_s: 11 * 365.25 * DAY } }, moment: { cycle_phase: 0.75, xray_w: 2e20 } });
  assert.ok(cycleActivity(quiet) < 0.01);
  const o = { width: 64, data: new Uint8ClampedArray(64 * 64 * 4) };
  drawCorona(o, quiet, 0.3);
  const at = (x: number, y: number) => o.data[(y * 64 + x) * 4]!;
  assert.equal(at(32, 32), 0, "the disc is hidden");
  assert.ok(at(32 + 14, 32) > at(32, 32 - 14), "brighter along the equator than over the pole");
});

test("the flash cap works for any events (aurora pulses, pulsars): three a second at most, none when calm", async () => {
  const { capFlashes } = await import("../src/star-events.ts");
  const clock = 600; // ten minutes of the event's time a second
  const pulses = Array.from({ length: 60 }, (_, i) => ({ start_s: i * 10, size: 1 + (i % 4), rise_s: 1, decay_s: 5 }));
  const began = new Set<number>();
  for (let t = 0; t <= clock; t += clock / 30) for (const p of capFlashes(pulses, t, clock)) began.add(p.index);
  assert.ok(began.size <= 4, `${began.size} began in one screen second`);
  assert.equal(capFlashes(pulses, 100, clock, true).length, 0);
});

test("ejection targets come from the system's own orbit facts, wound back to age zero", () => {
  const year = 365.25 * 86400;
  const facts = {
    "sys/sun": { "body.mass": 1.989e30 },
    "sys/earth": { "orbit.host": "sys/sun", "orbit.semi_major_axis": 1.496e11, "orbit.mean_anomaly_at_epoch": 1, "orbit.epoch": 2.25 * year },
    "sys/mars": { "orbit.host": "sys/sun", "orbit.semi_major_axis": 2.28e11, "orbit.period": 1.88 * year, "orbit.mean_anomaly_at_epoch": 0.5, "orbit.epoch": 0 },
    "sys/moon": { "orbit.host": "sys/earth", "orbit.semi_major_axis": 3.84e8 },
  };
  const t = targetsFromFacts(facts, "sys/sun");
  assert.deepEqual(t.map((x) => x.address), ["sys/earth", "sys/mars"]);
  // Kepler's period from the host's mass: about a year.
  assert.ok(Math.abs(t[0]!.period_s! / year - 1) < 0.01);
  // A quarter turn after a whole number of years: the angle at age zero is a quarter turn behind.
  const back = (((1 - (2 * Math.PI * (2.25 * year % t[0]!.period_s!)) / t[0]!.period_s!) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
  assert.ok(Math.abs(t[0]!.phase_rad - back) < 1e-9);
  assert.equal(t[1]!.period_s, 1.88 * year);
  assert.equal(t[1]!.phase_rad, 0.5);
});

test("a gallery star's face is drawn once per moment and size, and goes through the one True door", async () => {
  const { liveFace } = await import("../src/star-now.ts");
  const { trueLook } = await import("../src/true-body.ts");
  const s = sun();
  const a = liveFace("t|sun", s, { t: s.age_s, clock: 21600, span: 2160, px: 50 });
  assert.equal(a.face.width, 64);
  const again = liveFace("t|sun", s, { t: s.age_s, clock: 21600, span: 2160, px: 50 });
  assert.equal(again.face.version, a.face.version, "same moment: not redrawn");
  // The kernel's answer after the bare star stood in for it, at the same moment: another picture, never the kept one.
  const answered = liveFace("t|sun", { ...s }, { t: s.age_s, clock: 21600, span: 2160, px: 50 });
  assert.equal(answered.face.version, again.face.version + 1, "another star at the same moment is drawn");
  const later = liveFace("t|sun", s, { t: s.age_s + 2160, clock: 21600, span: 2160, px: 50 });
  assert.equal(later.face.version, answered.face.version + 1);
  const look = trueLook({ key: "t|sun", star: true, colour: "#fff", pole: [0, 0, 1], face: later.face });
  assert.equal(look.face, later.face);
  assert.equal(trueLook({ key: "w", star: false, colour: "#888", pole: [0, 0, 1], face: later.face }).face, undefined, "only stars wear a face");
});

test("a spot's edges are spread over a pixel, so its outline moves smoothly and is not stair-stepped", () => {
  const draw = (lon: number) => {
    const o = { width: 128, data: new Uint8ClampedArray(128 * 128 * 4) };
    drawStar(o, { teff_k: 3700, spots: [{ lat_deg: 7, lon_deg: lon, radius_deg: 10 }], lon_deg: 0, lat_deg: 7, light: "visible", corona_h: 0.1 }, 0.8);
    return o.data;
  };
  // The spot moved by a twentieth of a pixel: blended edges change a little; hard ones change nothing or a whole step.
  const a = draw(0);
  const b = draw(0.05);
  let range = 0;
  for (let k = 1; k < a.length; k += 4) range = Math.max(range, a[k]!);
  let small = 0;
  for (let k = 1; k < a.length; k += 4) {
    const dv = Math.abs(a[k]! - b[k]!);
    if (dv > 0 && dv < 0.2 * range) small++;
  }
  assert.ok(small > 10, `edge pixels move a little as the spot moves a little (${small})`);
});

test("a star with fewer, larger cells keeps the ones that stay where they were", () => {
  // From one age of a look ahead to the next a swelling star loses a cell or two: the rest must not all move.
  const [a, b] = [churningGranules("sys/star", 7.5, 0, 1e6), churningGranules("sys/star", 7.1, 0, 1e6)];
  assert.ok(b.n < a.n && b.n > 0.85 * a.n, `${a.n} cells, then ${b.n}`);
  const moved = Array.from({ length: b.n }, (_, i) => Math.min(...Array.from({ length: a.n }, (_, k) => Math.hypot(b.pts[3 * i]! - a.pts[3 * k]!, b.pts[3 * i + 1]! - a.pts[3 * k + 1]!, b.pts[3 * i + 2]! - a.pts[3 * k + 2]!)))).sort((x, y) => x - y);
  assert.ok(moved.at(-1)! < 0.1 * a.spacing, `the most a cell moved: ${moved.at(-1)! / a.spacing} of the space between two`);
  // And they still cover it evenly: no cell stands on another, none leaves a hole.
  const nearest = Array.from({ length: a.n }, (_, i) => Math.min(...Array.from({ length: a.n }, (_, k) => (k === i ? 9 : Math.hypot(a.pts[3 * i]! - a.pts[3 * k]!, a.pts[3 * i + 1]! - a.pts[3 * k + 1]!, a.pts[3 * i + 2]! - a.pts[3 * k + 2]!)))));
  assert.ok(nearest.reduce((x, y) => x + y, 0) / a.n > 0.45 * a.spacing);
});

test("granules come up out of a star that grows on the screen, never all at once", () => {
  const across = 100;
  const shown = Array.from({ length: 200 }, (_, i) => granulesShown(across, 100 + 5 * i));
  assert.equal(shown[0], 0);
  assert.equal(shown.at(-1), 1);
  for (let i = 1; i < shown.length; i++) assert.ok(shown[i]! >= shown[i - 1]! && shown[i]! - shown[i - 1]! < 0.1);
});
