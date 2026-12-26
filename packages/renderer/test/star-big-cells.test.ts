// SC1: a star's larger cells, the kernel's supergranule scale. On a red supergiant the scale is wider than the star,
// so a few cells cover it and its face shows them; on the Sun there are thousands, faint and too small to see.
import { test } from "node:test";
import assert from "node:assert/strict";
import { bigCellContrast, BIG_CELL_DT_MAX, BIG_CELLS_LEAST, cellsAcross, churningBigCells } from "../src/star-churn.ts";
import { granuleCount, granuleDeltaT, GRANULE_DT } from "../src/star.ts";
import { drawStarNow } from "../src/star-now.ts";
import type { LiveStar } from "../src/live-star.ts";

const DAY = 86400;
const R_SUN = 6.957e8;
// The kernel's convection for a 20 solar-mass red supergiant at 9 Myr and the Sun (read_activity, 26 Nov).
const rsgConvection = { pressure_scale_height_m: 9.7e9, granule_size_m: 9.7e10, granule_lifetime_s: 96 * DAY, supergranule_size_m: 2.4e12, supergranule_lifetime_s: 24000 * DAY, speed_m_s: 6000, sound_speed_m_s: 6100, granules_across: 23.1, network_cells: 2.69 };
const sunConvection = { pressure_scale_height_m: 1.3e5, granule_size_m: 1.3e6, granule_lifetime_s: 330, supergranule_size_m: 3.25e7, supergranule_lifetime_s: 82600, speed_m_s: 2000, sound_speed_m_s: 8000, granules_across: 1050, network_cells: 5580 };
const star = (radius: number, teff: number, convection: Record<string, number>): LiveStar => ({
  address: "u:test/star:a",
  teff,
  mass: 2e30,
  radius,
  lum: 1e30,
  age_s: 1e15,
  activity: { rotation_period_s: 1e4 * DAY, convection },
  moment: { spot_coverage: 0, xray_w: 1e20 },
  flares: [],
});

test("the large cells' contrast follows their flow: half a per cent on the Sun, several on a red supergiant, capped", () => {
  const sun = bigCellContrast(sunConvection);
  const rsg = bigCellContrast(rsgConvection);
  assert.ok(sun > 0.002 && sun < 0.01, `Sun ${sun}`);
  assert.ok(rsg > 0.03 && rsg <= BIG_CELL_DT_MAX, `red supergiant ${rsg}`);
  assert.equal(bigCellContrast({ supergranule_size_m: 1e12, supergranule_lifetime_s: 1, sound_speed_m_s: 1 }), BIG_CELL_DT_MAX);
  assert.equal(bigCellContrast(null), 0);
});

test("a swollen star is not lit from one side, and its edge fades over its own air", () => {
  // Varrow at its largest (10.205 billion years): few large cells under a granulation nine cells across.
  const r = 1.35e11;
  const s = star(r, 2950, { pressure_scale_height_m: 3.9e9, granule_size_m: 3.1e10, granule_lifetime_s: 2.38e6, supergranule_size_m: 7.7e11, supergranule_lifetime_s: 5.95e8, speed_m_s: 6000, sound_speed_m_s: 4600, granules_across: 8.77, network_cells: 0.386 });
  const n = 128;
  for (const lives of [0.3, 40.6, 900.1, 5000.7]) {
    const face = { width: n, data: new Uint8ClampedArray(n * n * 4) };
    drawStarNow(face, null, s, { t: lives * 2.38e6, clock: 0, span: 0, calm: false, light: "visible", disc: 0.92, seen_px: 600, lat_deg: 10, lon_view_deg: 0, disc_deg: 20, reach_deg: 0 });
    // Each quarter of the disc's inner part: linear enough in red to compare.
    const q = [0, 0, 0, 0];
    const k = [0, 0, 0, 0];
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        const [dx, dy] = [x - 63.5, y - 63.5];
        if (Math.hypot(dx, dy) > 45) continue;
        const i = (dx > 0 ? 1 : 0) + (dy > 0 ? 2 : 0);
        q[i]! += face.data[(y * n + x) * 4]!;
        k[i]!++;
      }
    const m = q.map((v, i) => v / k[i]!);
    assert.ok(Math.min(...m) > 0.75 * Math.max(...m), `quarters ${m.map(Math.round)} at ${lives} lives`);
    // Along a row out through the limb the cover falls over several dots, not in one.
    const row = Array.from({ length: 64 }, (_, i) => face.data[(64 * n + 64 + i) * 4 + 3]!);
    assert.ok(row.filter((a) => a > 20 && a < 235).length >= 2, `edge ${row.slice(50)}`);
    assert.ok(row[63]! < 40, "clear by the square's edge");
  }
});

test("a red supergiant's large cells are few; the count is the kernel's, never fewer than tile a sphere", () => {
  const few = churningBigCells("u:test/star:a", rsgConvection.network_cells, 0, rsgConvection.supergranule_lifetime_s);
  assert.equal(few.n, BIG_CELLS_LEAST);
  assert.ok(few.back!.every((x) => x === 0), "all whole");
  const many = churningBigCells("u:test/star:a", 400, 0, 1000);
  // The last few of the list are part way in: together they hold the ground of the kernel's count.
  const held = many.back!.reduce((a, x) => a + 1 - x / (1.1 * many.spacing), 0);
  assert.ok(Math.abs(held - 400) < 1, `${held} cells' ground among ${many.n}`);
  assert.ok(Math.abs(granuleCount(cellsAcross(400)) - 400) <= 1, "cellsAcross inverts granuleCount");
});

test("a swelling star's cells give way little by little: none drops out in one step", () => {
  // Varrow as a giant goes from seven cells to four between 10.192 and 10.196 billion years.
  const at = Array.from({ length: 600 }, (_, i) => {
    const y = 1 - (2 * (i + 0.5)) / 600;
    const q = Math.sqrt(1 - y * y);
    return [q * Math.cos(i * 2.399963), y, q * Math.sin(i * 2.399963)] as const;
  });
  const face = (count: number) => {
    const g = churningBigCells("u:test/star:a", count, 0, 1e6);
    return at.map((p) => granuleDeltaT(g, 1, ...p) / GRANULE_DT);
  };
  let most = 0;
  let before = face(8);
  for (let count = 7.95; count > 4; count -= 0.05) {
    const now = face(count);
    most = Math.max(most, Math.sqrt(now.reduce((a, v, i) => a + (v - before[i]!) ** 2, 0) / at.length));
    before = now;
  }
  // The pattern's own spread is 1: two unlike patterns are 1.4 apart.
  assert.ok(most < 0.25, `the most the face changed in a twentieth of a cell: ${most}`);
});

/** The spread of the face's brightness over blocks a tenth of the disc wide: the large-scale pattern, not single pixels. */
function coarseSpread(face: { width: number; data: Uint8ClampedArray }): number {
  const n = face.width;
  const block = Math.floor(n / 10);
  const means: number[] = [];
  for (let by = 0; by + block <= n; by += block)
    for (let bx = 0; bx + block <= n; bx += block) {
      let sum = 0;
      let k = 0;
      for (let y = by; y < by + block; y++)
        for (let x = bx; x < bx + block; x++) {
          const o = (y * n + x) * 4;
          const dx = (x - n / 2) / (n * 0.46);
          const dy = (y - n / 2) / (n * 0.46);
          // The middle of the disc only, away from the limb's darkening.
          if (dx * dx + dy * dy > 0.25) continue;
          sum += face.data[o]! + face.data[o + 1]! + face.data[o + 2]!;
          k++;
        }
      if (k === block * block) means.push(sum / k);
    }
  const m = means.reduce((a, b) => a + b, 0) / means.length;
  return Math.sqrt(means.reduce((a, b) => a + (b - m) ** 2, 0) / means.length) / m;
}

test("a red supergiant's face shows a few huge cells; the Sun's middle stays even at the same size", () => {
  const ask = { t: 1e15, clock: DAY, span: DAY / 10, calm: true };
  const face = () => ({ width: 256, data: new Uint8ClampedArray(256 * 256 * 4) });
  const rsg = face();
  drawStarNow(rsg, null, star(1610 * R_SUN, 3200, rsgConvection), ask);
  const sun = face();
  drawStarNow(sun, null, star(R_SUN, 5772, sunConvection), ask);
  const big = coarseSpread(rsg);
  const even = coarseSpread(sun);
  // Absolute, not only a ratio: blocks a tenth of the disc across differ by several per cent on the supergiant.
  assert.ok(big > 0.05, `red supergiant coarse spread ${big}`);
  assert.ok(even < 0.01, `Sun coarse spread ${even}`);
});

test("an age of a running look ahead is the average of all the time it stands for: no mottling, even with motion held still", () => {
  const face = () => ({ width: 256, data: new Uint8ClampedArray(256 * 256 * 4) });
  const s = star(1610 * R_SUN, 3200, rsgConvection);
  const ask = { t: 1e15, clock: 0, span: 0, calm: true };
  const moment = face();
  drawStarNow(moment, null, s, ask);
  const run = face();
  drawStarNow(run, null, s, { ...ask, stands_s: 1e6 * 3.156e7 });
  assert.ok(coarseSpread(moment) > 0.05, "the moment itself keeps its huge cells");
  assert.ok(coarseSpread(run) < 0.015, `a million years of them, only its darkened limb left ${coarseSpread(run)}`);
});
