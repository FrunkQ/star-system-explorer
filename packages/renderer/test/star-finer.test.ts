// A film's star: the stirring inside its granules, and a face as wide as it is shown.
import { test } from "node:test";
import assert from "node:assert/strict";
import { finerCells } from "../src/star-churn.ts";
import { drawStarNow, liveFace } from "../src/star-now.ts";
import type { LiveStar } from "../src/live-star.ts";

const DAY = 86400;
/** A swollen star with some thirty granules across, each ten scale heights wide. */
const giant: LiveStar = {
  address: "sys/giant",
  teff: 3300,
  mass: 1.6e30,
  radius: 1.2e11,
  lum: 1e30,
  age_s: 3.2e17,
  activity: { rotation_period_s: 900 * DAY, convection: { granules_across: 30, granule_size_m: 8e9, granule_lifetime_s: 27 * DAY, pressure_scale_height_m: 8e8 } } as unknown as LiveStar["activity"],
  moment: { cycle_phase: 0.2, spot_coverage: 0, xray_w: 0 },
  flares: [],
};

test("the finer cells halve in width down to a scale height, fainter and shorter lived as they go", () => {
  const f = finerCells("a", 10, 10, 4000, 0, 1000);
  assert.equal(f.length, 3, "a half, a quarter and an eighth of a cell ten scale heights wide");
  // By hand: halving the size takes the contrast down by the cube root of 2, 0.7937.
  assert.ok(Math.abs(f[0]!.share - 0.7937) < 1e-3, `${f[0]!.share}`);
  assert.ok(f[0]!.share > f[1]!.share && f[1]!.share > f[2]!.share);
  assert.equal(finerCells("a", 10, 1.5, 4000, 0, 1000).length, 0, "none smaller than a scale height");
  assert.equal(finerCells("a", 10, 10, 40, 0, 1000).length, 0, "none too small for the picture");
});

test("they are drawn only where a picture may take its time, and the same moment gives the same ones", () => {
  const draw = (fine: boolean) => {
    const face = { width: 512, data: new Uint8ClampedArray(512 * 512 * 4) };
    drawStarNow(face, null, giant, { t: giant.age_s, clock: 0, span: 0, fine });
    return face;
  };
  const [plain, film, again] = [draw(false), draw(true), draw(true)];
  assert.notDeepEqual(film.data, plain.data);
  assert.deepEqual(film.data, again.data);
});

test("a film's face is as wide as its disc is shown, past the widest a moving view draws", () => {
  const at = (fine: boolean) => liveFace(`wide-${fine}`, giant, { px: 900, t: giant.age_s, clock: 0, span: 0, ...(fine ? { fine } : {}) }).face.width;
  assert.ok(at(true) >= 900, `${at(true)}`);
  assert.ok(at(false) < 900, `${at(false)}`);
});
