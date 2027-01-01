// The landing display (RG1): diamonds on the real path down to the site, the site kept in the picture, and warnings that
// come from the flight's own figures.
import { test } from "node:test";
import assert from "node:assert/strict";
import type { DescentPlan, DescentSample } from "../../ui-contract/src/index.ts";
import { descentTrack, diamondsAhead, displayView, flashOn, flownAt, keptPlaces, landingAlarms, landingCraft, landingFigures, legOf, pastHorizon, pathLeft, redAlert, reliefRange, SCREEN_RED, SHIP_SCREEN, SKIN_HOT_K, skinAt, tapeMarks } from "../src/index.ts";

type V3 = [number, number, number];
const R = 3e6;
/** An invented powered descent: it glides in from 200 km, then falls straight down the last 2 km on its engines. */
function flight(over: Partial<DescentPlan["lander"]> = {}): DescentPlan {
  const telemetry: DescentSample[] = [];
  for (let t = 0; t <= 300; t += 2) {
    const g = Math.max(0, 1 - t / 200);
    const last = Math.max(0, (300 - t) / 100);
    telemetry.push({ t_s: t, altitude_m: t < 200 ? 2000 + 60000 * g * g : 2000 * last * last, speed_m_s: t < 200 ? 100 + 2000 * g : 40 * last, vertical_m_s: t < 200 ? -(40 + 560 * g) : -40 * last, downrange_km: 200 * (1 - g * g), decel_g: 1, heat_w_cm2: 60 * Math.sin(Math.min(Math.PI, t / 50)), phase: t < 200 ? "entry" : "powered", thrust: t < 200 ? 0 : 0.4 });
  }
  return { gravity_m_s2: 8, site: { ok: true, why: [] }, lander: { name: "x", mass_kg: 1e5, heat_limit_w_cm2: 100, g_limit: 6, touchdown_m_s: 3, engine: { thrust_n: 2e6, isp_s: 900, propellant_kg: 3e4 }, ...over }, descent: { telemetry, events: [{ t_s: 200, kind: "burn", text: "" }], outcome: { result: "landed", duration_s: 300, touchdown_m_s: 1, propellant_used_kg: 1.5e4 } } } as unknown as DescentPlan;
}
function flown(over: Partial<DescentPlan["lander"]> = {}) {
  const plan = flight(over);
  const tel = plan.descent.telemetry;
  const track = descentTrack(tel, 0, R);
  const place = (t: number): V3 => (({ x, y, z }) => [x, y, z] as V3)(flownAt(track, t));
  return { plan, tel, track, left: pathLeft(track), place, craft: landingCraft(plan, tel) };
}

test("a running figure keeps its places, and thousands are left alone", () => {
  assert.equal(keptPlaces("38 km", 3), "38.0 km");
  assert.equal(keptPlaces("38.1 km", 3), "38.1 km");
  assert.equal(keptPlaces("−7 m/s", 2), "−7.0 m/s");
  assert.equal(keptPlaces("1,520 km", 3), "1,520 km");
  assert.equal(keptPlaces("12,300 m", 3), "12,300 m");
});

test("a glide is an entry while the air heats her, then her descent, until an engine takes over", () => {
  const tel = flight().descent.telemetry;
  const at = (t: number) => legOf(tel, tel.find((s) => s.t_s >= t)!);
  assert.deepEqual([at(20), at(80), at(180), at(240)], ["entry", "entry", "descent", "powered"]);
  assert.equal(legOf([], { ...tel[0]!, heat_w_cm2: 0 }), "entry");
});

test("the diamonds stand on the path ahead, nearest first, narrowing onto the site", () => {
  const { track, left, place } = flown();
  for (const t of [5, 90, 180, 230, 290]) {
    const all = diamondsAhead(track, left, t, place, place(t), R, 4);
    assert.ok(all.length >= 3, `${all.length} at ${t} s`);
    for (const d of all) {
      assert.ok(d.t_s > t, "ahead");
      assert.ok(Math.hypot(...[0, 1, 2].map((k) => d.at[k]! - place(d.t_s)[k]!)) < 1e-6, "on the path itself");
      const wide = Math.hypot(...[0, 1, 2].map((k) => d.corners[0][k]! - d.corners[2][k]!));
      const tall = Math.hypot(...[0, 1, 2].map((k) => d.corners[1][k]! - d.corners[3][k]!));
      assert.ok(Math.abs(wide - tall) < 1e-3 * wide && wide >= 7.99, "square, and never narrower than the craft");
    }
    for (let i = 1; i < all.length; i++) assert.ok(all[i]!.t_s > all[i - 1]!.t_s);
  }
  assert.equal(diamondsAhead(track, left, 300, place, place(300), R, 4).length, 0, "none once it is down");
});

test("seen from over the craft's base, the way ahead still comes down on the site", () => {
  const { track, left, place } = flown();
  const eye = place(230);
  const all = diamondsAhead(track, left, 230, place, [eye[0] + 10, eye[1], eye[2] + 5], R, 4, 40);
  const last = all[all.length - 1]!;
  assert.ok(Math.abs(last.at[0] - place(last.t_s)[0]) < 0.2, "the last diamond is over the site, not 10 m aside of it");
});

test("the screen's view is the window's far out, and holds the site in the picture to the end", () => {
  const { place } = flown();
  const site: V3 = [0, 0, 0];
  const d = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const level = (e: V3) => ({ eye: e, forward: [Math.cos(0.3), 0, -Math.sin(0.3)] as V3, up: [0, 0, 1] as V3, fov_deg: 60 });
  assert.deepEqual(displayView(level(place(1)), site, R).forward, level(place(1)).forward);
  let was: V3 | null = null;
  for (let t = 60; t < 299; t += 1) {
    const e = place(t);
    const v = displayView(level(e), site, R);
    const l = Math.hypot(...e);
    const off = (Math.acos(Math.min(1, d(v.forward, [-e[0] / l, -e[1] / l, -e[2] / l]))) * 180) / Math.PI;
    assert.ok(off < 20, `${off} degrees off the middle at ${t} s`);
    if (was) assert.ok((Math.acos(Math.min(1, d(v.forward, was))) * 180) / Math.PI < 6, `it swings at ${t} s`);
    was = v.forward;
  }
});

test("a flight inside its limits raises nothing; the game master can still call an alert, and call one off", () => {
  const { craft, tel } = flown();
  for (const s of tel) assert.deepEqual(landingAlarms(craft, landingFigures(craft, undefined, s.t_s)).filter((a) => a.level === "danger"), [], `${s.t_s} s`);
  assert.equal(redAlert(undefined, []), false);
  assert.equal(redAlert(true, []), true);
  assert.equal(redAlert(false, [{ id: "heat", level: "danger", says: "", why: "" }]), false);
});

test("a red alert comes from the figures of the moment, and only then", () => {
  const ids = (c: ReturnType<typeof landingCraft>, t: number, ride?: Parameters<typeof landingFigures>[1]) => landingAlarms(c, landingFigures(c, ride, t)).map((a) => `${a.id} ${a.level}`);
  const hot = flown({ heat_limit_w_cm2: 50 }).craft;
  assert.ok(ids(hot, 78).includes("heat danger") && !ids(hot, 10).includes("heat danger"));
  // Weak engines: at 40 m/s with 2 km to go they cannot stop it, and that is said once they are lit, not in orbit.
  const weak = flown({ engine: { thrust_n: 8.1e5, isp_s: 900, propellant_kg: 3e4 } } as never).craft;
  assert.ok(ids(weak, 210).includes("stop danger"), ids(weak, 210).join());
  assert.ok(!ids(weak, 20).includes("stop danger"));
  // A craft with nothing to stop it is told when the ground is close.
  const dead = flown({ engine: null } as never).craft;
  assert.ok(!ids(dead, 100).includes("stop danger"));
  dead.tel.forEach((s) => ((s as DescentSample).vertical_m_s = -300));
  assert.ok(ids(dead, 210).includes("stop danger"));
  assert.equal(landingFigures(dead, undefined, 210).fuel, null);
  const strained = craftRide(1.2);
  assert.ok(ids(flown().craft, 100, strained).includes("hull danger"));
});

test("the hull's own temperature is on the screen: hottest at the nose, and at its limit where the heating is at its limit", () => {
  const at = (over: object, t: number) => landingFigures(flown(over as never).craft, undefined, t).skin_k;
  const [nose, mid, stern] = at({ belly_down: true }, 78) as [number, number, number];
  assert.ok(nose > mid && mid > stern && stern > 0.75 * nose, `${nose} ${mid} ${stern}`);
  assert.equal(at({}, 78).length, 1, "a craft that falls on its base has one face to read");
  // 36 W/cm2 off a dark tile is about 1,650 K (the flight filmed on 30 Dec 2026), and 66, its limit, about 1,920 K.
  assert.ok(Math.abs(skinAt(36) - 1653) < 5 && Math.abs(skinAt(66) - 1923) < 8, `${skinAt(36)} ${skinAt(66)}`);
  assert.ok(skinAt(0) < SKIN_HOT_K);
});
const craftRide = (load: number) => flight().descent.telemetry.map(() => ({ gust_m_s: 0, rock_deg: 0, swing_s: 0, jolt_g: 0, load, load_jolt: 0 }));

test("a burn that slows all the way to the ground is no danger, even at full push, and the diamonds say its own speeds", () => {
  // Lit 120 m up at 54 m/s and slowed evenly to 2 m/s, on all its engines can give.
  const slow = 2e6 / 1e5 - 8;
  const [v0, took] = [54, 52 / slow];
  const telemetry: DescentSample[] = [];
  for (let k = 0; k <= 60; k++) {
    const t = (took * k) / 60;
    const v = v0 - slow * t;
    telemetry.push({ t_s: t, altitude_m: (v * v - 4) / (2 * slow), speed_m_s: v, vertical_m_s: -v, downrange_km: 0, decel_g: 2, heat_w_cm2: 0, phase: "powered", thrust: 1 });
  }
  const base = flight();
  const plan = { ...base, descent: { ...base.descent, telemetry, events: [{ t_s: 0, kind: "burn", text: "" }], outcome: { ...base.descent.outcome, duration_s: took, touchdown_m_s: 2, propellant_used_kg: 900 } } } as DescentPlan;
  const craft = landingCraft(plan, telemetry);
  let fuel = 1;
  for (let t = 0; t <= took; t += 0.01) {
    const f = landingFigures(craft, undefined, t);
    assert.deepEqual(landingAlarms(craft, f), [], `${t} s`);
    assert.ok(f.fuel! <= fuel + 1e-9, "fuel only falls");
    fuel = f.fuel!;
  }
  assert.ok(Math.abs(fuel - 0.97) < 1e-3);
  const track = descentTrack(telemetry, 0, R);
  const place = (t: number): V3 => (({ x, y, z }) => [x, y, z] as V3)(flownAt(track, t));
  const all = diamondsAhead(track, pathLeft(track), 0.5, place, place(0.5), R, 4);
  assert.ok(all.length >= 3);
  for (const d of all) {
    const v = landingFigures(craft, undefined, d.t_s).speed_m_s;
    assert.ok(v < 48 && Math.abs((v * v - 4) / (2 * slow) - d.at[2]) < 0.5, `${v} m/s at ${d.at[2]} m`);
  }
});

test("fuel runs down as the engines burn it, to what the kernel says was used", () => {
  const { craft } = flown();
  assert.equal(landingFigures(craft, undefined, 150).fuel, 1);
  assert.ok(Math.abs(landingFigures(craft, undefined, 300).fuel! - 0.5) < 1e-6);
});

test("the site is over the horizon from far away and low, and not from above it", () => {
  assert.equal(pastHorizon([-5e5, 0, 0 - 4e4], [0, 0, 0], R), true);
  assert.equal(pastHorizon([0, 0, 1e5], [0, 0, 0], R), false);
});

test("a tape's marks run by equal ratios, and the flash is slow and can be held still", () => {
  const marks = tapeMarks(1000, 0.5, 1);
  assert.ok(marks.some((m) => m.v === 1000 && Math.abs(m.at) < 1e-9) && marks.some((m) => m.v === 500 && m.big));
  assert.ok(tapeMarks(0, 0.5, 1).every((m) => m.v >= 0.999));
  let turns = 0;
  for (let t = 0.01; t < 10; t += 0.01) if (flashOn(t, false) !== flashOn(t - 0.01, false)) turns++;
  assert.ok(turns / 2 / 10 < 3, "fewer than three flashes a second (WCAG 2.3.1)");
  assert.ok(flashOn(0.9, true));
});

/** Contrast of two colours (WCAG 2), and the same as an eye without red cones sees them (Viénot and others 1999). */
const lin = (c: string) => [1, 3, 5].map((i) => ((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))(parseInt(c.slice(i, i + 2), 16) / 255));
const lum = (c: number[]) => 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;
const protan = (c: number[]) => [0.11238 * c[0]! + 0.88762 * c[1]!, 0.11238 * c[0]! + 0.88762 * c[1]!, 0.00401 * c[0]! - 0.00401 * c[1]! + c[2]!].map((v) => Math.max(0, v));
test("both colours read on the screen's black, for an eye that sees no red too", () => {
  const against = (c: string, eye: (v: number[]) => number[]) => (lum(eye(lin(c))) + 0.05) / (lum(eye(lin(SHIP_SCREEN.ground))) + 0.05);
  for (const eye of [(v: number[]) => v, protan]) for (const c of [SHIP_SCREEN.ink, SCREEN_RED]) assert.ok(against(c, eye) > 3, `${c}: ${against(c, eye)}`);
});

test("the ground's tone runs from the valley floor to the ridges near the site, and a plain stays even", () => {
  const n = 41;
  const at = (f: (x: number, y: number) => number) => ({ n, half_m: 40000, step_m: 2000, height_m: Float32Array.from({ length: n * n }, (_, k) => f((k % n) * 2000 - 40000, Math.floor(k / n) * 2000 - 40000)) });
  const [low, high] = reliefRange(at((x, y) => (Math.hypot(x, y) > 31000 ? 9000 : 1650 + Math.min(1400, Math.abs(x) / 10))), 30000);
  assert.ok(low >= 1650 && low < 1900 && high > 2900 && high <= 3050, `${low} to ${high}`);
  assert.deepEqual(reliefRange(at(() => 12), 30000), [12, 62]);
});
