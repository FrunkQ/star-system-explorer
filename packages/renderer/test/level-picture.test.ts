// UR4b: the wheel from one level to the next, in the one picture behind them.
import { test } from "node:test";
import assert from "node:assert/strict";
import { closingIn, LEVEL_WIDTHS, levelOfWidth, orbitIn, outEnd, pageHand, placeFrame, skyUpIn, starMapFrame } from "../src/stage/level-picture.ts";
import { camAxes, orbitCamEye, orbitCamLook, pageSlideCam, turnCam } from "../src/stage/control.ts";
import { constant, turnBy, type Level, type Vec3 } from "../../ui-contract/src/index.ts";

/** The levels a wheel passes, turned from one width to another a notch at a time. */
function turned(from: Level, w: number, to: number): Level[] {
  const seen: Level[] = [from];
  const step = to < w ? 1 / 1.15 : 1.15;
  for (; step < 1 ? w > to : w < to; w *= step) {
    const next = levelOfWidth(seen.at(-1)!, w);
    if (next !== seen.at(-1)) seen.push(next);
  }
  return seen;
}

test("one turn of the wheel goes through every level, in and out", () => {
  assert.deepEqual(turned("web", 600, 0.05), ["web", "filament", "nearby", "galaxy"]);
  assert.deepEqual(turned("galaxy", 0.05, 600), ["galaxy", "nearby", "filament", "web"]);
  assert.deepEqual(turned("web", 600, 1e-5), ["web", "filament", "nearby", "galaxy", "local"]);
  assert.deepEqual(turned("local", 1e-5, 0.05), ["local", "galaxy"]);
  assert.deepEqual(turned("web", 600, 1e-9), ["web", "filament", "nearby", "galaxy", "local", "system"]);
  assert.deepEqual(turned("system", 1e-9, 1e-5), ["system", "local"]);
});

test("a hand at rest on a join never flicks between two levels", () => {
  for (const [i, l] of LEVEL_WIDTHS.entries()) {
    const next = LEVEL_WIDTHS[i + 1];
    if (!next) continue;
    assert.ok(next.up! >= 1.2 * l.down!, `${l.level} to ${next.level}`);
    const w = l.down! * 0.999;
    assert.equal(levelOfWidth(l.level, w), next.level);
    assert.equal(levelOfWidth(next.level, w), next.level, "and there it stays");
  }
  assert.equal(levelOfWidth("world", 100), "world", "a level that is not in the picture is left alone");
});

test("zooming in closes on home: there by the join, never past it, and zooming out leaves the view where it is", () => {
  let [off, d]: [[number, number, number], number] = [[30, -40, 5], 400];
  const end = 60;
  while (d > end) {
    const to = Math.max(end, d / 1.15);
    const next = closingIn(off, d, to, end);
    assert.ok(Math.hypot(...next) <= Math.hypot(...off));
    // On the page too home only ever comes nearer the middle.
    assert.ok(Math.hypot(...next) / to <= Math.hypot(...off) / d);
    [off, d] = [next, to];
  }
  assert.ok(Math.hypot(...off) < 1e-9);
  assert.deepEqual(closingIn([1, 2, 3], 10, 20, 5), [1, 2, 3]);
});

test("a chart page is the same hand: its distance is its width, it slides a pixel for a pixel, and closes on home (UR4e)", () => {
  let [w, at]: [number, [number, number]] = [200, [10, -20]];
  const hand = pageHand({ width: () => w, at: () => at, put: (x, a) => ((w = x), (at = a)), least: () => 20, widest: () => 330, home: () => ({ at: [40, 60], by: 24 }) });
  assert.ok(Math.abs(2 * hand.get().dist * Math.tan(hand.fovY() / 2) - 200) < 1e-9);
  hand.set(pageSlideCam(hand.get(), 50, 0, hand.fovY(), 500));
  assert.ok(Math.abs(at[0] - -10) < 1e-9 && at[1] === -20, "a tenth of the page to the right brings what is to its left");
  while (w > 24) hand.set(hand.zoom!(hand.get(), 1 / 1.15));
  assert.ok(Math.hypot(at[0] - 40, at[1] - 60) < 1e-6, `home is in the middle by the join (${at})`);
  for (let i = 0; i < 40; i++) hand.set(hand.zoom!(hand.get(), 1.15));
  assert.equal(w, 330, "it ends just past the join going out");
});

test("a camera in space is the same one on a map of the stars about a place: that place is the map's own, and north there is the galaxy's own down (UR5b)", () => {
  const pc: Vec3 = [-6200, 5100, 18];
  const at: Vec3 = [3, -4, 2];
  const perPc = 2.5;
  const f = starMapFrame(pc, perPc, at);
  const back = (v: Vec3) => turnBy(f.axes!, [0, 1, 2].map((i) => (v[i]! - f.home[i]!) / perPc));
  for (const i of [0, 1, 2]) assert.ok(Math.abs(back(at)[i]! - pc[i]!) < 1e-6, "the place stands where the map has it");
  assert.ok(Math.abs(f.m_per_unit - constant("pc") / perPc) < 1);
  const look: Vec3 = [pc[0] / 1e6, pc[1] / 1e6, pc[2] / 1e6];
  const eye: Vec3 = [look[0] + 1e-4, look[1] - 2e-4, look[2] + 3e-4];
  const { cam, lift } = orbitIn(f, { eye, look });
  assert.ok(cam.pitch < 0, "above the disc in the galaxy is below it on the sky's map");
  const [e, l] = [orbitCamEye(cam), orbitCamLook(cam)].map((v) => back([v[0], v[1], v[2] + lift]));
  for (const i of [0, 1, 2]) assert.ok(Math.abs(e![i]! / 1e6 - eye[i]!) < 1e-11 && Math.abs(l![i]! / 1e6 - look[i]!) < 1e-11);
});

test("a picture leaning over still turns the way the hand goes across it (UR5b)", () => {
  const from = { yaw: 0.4, pitch: 0.5, dist: 10, pan: [0, 0] as [number, number] };
  const near = (o: typeof from & { roll?: number }, dx: number) => {
    // Where the point nearest the eye goes across the picture as the camera turns.
    const { f } = camAxes(o);
    const { r } = camAxes(turnCam(o, dx, 0, { pitch: 1.5 }));
    return -(f[0] * r[0] + f[1] * r[1] + f[2] * r[2]);
  };
  assert.ok(near(from, 20) > 0 && near({ ...from, roll: Math.PI }, 20) > 0);
});

test("a system told in axes of its own is the same place as on the star map, and its wheel goes out past the join (UR6)", () => {
  const pc: Vec3 = [-6200, 5100, 18];
  // Axes that are neither the galaxy's nor the sky's: turned a third of the way about the diagonal, x to y to z.
  const axes = [[0, 0, 1], [1, 0, 0], [0, 1, 0]];
  const au10 = 1.5e12;
  const [f, map] = [placeFrame(pc, axes, au10), starMapFrame(pc)];
  const look = pc.map((x) => x / 1e6) as Vec3;
  const eye: Vec3 = [look[0] + 1e-8, look[1], look[2]];
  const [own, out] = [orbitIn(f, { eye, look }), orbitIn(map, { eye, look })];
  assert.ok(Math.hypot(...own.cam.pan, own.lift) * au10 < 1e-3 * constant("pc") * 1e-3, "the system is at its own middle");
  assert.ok(Math.abs((own.cam.dist * au10) / (out.cam.dist * constant("pc")) - 1) < 1e-4, "as far off in both");
  const up = skyUpIn(f);
  assert.ok(turnBy(axes, up).every((x, i) => Math.abs(x - [0, 0, -1][i]!) < 1e-12), "the star map's north is the galaxy's down");
  const fov = 0.8;
  const width = (2 * outEnd("system", f, fov) * Math.tan(fov / 2) * au10) / (1e6 * constant("pc"));
  assert.equal(levelOfWidth("system", width), "local");
});
