// The cinematic path and the mark on the destination (GZM1): the swing keeps the straight zoom's widths and times,
// ends exactly where it does, and says where in the picture the destination is; every view's camera puts it there.
import { test } from "node:test";
import assert from "node:assert/strict";
import { ZOOM_IN_FROM, approachFrom, checkApproach, fullApproach, oneSmoothZoom, splitApproach, withApproach } from "../src/approach.ts";
import { journeyAt, journeyPlan, type JourneyAsk, type JourneyPlan } from "../src/journey.ts";
import { MARK_PX, journeyPose, markGoalAt, markShows, nearbyAim, webEye } from "../src/journey-play.ts";
import { dialsOf, travelFor, travelLine, withDial } from "../src/travelogue.ts";
import { projectNearby } from "../src/galaxies-nearby.ts";
import { checkPose, type Vec3 } from "../src/pose.ts";

const plan = (ask: Partial<JourneyAsk> = {}): JourneyPlan => {
  const r = journeyPlan({ to: "world", approach: { from: "web", pace: "stately", path: "cinematic" }, ...ask });
  if (!r.ok) throw new Error(r.why);
  return r.plan;
};
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const times = (p: JourneyPlan, n = 200) => Array.from({ length: n + 1 }, (_, i) => (p.total_s * i) / n);
/** Where a point lands in a picture from `eye` along `look`, right and up, as parts of a picture `width` across at the
 * distance `dist`. */
function lands(point: Vec3, eye: Vec3, look: Vec3, up: Vec3, dist: number, width: number): [number, number] {
  const right = cross(look, up);
  const l = Math.hypot(...right);
  const r: Vec3 = [right[0] / l, right[1] / l, right[2] / l];
  const u = cross(r, look);
  const v = sub(point, eye);
  const k = dist / dot(v, look) / width;
  return [dot(v, r) * k, dot(v, u) * k];
}

test("the path and the mark travel in a way in, its link and its check", () => {
  const a = { from: "web", path: "cinematic", mark: false } as const;
  assert.equal(checkApproach(a), null);
  assert.deepEqual(approachFrom(a), a);
  assert.deepEqual(splitApproach(withApproach("#chart/galaxy", a)), { hash: "#chart/galaxy", approach: a });
  assert.match(checkApproach({ path: "wiggly" })!, /straight or cinematic/);
  assert.match(checkApproach({ mark: "yes" })!, /yes or no/);
  assert.equal(fullApproach(null, "world").path, "straight");
  assert.equal(fullApproach(null, "world").mark, "viewer");
});

test("a postcard's dials: straight and marked unless it says so; one smooth zoom is unmarked but can be marked", () => {
  const t = travelFor({ by: "zoom", from: "web" }, undefined)!;
  assert.deepEqual([dialsOf(t).path, dialsOf(t).mark], ["straight", "on"]);
  const c = withDial(withDial(t, "path", "cinematic"), "stops", "none");
  assert.deepEqual([dialsOf(c).path, dialsOf(c).mark], ["cinematic", "off"]);
  const m = withDial(c, "mark", "on");
  assert.equal(m.mark, true);
  const again = travelFor({ by: "zoom", from: "galaxy" }, m)!;
  assert.deepEqual([again.path, again.mark], ["cinematic", true], "a new start keeps them");
  assert.match(travelLine({ scale: "world", instrument: "x", selected: null, travel: m } as never), /one smooth zoom, stately, cinematic/);
  assert.equal(oneSmoothZoom({ ...ZOOM_IN_FROM, path: "cinematic" }).path, "cinematic");
});

test("straight keeps the destination in the middle all the way; cinematic keeps the same widths, times and end", () => {
  const p = plan();
  const straight = plan({ approach: { from: "web", pace: "stately" } });
  let far = 0;
  let turned = 0;
  for (const t of times(p)) {
    const f = journeyAt(p, t);
    const s = journeyAt(straight, t);
    assert.deepEqual(s.at, [0, 0]);
    assert.ok(s.views.every((v) => v.pan === undefined));
    assert.equal(f.width_m, s.width_m);
    assert.deepEqual(f.views.map((v) => [v.rung, v.opacity]), s.views.map((v) => [v.rung, v.opacity]));
    assert.deepEqual(journeyAt(p, t, 0), { ...s }, "no swing is the straight path");
    far = Math.max(far, Math.hypot(...f.at));
    turned = Math.max(turned, Math.acos(Math.min(1, dot(f.views[0]!.eye_dir, s.views[0]!.eye_dir))));
    assert.ok(Math.hypot(...f.at) < 0.3, "never near the picture's edge");
  }
  assert.ok(far > 0.12, `the destination drifts (${far})`);
  assert.ok(turned > 1, `the camera comes round (${turned})`);
  const [a, b] = [journeyAt(p, p.total_s), journeyAt(straight, p.total_s)];
  assert.ok(Math.hypot(...sub(a.views[0]!.eye_dir, b.views[0]!.eye_dir)) < 1e-9);
  assert.ok(Math.hypot(...sub(a.views[0]!.up, b.views[0]!.up)) < 1e-9);
  assert.equal(a.views[0]!.pan, undefined);
});

test("the cinematic camera moves smoothly, never tips under the plane, and its up stays square", () => {
  for (const approach of [{ from: "web", pace: "stately", path: "cinematic" }, { from: "system", pace: "brisk", path: "cinematic" }, { from: "web", stops: "each", go_on: { after_s: 1 }, path: "cinematic", pace: "slow" }] as const) {
    const p = plan({ approach });
    let was: Vec3 | null = null;
    const n = Math.ceil(p.total_s * 60);
    for (const t of times(p, n)) {
      const v = journeyAt(p, t).views[0]!;
      assert.ok(Math.abs(Math.hypot(...v.eye_dir) - 1) < 1e-9);
      assert.ok(Math.abs(dot(v.eye_dir, v.up)) < 1e-9);
      assert.ok(v.eye_dir[2] >= 0.049, `low at ${t}: ${v.eye_dir[2]}`);
      if (was) assert.ok(Math.acos(Math.min(1, dot(was, v.eye_dir))) < 0.02, `a jump at ${t} of ${p.total_s}`);
      was = v.eye_dir;
    }
  }
});

test("nothing swings under reduced motion, and on the ground the swing is over", () => {
  const still = plan({ reduced_motion: true });
  for (const t of times(still, 40)) assert.deepEqual(journeyAt(still, t), journeyAt(still, t, 0));
  const site = plan({ to: "site" });
  const world = site.path.find((e) => e.rung === "world")!;
  const ground = site.path.at(-1)!;
  assert.deepEqual(journeyAt(site, world.t_in).at, [0, 0], "the globe is in the middle");
  for (let t = ground.t_in; t <= site.total_s; t += 0.2) assert.ok(Math.hypot(...sub(journeyAt(site, t).views.at(-1)!.eye_dir, journeyAt(site, t, 0).views.at(-1)!.eye_dir)) < 1e-6);
});

test("every view's camera puts the destination where the journey says it is", () => {
  const p = plan();
  const fov = 40;
  for (const t of times(p, 60)) {
    const f = journeyAt(p, t);
    const c = f.views[0]!;
    const near = (got: readonly [number, number], what: string) => assert.ok(Math.hypot(got[0] - f.at[0], got[1] - f.at[1]) < 1e-6, `${what} at ${t}: ${got} not ${f.at}`);
    const target: Vec3 = [3e20, -1e20, 2e19];
    const pose = journeyPose(c, { about: "g", target_m: target, look_at: "star", fov_deg: fov });
    assert.equal(checkPose(pose), null);
    const dist = c.width_m / 2 / Math.tan((fov * Math.PI) / 360);
    const eye: Vec3 = [pose.eye_dir[0] * pose.eye_m, pose.eye_dir[1] * pose.eye_m, pose.eye_dir[2] * pose.eye_m];
    const look: Vec3 = pose.look && "dir" in pose.look ? pose.look.dir : [-c.eye_dir[0], -c.eye_dir[1], -c.eye_dir[2]];
    // To a part in a million of the picture while the picture is not far smaller than the target's distance.
    if (c.width_m > 1e16) near(lands(target, eye, look, c.up, dist, c.width_m), "a port");
    const w = webEye(c, [10, 5, 1], (fov * Math.PI) / 180);
    const wl: Vec3 = [-c.eye_dir[0], -c.eye_dir[1], -c.eye_dir[2]];
    if (c.width_m > 1e22) near(lands([10, 5, 1], w.eye, wl, [0, 0, 1], w.dist_mpc, c.width_m / 3.0856775814913673e22), "the web");
    const n = nearbyAim(c, 560);
    assert.deepEqual(n.pan, c.pan);
    const m = projectNearby([0, 0, 0], "free", 560, n.reach_mpc, 24, n.turn);
    assert.ok(Math.abs(m.x - 280) < 1e-9 && Math.abs(m.y - 280) < 1e-9);
  }
});

test("the mark's name: the galaxy's stays past its circle, then the star's, then the world's (Alex, 26 Dec 2026)", () => {
  const goals = [
    { name: "Our galaxy", within: "", size_m: 1e21, until_m: 3e19 },
    { name: "Sun", within: "Our galaxy", size_m: 1.4e9, until_m: 1.5e13 },
    { name: "Earth", within: "Sun", size_m: 1.3e7, until_m: 0 },
  ];
  const at = (w: number) => markGoalAt(goals, w, 800)!;
  assert.deepEqual([1e24, 1e21, 1e18, 1e14, 1e12].map((w) => at(w).goal.name), ["Our galaxy", "Our galaxy", "Sun", "Sun", "Earth"]);
  assert.deepEqual([at(1e24).ring, at(1e24).label], [1, 1]);
  assert.deepEqual([at(1e21).ring, at(1e21).label], [0, 1], "bigger than its circle, still named");
  // One goes before the next comes: at the change neither shows.
  for (const w of [3e19, 1.5e13]) assert.ok(at(w * 1.001).label < 0.01 && at(w * 0.999).label < 0.01);
  assert.deepEqual([at(2e7).ring, at(2e7).label], [0, 1], "the last loses its circle too, and is still pointed at");
  assert.equal(markGoalAt([], 1, 800), null);
});

test("the mark is whole while the destination is a speck, and gone as it fills the circle", () => {
  assert.equal(markShows(1.3e7, 1e13, 800), 1);
  assert.equal(markShows(MARK_PX, 800, 800), 0);
  assert.equal(markShows(MARK_PX * 3, 800, 800), 0);
  const half = markShows(MARK_PX * 0.5, 800, 800);
  assert.ok(half > 0.4 && half < 0.6);
});
