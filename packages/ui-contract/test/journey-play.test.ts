// The journey played (GZ3/GZ8 first part): the hold while a view reads, the place line as progress, the width line,
// and the two upper ports' cameras, which must agree at a seam.
import { test } from "node:test";
import assert from "node:assert/strict";
import { journeyAt, journeyPlan, type JourneyPlan } from "../src/journey.ts";
import { ARRIVES_M, OVER_TO_WORLD, overToWorld, starAside, starSlides, worldAside, turnsAt, TURNS, aloneFrom, arrival, endingOn, homeInCube, journeyPose, journeyStep, journeySteps, lateLight, webSinks, readyHold, webEye, widthLine, JOURNEY_STEP_MAX_S, SEAM_HOLD_S } from "../src/journey-play.ts";
import { checkPose } from "../src/pose.ts";
import { constant } from "../src/sheet.ts";
import type { Pose, Vec3 } from "../src/pose.ts";

const MPC = 1e6 * constant("pc");
const webToCluster = (): JourneyPlan => {
  const r = journeyPlan({ to: "cluster", approach: { from: "web", stops: "none", pace: "stately" }, drawn: (x) => x === "web" || x === "cluster" });
  if (!r.ok) throw new Error(r.why);
  return r.plan;
};

test("the player holds before a seam while the incoming view reads, and at the start while the first does", () => {
  const p = webToCluster();
  assert.equal(p.seams.length, 1);
  const tIn = p.path[1]!.t_in;
  assert.deepEqual(readyHold(p, 0.5, [false, false]), { t: 0, waiting: 0 });
  const held = readyHold(p, tIn + 1, [true, false]);
  assert.equal(held.waiting, 1);
  assert.ok(Math.abs(held.t - (tIn - SEAM_HOLD_S)) < 1e-12);
  // Held there, one view only is drawn: never half-faded.
  assert.equal(journeyAt(p, held.t).views.length, 1);
  assert.deepEqual(readyHold(p, tIn + 1, [true, true]), { t: tIn + 1, waiting: null });
  // Before the seam nothing waits on the second view.
  assert.deepEqual(readyHold(p, tIn / 2, [true, false]), { t: tIn / 2, waiting: null });
});

test("the place line as progress: passed, current, coming; a held rung between says why; the rest off", () => {
  const r = journeyPlan({ to: "system", approach: { from: "web", stops: "none" }, drawn: (x) => x !== "stars" && x !== "galaxy" });
  assert.ok(r.ok);
  const p = r.ok ? r.plan : null!;
  const steps = journeySteps(p, journeyAt(p, p.seams[0]!.t + 0.01));
  assert.deepEqual(steps.map((s) => s.state), ["passed", "current", "held", "held", "coming", "off", "off"]);
  assert.match(steps[3]!.why!, /not drawn here/);
});

test("the width line: light years and a power of ten", () => {
  const w = widthLine(10 * MPC);
  assert.match(w.words, /million light years across$/);
  assert.equal(w.power, "3.1 × 10²³ m");
  assert.equal(widthLine(2e3).power, "2 × 10³ m");
  // 51 million light years is 4.8 × 10²³ m, not 10²⁴ (the first capture's rounding).
  assert.equal(widthLine(4.83e23).power, "4.8 × 10²³ m");
  assert.equal(widthLine(9.97e23).power, "1 × 10²⁴ m");
});

test("at a seam the web cube and the galaxies nearby show the same width and the same line of sight", () => {
  const p = webToCluster();
  const s = p.seams[0]!;
  const f = journeyAt(p, s.t);
  assert.equal(f.views.length, 2);
  const [incoming, outgoing] = f.views;
  assert.equal(incoming!.rung, "cluster");
  assert.equal(outgoing!.rung, "web");
  assert.ok(Math.abs(incoming!.width_m / outgoing!.width_m - 1) < 1e-12);
  // The web cube: a point one reach across from the target, square to the line of sight, lands at the drawing's edge.
  const fov = (40 * Math.PI) / 180;
  const target: Vec3 = [10, -20, 5];
  const { eye, dist_mpc } = webEye(outgoing!, target, fov);
  assert.ok(Math.abs(Math.hypot(eye[0] - target[0], eye[1] - target[1], eye[2] - target[2]) - dist_mpc) < 1e-9);
  assert.ok(Math.abs(2 * dist_mpc * Math.tan(fov / 2) - outgoing!.width_m / MPC) < 1e-9);
  // The galaxies nearby are seen by the same eye, about home: the seam's two pictures lie on one another.
  const near = webEye(incoming!, [0, 0, 0], fov);
  assert.ok(Math.abs(near.dist_mpc / dist_mpc - 1) < 1e-12);
  for (let q = 0; q < 3; q++) assert.ok(Math.abs(near.eye[q]! - (eye[q]! - target[q]!)) < 1e-9);
});

test("a journey's camera as a port pose: the picture's width at the target, looking at it, about the frame's centre", () => {
  const kpc = 3.0856775814913673e19;
  const target: Vec3 = [8 * kpc, 0, 0];
  const cam = { width_m: 2 * kpc, eye_dir: [0, 0, 1] as Vec3, up: [0, 1, 0] as Vec3 };
  const p = journeyPose(cam, { about: "halo", target_m: target, look_at: "cell", fov_deg: 90 });
  // fov 90: the eye stands half the width from the target, straight above it.
  const eye = p.eye_dir.map((x) => x * p.eye_m);
  assert.ok(Math.abs(eye[0]! - 8 * kpc) < 1e6 && Math.abs(eye[1]!) < 1e6 && Math.abs(eye[2]! - kpc) < 1e6, `eye ${eye}`);
  assert.deepEqual(p.look, { at: "cell" });
  assert.equal(p.about, "halo");
  assert.equal(checkPose(p), null);
  // At the frame's centre it is an orbit: no look, the eye along the line of sight.
  const o = journeyPose(cam, { about: "halo", fov_deg: 90 });
  assert.equal(o.look, undefined);
  assert.deepEqual(o.eye_dir, [0, 0, 1]);
  assert.ok(Math.abs(o.eye_m - kpc) < 1e6);
});

test("home in the web cube: the halo of home's mass nearest home's own place, through the cube's step", () => {
  const home = { position_mpc: [1, 2, 3] as const, mass_msun: 1.2e12 };
  const gs = [
    { position: [40, 0, 0] as const, halo_msun: 1.2e12 },
    { position: [4, 2, 3] as const, halo_msun: 1.2e12 },
    { position: [1, 2, 3.1] as const, halo_msun: 3e11 },
  ];
  const h = homeInCube(gs, home)!;
  assert.deepEqual(h.position, [4, 2, 3]);
  assert.ok(Math.abs(h.moved_mpc - 3) < 1e-12);
  assert.equal(homeInCube([gs[2]!], home), null);
});

// --- FL5: travelling on a coarse picture, and the warm-up of the way down ---------------------------------------
import { BuildTimes } from "../src/settle.ts";
import { coarseFits, journeyReadNext, journeyWaitLine, journeyWarm, levelPasses, levelShows, startTurn, type LevelAnswer } from "../src/journey-play.ts";

const HOST = { hot: false, data_saver: false, memory_over: false, asked: true };

test("FL5: gone early, the journey travels on a level's coarse picture and settles onto the proper one at rest", () => {
  const p = webToCluster();
  const tIn = p.path[1]!.t_in;
  const coarse: LevelAnswer = { state: "coarse", things: 70, of: 70 };
  // Waiting (the default) it holds before the seam; gone early it travels on.
  assert.equal(readyHold(p, tIn + 1, [true, coarse]).waiting, 1);
  assert.deepEqual(readyHold(p, tIn + 1, [true, coarse], { early: true, film: false }), { t: tIn + 1, waiting: null });
  assert.equal(levelShows(coarse, { early: true, film: false }, null, false), "coarse");
  // The proper picture arrives mid-flight: the coarse one is kept until the journey rests, then it settles.
  assert.equal(levelShows(true, { early: true, film: false }, "coarse", false), "coarse");
  assert.equal(levelShows(true, { early: true, film: false }, "coarse", true), "proper");
  assert.equal(levelShows(true, { early: true, film: false }, null, false), "proper");
});

test("FL5: a coarse picture with fewer galaxies than the proper one (or one that cannot say) makes the journey hold", () => {
  const p = webToCluster();
  const tIn = p.path[1]!.t_in;
  const early = { early: true, film: false };
  for (const c of [{ state: "coarse", things: 57, of: 70 }, { state: "coarse", things: 57, of: null }, { state: "coarse", things: 0, of: 0 }] as LevelAnswer[]) {
    assert.equal(coarseFits(c), false);
    assert.equal(levelPasses(c, early), false);
    assert.equal(readyHold(p, tIn + 1, [true, c], early).waiting, 1, JSON.stringify(c));
    assert.equal(levelShows(c, early, null, false), "hold");
  }
});

test("no picture waits for the kernel: the camera goes on into a level not read yet, and the one above is drawn there", () => {
  const p = webToCluster();
  const tIn = p.path[1]!.t_in;
  assert.deepEqual(readyHold(p, tIn + 1, [true, undefined], { early: false, film: false, through: [true, true] }), { t: tIn + 1, waiting: null });
  assert.equal(readyHold(p, tIn + 1, [true, undefined], { early: false, film: false, through: [true, false] }).waiting, 1);
  assert.equal(readyHold(p, tIn + 1, [true, undefined], { early: false, film: true, through: [true, true] }).waiting, 1, "a film waits for each");
  // Three levels, the lower two late: all their light is the first's, and none is lost as they come.
  assert.deepEqual(lateLight([0, 0.25, 0.75], [1, 0, 0]), [1, 0, 0]);
  for (const lit of [0.1, 0.5, 0.9]) {
    const got = lateLight([0, 0.25, 0.75], [1, lit, lit * lit]);
    assert.ok(Math.abs(got.reduce((a, b) => a + b, 0) - 1) < 1e-12 && got.every((x) => x >= 0));
  }
  assert.deepEqual(lateLight([0, 0.25, 0.75], [1, 1, 1]), [0, 0.25, 0.75]);
});

test("FL5: film never travels on, or shows, a coarse picture", () => {
  const p = webToCluster();
  const tIn = p.path[1]!.t_in;
  const coarse: LevelAnswer = { state: "coarse", things: 70, of: 70 };
  const film = { early: true, film: true };
  assert.equal(readyHold(p, tIn + 1, [true, coarse], film).waiting, 1);
  assert.equal(levelShows(coarse, film, null, false), "hold");
  // Even a level already showing coarse turns to the proper picture (or holds) under film.
  assert.equal(levelShows(coarse, film, "coarse", false), "hold");
  assert.equal(levelShows(true, film, "coarse", false), "proper");
  // The start level too: a journey for film holds at its start until the first level is proper.
  assert.deepEqual(readyHold(p, 1, [coarse, true], film), { t: 0, waiting: 0 });
});

test("FL5: the way down reads one level at a time in the order it is needed, the one on screen first", () => {
  const p = webToCluster();
  const at0 = { entry: 0, t: 0 };
  assert.equal(journeyReadNext(p, at0, [false, false], HOST), 0);
  assert.equal(journeyReadNext(p, at0, [true, false], HOST), 1);
  assert.equal(journeyReadNext(p, at0, [true, true], HOST), null);
  // Backed up to the web with the lower level still unread: the one on screen still comes first.
  const w = journeyWarm(p, at0, [false, false]);
  assert.deepEqual(w.map((x) => [x.kind, x.on_screen]), [["journey.web", true], ["journey.cluster", false]]);
  assert.ok(w[1]!.needed_in_s > 0);
  // A hot device still reads the next level of a journey the viewer asked for, and nothing it did not ask for.
  assert.equal(journeyReadNext(p, at0, [true, false], { ...HOST, hot: true }), 1);
  assert.equal(journeyReadNext(p, at0, [true, false], { ...HOST, hot: true, asked: false }), null);
});

test("FL5: the wait's line tells the time left from this device's own times once it has them", () => {
  const p = webToCluster();
  const times = new BuildTimes();
  assert.equal(journeyWaitLine(p, [false, false], times), "Getting the way down ready: about 15 seconds, 0 of 2 levels.");
  assert.equal(journeyWaitLine(p, [true, false], times, 2000), "Getting the way down ready: about 7 seconds, 1 of 2 levels.");
  times.record("journey.cluster", 37000);
  assert.equal(journeyWaitLine(p, [true, false], times), "Getting the way down ready: 37 seconds, 1 of 2 levels.");
  assert.equal(journeyWaitLine(p, [true, true], times), "The way down is ready.");
});

test("FL5: the start level's slow turn eases back to the journey's line of sight within half a second", () => {
  let a = startTurn(0, 10, true);
  assert.ok(Math.abs(a - 1.2) < 1e-12);
  a = 3; // nearly half a turn round
  for (let i = 0; i < 30; i++) a = startTurn(a, 1 / 60, false);
  assert.equal(a, 0);
});

test("the journey keeps its real pace on slow frames, and every seam still blends over three frames", () => {
  const p = webToCluster();
  const [lo, hi] = p.seams[0]!.fade;
  // A fast device: the clock follows the page.
  assert.ok(Math.abs(journeyStep(p, 0, 1 / 60) - 1 / 60) < 1e-12);
  // Nor does it lose any of a step on its way into a seam.
  let [at, steps] = [lo - 0.5, 0];
  for (; at < hi + 0.1; steps++) at = journeyStep(p, at, 1 / 30);
  assert.ok(Math.abs(at - (lo - 0.5 + steps / 30)) < 1e-9, `${steps} steps of a thirtieth end at ${at}`);
  // A slow device (a frame of 0.75 s, as the web's True draws on a software GPU): a whole 0.75 s on, not 0.1.
  assert.ok(Math.abs(journeyStep(p, 0, 0.75) - 0.75) < 1e-12, `slow frames keep the pace (seam at ${lo})`);
  // A stall (a tab left for a minute) does not jump the journey on.
  assert.ok(journeyStep(p, 0, 60) <= JOURNEY_STEP_MAX_S);
  // Frames of 5 s from the start: one frame at the fade's very edge (the web alone, at its closest), then at least two
  // strictly inside the fade, so it is seen blending.
  let t = 0;
  let inside = 0;
  let edge = false;
  for (let k = 0; k < 50 && t < hi; k++) {
    t = journeyStep(p, t, 5);
    if (Math.abs(t - (lo - SEAM_HOLD_S)) < 1e-12) edge = true;
    if (t > lo && t < hi) inside++;
  }
  assert.ok(edge, "a frame at the fade's edge");
  assert.equal(journeyAt(p, lo - SEAM_HOLD_S).views.length, 1, "at the edge the level above is still alone");
  assert.ok(inside >= 2, `frames inside the fade [${lo}, ${hi}]: ${inside}`);
});

test("our galaxy comes in as a point among its neighbours and only grows: it is whole before it is big, and long before its own level", () => {
  assert.equal(arrival(20 * MPC), 0);
  assert.equal(arrival(ARRIVES_M[0]), 0);
  assert.equal(arrival(ARRIVES_M[1]), 1);
  assert.equal(arrival(0.4 * MPC), 1);
  let last = 0;
  for (let w = 12; w > 5; w *= 0.95) {
    const a = arrival(w * MPC);
    assert.ok(a >= last, `never fades back out, at ${w} Mpc across`);
    last = a;
  }
  // A big disc is about 30 kpc across: on a picture 1,080 pixels high it is a few pixels when it is all there.
  assert.ok((0.03 / (ARRIVES_M[1] / MPC)) * 1080 < 8);
  // On the plan the zoom keeps, it is whole well before the galaxy's own level begins to come in.
  const r = journeyPlan({ to: "galaxy", approach: { from: "web", stops: "none", pace: "stately" }, drawn: (x) => x === "web" || x === "cluster" || x === "galaxy" });
  assert.ok(r.ok);
  const seam = r.plan.seams.at(-1)!;
  assert.equal(arrival(journeyAt(r.plan, seam.fade[0] - 0.5).width_m), 1);
});

test("the last picture of a zoom is the card's own: its lens and where it looks come in on the way (27 Dec 2026)", () => {
  // Seen from beside a world, looking past it at its star, through a longer lens than the journey's.
  const l = Math.hypot(0.9, 0.3, 0.1);
  const card: Pose = { about: "w", eye_dir: [0.6, 0, 0.8], eye_m: 4e8, up: [0, 0, 1], fov_deg: 20, exposure: { mode: "eye", ev: 0 }, keep: [0, 0, 1, 1], look: { dir: [-0.9 / l, 0.3 / l, -0.1 / l] } };
  const end = 2 * card.eye_m * Math.tan((card.fov_deg * Math.PI) / 360);
  const at = (width_m: number) => endingOn(journeyPose({ width_m, eye_dir: card.eye_dir, up: [-0.8, 0, 0.6] }, { about: "w", fov_deg: 45 }), card, width_m, 100 * end);
  const last = at(end);
  assert.ok(Math.abs(last.eye_m / card.eye_m - 1) < 1e-9);
  assert.ok(Math.abs(last.fov_deg - 20) < 1e-9);
  const dir = (p: Pose): Vec3 => (p.look && "dir" in p.look ? p.look.dir : [-p.eye_dir[0], -p.eye_dir[1], -p.eye_dir[2]]);
  assert.ok(dir(last).every((x, k) => Math.abs(x - dir(card)[k]!) < 1e-9), "looking where the card looks");
  // It starts at the world's middle, moves evenly, and stays level.
  // Wider than that another level is still fading over it: it looks at the middle, as that one does.
  assert.deepEqual(dir(at(3000 * end)), dir(at(100 * end)));
  let before = dir(at(100 * end));
  assert.ok(before.every((x, k) => Math.abs(x + card.eye_dir[k]!) < 1e-9));
  for (let i = 1; i <= 60; i++) {
    const p = at(end * 100 ** (1 - i / 60));
    const d = dir(p);
    const step = Math.acos(Math.min(1, d[0] * before[0] + d[1] * before[1] + d[2] * before[2]));
    assert.ok(step < 0.05, `no jump at ${i}: ${step}`);
    assert.ok(Math.abs(p.up[0] * d[1] - p.up[1] * d[0]) < 1e-9 && p.up[2] > 0, "level");
    before = d;
  }
  assert.deepEqual(endingOn(last, { ...card, about: "other" }, end, end), last, "another frame's card is left alone");
});

test("a level is on its own from where the one above has wholly faded", () => {
  const r = journeyPlan({ to: "world", approach: { from: "galaxy" }, drawn: () => true });
  if (!r.ok) throw new Error(r.why);
  const p = r.plan;
  const last = p.path.length - 1;
  const seam = p.seams.find((s) => s.to_entry === last)!;
  assert.equal(journeyAt(p, seam.fade[1] - 1e-3).views.length, 2);
  assert.equal(journeyAt(p, seam.fade[1] + 1e-3).views.length, 1);
  assert.ok(Math.abs(aloneFrom(p, last) / journeyAt(p, seam.fade[1]).width_m - 1) < 1e-9);
  assert.equal(aloneFrom(p, 0), journeyAt(p, 0).width_m);
});

test("down to a world: the camera keeps the star in the middle until the two are well apart, then goes over to the world", () => {
  const far = 7e9;
  assert.equal(overToWorld(1e13, far), 0, "from far off, on the star");
  assert.equal(overToWorld(OVER_TO_WORLD[0] * far, far), 0);
  assert.equal(overToWorld(OVER_TO_WORLD[1] * far, far), 1);
  assert.equal(overToWorld(1e8, far), 1, "near it, on the world");
  let last = 0;
  for (let w = 7 * far; w > far; w *= 0.98) {
    const u = overToWorld(w, far);
    assert.ok(u >= last && u - last < 0.03, "smoothly");
    // The world is either well clear of the star's middle, or still small in its glare with the star in the middle.
    last = u;
  }
  assert.equal(overToWorld(1e12, 0), 1, "a world whose place is not known is aimed at as before");
});

test("a camera on neither a body nor the middle says which way it looks", () => {
  const cam = { width_m: 1e10, eye_dir: [1, 0, 0] as [number, number, number], up: [0, 0, 1] as [number, number, number] };
  assert.deepEqual(journeyPose(cam, { about: "s", target_m: [0, 5e9, 0], fov_deg: 40 }).look, { dir: [-1, -0, -0] });
  assert.equal(journeyPose(cam, { about: "s", target_m: [0, 0, 0], fov_deg: 40 }).look, undefined);
});

test("a view framed on the world alone comes in once its star has slid away to its own side", () => {
  const cam = { eye_dir: [0, -1, 0] as Vec3, up: [0, 0, 1] as Vec3 };
  const far = 1.5e11;
  // From -y with z up, the picture's right is +x: a world to the right leaves its star to the left.
  assert.deepEqual(starAside(cam, [far, 0, 0], 100 * far).map(Math.abs), [0, 0]);
  const [x, y] = starAside(cam, [far, 0, 0], far / 2);
  assert.ok(Math.abs(x + 2) < 1e-9 && Math.abs(y) < 1e-9, `${x}, ${y}`);
  assert.ok(starAside(cam, [0, 0, far], far / 2)[1] < -1.9, "a world above leaves it below");
  const alone = 1.8e9;
  let last = 0;
  for (let k = 0; k <= 1.0001; k += 0.01) {
    const at = turnsAt(k, far, alone)!;
    const [sx, sy] = starSlides(cam, [far, 0, 0], alone, at.slide);
    assert.ok(sx <= 0 && Math.abs(sy) < 1e-9 && Math.abs(sx) <= TURNS.off + 1e-9, "to its own side");
    assert.ok(Math.abs(sx) - last < 0.035, "evenly: never a thirtieth of the picture in a hundredth of the fade");
    last = Math.abs(sx);
    if (at.world > 0.05) assert.ok(last > 0.89, `out of a 16:9 picture before the world shows: ${last} at ${k}`);
  }
  assert.deepEqual(turnsAt(1, far, alone), { slide: 1, world: 1 });
  // A star straight behind its world stays in the picture with it.
  assert.ok(Math.hypot(...starSlides(cam, [0, -far, 0], alone, 1)) < 1e-9);
  assert.equal(turnsAt(0.5, far, 6e13), null, "a screen that shows star and world together fades in as timed");
  assert.equal(turnsAt(0.5, 0, alone), null);
});

test("a world is marked where it is: beside its star, and in the middle once the camera has gone over", () => {
  const cam = { eye_dir: [0, -1, 0] as Vec3, up: [0, 0, 1] as Vec3 };
  const far = 1.5e11;
  const wide = worldAside(cam, [far, 0, 0], 100 * far);
  assert.ok(Math.abs(wide[0] - 0.01) < 1e-9 && Math.abs(wide[1]) < 1e-9, `${wide}`);
  for (const w of [5, 3, 2]) assert.ok(Math.abs(worldAside(cam, [far, 0, 0], w * far)[0] - starAside(cam, [far, 0, 0], w * far)[0] - 1 / w) < 1e-9, "as far from its star as it is");
  assert.deepEqual(worldAside(cam, [far, 0, 0], far), [0, 0]);
});

test("the web is still behind our galaxy when it comes to fill the picture, and only ever goes as the picture closes in", () => {
  assert.equal(webSinks(1.5e23), 1);
  assert.ok(webSinks(2e21) > 0.4 && webSinks(2e21) < 0.7, "behind our galaxy, and quieter than it");
  assert.equal(webSinks(1e19), 0);
  for (let lw = 24; lw > 18; lw -= 0.1) assert.ok(webSinks(10 ** (lw - 0.1)) <= webSinks(10 ** lw));
});
