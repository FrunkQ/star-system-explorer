// The travel contract (GZ1, design/SSE4-grand-zoom-design.md section 5): the ladder of rungs, the way in and its
// link form, the plan and the camera at any journey time.
import { test } from "node:test";
import assert from "node:assert/strict";
import { PLACE_SCALES, parsePlaceHash, placeHash, type Place } from "../src/place.ts";
import { RUNGS, RUNG_INFO, ZOOM_IN_FROM, approachFrom, checkApproach, fullApproach, oneSmoothZoom, rungDrawn, rungOfPlace, sharedRung, splitApproach, withApproach, SITE_SCREEN, type Approach, type LadderRung } from "../src/approach.ts";
import { GAP_SEEN_DECADES, PACE_S_PER_DECADE, REDUCED_HOLD_S, SHORT_RUNG_S, journeyAt, journeyEnd, journeyHold, journeyPlan, poseWidthM, stopBefore, takenUp, broughtDown, widthAt, type JourneyAsk, type JourneyPlan, type Turn3 } from "../src/journey.ts";
import type { Pose, Vec3 } from "../src/pose.ts";

const plan = (ask: JourneyAsk): JourneyPlan => {
  const r = journeyPlan(ask);
  if (!r.ok) throw new Error(r.why);
  return r.plan;
};
/** Where a view is not to be had for Local stars (a system with no place in the galaxy). */
const noStars = (r: LadderRung) => r !== "stars";
const rungs = (p: JourneyPlan) => p.path.map((e) => e.rung);
const angle = (a: Vec3, b: Vec3) => Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])));
const close = (a: number, b: number, rel = 1e-6) => assert.ok(Math.abs(a - b) <= rel * Math.max(Math.abs(a), Math.abs(b)), `${a} is not ${b}`);
const tarnSite: Place = { scale: "world", system: "", world: "u:k/sys:1/body:3", screen: SITE_SCREEN, site: { lat_deg: 10, lon_deg: 20 } };
const pose: Pose = { about: "u:k/sys:1/body:3", eye_dir: [0, 0.6, 0.8], eye_m: 1800, up: [0, -0.8, 0.6], fov_deg: 60, exposure: { mode: "long", ev: 0 }, keep: [0, 0, 1, 1] };

test("seven rungs, every one drawn, the place line itself unchanged", () => {
  assert.deepEqual([...RUNGS], ["web", "cluster", "galaxy", "stars", "system", "world", "site"]);
  assert.deepEqual([...PLACE_SCALES], ["web", "cluster", "galaxy", "system", "world"]);
  assert.deepEqual(RUNGS.filter((r) => !rungDrawn(r)), []);
  for (let i = 1; i < RUNGS.length; i++) assert.ok(RUNG_INFO[RUNGS[i]!].stop_m < RUNG_INFO[RUNGS[i - 1]!].stop_m, "each rung narrower than the one above");
});

test("a place's rung, and the rung two places share", () => {
  assert.equal(rungOfPlace(tarnSite), "site");
  assert.equal(rungOfPlace({ ...tarnSite, screen: "globe" }), "world");
  const tarn: Place = { scale: "world", system: "", world: "u:k/sys:1/body:3" };
  const moon: Place = { scale: "world", system: "", world: "u:k/sys:1/body:3/body:0" };
  const other: Place = { scale: "world", system: "u:k/sys:@seed", world: "u:k/sys:@seed/body:1" };
  assert.equal(sharedRung(tarnSite, tarn), "world");
  assert.equal(sharedRung(tarnSite, tarnSite), "site");
  assert.equal(sharedRung(tarn, moon), "system");
  assert.equal(sharedRung(tarn, other), "galaxy");
  assert.equal(sharedRung(tarn, { scale: "cluster", system: "" }), "cluster");
});

test("a way in: defaults, the checks, and reading one back", () => {
  assert.equal(fullApproach(null, "system").from, "stars", "the rung above");
  assert.equal(fullApproach(undefined, "world").from, "system");
  assert.equal(fullApproach({}, "site").pace, "short");
  assert.equal(checkApproach(ZOOM_IN_FROM), null);
  assert.deepEqual(oneSmoothZoom(ZOOM_IN_FROM), { ...ZOOM_IN_FROM, stops: "none", hud: "never", words: "none" });
  assert.match(checkApproach({ from: "moon" })!, /no rung/);
  assert.match(checkApproach({ pace: { total_s: -1 } })!, /pace/);
  assert.match(checkApproach({ go_on: { after_s: 0 } })!, /go on/);
  assert.match(checkApproach({ colour: "red" })!, /unknown key/);
  assert.equal(approachFrom([1]), null);
  assert.deepEqual(approachFrom({ stops: ["site", "galaxy", "galaxy"] }), { stops: ["galaxy", "site"] }, "stops in ladder order");
});

test("the link form rides after the place and comes back the same", () => {
  const a: Approach = { from: "web", stops: ["galaxy", "system"], go_on: { after_s: 4 }, hud: "at_stops", words: "captions", style: "true", pace: { total_s: 60 }, ends: "landing" };
  const site = placeHash(tarnSite);
  const linked = withApproach(site, a);
  assert.equal(linked, `${site}&from=web&stops=galaxy.system&go_on=4&hud=at_stops&words=captions&style=true&pace=60&ends=landing`);
  const back = splitApproach(linked);
  assert.equal(back.hash, site);
  assert.deepEqual(back.approach, a);
  assert.deepEqual(parsePlaceHash(back.hash), parsePlaceHash(site), "the place still reads");
  const galaxy = placeHash({ scale: "galaxy", system: "" });
  assert.equal(withApproach(galaxy, { from: "web", stops: "each" }), `${galaxy}?from=web&stops=each`);
  assert.deepEqual(splitApproach(`${galaxy}?from=web&stops=each`), { hash: galaxy, approach: { from: "web", stops: "each" } });
  assert.equal(withApproach(`${galaxy}?from=web`, null), galaxy, "a way in is replaced or taken off");
  assert.deepEqual(splitApproach(`${galaxy}?from=moon`), { hash: galaxy, approach: null }, "a bad way in is dropped");
});

test("the grand zoom: web to a site, stately, about 45 s, through every rung", () => {
  const p = plan({ to: "site", approach: { from: "web", pace: "stately" } });
  assert.deepEqual(rungs(p), [...RUNGS]);
  assert.deepEqual(p.notes, []);
  const decades = Math.log10(RUNG_INFO.web.stop_m / RUNG_INFO.site.stop_m);
  close(p.total_s, PACE_S_PER_DECADE.stately * (decades + 0.6));
  assert.ok(p.total_s > 40 && p.total_s < 50, `${p.total_s} s`);
  assert.equal(p.seams.length, 6);
  assert.deepEqual(p.stops, []);
  // Width falls all the way, never jumps, and each seam is crossed once, in order.
  let prev = widthAt(p, 0);
  close(prev, RUNG_INFO.web.stop_m);
  for (let t = 0.01; t <= p.total_s; t += 0.01) {
    const w = widthAt(p, t);
    assert.ok(w <= prev * (1 + 1e-12), `width grew at ${t}`);
    assert.ok(Math.log10(prev / w) < 0.01 / PACE_S_PER_DECADE.stately + 1e-6, `width jumped at ${t}`);
    prev = w;
  }
  close(widthAt(p, p.total_s), RUNG_INFO.site.stop_m);
  assert.deepEqual(p.seams.map((s) => [rungs(p)[s.from_entry], rungs(p)[s.to_entry]]), [["web", "cluster"], ["cluster", "galaxy"], ["galaxy", "stars"], ["stars", "system"], ["system", "world"], ["world", "site"]]);
  for (let i = 1; i < p.seams.length; i++) assert.ok(p.seams[i]!.t > p.seams[i - 1]!.t);
});

test("paces: brisk, stately and slow are rates; a length is exact; the short form is 0.6 s a rung", () => {
  const len = (pace: Approach["pace"]) => plan({ to: "site", approach: { from: "web", pace } }).total_s;
  assert.ok(len("brisk") < len("stately") && len("stately") < len("slow"));
  assert.ok(len("brisk") > 20 && len("brisk") < 30 && len("slow") > 80 && len("slow") < 100, "about 25, 45 and 90 s (question 8)");
  close(len({ total_s: 60 }), 60);
  close(plan({ to: "world" }).total_s, SHORT_RUNG_S, 1e-9);
  close(plan({ to: "world", approach: { from: "galaxy" } }).total_s, 3 * SHORT_RUNG_S, 1e-9);
});

test("the seam: two views, the outgoing one fading over the incoming one, never at the first or last frame", () => {
  const p = plan({ to: "world", approach: { from: "stars", pace: "stately" } });
  const s = p.seams[0]!;
  assert.equal(journeyAt(p, 0).views.length, 1);
  assert.equal(journeyAt(p, p.total_s).views.length, 1);
  const mid = journeyAt(p, s.t);
  assert.deepEqual(mid.views.map((v) => v.rung), ["system", "stars"], "incoming under, outgoing over");
  assert.equal(mid.views[0]!.opacity, 1);
  close(mid.views[1]!.opacity, 0.5, 1e-9);
  assert.equal(mid.views[0]!.width_m, mid.views[1]!.width_m, "both zoom onto the same picture width");
  assert.ok(journeyAt(p, s.fade[0] + 0.01).views[1]!.opacity > 0.99);
  assert.equal(journeyAt(p, s.t - 0.01).rung, "stars");
  assert.equal(journeyAt(p, s.t + 0.01).rung, "system");
  assert.ok(journeyAt(p, s.t + 0.01).moving, "the zoom never stops at a seam");
  assert.ok(p.path[1]!.t_in < s.t && p.path[0]!.t_out > s.t, "each view is drawn through the whole fade");
});

test("a gap (GZB1): widths no view draws are crossed in one quick fade, each view held at its own edge", () => {
  const PC_M = 3.0857e16;
  const AU_M = 1.496e11;
  const hi = 3e3 * PC_M;
  const lo = 600 * AU_M;
  const ask: JourneyAsk = { to: "system", approach: { from: "galaxy", pace: "stately", stops: "none" }, drawn: noStars };
  const plain = plan(ask);
  const p = plan({ ...ask, down: { galaxy: { floor_m: hi }, system: { widest_m: lo } } });
  const s = p.seams[0]!;
  assert.deepEqual(s.gap, { hi_m: hi, lo_m: lo });
  // Six factors of ten no view draws take about GAP_SEEN_DECADES of the pace, not six decades' worth.
  const gapD = Math.log10(hi / lo);
  close(plain.total_s - p.total_s, (gapD - GAP_SEEN_DECADES) * PACE_S_PER_DECADE.stately, 1e-6);
  // Inside the fade each view holds at its own edge while the width line goes on.
  for (const f of [0.25, 0.5, 0.75]) {
    const fr = journeyAt(p, s.fade[0] + f * (s.fade[1] - s.fade[0]));
    assert.equal(fr.views.length, 2);
    assert.ok(fr.views[1]!.rung === "galaxy" && fr.views[1]!.width_m >= hi * (1 - 1e-9), "the galaxy never draws closer than its floor");
    assert.ok(fr.views[0]!.rung === "system" && fr.views[0]!.width_m <= lo * (1 + 1e-9), "the system never draws wider than its widest");
  }
  // The width still runs smoothly down through the gap, never back up.
  let last = Infinity;
  for (let t = 0; t <= p.total_s; t += 0.02) {
    const w = widthAt(p, t);
    assert.ok(w <= last * (1 + 1e-9), `width rose at t ${t}`);
    last = w;
  }
  // Sent and read back, the same frame.
  const back = JSON.parse(JSON.stringify(p)) as JourneyPlan;
  assert.deepEqual(journeyAt(back, s.t), journeyAt(p, s.t));
});

test("directions: each rung opens, views and leaves as aimed, with no jump, and the end is the bookmark's pose", () => {
  const ax = (x: number, y: number, z: number): Vec3 => {
    const l = Math.hypot(x, y, z);
    return [x / l, y / l, z / l];
  };
  const down = {
    galaxy: { target: "halo:home", good: ax(1, 0, 1), leave: ax(0, 1, 1) },
    system: { target: "u:k/sys:1", arrive: ax(1, 1, 0.2), good: ax(0, 0, 1), leave: ax(1, 0, 0.3) },
    world: { target: "u:k/sys:1/body:3", arrive: ax(0.2, 1, 0.1) },
  };
  const p = plan({ to: "world", approach: { from: "galaxy", pace: "stately" }, down, end: journeyEnd(pose), drawn: noStars });
  // At each seam the outgoing view is on its leave and the incoming one on its arrive.
  const s1 = journeyAt(p, p.seams[0]!.t);
  assert.ok(angle(s1.views[1]!.eye_dir, down.galaxy.leave) < 1e-6);
  assert.ok(angle(s1.views[0]!.eye_dir, down.system.arrive) < 1e-6);
  const s2 = journeyAt(p, p.seams[1]!.t);
  assert.ok(angle(s2.views[1]!.eye_dir, down.system.leave) < 1e-6);
  // The system's good angle is reached at its stop width.
  const passing = p.path[1]!;
  let best = Infinity;
  for (let t = passing.t_in; t <= passing.t_out; t += 0.005) {
    const f = journeyAt(p, t);
    const v = f.views.find((x) => x.rung === "system")!;
    if (Math.abs(Math.log10(f.width_m / passing.stop_m)) < 0.01) best = Math.min(best, angle(v.eye_dir, down.system.good));
  }
  assert.ok(best < 0.01, `good angle missed by ${best}`);
  // No jump in any view's line of sight; up stays square to it.
  let last = new Map<string, Vec3>();
  for (let t = 0; t <= p.total_s; t += 0.005) {
    const f = journeyAt(p, t);
    const now = new Map<string, Vec3>();
    for (const v of f.views) {
      const before = last.get(v.rung);
      if (before) assert.ok(angle(before, v.eye_dir) < 0.05, `${v.rung} turned ${angle(before, v.eye_dir)} at ${t}`);
      assert.ok(Math.abs(v.up[0] * v.eye_dir[0] + v.up[1] * v.eye_dir[1] + v.up[2] * v.eye_dir[2]) < 1e-9);
      now.set(v.rung, v.eye_dir);
    }
    last = now;
  }
  const end = journeyAt(p, p.total_s);
  assert.equal(end.views[0]!.target, "u:k/sys:1/body:3");
  close(end.width_m, poseWidthM(pose));
  assert.ok(angle(end.views[0]!.eye_dir, pose.eye_dir) < 1e-9, "ends exactly on the pose");
  assert.ok(angle(end.views[0]!.up, pose.up) < 1e-9);
  assert.ok(end.done);
});

test("stops: each rung on the way down but the last, held for Go on or by themselves", () => {
  const p = plan({ to: "site", approach: { ...ZOOM_IN_FROM, from: "web" } });
  assert.deepEqual(p.stops.map((s) => s.rung), ["web", "cluster", "galaxy", "stars", "system", "world"]);
  assert.ok(p.stops.every((s) => s.hold_s === null));
  const at = journeyAt(p, p.stops[2]!.t);
  assert.equal(at.stop?.rung, "galaxy");
  assert.equal(at.hud, true);
  assert.equal(at.words, "captions");
  assert.ok(at.ring && !at.moving);
  close(at.width_m, RUNG_INFO.galaxy.stop_m);
  const between = journeyAt(p, (p.stops[2]!.t + p.stops[3]!.t) / 2);
  assert.ok(between.moving && between.width_line && between.hud === false && between.words === "none" && !between.ring);
  // The player may go no further than the next stop not yet pressed past.
  assert.equal(journeyHold(p, 30, 0), 0, "held at the start");
  assert.equal(journeyHold(p, 30, 2), p.stops[2]!.t);
  assert.equal(journeyHold(p, 999, 6), p.total_s);
  assert.deepEqual(stopBefore(p, p.stops[3]!.t), { t: p.stops[2]!.t, released: 2 });
  assert.deepEqual(stopBefore(p, 0), { t: 0, released: 0 });
  // Going on by itself lengthens the journey by the waits; named stops only stop there.
  const timed = plan({ to: "site", approach: { ...ZOOM_IN_FROM, from: "web", go_on: { after_s: 3 } } });
  close(timed.total_s, p.total_s + 6 * 3);
  assert.deepEqual(plan({ to: "site", approach: { from: "web", stops: ["galaxy", "stars", "site"] } }).stops.map((s) => s.rung), ["galaxy", "stars"]);
  // One smooth zoom has no stops and no HUD.
  const smooth = plan({ to: "site", approach: oneSmoothZoom({ ...ZOOM_IN_FROM, from: "web" }) });
  assert.equal(smooth.stops.length, 0);
  assert.equal(journeyAt(smooth, 10).hud, false);
  assert.equal(journeyAt(smooth, 10).width_line, false);
  assert.equal(journeyAt(plan({ to: "world" }), 0.3).hud, null, "the short form leaves the HUD as the viewer has it");
});

test("from here: rise to the rung both places share, turn there, come down to the other place", () => {
  const up = { world: { target: "u:k/sys:1/body:3" }, system: { target: "u:k/sys:1" } };
  const down = { galaxy: { target: "halo:home" }, system: { target: "u:k/sys:@seed" }, world: { target: "u:k/sys:@seed/body:1" } };
  const p = plan({ to: "world", here: "world", shared: "galaxy", approach: { from: "here", pace: "brisk" }, up, down, start_m: 5e7 });
  assert.deepEqual(p.path.map((e) => [e.rung, e.side, e.target]), [["world", "up", up.world.target], ["system", "up", up.system.target], ["stars", "up", undefined], ["galaxy", "turn", "halo:home"], ["stars", "down", undefined], ["system", "down", down.system.target], ["world", "down", down.world.target]]);
  close(widthAt(p, 0), 5e7);
  // Out to the galaxy's width, at rest there, and back in.
  const turn = p.legs.findIndex((l, i) => i > 0 && l.kind === "move" && p.legs[i - 1]!.kind === "move");
  assert.ok(turn > 0);
  close(widthAt(p, p.legs[turn]!.t0), RUNG_INFO.galaxy.stop_m);
  assert.equal(p.stops.length, 0, "the turn is a rest, not a stop, unless stops say so");
  const each = plan({ to: "world", here: "world", shared: "galaxy", approach: { from: "here", stops: "each" } });
  assert.deepEqual(each.stops.map((s) => s.rung), ["galaxy", "stars", "system"], "never on the way up");
  // Down from here inside one system: no rising, no stop at the start.
  const inside = plan({ to: "site", here: "system", approach: { from: "here", stops: "each" } });
  assert.deepEqual(rungs(inside), ["system", "world", "site"]);
  assert.deepEqual(inside.stops.map((s) => s.rung), ["world"]);
  assert.equal(journeyPlan({ to: "world", approach: { from: "here" } }).ok, false);
});

test("a seam between axes at a slant (GZ7): what is in the picture does not turn as one level hands to the next", () => {
  // A system lying at a slant in its galaxy: its directions, taken to the galaxy's, are turned 60 degrees about a tilted axis.
  const [x, y, z] = [2 / 7, 3 / 7, 6 / 7];
  const [c, s] = [0.5, Math.sqrt(3) / 2];
  const m: Turn3 = [
    [c + x * x * (1 - c), x * y * (1 - c) - z * s, x * z * (1 - c) + y * s],
    [y * x * (1 - c) + z * s, c + y * y * (1 - c), y * z * (1 - c) - x * s],
    [z * x * (1 - c) - y * s, z * y * (1 - c) + x * s, c + z * z * (1 - c)],
  ];
  const v: Vec3 = [0.6, 0, 0.8];
  assert.ok(angle(broughtDown(m, takenUp(m, v)), v) < 1e-7, "up and down again");
  for (const path of ["straight", "cinematic"] as const) {
    const p = plan({ to: "system", approach: { from: "galaxy", pace: "stately", path, stops: "none" }, down: { system: { slant: m } } });
    // Through the whole fade the two show the sky the same way round, or its stars would be seen double.
    const [t0, t1] = p.seams[1]!.fade;
    for (const u of [0.02, 0.3, 0.5, 0.8, 0.98]) {
      const at = journeyAt(p, t0 + u * (t1 - t0));
      const [system, stars] = [at.views[0]!, at.views[1]!];
      assert.deepEqual([system.rung, stars.rung], ["system", "stars"]);
      assert.ok(angle(takenUp(m, system.eye_dir), stars.eye_dir) < 1e-6, `${path}: one line of sight, off by ${angle(takenUp(m, system.eye_dir), stars.eye_dir)}`);
      assert.ok(angle(takenUp(m, system.up), stars.up) < 1e-6, `${path}: one up`);
    }
    // And it ends on the system's own good view, as it began on the galaxy's.
    assert.ok(angle(journeyAt(p, p.total_s, 0).views[0]!.eye_dir, journeyAt(p, 0, 0).views[0]!.eye_dir) < 1e-6);
  }
});

test("the turn to a system's own axes goes no faster across the empty space round it", () => {
  // The stars stop at 1,000 au across and the system's screen starts at 2: that is crossed in one fade.
  const AU = 1.495978707e11;
  const m: Turn3 = [[0, 1, 0], [0, 0, 1], [1, 0, 0]];
  const p = plan({ to: "world", approach: { from: "galaxy", pace: "stately", stops: "none" }, down: { stars: { floor_m: 1000 * AU }, system: { widest_m: 2 * AU, width_m: AU, slant: m } } });
  assert.ok(p.seams[1]!.gap, "a gap to cross");
  const up = (t: number) => journeyAt(p, t, 0).views.map((v) => (v.rung === "stars" ? v.eye_dir : takenUp(m, v.eye_dir)))[0]!;
  const [t0, t1] = p.seams[1]!.fade;
  const rate = (a: number, b: number) => angle(up(a), up(b)) / (b - a);
  const before = rate(t0 - 1, t0 - 0.5);
  assert.ok(before > 0.01, `it is turning: ${before}`);
  for (let t = t0; t < t1 - 0.1; t += 0.1) assert.ok(rate(t, t + 0.1) < 2 * before, `${rate(t, t + 0.1)} rad/s at ${t - t0} s into the fade, ${before} before it`);
});

test("the turn to a system's own axes comes to rest softly", () => {
  const AU = 1.495978707e11;
  const m: Turn3 = [[0, 1, 0], [0, 0, 1], [1, 0, 0]];
  const p = plan({ to: "world", approach: { from: "galaxy", pace: "stately", stops: "none" }, down: { stars: { floor_m: 1000 * AU }, system: { widest_m: 2 * AU, width_m: AU, slant: m } } });
  const up = (t: number) => journeyAt(p, t, 0).views.map((v) => (v.rung === "stars" || v.rung === "galaxy" ? v.eye_dir : takenUp(m, v.eye_dir)))[0]!;
  const [t0, t1] = p.slant!.t;
  const step = (t: number) => angle(up(t), up(t + 1 / 60));
  let most = 0;
  for (let t = t0; t < t1; t += 0.05) most = Math.max(most, step(t));
  for (const t of [t0 + 0.02, t1 - 0.04]) assert.ok(step(t) < 0.15 * most, `${step(t)} of ${most} at ${t}, the turn is ${t0} to ${t1}`);
});

test("a role travels only from as high as it knows", () => {
  const p = plan({ to: "world", ceiling: "system", approach: { from: "web", stops: "each" } });
  assert.equal(p.from, "system");
  assert.deepEqual(rungs(p), ["system", "world"]);
  assert.deepEqual(p.notes.map((n) => n.code), ["knowledge"]);
  assert.match(p.notes[0]!.words, /Starts at System/);
  const none = plan({ to: "system", ceiling: "system", approach: { from: "web" } });
  assert.equal(none.total_s, 0, "nothing above it known: it simply arrives");
  assert.equal(journeyAt(none, 0).done, true);
});

test("held rungs: never arrived at, passed over, and a journey asked to start there starts above", () => {
  const to = journeyPlan({ to: "stars", drawn: noStars });
  assert.equal(to.ok, false);
  assert.match((to as { why: string }).why, /Local stars/);
  const from = plan({ to: "system", approach: { from: "stars" }, drawn: noStars });
  assert.equal(from.from, "galaxy");
  assert.ok(from.notes.some((n) => n.code === "held"));
  const over = plan({ to: "system", approach: { from: "galaxy" }, drawn: noStars });
  assert.deepEqual(rungs(over), ["galaxy", "system"]);
  assert.ok(over.notes.some((n) => n.code === "held" && /Local stars/.test(n.words)));
});

test("reduced motion: nothing zooms; rungs are held about two seconds and change by the plain fade", () => {
  const p = plan({ to: "site", approach: { from: "web", pace: "stately" }, reduced_motion: true, end: journeyEnd(pose) });
  assert.ok(p.legs.every((l) => l.kind === "rest"));
  assert.equal(p.seams.length, 6);
  assert.ok(Math.abs(p.total_s - (6 * REDUCED_HOLD_S + 6 * 0.15)) < 1e-9);
  const f = journeyAt(p, (p.seams[0]!.fade[0] + p.seams[0]!.fade[1]) / 2);
  assert.deepEqual(f.views.map((v) => v.width_m), [RUNG_INFO.cluster.stop_m, RUNG_INFO.web.stop_m], "each view keeps its own width");
  close(journeyAt(p, p.total_s).width_m, poseWidthM(pose));
  const short = plan({ to: "world", approach: { from: "galaxy" }, reduced_motion: true });
  assert.equal(short.seams.length, 1, "the short form is one fade");
  assert.deepEqual(short.seams.map((s) => [short.path[s.from_entry]!.rung, short.path[s.to_entry]!.rung]), [["galaxy", "world"]]);
  close(short.total_s, 0.15);
});

test("a pure function of journey time: the same frame every time, and the plan survives being sent", () => {
  const p = plan({ to: "site", approach: { ...ZOOM_IN_FROM, from: "cluster", go_on: { after_s: 2 } }, end: journeyEnd(pose) });
  const sent = JSON.parse(JSON.stringify(p)) as JourneyPlan;
  for (const t of [0, 0.1, 3.3, 7, 12.5, p.total_s / 2, p.total_s, p.total_s + 5, -1]) {
    assert.deepEqual(journeyAt(p, t), journeyAt(p, t));
    assert.deepEqual(journeyAt(sent, t), journeyAt(p, t));
  }
  // Played backwards is the same journey the other way: widths at mirrored times step through the same values.
  const ts = [1, 2, 3].map((x) => (x * p.total_s) / 4);
  assert.deepEqual(ts.map((t) => widthAt(p, t)), ts.map((t) => widthAt(sent, t)));
});

test("ends with the landing only at a site", () => {
  assert.equal(plan({ to: "site", approach: { from: "world", ends: "landing" } }).landing, true);
  const w = plan({ to: "world", approach: { from: "system", ends: "landing" } });
  assert.equal(w.landing, false);
  assert.equal(w.notes[0]!.code, "landing");
});

test("every rung the ladder names can be planned to", () => {
  for (const r of RUNGS as readonly LadderRung[]) {
    const p = journeyPlan({ to: r, approach: r === "web" ? { from: "here" } : {}, here: "web" });
    assert.equal(p.ok, rungDrawn(r), r);
  }
});

test("a zoom between two level views stays level, wherever the last one stands (27 Dec 2026)", () => {
  for (const az of [0, 60, 120, 179, 240, 300])
    for (const el of [-40, 5, 60]) {
      const [a, e] = [(az * Math.PI) / 180, (el * Math.PI) / 180];
      const eye_dir: [number, number, number] = [Math.cos(e) * Math.cos(a), Math.cos(e) * Math.sin(a), Math.sin(e)];
      const r = journeyPlan({ to: "world", approach: { from: "system" }, drawn: () => true, end: { width_m: 5e7, eye_dir, up: [0, 0, 1] } });
      if (!r.ok) throw new Error(r.why);
      for (let i = 0; i <= 100; i++) {
        const { eye_dir: d, up } = journeyAt(r.plan, (r.plan.total_s * i) / 100).views.at(-1)!;
        // Level: the picture's right (up x toward the eye) lies in the plane.
        assert.ok(Math.abs(up[0] * d[1] - up[1] * d[0]) < 1e-9, `level at ${i} of 100, from ${az}, ${el}`);
        assert.ok(up[2] > 0, "and the right way up");
      }
      const last = journeyAt(r.plan, r.plan.total_s).views.at(-1)!;
      assert.ok(eye_dir.every((x, k) => Math.abs(x - last.eye_dir[k]!) < 1e-9), "it ends where it was asked to");
    }
});
