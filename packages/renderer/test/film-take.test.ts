// The takes of a landing's film (TV22, film-take.ts), and the shots of an aurora on the way in.
import { test } from "node:test";
import assert from "node:assert/strict";
import type { DescentSample } from "../../ui-contract/src/index.ts";
import { CAUGHT_FILM, cutFilm, dealFilm, FILM_ANGLES, FILM_KINDS, glowOnWay, filmClock, filmStart, filmView, LANDING_FILM, RUNWAY_FILM, TAKE_LENGTHS, telemetryAt, type FilmShot } from "../src/index.ts";

const R = 6.37e6;
/** An invented way in: 130 km to the ground, hottest near 55 km. */
const tel: DescentSample[] = Array.from({ length: 101 }, (_, i) => {
  const h = 130000 * (1 - i / 100);
  return { t_s: i * 12, altitude_m: h, speed_m_s: 7000 * (1 - i / 100) + 5, vertical_m_s: -108, downrange_km: 5000 * (1 - (1 - i / 100) ** 2), decel_g: 1, heat_w_cm2: 40 * Math.exp(-(((h - 55000) / 14000) ** 2)), phase: "entry", thrust: 0 } as DescentSample;
});
const cloud = { top_m: 9000, base_m: 900 };
const inFlight = (low: boolean, glow: boolean) => LANDING_FILM.filter((s) => (s.low_cloud === undefined || s.low_cloud === low) && (glow || !s.glow));
const look = (s: FilmShot) => `${s.camera}${s.screen ? "-screen" : ""}`;

test("an aurora on the way in opens the film over it, then in it, then under it; with none the film is as it was", () => {
  const glow = 94000;
  const from = filmStart(tel, R, glow);
  const cuts = cutFilm(LANDING_FILM, tel, from, cloud, glow);
  assert.deepEqual(cuts.slice(0, 4).map((c) => c.shot.id), ["over-glow", "in-glow", "under-glow", "edge"]);
  const [over, within] = cuts as [typeof cuts[0], typeof cuts[0]];
  const h = (t: number) => telemetryAt(tel, t).altitude_m;
  assert.ok(h(over.from_s) > 1.2 * glow && h(over.to_s) > glow && h(within.to_s) < glow, "it crosses the glow in its second shot");
  const plain = filmStart(tel, R);
  assert.ok(plain > from && !cutFilm(LANDING_FILM, tel, plain, cloud).some((c) => c.shot.glow));
  assert.ok(filmClock([], cuts).length_s > filmClock([], cutFilm(LANDING_FILM, tel, plain, cloud)).length_s + 10, "the night is added to the film, not squeezed in");
});

test("an aurora is filmed only where the way in goes through it, and only where it is seen", () => {
  const track = [0.6, 0.5, 0.4, 0.2, 0].map((a, i) => { const h = [130e3, 100e3, 90e3, 60e3, 0][i]!; return { t_s: i, x: -(R + h) * Math.sin(a), y: 0, z: (R + h) * Math.cos(a) - R }; });
  // Lit only between 0.45 and 0.55 of a radian west of the site: where it comes down past the glow.
  const between = (lo: number, hi: number, lux: number) => (up: readonly number[]) => { const a = Math.asin(-up[0]!); return a > lo && a < hi ? lux : 0; };
  assert.equal(glowOnWay(track, R, 94e3, between(0.45, 0.55, 0.01)), 94e3);
  assert.equal(glowOnWay(track, R, 94e3, between(0.1, 0.3, 0.01)), null, "over ground it crosses only when it is far lower");
  assert.equal(glowOnWay(track, R, 94e3, between(0.45, 0.55, 1e-4)), null, "too faint");
});

test("a craft that comes in on wings is followed to its wheels' touch and watched as it rolls up, in every take", () => {
  const shots = RUNWAY_FILM.filter((s) => s.low_cloud !== false && !s.glow);
  for (let take = 0; take < 30; take++) {
    const [down, roll] = dealFilm(shots, take).slice(-2);
    assert.ok(down!.camera !== "ground" && roll!.camera === "ground", `take ${take}: ${down!.camera}, ${roll!.camera}`);
  }
  assert.equal(dealFilm(shots, 0).at(-2)!.camera, "chase");
});

test("take 0 is the hand-cut film, a number is always the same take, and other numbers differ", () => {
  const shots = inFlight(true, true);
  assert.deepEqual(dealFilm(shots, 0).map(look), shots.map(look));
  assert.deepEqual(dealFilm(shots, 7), dealFilm(shots, 7));
  const seen = new Set(Array.from({ length: 30 }, (_, i) => JSON.stringify(dealFilm(shots, i + 1).map((s) => [look(s), s.angle ?? 0]))));
  assert.ok(seen.size > 20, `${seen.size} different films in 30 takes`);
});

test("in every take the marks stand, no picture is cut to itself, and what is left out is not there", () => {
  const films = [inFlight(true, true), inFlight(true, false), inFlight(false, false), CAUGHT_FILM.filter((s) => s.low_cloud !== false && !s.glow)];
  const leave = [[], ...FILM_KINDS.map((k) => [k]), [...FILM_KINDS]];
  for (const shots of films)
    for (const without of leave)
      for (let take = 0; take < 40; take++) {
        const dealt = dealFilm(shots, take, without);
        assert.deepEqual(dealt.map((s) => [s.id, s.until, s.leg]), shots.map((s) => [s.id, s.until, s.leg]));
        dealt.forEach((s, i) => {
          const say = `take ${take}, without ${without.join()}: ${s.id} ${look(s)}`;
          assert.ok(!(s.camera === "window" && without.includes(s.screen ? "screen" : "window")) && !(s.camera === "ground" && without.includes("ground")), say);
          if (i && !s.runs_on) assert.notEqual(look(s), look(dealt[i - 1]!), say);
          assert.ok(s.seconds >= TAKE_LENGTHS[0] * shots[i]!.seconds && s.seconds <= TAKE_LENGTHS[1] * shots[i]!.seconds, say);
          if (s.angle && s.camera in FILM_ANGLES) assert.ok(FILM_ANGLES[s.camera as keyof typeof FILM_ANGLES][s.angle], say);
        });
        if (!without.includes("ground")) assert.equal(dealt[dealt.length - 1]!.camera, "ground", "the landing is watched from the ground");
      }
});

test("every place a camera can stand has the craft in the middle of its picture", () => {
  const at: [number, number, number] = [0, 0, 90000];
  for (const [camera, places] of Object.entries(FILM_ANGLES))
    places.forEach((_, k) => {
      const v = filmView(camera as keyof typeof FILM_ANGLES, { at, height_m: 17, heading: [1, 0, 0], radius_m: R, stand: [30, 0, 1.7], ground: () => NaN }, 0.5, k);
      const to = [at[0] - v.eye[0], at[1] - v.eye[1], at[2] + 8.5 - v.eye[2]];
      const d = Math.hypot(...to);
      assert.ok((to[0]! * v.forward[0] + to[1]! * v.forward[1] + to[2]! * v.forward[2]) / d > 0.999 && d > 2 * 17 && d < 8 * 17, `${camera} ${k}`);
      if (camera === "below") assert.ok(v.forward[2] > 0.2, "it looks up");
    });
});
