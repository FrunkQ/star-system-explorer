import { test } from "node:test";
import assert from "node:assert/strict";
import { composeFaces, directionFace, faceDirection, faceSize, faceWords, laidBytes, levelFor, reliefNormal, sampleFaces, texelAngle, tilesFacing, TILE_SAMPLES, withFiner, patchLevel, tilesNear, patchFor, PATCH_TILES, composePatch, facesAt, patchDirection } from "../src/texture-ladder.ts";
import { faceOf, topHeight, waterDepth, type SurfaceTile } from "../../ui-contract/src/index.ts";

/** A tile filled from a height function of direction (metres), sea below `sea`. */
function tile(face: number, level: number, x: number, y: number, h: (d: [number, number, number]) => number, s = 8, sea = -Infinity): SurfaceTile {
  const n = s * (1 << level);
  const elevation_dm: number[] = [];
  const cover: number[] = [];
  for (let j = 0; j < s; j++) {
    for (let i = 0; i < s; i++) {
      const d = faceDirection(face, -1 + (2 * (x * s + i + 0.5)) / n, -1 + (2 * (y * s + j + 0.5)) / n);
      const e = h(d);
      elevation_dm.push(Math.round(e * 10));
      cover.push(e < sea ? 1 : 0);
    }
  }
  return { address: "t", key: { face, level, x, y }, samples: s, spacing_m: 1e5, epoch_myr: 0, elevation_dm, material: new Array(s * s).fill(0), cover, albedo: new Array(s * s).fill(300), slope_ddeg: [], surface_age_myr: [], pending: [], hash: `${face}${level}${x}${y}` };
}
const globe = (h: (d: [number, number, number]) => number, s = 8) => [0, 1, 2, 3, 4, 5].map((f) => tile(f, 0, 0, 0, h, s));

test("face size: one texel to a screen pixel, a power of two inside the tier's range", () => {
  assert.equal(faceSize(10, "gpu-basic"), 64);
  assert.equal(faceSize(400, "gpu-basic"), 512);
  assert.equal(faceSize(5000, "gpu-basic"), 512);
  assert.equal(faceSize(5000, "gpu-high"), 2048);
  assert.equal(faceSize(5000, "still"), 4096);
  assert.equal(faceSize(500, "canvas"), 0);
  assert.equal(levelFor(32, 32), 0);
  assert.equal(levelFor(64, 32), 1);
  assert.equal(levelFor(512, 32), 4);
  assert.equal(levelFor(512), 1);
  assert.equal(levelFor(1000, TILE_SAMPLES), 2);
});

test("the cube map is the kernel's: faceDirection and directionFace invert each other and agree with ui-contract", () => {
  for (let f = 0; f < 6; f++) {
    for (const [u, v] of [[0, 0], [0.5, -0.3], [-0.9, 0.9]] as const) {
      const d = faceDirection(f, u, v);
      const back = directionFace(d);
      assert.equal(back.face, f);
      assert.ok(Math.abs(back.u - u) < 1e-12 && Math.abs(back.v - v) < 1e-12);
      const k = faceOf(d);
      assert.equal(k.face, f);
      assert.ok(Math.abs(k.u - u) < 1e-12 && Math.abs(k.v - v) < 1e-12);
    }
  }
});

test("tiles facing the viewer: nearest the middle first, the far side left out", () => {
  const t = tilesFacing([1, 0, 0], 1, 100);
  assert.deepEqual(t.slice(0, 4).map((k) => k.face), [0, 0, 0, 0]);
  assert.ok(t.every((k) => k.face !== 1));
  assert.equal(tilesFacing([0, 0, 1], 2, 5).length, 5);
});

test("compose: deeper tiles laid over coarser ones, the gaps keep the coarse read", () => {
  const h = (d: number[]) => 1000 * d[0]!;
  const tiles = [...globe(h), tile(0, 1, 1, 1, () => 5000)];
  const c = composeFaces(tiles);
  assert.equal(c.faces[0]!.n, 16);
  assert.equal(c.faces[1]!.n, 8);
  assert.equal(c.faces[0]!.level, 1);
  // The level-1 tile covers u, v > 0 on face 0.
  assert.equal(sampleFaces(c, faceDirection(0, 0.5, 0.5))!.height_m, 5000);
  assert.ok(Math.abs(sampleFaces(c, faceDirection(0, -0.5, -0.5))!.height_m - 1000 * faceDirection(0, -0.5, -0.5)[0]) < 60);
  assert.notEqual(composeFaces(globe(h)).signature, c.signature);
  assert.equal(composeFaces([]).faces.every((f) => f === null), true);
});

test("compose: a coarse tile under finer ones is spread smoothly between its samples, not in blocks", () => {
  // A step in height across face 0's level-0 tile, then a level-1 tile elsewhere so the face is composed at 16.
  const h = (d: number[]) => (d[1]! > 0 ? 2000 : 0);
  const c = composeFaces([...globe(h), tile(0, 1, 1, 1, () => 5000)]);
  const f = c.faces[0]!;
  assert.equal(f.n, 16);
  // Along a row of the coarse lower half, across the step at u = 0: values pass through between (500, 1500) rather
  // than jumping 0 → 2000 between two blocks of two texels.
  const heights = Array.from({ length: 8 }, (_, i) => f.height_m[2 * 16 + 4 + i]!);
  assert.ok(heights.some((x) => x > 100 && x < 1900), `row ${heights}`);
  assert.equal(new Set(heights.map((x) => Math.round(x))).size >= 4, true, `row ${heights}`);
});

test("sampling is continuous across a cube edge and matches the tiles' heights", () => {
  const h = (d: number[]) => 3000 * d[0]! + 2000 * d[2]!;
  const c = composeFaces(globe(h, 32));
  for (let k = 0; k < 200; k++) {
    const a = Math.sin(k * 1.7);
    const b = Math.cos(k * 0.9);
    const d = [a, b, Math.sin(k * 0.3)];
    const l = Math.hypot(d[0]!, d[1]!, d[2]!);
    const u = [d[0]! / l, d[1]! / l, d[2]! / l] as [number, number, number];
    assert.ok(Math.abs(sampleFaces(c, u)!.height_m - h(u)) < 250, `at ${u}`);
  }
});

test("a slope that crosses an edge of the cube is as steep on the edge as beside it, so no line is drawn there", () => {
  // One even slope over the edge between faces 0 and 2, and over the corner they share with face 4.
  const R = 1e6;
  const h = (d: readonly number[]) => 40000 * (d[1]! - d[0]!);
  const c = composeFaces(globe(h, 32));
  const tiltAt = (d: readonly number[], step: number) => {
    const n = reliefNormal(c, d, R, step);
    return Math.hypot(n[0] - d[0]!, n[1] - d[1]!, n[2] - d[2]!);
  };
  for (const v of [-0.6, 0.1, 0.5]) {
    const beside = tiltAt(faceDirection(0, 0.8, v), texelAngle(256));
    // The picture is drawn eight times finer than the ground was read: this is where the step on the edge showed.
    for (const u of [0.96, 0.99, 0.999, 1]) for (const f of [faceDirection(0, u, v), faceDirection(2, -u, v)]) assert.ok(Math.abs(tiltAt(f, texelAngle(256)) / beside - 1) < 0.3, `${u}, ${v}: ${tiltAt(f, texelAngle(256))} beside ${beside}`);
  }
  // Reading goes on without a step over an edge and round a corner, and the shares add up to one.
  for (const [u, v] of [[1, 0.3], [1, 1], [0.99, 1]] as const) {
    const d = faceDirection(0, u, v);
    const at = facesAt(d, () => 32)!;
    assert.ok(Math.abs(at.reduce((s, f) => s + f.w, 0) - 1) < 1e-12);
    for (const e of [[1e-7, 0, 0], [0, 1e-7, 0], [0, 0, 1e-7]] as const) assert.ok(Math.abs(sampleFaces(c, d)!.height_m - sampleFaces(c, [d[0] + e[0], d[1] + e[1], d[2] + e[2]])!.height_m) < 0.1, `${u}, ${v}`);
  }
  // The finer square laid over the globe reads by the same rule.
  const p = composePatch(globe(h, 32), faceDirection(0, 1, 0.1), R, 64, 0.1)!;
  const tilts = Array.from({ length: 64 * 64 }, (_, i) => {
    const d = patchDirection(p, -p.half + (((i % 64) + 0.5) * 2 * p.half) / 64, -p.half + ((Math.floor(i / 64) + 0.5) * 2 * p.half) / 64);
    return Math.hypot(...[0, 1, 2].map((k) => p.normal[i * 3 + k]! - d[k]!));
  });
  const mid = [...tilts].sort((a, b) => a - b)[2048]!;
  assert.ok(Math.max(...tilts) < mid * 1.3, `${Math.max(...tilts)} against ${mid}`);
});

test("relief normal: flat ground points straight up, a slope tilts it downhill by the true angle", () => {
  const R = 1e6;
  const flat = composeFaces(globe(() => 0, 32));
  const d: [number, number, number] = faceDirection(0, 0.1, 0.2);
  const n0 = reliefNormal(flat, d, R, texelAngle(32));
  assert.ok(Math.abs(n0[0] * d[0] + n0[1] * d[1] + n0[2] * d[2] - 1) < 1e-12);
  // Height rising with z: slope dh/ds = 50000 m over a radian of arc at the equator, so tan(tilt) = 0.05.
  const ramp = composeFaces(globe((p) => 50000 * Math.asin(p[2]), 64));
  const e: [number, number, number] = [1, 0, 0];
  const n = reliefNormal(ramp, e, R, texelAngle(64));
  const tilt = Math.atan2(-n[2], n[0]);
  assert.ok(Math.abs(tilt - Math.atan(0.05)) < 0.002, `tilt ${tilt}`);
  // Seas are flat whatever the sea floor does.
  const sea = composeFaces([0, 1, 2, 3, 4, 5].map((f) => tile(f, 0, 0, 0, (p) => -4000 + 3000 * p[2], 32, 0)));
  const ns = reliefNormal(sea, e, R, texelAngle(32));
  assert.ok(Math.abs(ns[0] - 1) < 1e-12);
});

test("the HUD's words name the finest ground read", () => {
  const c = composeFaces(globe(() => 0, 32));
  assert.equal(faceWords(c, 6.371e6), "Ground read to 313 km.");
  assert.equal(faceWords(composeFaces([]), 1), "");
});

test("finer tiles laid over a kept surface: recomposed once, never doubled; a painted face is left alone", () => {
  const base = { width: 1, faces: composeFaces(globe(() => 0)) };
  const fine = [tile(0, 1, 1, 1, () => 5000)];
  const t = withFiner(base, fine);
  assert.equal(t.width, 1);
  assert.equal(t.faces!.faces[0]!.level, 1);
  assert.equal(sampleFaces(t.faces!, faceDirection(0, 0.5, 0.5))!.height_m, 5000);
  assert.equal(withFiner(t, fine), t);
  const painted = { width: 1 };
  assert.equal(withFiner(painted, fine), painted);
});

test("the deep patch: its level from metres a pixel, its tiles round the point, over a cube edge too", () => {
  const R = 6.371e6;
  // Level 0 spacing on Earth is about 39 km (256 samples); at 100 m a pixel a sample every 200 m is level 8 (153 m).
  assert.equal(patchLevel(100, R), 8);
  assert.equal(patchLevel(100, R, TILE_SAMPLES, 7), 7);
  assert.equal(patchLevel(100, R, 32), 11);
  assert.equal(patchLevel(1e6, R), 0);
  assert.equal(patchFor({ toward: [1, 0, 0], m_per_px: 5e4 }, R).keys.length, 0);
  const mid = tilesNear([1, 0.0001, 0.0001], 8);
  assert.equal(mid.length, PATCH_TILES);
  assert.deepEqual(mid[0], { face: 0, level: 8, x: 128, y: 128 });
  assert.ok(mid.every((k) => k.face === 0 && Math.abs(k.x - 128) <= 2 && Math.abs(k.y - 128) <= 2));
  // On the edge between face 0 (+x) and face 2 (+y): both faces' tiles.
  const edge = tilesNear([1, 1, 0.001], 6);
  assert.ok(edge.some((k) => k.face === 0) && edge.some((k) => k.face === 2));
  const p = patchFor({ toward: [0, 0, 1], m_per_px: 100 }, R);
  assert.equal(p.level, 8);
  assert.equal(p.keys[0]!.face, 4);
});

test("the deep patch picture: the tiles' colour and heights about the centre, relief by the true slope, gaps left clear", async () => {
  const { composePatch, samplePatch, patchDirection } = await import("../src/texture-ladder.ts");
  const R = 1e6;
  const L = 5;
  const toward = faceDirection(0, 0.01, -0.02);
  // A ramp rising 0.05 m a metre eastward along the patch frame, on the tiles round the point.
  const keys = tilesNear(toward, L, 9);
  const probe = composePatch([tile(0, L, keys[0]!.x, keys[0]!.y, () => 0, 16)], toward, R, 64)!;
  const east = probe.east;
  const h = (d: number[]) => 0.05 * R * (d[0]! * east[0] + d[1]! * east[1] + d[2]! * east[2]);
  const tiles = keys.map((k) => tile(k.face, k.level, k.x, k.y, h, 16));
  const p = composePatch(tiles, toward, R, 64)!;
  assert.equal(p.level, L);
  const mid = samplePatch(p, toward)!;
  assert.equal(mid.rgba[3], 255);
  // The normal leans west by atan(0.05) against the ramp.
  const tilt = Math.acos(mid.normal[0] * toward[0] + mid.normal[1] * toward[1] + mid.normal[2] * toward[2]);
  assert.ok(Math.abs(tilt - Math.atan(0.05)) < 0.002, `tilt ${tilt}`);
  assert.ok(mid.normal[0] * east[0] + mid.normal[1] * east[1] + mid.normal[2] * east[2] < 0);
  // Outside the patch nothing; with one tile only, the far corners are gaps.
  assert.equal(samplePatch(p, [-toward[0], -toward[1], -toward[2]]), null);
  const one = composePatch(tiles.slice(0, 1), toward, R, 64)!;
  const corner = patchDirection(one, -one.half * 0.95, -one.half * 0.95);
  const far = patchDirection(one, one.half * 0.95, one.half * 0.95);
  assert.ok(samplePatch(one, corner)!.rgba[3] === 0 || samplePatch(one, far)!.rgba[3] === 0);
  assert.equal(composePatch([], toward, R), null);
});

test("PQ7: a change of bare ground is drawn as a crisp rough edge, and every sample keeps its own colour", () => {
  // A face of 16 × 16 samples, basalt (material 0) left of the middle and regolith (material 2) right, composed at
  // four texels a sample.
  const s = 16;
  const t = tile(0, 0, 0, 0, () => 0, s);
  t.material = Array.from({ length: s * s }, (_, k) => (k % s < s / 2 ? 0 : 2));
  // A finer tile in a far corner makes the face picture four texels a sample.
  const c = composeFaces([t, tile(0, 2, 3, 3, () => 0, s)]);
  const f = c.faces[0]!;
  const at = (col: number, row: number) => [...f.rgba.slice((row * f.n + col) * 4, (row * f.n + col) * 4 + 3)].join(",");
  const left = at(0, 0);
  const right = at(f.n - 1, 0);
  assert.notEqual(left, right);
  const edges = new Set<number>();
  assert.equal(f.n, 4 * s);
  for (let row = 0; row < f.n / 2; row++) {
    let edge = -1;
    for (let col = 0; col < f.n; col++) {
      const v = at(col, row);
      // Crisp: no blend of the two between them.
      assert.ok(v === left || v === right, `row ${row} col ${col}: ${v} is a blur of ${left} and ${right}`);
      if (edge < 0 && v === right) edge = col;
    }
    edges.add(edge);
  }
  // Rough: the edge wanders from row to row rather than running straight down a column.
  assert.ok(edges.size >= 3, `edge columns ${[...edges]}`);
});

test("L7i: a lake up on high ground lies flat at its own level, not as a pit down to the sea, and has its own depth", () => {
  // Ground at 4,000 m with a bed 50 m under it on one half, filled to the brim; a shallow sea beside for comparison.
  const g = globe(() => 4000, 16);
  const t = g[0]!;
  const lake = new Array(256).fill(0);
  for (let k = 0; k < 256; k++) if (k % 16 < 8) ((t.elevation_dm as number[])[k] = 39_500, (t.cover as number[])[k] = 1, (lake[k] = 500));
  t.lake_dm = lake;
  const f = composeFaces(g).faces[0]!;
  assert.ok(f.rgba.some((x, i) => i % 4 === 3 && x === 255) && f.rgba.some((x, i) => i % 4 === 3 && x === 0));
  const [lo, hi] = [Math.min(...f.height_m), Math.max(...f.height_m)];
  assert.ok(lo > 3999.9 && hi < 4000.1, `${lo} to ${hi} m`);
  assert.equal(waterDepth(t, 0), 50);
  const sea = tile(0, 0, 0, 0, () => -200, 4, 0);
  assert.equal(waterDepth(sea, 0), 200);
  assert.equal(topHeight(sea, 0), 0);
});

test("MEM1: a picture holds its tiles as laid, not the kernel's, and goes back to its first ground as if never sharpened", () => {
  const h = (p: readonly number[]) => 1000 * p[2]!;
  const quarters = [0, 1, 2, 3].map((q) => tile(0, 1, q & 1, q >> 1, () => 5000));
  const base = composeFaces(globe(h));
  const fine = withFiner({ faces: base }, quarters).faces!;
  assert.ok(fine.tiles.every((t) => !("elevation_dm" in t) && !("albedo" in t)));
  // Six at level 0 (one hidden, kept to go back to) and four finer: 8 bytes a sample.
  assert.equal(laidBytes(fine.tiles), 10 * 8 * fine.tiles[0]!.n ** 2);
  const back = composeFaces(fine.tiles.filter((t) => t.key.level === 0));
  assert.equal(back.signature, base.signature);
  assert.equal(back.radius_m, base.radius_m);
  assert.deepEqual(back.faces.map((f) => [...f!.rgba]), base.faces.map((f) => [...f!.rgba]));
  // Laid tiles put over a face read afresh give the picture the kernel's gave.
  const again = withFiner({ faces: composeFaces(globe(h)) }, fine.tiles.filter((t) => t.key.level === 1)).faces!;
  assert.deepEqual([...again.faces[0]!.rgba], [...fine.faces[0]!.rgba]);
});
