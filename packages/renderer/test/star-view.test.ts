import { test } from "node:test";
import assert from "node:assert/strict";
import { starView, viewStep, onStep } from "../src/star-view.ts";
import { drawStarNow } from "../src/star-now.ts";
import { ejectionsAt } from "../src/star-events.ts";
import type { LiveStar } from "../src/live-star.ts";
import type { Vec3 } from "../src/frames.ts";

const DAY = 86400;
const sun = (over: Partial<LiveStar> = {}): LiveStar => ({
  address: "sys/star",
  teff: 5772,
  mass: 1.989e30,
  radius: 6.957e8,
  lum: 3.828e26,
  age_s: 1e9,
  activity: { rotation_period_s: 25.4 * DAY, cycle: { period_s: 11 * 365.25 * DAY } },
  moment: { cycle_phase: 0.3, spot_coverage: 0.02, xray_w: 2e20 },
  flares: [],
  ...over,
});
const near = (a: number, b: number, tol = 1e-9) => Math.abs(a - b) < tol;
/** A camera at `eye` (star at the origin) looking at the star, `up` its up. */
const from = (eye: Vec3, up: Vec3) => ({ toEye: eye, camera: { forward: [-eye[0], -eye[1], -eye[2]] as Vec3, up } });

test("the eye's place on a star: its latitude, its longitude round the spin axis, and the pole's lean on the screen", () => {
  const pole: Vec3 = [0, 0, 1];
  // On the equator, along the drawing's x, pole straight up the screen.
  let c = from([10, 0, 0], [0, 0, 1]);
  let v = starView(pole, c.toEye, c.camera);
  assert.ok(near(v.lat_deg, 0) && near(v.lon_deg, 0) && near(v.roll_rad, 0), JSON.stringify(v));
  // A quarter of the way round the star: the longitude moves with the eye.
  c = from([0, 10, 0], [0, 0, 1]);
  v = starView(pole, c.toEye, c.camera);
  assert.ok(near(v.lon_deg, 90) && near(v.lat_deg, 0), JSON.stringify(v));
  c = from([-10, 0, 0], [0, 0, 1]);
  assert.ok(near(starView(pole, c.toEye, c.camera).lon_deg, 180));
  // Up over the north pole, 30 degrees.
  c = from([Math.cos(Math.PI / 6), 0, Math.sin(Math.PI / 6)], [-Math.sin(Math.PI / 6), 0, Math.cos(Math.PI / 6)]);
  v = starView(pole, c.toEye, c.camera);
  assert.ok(near(v.lat_deg, 30) && near(v.roll_rad, 0), JSON.stringify(v));
  // From under the south pole the latitude is negative.
  c = from([1, 0, -1], [0, 0, 1]);
  assert.ok(near(starView(pole, c.toEye, c.camera).lat_deg, -45));
  // Camera rolled so the pole points to the screen's right: the face turns a quarter clockwise.
  c = from([10, 0, 0], [0, -1, 0]);
  v = starView(pole, c.toEye, c.camera);
  assert.ok(near(v.roll_rad, -Math.PI / 2), `${v.roll_rad}`);
});

test("orbiting a star shows its other side: the face from the far side is not the face from the near side", () => {
  const s = sun();
  const draw = (lon_view_deg: number) => {
    const o = { width: 64, data: new Uint8ClampedArray(64 * 64 * 4) };
    drawStarNow(o, null, s, { t: s.age_s, clock: 0, span: 0, calm: true, lat_deg: 0, lon_view_deg });
    return o.data;
  };
  const near0 = draw(0);
  const again = draw(0);
  const far = draw(180);
  assert.deepEqual(near0, again, "the same place draws the same face");
  let differ = 0;
  for (let i = 0; i < near0.length; i += 4) if (near0[i] !== far[i]) differ++;
  assert.ok(differ > 20, `the far side shows other spots (${differ} pixels differ)`);
  // Going round by a whole turn comes back to the same face.
  assert.deepEqual(draw(360), near0);
});

test("an ejection is fixed in space: seen from further round the star, it sits that much less far round", () => {
  const s = sun({ flares: [{ at_s: 1e9, rise_s: 30, decay_s: 300, peak_w: 1e20, energy_j: 3e22, ejection: { speed_m_s: 5e5, mass_kg: 1e12, direction: [0, 1, 0], half_width_rad: 0.5 } }] });
  const a = ejectionsAt(s, 1e9 + 600, 10, false, 0)[0]!;
  const b = ejectionsAt(s, 1e9 + 600, 10, false, 40)[0]!;
  assert.ok(near(a.lon_deg, 90) && near(b.lon_deg, 50), `${a.lon_deg} ${b.lon_deg}`);
});

test("a face is drawn again only when the eye has moved about a pixel at the disc's centre", () => {
  assert.ok(viewStep(512) < viewStep(64), "a bigger face needs finer steps");
  assert.ok(near(onStep(10.3, 0.5), 10.5) && near(onStep(10.2, 0.5), 10));
  // About a pixel: the disc's centre moves R · step (radians) as the eye moves by one step.
  const px = 236;
  assert.ok(near((px / 2) * ((viewStep(px) * Math.PI) / 180), 1, 1e-9));
});
