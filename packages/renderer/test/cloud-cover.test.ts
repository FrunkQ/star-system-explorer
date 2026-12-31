// Cloud cover as a share of the ground (PQ-CL1): the pattern thresholded at a cell's cover leaves that share of the
// ground under cloud, measured at points the threshold was not read from, and the processor's pattern is the GPU's.
import { test } from "node:test";
import assert from "node:assert/strict";
import { BANK_CELLS_DAY, cloudBody, decksAreFor, type CloudDecks, coverAbove, coverDetail, coverSpread, coverFrequency, coverOffsets, coverPattern, coverShare, coverThreshold, COVER_LAYERS, TOP_MIN_PX } from "../src/cloud-cover.ts";
import { deckHeights } from "../src/true-air.ts";
import { NUM } from "../src/ladder-noise.ts";

test("the share of ground under cloud is the kernel's cover", () => {
  // Points over a unit sphere at the frequency of 24 cells a face edge, on another part of the pattern.
  const f = coverFrequency(Math.sqrt((4 * Math.PI) / (6 * 24 * 24)));
  const [off] = coverOffsets("test|earth|0");
  const n = 6000;
  const values: number[] = [];
  for (let i = 0; i < n; i++) {
    const z = 1 - (2 * (i + 0.5)) / n;
    const r = Math.sqrt(1 - z * z);
    const t = i * 2.399963;
    values.push(coverPattern(NUM, [off![0] + f * r * Math.cos(t), off![1] + f * r * Math.sin(t), off![2] + f * z]));
  }
  for (const c of [0.05, 0.2, 0.4, 0.6, 0.8, 0.95]) {
    const q = coverThreshold(c);
    const share = values.filter((v) => v > q).length / n;
    assert.ok(Math.abs(share - c) < 0.03, `cover ${c}: drawn ${share.toFixed(3)}`);
  }
  // Absolute ends: no cover draws no cloud, full cover draws cloud everywhere.
  assert.equal(values.filter((v) => v > coverThreshold(0)).length, 0, "no cover, no cloud");
  assert.equal(values.filter((v) => v > coverThreshold(1)).length, n, "full cover, all cloud");
});

test("the pattern stays within 0..1, has detail below a cell, and differs by layer, world and day", () => {
  let lo = 1;
  let hi = 0;
  for (let i = 0; i < 2000; i++) {
    const v = coverPattern(NUM, [50 + i * 0.137, 60 + i * 0.071, 70 + i * 0.053]);
    lo = Math.min(lo, v);
    hi = Math.max(hi, v);
  }
  assert.ok(lo >= 0 && hi <= 1 && hi - lo > 0.4, `range ${lo}..${hi}`);
  // Two points a twentieth of a cell apart differ: there is structure well below the kernel's cell.
  let diff = 0;
  for (let i = 0; i < 200; i++) diff += Math.abs(coverPattern(NUM, [80 + i * 0.9, 90, 100]) - coverPattern(NUM, [80.05 + i * 0.9, 90, 100]));
  assert.ok(diff / 200 > 0.005, `sub-cell detail ${diff / 200}`);
  const DAY = 86400;
  const a = coverOffsets("s|earth", 100 * DAY);
  assert.equal(a.length, COVER_LAYERS);
  assert.notDeepEqual(a[0], a[1], "each layer its own part of the pattern");
  assert.notDeepEqual(a, coverOffsets("s|mars", 100 * DAY), "another world, another pattern");
  assert.notDeepEqual(a, coverOffsets("s|earth", 101 * DAY), "a new day, a new pattern");
  assert.deepEqual(a, coverOffsets("s|earth", 100 * DAY), "the same day, the same pattern");
});

// FE3i: the banks stood over the same ground every day (their place came from the world's name alone), so a place in a
// bank was overcast on every dry day whatever share its weather gave.
test("over the days a place has the share of cloud its weather gives it, and one day says little of the next", () => {
  const DAY = 86400;
  // A date as the kernel counts it, seconds since the Big Bang.
  const now = 4.35e17;
  const f = coverFrequency(Math.sqrt((4 * Math.PI) / (6 * 24 * 24)));
  const cover = 0.35;
  const t = coverThreshold(cover);
  const days = 300;
  for (const [lat, lon] of [[28.5, -80.6], [-6.97, 65.7], [70, 20]] as const) {
    const rad = Math.PI / 180;
    const d = [Math.cos(lat * rad) * Math.cos(lon * rad), Math.cos(lat * rad) * Math.sin(lon * rad), Math.sin(lat * rad)];
    const shares: number[] = [];
    for (let k = 0; k < days; k++) {
      const [off] = coverOffsets("sol|earth", now + k * DAY);
      let s = 0;
      // The sky within half a weather cell.
      for (let i = 0; i < 27; i++) s += coverPattern(NUM, [d[0]! * f + off![0] + 0.35 * ((i % 3) - 1), d[1]! * f + off![1] + 0.35 * ((Math.floor(i / 3) % 3) - 1), d[2]! * f + off![2] + 0.35 * (Math.floor(i / 9) - 1)]) > t ? 1 / 27 : 0;
      shares.push(s);
    }
    const mean = shares.reduce((a, b) => a + b, 0) / days;
    assert.ok(Math.abs(mean - cover) < 0.06, `at ${lat}, ${lon}: ${mean.toFixed(3)} of the sky over ${days} days`);
    const varOf = shares.reduce((a, b) => a + (b - mean) ** 2, 0) / days;
    assert.ok(varOf > 0.02, `at ${lat}, ${lon} the days differ: variance ${varOf.toFixed(3)}`);
    const next = shares.slice(1).reduce((a, b, i) => a + (b - mean) * (shares[i]! - mean), 0) / (days - 1) / varOf;
    assert.ok(Math.abs(next) < 0.3, `at ${lat}, ${lon} one day against the next: ${next.toFixed(2)}`);
  }
});

test("the banks move on smoothly with the clock and stay in the pattern's own reach", () => {
  const DAY = 86400;
  const now = 4.35e17;
  let square = 0;
  let steps = 0;
  for (let h = 0; h < 24 * 900; h += 7) {
    const [a, b] = [coverOffsets("sol|earth", now, h * 3600), coverOffsets("sol|earth", now, h * 3600 + 60)];
    a.forEach((o, k) => {
      const moved = Math.hypot(...o.map((x, i) => x - b[k]![i]!));
      assert.ok(moved < 0.002, `a minute moves the banks ${moved} cells`);
      square += (moved * (DAY / 60)) ** 2;
      steps++;
      for (const x of o) assert.ok(x >= 40 && x <= 220, `offset ${x}`);
    });
  }
  assert.ok(Math.abs(Math.sqrt(square / steps) - BANK_CELLS_DAY) < 0.1, `${Math.sqrt(square / steps)} cells a day`);
  // Read afresh at a later date, or moved on to it by the clock: the same banks (a date this large holds no seconds).
  const [fresh, moved] = [coverOffsets("sol|earth", now + 5 * DAY), coverOffsets("sol|earth", now, 5 * DAY)];
  fresh.forEach((o, k) => o.forEach((x, i) => assert.ok(Math.abs(x - moved[k]![i]!) < 0.005, `${x} against ${moved[k]![i]}`)));
});

// Render-mining item 2: the pattern drawn no finer than a pixel keeps the kernel's cover at every size on screen, from
// every octave drawn to none (a part-clear veil of the cell's own cover), and keeps it per threshold, not only on
// average. Absolute bounds: within 0.015 of the cover everywhere.
test("cloud drawn no finer than a pixel keeps the kernel's cover at every size", () => {
  const D = { ...NUM, div: (a: number, b: number) => a / b };
  for (const cover of [0.1, 0.3, 0.5, 0.8, 0.95]) {
    const t = coverThreshold(cover);
    for (const px of [100, 8, 3, 1.5, 1, 0.3, 0.05]) {
      let s = 0;
      const N = 4000;
      for (let i = 0; i < N; i++) {
        const d = coverDetail(NUM, [50 + ((i * 0.6180339) % 37), 60 + ((i * 0.4142135) % 29), 70 + ((i * 0.7320508) % 31)], px);
        s += coverShare(D, d.value, d.spread, t, 1e-4, coverAbove);
      }
      assert.ok(Math.abs(s / N - cover) < 0.015, `cover ${cover} at ${px} pixels a cell: drawn ${(s / N).toFixed(3)}`);
    }
  }
  // Every octave drawn at a large size, none lost; none drawn far off, every octave's spread lost.
  const near = coverDetail(NUM, [51, 62, 73], 1000);
  const far = coverDetail(NUM, [51, 62, 73], 0.01);
  assert.equal(near.spread, 0);
  assert.ok(Math.abs(near.value - coverPattern(NUM, [51, 62, 73])) < 1e-12, "near: the full pattern");
  assert.ok(Math.abs(far.value - 0.5) < 1e-12 && Math.abs(far.spread - coverSpread()) < 1e-9 && far.steepLost > 0.999, "far: the mean, all its spread lost");
});

// FE2: an even cover gathers into fields and gaps several cells across. Absolute bounds: over an even 30%, patches two
// cells wide differ in their share by more than 0.13 (one speck a cell, the old pattern, gives 0.07), while the whole
// keeps the 30%.
test("an even cover gathers into cloud fields larger than a cell, and keeps its share", () => {
  const t = coverThreshold(0.3);
  const shares: number[] = [];
  for (let a = 0; a < 24; a++)
    for (let b = 0; b < 24; b++) {
      let n = 0;
      for (let i = 0; i < 12; i++) for (let j = 0; j < 12; j++) if (coverPattern(NUM, [50 + 2 * a + i / 6, 60 + 2 * b + j / 6, 70.5]) > t) n++;
      shares.push(n / 144);
    }
  const mean = shares.reduce((x, y) => x + y, 0) / shares.length;
  const sd = Math.sqrt(shares.reduce((x, y) => x + (y - mean) ** 2, 0) / shares.length);
  assert.ok(Math.abs(mean - 0.3) < 0.04, `mean ${mean.toFixed(3)}`);
  assert.ok(sd > 0.13, `patches differ by ${sd.toFixed(3)}`);
});

// FE2: a cloud is thin at its edge and thick in its core, and its cell still reflects what the kernel says.
test("a cloud's brightness averages the kernel's, at every cover, brightness and size on screen", () => {
  for (const cover of [0.1, 0.4, 0.8, 1])
    for (const r of [0.05, 0.4, 0.8])
      for (const px of [100, 3, 1.2, 0.05]) {
        const t = coverThreshold(cover);
        let s = 0;
        const N = 4000;
        for (let i = 0; i < N; i++) {
          const d = coverDetail(NUM, [50 + ((i * 0.6180339) % 137), 60 + ((i * 0.4142135) % 129), 70 + ((i * 0.7320508) % 131)], px);
          s += coverShare(NUM, d.value, d.spread, t, 1e-4, coverAbove) * r * cloudBody(NUM, r, d.value, d.spread, t, coverAbove);
        }
        assert.ok(Math.abs(s / N - cover * r) < 0.01 + 0.06 * cover * r, `cover ${cover}, reflectance ${r}, ${px} pixels a cell: ${(s / N).toFixed(3)} for ${(cover * r).toFixed(3)}`);
      }
  // Broken cloud's edge is nearly clear and its core brighter than the mean; never brighter than all the light.
  const t = coverThreshold(0.2);
  const at = (v: number, r: number) => r * cloudBody(NUM, r, v, 0, t, coverAbove);
  assert.ok(at(t + 1e-6, 0.5) < 0.2, `edge ${at(t + 1e-6, 0.5)}`);
  assert.ok(at(0.95, 0.5) > 0.65 && at(0.95, 0.9) <= 1, `core ${at(0.95, 0.5)}`);
});

test("each deck's heights are the kernel's, cover-weighted", () => {
  const layer = (cover: number, base: number, top: number) => ({ cloud_cover: cover, cloud_type: "cumulus", condensate: "water", optical_depth: 10, wind_m_s: [0, 0] as [number, number], turbulence: 0, base_m: base, top_m: top });
  const cell = (ls: ReturnType<typeof layer>[]) => ({ lat_deg: 0, lon_deg: 0, layers: ls, precip_kind: "", precip_mm_day: 0, temp_offset_k: 0 });
  const h = deckHeights([cell([layer(0.75, 1000, 3000)]), cell([layer(0.25, 2000, 7000)])] as never, 1).heights!;
  assert.equal(h[0]!.base_m, 1250);
  assert.equal(h[0]!.top_m, 4000);
  assert.deepEqual(deckHeights([cell([layer(0.5, 0, 0)])] as never, 1), {}, "no heights read, none made up");
});

test("the pattern's slope over a pixel is the pattern's own change, not a difference between neighbours (OB1)", () => {
  // A pixel that moves each way by a small step along its own direction: the slope from the octaves' gradients is what
  // the pattern changes by over that step. The groups' warp is followed too, by the places it moves.
  const e = 1e-4;
  const dirs: [number, number, number][] = [[0.6, 0.64, 0.48], [-0.48, 0.6, 0.64]];
  const warped = (q: [number, number, number]) => {
    const at: [number, number, number][] = [];
    coverDetail({ ...NUM, across: (p) => (at.push([...p]), [[0, 0, 0], [0, 0, 0]]) }, q, null);
    return at;
  };
  for (let i = 0; i < 40; i++) {
    const q: [number, number, number] = [51 + ((i * 0.618) % 7), 62 + ((i * 0.414) % 7), 73 + ((i * 0.732) % 7)];
    const moved = (d: [number, number, number], s: number) => q.map((x, k) => x + s * d[k]!) as [number, number, number];
    const ways = dirs.map((d) => [warped(moved(d, e)), warped(moved(d, -e))] as const);
    let n = 0;
    const got = coverDetail({ ...NUM, across: () => {
      const k = n++;
      const step = ways.map(([a, b]) => a[k]!.map((x, j) => (x - b[k]![j]!) / 2) as [number, number, number]);
      return [step[0]!, step[1]!];
    } }, q, null).slope;
    dirs.forEach((d, w) => {
      const want = (coverDetail(NUM, moved(d, e), null).value - coverDetail(NUM, moved(d, -e), null).value) / 2;
      assert.ok(Math.abs(got[w]! - want) < 1e-3 * e + 1e-3 * Math.abs(want), `${got[w]} vs ${want}`);
    });
  }
});

// FE3e: the light on the tops follows no heap under TOP_MIN_PX pixels a wave (strokes, as if engraved), while the cover
// still draws it: at four pixels a cell the slope is that of the cell and the groups alone.
test("a cloud's tops slope only for heaps wide enough to have two sides", () => {
  const over = [[0.25, 0, 0], [0, 0.25, 0]] as const;
  const D = { ...NUM, across: () => over };
  const rms = (px: number) => {
    let s = 0;
    for (let i = 0; i < 2000; i++) {
      const d = coverDetail(D, [50 + ((i * 0.6180339) % 37), 60 + ((i * 0.4142135) % 29), 70 + ((i * 0.7320508) % 31)], px);
      s += d.slope[0] ** 2 + d.slope[1] ** 2;
    }
    return Math.sqrt(s / 2000);
  };
  assert.equal(TOP_MIN_PX, 4);
  // The octave of a cell is gone at 4 pixels a cell and whole at 8; the cover's own octave is whole at both.
  const at = [51.3, 62.1, 73.7] as [number, number, number];
  assert.ok(rms(4) < 0.75 * rms(8), `${rms(4)} against ${rms(8)}`);
  assert.ok(coverDetail(NUM, at, 4).spread < coverDetail(NUM, at, 1).spread, "the cover keeps it");
});

test("decks stand for their own date and not for the day after", () => {
  const d = { banks: { seed: "sol|earth", at_s: 4.35e17 } } as unknown as CloudDecks;
  assert.ok(decksAreFor(d, 4.35e17 + 1800), "half an hour on, the same picture");
  assert.ok(!decksAreFor(d, 4.35e17 + 86400), "a day on, another day's weather");
  assert.ok(!decksAreFor(d, 4.35e17 - 86400), "and a day back");
});
