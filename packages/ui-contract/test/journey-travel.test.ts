// The flight along the web's strands before the zoom (GZM2): it leaves from the way in, goes along the kernel's way
// without a jolt, ends on the galaxy as the zoom begins, and leaves every other journey as it was.
import { test } from "node:test";
import assert from "node:assert/strict";
import { journeyAt, journeyHold, journeyPlan, widthAt, type JourneyAsk, type JourneyPlan } from "../src/journey.ts";
import { webEye, webGoalAt, WEB_CUBE_FOV } from "../src/journey-play.ts";
import type { Vec3 } from "../src/pose.ts";

const HOME: Vec3 = [40, -25, 12];
/** A bent way to HOME, `turn` round the pole, about `long` Mpc. */
const routeOf = (turn: number, long = 70): Vec3[] =>
  Array.from({ length: 20 }, (_, i) => {
    const back = long * (1 - i / 19);
    const side = 8 * Math.sin((Math.PI * i) / 9.5);
    return [HOME[0] - back * Math.cos(turn) - side * Math.sin(turn), HOME[1] - back * Math.sin(turn) + side * Math.cos(turn), HOME[2] + back * 0.2] as Vec3;
  });
const plan = (ask: Partial<JourneyAsk> = {}): JourneyPlan => {
  const r = journeyPlan({ to: "world", approach: { from: "web", pace: "stately" }, route: routeOf(0.7), ...ask });
  if (!r.ok) throw new Error(r.why);
  return r.plan;
};
const angle = (a: Vec3, b: Vec3) => Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])));
const web = (p: JourneyPlan, t: number, swing: number) => journeyAt(p, t, swing).views.find((v) => v.rung === "web")!;

test("no way, reduced motion, the short form or a start below the web: the journey as it was", () => {
  const plain = plan({ route: null });
  assert.equal(plain.travel, undefined);
  assert.ok(!web(plain, 1, 1).off_mpc);
  for (const ask of [{ reduced_motion: true }, { approach: { from: "web", pace: "short" } }, { approach: { from: "cluster" } }] as Partial<JourneyAsk>[]) {
    assert.deepEqual(plan(ask), plan({ ...ask, route: null }));
  }
});

test("it leaves from the way in, ends on the galaxy, and the zoom is the same from there", () => {
  const p = plan();
  const v = p.travel!;
  const r = routeOf(0.7);
  const off = web(p, v.t0, 0).off_mpc!;
  for (let q = 0; q < 3; q++) assert.ok(Math.abs(off[q]! - (r[0]![q]! - HOME[q]!)) < 1e-9);
  const left = Math.hypot(...(web(p, v.t1 - 0.02, 0).off_mpc ?? [0, 0, 0]));
  assert.ok(left < 0.01, `${left} Mpc from the galaxy at its end`);
  assert.ok(!web(p, v.t1 + 1e-6, 0).off_mpc);
  // Over before the web gives way to the galaxies nearby, and the zoom has begun by then: no dead stop between them.
  assert.ok(v.t1 <= p.seams[0]!.fade[0]);
  const move = p.legs.find((l) => l.kind === "move")!;
  assert.ok(move.t0 < v.t1);
  assert.equal(journeyAt(p, move.t0 - 0.01).moving, true);
  // The same end, and the start held for the press.
  const plain = plan({ route: null });
  const a = journeyAt(p, p.total_s);
  const b = journeyAt(plain, plain.total_s);
  assert.deepEqual(a.views, b.views);
  assert.equal(widthAt(p, 0), widthAt(plain, 0));
  assert.equal(journeyHold(p, 5, 0), journeyHold(plain, 5, 0));
});

test("nothing jumps, on either path and whichever way the galaxy lies", () => {
  for (const turn of [-2.9, -1.6, -0.4, 0, 0.7, 1.9, 3.1])
    for (const swing of [0, 0.5, 1]) {
      const p = plan({ route: routeOf(turn), approach: { from: "web", pace: "stately", path: "cinematic" } });
      const until = p.seams[0]!.fade[0];
      let was = web(p, 0, swing);
      for (let t = 0.05; t < until; t += 0.05) {
        const now = web(p, t, swing);
        const turned = angle(was.eye_dir, now.eye_dir);
        assert.ok(turned < 0.075, `turned ${turned} rad in a twentieth of a second at ${t} (way ${turn}, swing ${swing})`);
        const [a, b] = [was.off_mpc ?? [0, 0, 0], now.off_mpc ?? [0, 0, 0]];
        const slid = Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!);
        assert.ok(slid < 1.1, `slid ${slid} Mpc at ${t}`);
        assert.ok(Math.abs(Math.log10(now.width_m / was.width_m)) < 0.05);
        if (now.slice) assert.ok(Math.abs(Math.hypot(...now.slice) - 1) < 1e-9);
        was = now;
      }
    }
});

test("straight looks along the way; the galaxy is ahead, then in the middle", () => {
  const p = plan();
  const v = p.travel!;
  const early = web(p, v.t0 + 0.1, 0);
  const o = early.off_mpc!;
  const flat = Math.hypot(o[0], o[1]);
  // The eye is behind: its flat direction is the one away from the galaxy.
  assert.ok((early.eye_dir[0] * o[0] + early.eye_dir[1] * o[1]) / (flat * Math.hypot(early.eye_dir[0], early.eye_dir[1])) > 0.97);
  const goal = webGoalAt(early, WEB_CUBE_FOV)!;
  assert.ok(goal.at[1] > 0 && Math.abs(goal.at[0]) < 0.2);
  assert.ok(Math.abs(goal.to_go_mpc - Math.hypot(...o)) < 1e-9);
  const late = webGoalAt(web(p, v.t1 - 0.05, 0), WEB_CUBE_FOV)!;
  assert.ok(late.seen && Math.hypot(...late.at) < 0.02);
  assert.equal(webGoalAt(web(p, v.t1 + 0.1, 0), WEB_CUBE_FOV), null);
});

test("out of view, the mark sits at the edge on the side the galaxy lies", () => {
  const cam = { width_m: 1.5e24, eye_dir: [1, 0, 0] as Vec3 };
  // Looking along -x: the picture's right is +y.
  const right = webGoalAt({ ...cam, off_mpc: [0, -300, 0] }, WEB_CUBE_FOV)!;
  assert.ok(!right.seen && Math.abs(right.at[0] - 0.44) < 1e-9 && Math.abs(right.at[1]) < 1e-9);
  const behind = webGoalAt({ ...cam, off_mpc: [-400, 0, 50] }, WEB_CUBE_FOV)!;
  assert.ok(!behind.seen && Math.abs(behind.at[1] + 0.44) < 1e-9);
  const seen = webGoalAt({ ...cam, off_mpc: [0, -5, 0] }, WEB_CUBE_FOV)!;
  const eye = webEye({ ...cam, off_mpc: [0, -5, 0] }, [0, 0, 0], WEB_CUBE_FOV);
  assert.ok(seen.seen && eye.target[1] === -5 && Math.abs(seen.at[0] - 5 / ((1.5e24 / 3.0856775814913674e22))) < 1e-6);
});
