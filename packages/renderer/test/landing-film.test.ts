// The film of a landing (TV11 to TV13): a flight cut into shots on its own marks, its clock, and where each camera stands.
import { test } from "node:test";
import assert from "node:assert/strict";
import { speedStep, type DescentPlan, type DescentSample } from "../../ui-contract/src/index.ts";
import { craftLight, craftUp, cutAt, cutFilm, descentTrack, eyeLevel, FILM_CAMERAS, filmClock, filmPlace, filmShake, filmStart, rideAt, rockNow, rocked, filmTime, filmView, flownAt, gatesAhead, LANDING_FILM, playOn, playRate, shotShare, telemetryAt, toTouchdown, type FilmPlace } from "../src/index.ts";

const R = 6.371e6;
/** An invented descent: 2,000 km of glide from 120 km, heating that peaks a third of the way down, then a parachute. */
function flight(peak_w_cm2: number): DescentPlan["descent"] {
  const telemetry: DescentSample[] = [];
  for (let t = 0; t <= 990; t += 10) {
    const fast = t <= 500;
    const left = Math.max(0, 1 - t / 500);
    telemetry.push({ t_s: t, altitude_m: fast ? 120000 - 220 * t : 10000 - 20 * (t - 500), speed_m_s: fast ? 7800 * left + 20 : 20, vertical_m_s: fast ? -220 : -20, downrange_km: 2000 * (1 - left * left), decel_g: 1, heat_w_cm2: fast ? peak_w_cm2 * Math.exp(-(((t - 330) / 90) ** 2)) : 0, phase: fast ? "entry" : "parachute", thrust: 0 });
  }
  return { telemetry, events: [], outcome: { duration_s: 1000, touchdown_m_s: 8, downrange_km: 2000 } } as unknown as DescentPlan["descent"];
}
const cloud = { top_m: 9000, base_m: 900 };
function film(peak: number, deck: typeof cloud | null = cloud) {
  const tel = toTouchdown(flight(peak));
  const from = filmStart(tel, R);
  const track = descentTrack(tel, 0, R).slice(from);
  const cuts = cutFilm(LANDING_FILM, tel, from, deck);
  return { tel, from, track, cuts, clock: filmClock(track, cuts) };
}

test("a flight with fire and cloud is cut into every shot, end to end, on its own marks", () => {
  const { tel, from, cuts } = film(100);
  assert.deepEqual(cuts.map((c) => c.shot.id), LANDING_FILM.filter((s) => s.low_cloud !== false && !s.glow).map((s) => s.id));
  assert.equal(cuts[0]!.from_s, tel[from]!.t_s);
  assert.equal(cuts[cuts.length - 1]!.to_s, 1000, "to the touchdown, not to the last sample");
  for (let i = 1; i < cuts.length; i++) assert.equal(cuts[i]!.from_s, cuts[i - 1]!.to_s, "no time is skipped at a cut");
  const height = (id: string) => telemetryAt(tel, cuts.find((c) => c.shot.id === id)!.to_s).altitude_m;
  assert.ok(Math.abs(height("into") - 6165) < 1 && Math.abs(height("final") - 1143) < 1, "swallowed well under the cloud's top, watched from the ground before it is out of the base");
  assert.deepEqual(cuts.slice(-5).map((c) => [c.shot.camera, !!c.shot.screen]), [["outside", false], ["window", false], ["window", true], ["ground", false], ["ground", false]], "in as seen from outside, blind by the ship's screen, then from the ground to the touchdown");
  const [mist, down] = cuts.slice(-2) as [typeof cuts[0], typeof cuts[0]];
  const at = { at: [0, 0, 460] as [number, number, number], height_m: 17, heading: [1, 0, 0] as [number, number, number], radius_m: R, stand: [30, 0, 1.7] as [number, number, number], ground: () => 0 };
  assert.deepEqual(filmView(mist.shot.camera, at, 1), filmView(down.shot.camera, at, 0), "no cut is seen where the mist ends");
  const blaze = cuts.find((c) => c.shot.id === "blaze")!;
  assert.ok(blaze.from_s < 330 && blaze.to_s > 330, "the hottest moment is seen from outside");
  const gauges = cuts.find((c) => c.shot.id === "gauges")!;
  assert.ok(gauges.shot.screen && gauges.to_s === blaze.from_s, "her own instruments as she heats, just before it");
});

test("with no cloud, or cloud too high to watch it come out of, nobody on the ground watches a dot", () => {
  for (const deck of [null, { top_m: 9000, base_m: 5000 }]) {
    const ids = film(100, deck).cuts.map((c) => c.shot.id);
    assert.ok(!ids.includes("into") && ids.includes("over") && ids.includes("under"), ids.join(" "));
  }
});

test("a craft that never comes down is still up there when the film ends", () => {
  const d = flight(0);
  d.outcome = { ...d.outcome, result: "still-descending" };
  const [tel, kernel] = [toTouchdown(d), d.telemetry];
  assert.equal(tel.at(-1)!.altitude_m, kernel.at(-1)!.altitude_m);
  assert.equal(tel.at(-1)!.t_s, kernel.at(-1)!.t_s);
});

test("no engine burns before the kernel lit it, though its samples stand ten seconds apart", () => {
  const d = flight(100);
  d.telemetry = d.telemetry.map((s) => (s.t_s >= 960 ? { ...s, thrust: 0.4, phase: "powered" } : s));
  d.events = [{ t_s: 957, kind: "burn", text: "" }];
  const tel = toTouchdown(d);
  assert.equal(telemetryAt(tel, 956.9).thrust, 0);
  assert.equal(telemetryAt(tel, 957.1).thrust, 0.4);
  assert.ok(Math.abs(telemetryAt(tel, 957.1).altitude_m - telemetryAt(d.telemetry, 957.1).altitude_m) < 1e-6, "it falls as it did");
  for (let i = 1; i < tel.length; i++) assert.ok(tel[i]!.t_s > tel[i - 1]!.t_s);
});

test("a craft slowed by its engine slows all the way down, though its samples stand ten seconds apart", () => {
  const d = flight(0);
  const s = (t_s: number, altitude_m: number, v: number, thrust: number): DescentSample => ({ ...d.telemetry[0]!, t_s, altitude_m, speed_m_s: v, vertical_m_s: -v, downrange_km: 2000, thrust });
  // Falls at 55 m/s, burns for eight seconds, is down at 1 m/s.
  d.telemetry = [s(0, 900, 55, 0), s(10, 350, 55, 0), s(20, 11, 11, 0.9)];
  d.outcome = { ...d.outcome, duration_s: 21.8, touchdown_m_s: 1 };
  const tel = toTouchdown(d);
  const down = (t: number) => (telemetryAt(tel, t - 0.1).altitude_m - telemetryAt(tel, t + 0.1).altitude_m) / 0.2;
  for (const t of [5, 12, 15, 18, 19.5, 21]) assert.ok(Math.abs(down(t) - telemetryAt(tel, t).speed_m_s) < 1.5, `${t} s: ${down(t)} m/s against a stated ${telemetryAt(tel, t).speed_m_s}`);
  assert.ok(down(19.5) < 16 && down(21.7) < 3, `${down(19.5)}, ${down(21.7)}`);
  // Told when the engine lit, it falls on at its own speed until then.
  d.events = [{ t_s: 12.5, kind: "burn", text: "" }];
  const lit = toTouchdown(d);
  assert.ok(Math.abs(telemetryAt(lit, 12.4).speed_m_s - 55) < 0.5 && telemetryAt(lit, 12.4).thrust === 0, `${telemetryAt(lit, 12.4).speed_m_s} m/s before it lights`);
  assert.ok(telemetryAt(lit, 14).speed_m_s < 50 && telemetryAt(lit, 14).thrust > 0, "and slows after");
  // Lit after the kernel's last sample, it still burns: harder as the air holds less of it, and never past full.
  d.telemetry = d.telemetry.slice(0, 2);
  d.outcome = { ...d.outcome, duration_s: 22 };
  const late = toTouchdown(d, { gravity_m_s2: 9.8, full_m_s2: 20 });
  const [t0, t1] = [telemetryAt(late, 13).thrust, telemetryAt(late, 21).thrust];
  assert.ok(telemetryAt(late, 12.4).thrust === 0 && t0 > 0.2 && t1 > t0 && t1 <= 1, `${t0}, ${t1}`);
  for (let i = 1; i < lit.length; i++) assert.ok(lit[i]!.t_s > lit[i - 1]!.t_s && lit[i]!.altitude_m <= lit[i - 1]!.altitude_m);
  for (let i = 1; i < tel.length; i++) assert.ok(tel[i]!.altitude_m <= tel[i - 1]!.altitude_m && tel[i]!.t_s > tel[i - 1]!.t_s);
});

test("with nothing to heat it, the shots of the fire are not in the film", () => {
  const ids = film(0, null).cuts.map((c) => c.shot.id);
  assert.ok(!ids.includes("edge") && !ids.includes("fire") && !ids.includes("blaze") && !ids.includes("plasma") && !ids.includes("fall"), ids.join(" "));
  assert.equal(ids[ids.length - 1], "down");
});

test("the clock only goes forward, and played at film pace takes the film's length", () => {
  const { clock, cuts } = film(100);
  for (let i = 1; i < clock.u.length; i++) assert.ok(clock.u[i]! >= clock.u[i - 1]! && clock.t_s[i]! > clock.t_s[i - 1]!);
  assert.ok(Math.abs(filmPlace(clock, filmTime(clock, 0.4)) - 0.4) < 1e-6);
  let [u, s] = [0, 0];
  while (u < 1 && s < 200) (u = playOn(clock, u, 0.1, clock.length_s, 1)), (s += 0.1);
  assert.ok(Math.abs(s - clock.length_s) < 1.5, `${s} s against ${clock.length_s}`);
  // Stopped it stands; near nothing it is life; and one slow frame lands where many quick ones do.
  assert.equal(playOn(clock, 0.3, 5, 60, 0), 0.3);
  assert.ok(Math.abs(filmTime(clock, playOn(clock, 0.3, 1, 60, 1e-6)) - filmTime(clock, 0.3) - 1) < 0.01);
  let many = 0.3;
  for (let i = 0; i < 20; i++) many = playOn(clock, many, 0.05, 60, 1);
  assert.ok(Math.abs(playOn(clock, 0.3, 1, 60, 1) - many) < 1e-6);
  assert.ok(playRate(clock, 0.1, 60, 1) > 1 && playRate(clock, 0.1, 60, 0) === 0);
  assert.equal(cutAt(cuts, 1000)!.cut.shot.id, "down");
});

test("a landing runs at a few steady round speeds, one to a leg, and the last of it as it happened", () => {
  // Alex, 1 January 2027: "it changes speed far too often". It changed 26 times.
  for (const [peak, deck] of [[100, cloud], [100, null], [0, cloud]] as const) {
    const { clock, cuts } = film(peak, deck);
    const seen: { rate: number; shot: string }[] = [];
    for (let i = 0; i < 4000; i++) {
      const rate = playRate(clock, i / 4000, clock.length_s, 1);
      const shot = cutAt(cuts, filmTime(clock, i / 4000) + 1e-6)!.cut.shot;
      if (Math.abs(rate - (seen.at(-1)?.rate ?? 0)) > 1e-6) seen.push({ rate, shot: shot.leg! });
    }
    assert.ok(seen.length <= 4, `${seen.length} speeds`);
    for (const x of seen) assert.ok(Math.abs(x.rate - speedStep(x.rate)) < 1e-6, `${x.rate} is no round speed`);
    assert.deepEqual(seen.map((x) => x.shot), [...new Set(cuts.map((c) => c.shot.leg ?? null).filter((l) => l))], "it changes only where a leg begins");
  }
  // Slowed by its engine from 57 m/s, as the film's own craft is, the end is true speed: what she sounds like is what is heard.
  const t = (t_s: number) => ({ t_s, x: 0, y: 0, z: 0 });
  const ground = LANDING_FILM.filter((s) => s.leg === "ground" && s.low_cloud);
  const clock = filmClock([t(0), t(21)], [{ shot: ground[0]!, from_s: 0, to_s: 5 }, { shot: ground[1]!, from_s: 5, to_s: 21 }]);
  assert.equal(clock.length_s, 21);
  assert.equal(playRate(clock, 0.5, clock.length_s, 1), 1);
});

test("every camera sees the craft or, aboard, the ground ahead, from above the ground", () => {
  const { track } = film(100);
  for (const t of [200, 700, 980]) {
    const p = flownAt(track, t);
    const place: FilmPlace = { at: [p.x, p.y, p.z], height_m: 6, heading: [1, 0, 0], radius_m: R, stand: [40, 0, 1.7], ground: () => 0 };
    for (const camera of FILM_CAMERAS) {
      const v = filmView(camera, place, 0.5);
      const down = Math.hypot(v.eye[0], v.eye[1], v.eye[2] + R) - R;
      assert.ok(down > 0, `${camera} at ${t} s stands ${down} m up`);
      if (camera === "window") {
        assert.ok(v.forward[0] > 0.9, "looks ahead");
        continue;
      }
      const to = [place.at[0] - v.eye[0], place.at[1] - v.eye[1], place.at[2] + 3 - v.eye[2]];
      const l = Math.hypot(...to);
      const seen = (to[0]! * v.forward[0] + to[1]! * v.forward[1] + to[2]! * v.forward[2]) / l;
      assert.ok(seen > Math.cos((v.fov_deg * Math.PI) / 360), `${camera} at ${t} s has the craft in the picture`);
    }
  }
});

test("a camera held all the way down never jumps where the film would cut", () => {
  const { cuts, clock } = film(100);
  const looks = (choice: string, u: number) => {
    const t = filmTime(clock, u);
    // The same place each time, so only the camera's own drift is seen.
    const place: FilmPlace = { at: [0, 0, 5e4], height_m: 10, heading: [1, 0, 0], radius_m: R, stand: [0, 0, 2], ground: () => 0 };
    return filmView("outside", place, shotShare(choice, cutAt(cuts, t), u)).forward;
  };
  const most = (choice: string) => {
    let far = 0;
    for (let i = 1; i <= 1000; i++) {
      const [a, b] = [looks(choice, (i - 1) / 1000), looks(choice, i / 1000)];
      far = Math.max(far, Math.acos(Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])));
    }
    return (far * 180) / Math.PI;
  };
  assert.ok(most("outside") < 0.1, `held: ${most("outside")} degrees in one step`);
  assert.ok(most("film") > 10, "the film's own shots start afresh at each cut");
});

test("the craft falls base first and stands up as it slows; a jolt shakes the view", () => {
  assert.ok(craftUp([1000, 0, 0], [0, 0, 1])[0] < -0.99);
  assert.deepEqual(craftUp([0, 0, 0], [0, 0, 1]), [0, 0, 1]);
  assert.deepEqual(filmShake(0, 12), [0, 0]);
  assert.ok(Math.hypot(...filmShake(0.3, 12.3)) < 0.01);
});

test("rough air rocks the craft by as much as the kernel says, and still air leaves it alone", () => {
  const tel = [0, 10].map((t_s) => ({ t_s })) as DescentSample[];
  const ride = [0, 10].map((t_s) => ({ gust_m_s: t_s, rock_deg: 2 + t_s / 5, swing_s: 2, jolt_g: 0.2, load: 0.5, load_jolt: 0.1 }));
  assert.equal(rideAt(ride, tel, 5).rock_deg, 3);
  assert.equal(rideAt(undefined, tel, 5).jolt_g, 0);
  assert.equal(Math.hypot(...Object.values(rockNow(rideAt(undefined, tel, 5), 3))), 0);
  // Over many swings the tilt's root mean square is the kernel's own.
  let sum = 0;
  let most = 0;
  const n = 20000;
  for (let i = 0; i < n; i++) {
    const r = rockNow(rideAt(ride, tel, 5), i * 0.05);
    sum += r.pitch ** 2 + r.roll ** 2;
    most = Math.max(most, Math.hypot(r.pitch, r.roll));
  }
  assert.ok(Math.abs((Math.sqrt(sum / n) * 180) / Math.PI - 3) < 0.1);
  assert.ok((most * 180) / Math.PI < 3 * 2.5);
  // Nose up lifts the nose and leans the top back; a roll to the right drops the right side; lengths and angles keep.
  const [ahead, up]: [[number, number, number], [number, number, number]] = [[1, 0, 0], [0, 0, 1]];
  const p = { pitch: 0.1, roll: 0 };
  assert.ok(rocked(ahead, ahead, up, p)[2] > 0.09 && rocked(up, ahead, up, p)[0] < -0.09);
  assert.ok(rocked([0, -1, 0], ahead, up, { pitch: 0, roll: 0.1 })[2] < -0.09);
  const [a, b] = [ahead, up].map((v) => rocked(v, ahead, up, { pitch: 0.2, roll: -0.3 })) as [number[], number[]];
  assert.ok(Math.abs(Math.hypot(...b) - 1) < 1e-12 && Math.abs(a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!) < 1e-12);
});

test("gates stand ahead at even steps of watching", () => {
  const { track, clock } = film(100);
  const g = gatesAhead(track, clock, 0.4, 60, 1);
  assert.equal(g.length, 7);
  assert.ok(g[0]!.in_s > 0 && g[0]!.in_s <= 2.001);
  for (let i = 1; i < g.length; i++) assert.ok(Math.abs(g[i]!.in_s - g[i - 1]!.in_s - 2) < 1e-6);
});

test("a hot face glows red to white by its heating, and a cold one is dark", () => {
  assert.ok(craftLight(0, 0, null).face.every((v) => v < 1e-6));
  const warm = craftLight(20, 0, null);
  const hot = craftLight(200, 0, null);
  assert.ok(hot.face_k > warm.face_k && warm.face_k > 1300 && warm.face_k < 1600, `${warm.face_k} K`);
  assert.ok(hot.face[2] / hot.face[0] > warm.face[2] / warm.face[0], "whiter as it heats");
});

test("an eye far from the site stands level over its own ground", () => {
  assert.equal(eyeLevel([100, 100, 50], R), null);
  const eye: [number, number, number] = [-8e5, 3e5, -2e4];
  const o = eyeLevel(eye, R)!;
  const r = Math.hypot(eye[0], eye[1], eye[2] + R);
  assert.ok(Math.abs(o.height_m - (r - R)) < 1e-6);
  const up = o.turn([eye[0] / r, eye[1] / r, (eye[2] + R) / r]);
  assert.ok(Math.hypot(up[0], up[1]) < 1e-9 && Math.abs(up[2] - 1) < 1e-9, "its own up is straight up");
});
