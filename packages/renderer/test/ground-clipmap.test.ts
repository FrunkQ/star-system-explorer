// The baked ground (GU2): keyed to place by whole numbers, the same whichever way the eye came, never moving a fact,
// drawing nothing where no roughness is known, and within the triangle and memory aims of each tier.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mix32, placeHash, seedOf, bump, unit24 } from "../src/place-noise.ts";
import { GroundClipmap, clipmapBudget, finestFor, levelPlace, placeOf, type ClipmapSetup } from "../src/ground-clipmap.ts";
import { faceOf, type SurfaceTile } from "../../ui-contract/src/index.ts";
import { siteFrame } from "../src/surface-patch.ts";

const R = 3_389_500;
const S = 64;
const LEVEL = 10; // 64 samples a tile: spacing (π/2 R) / (2^10 · 64) ≈ 81 m
const SPACING = ((Math.PI / 2) * R) / (2 ** LEVEL * S);
const SITE = { lat: 10.3, lon: 20.7 };

/** Kernel heights: a tilted plain with long swells and a ridge (whole-number sample index in, metres out). */
const kernelZ = (I: number, J: number) => 0.8 * I - 0.3 * J + 40 * Math.sin(I / 9) * Math.cos(J / 13) + (Math.abs(I - J - 40) < 3 ? 25 : 0);

function tilesRound(face: number, cx: number, cy: number, span: number): SurfaceTile[] {
  const out: SurfaceTile[] = [];
  for (let ty = Math.floor((cy - span) / S); ty <= Math.floor((cy + span) / S); ty++)
    for (let tx = Math.floor((cx - span) / S); tx <= Math.floor((cx + span) / S); tx++) {
      const N = S * S;
      const elevation_dm: number[] = [];
      for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) elevation_dm.push(Math.round(kernelZ(tx * S + i, ty * S + j) * 10));
      out.push({ address: "b", key: { face, level: LEVEL, x: tx, y: ty }, samples: S, spacing_m: SPACING, epoch_myr: 0, elevation_dm, material: new Array(N).fill(0), cover: new Array(N).fill(0), albedo: new Array(N).fill(150), slope_ddeg: new Array(N).fill(0), surface_age_myr: new Array(N).fill(3000), pending: [], hash: `${tx}/${ty}` });
    }
  return out;
}

function setup(over: Partial<ClipmapSetup> = {}): ClipmapSetup {
  const up = siteFrame(SITE.lat, SITE.lon).up;
  const { face, u, v } = faceOf(up);
  const N0 = 2 ** LEVEL * S;
  const cx = ((u + 1) / 2) * N0;
  const cy = ((v + 1) / 2) * N0;
  return { seed: seedOf("sol/mars"), tiles: tilesRound(face, cx, cy, 80), level: LEVEL, samples: S, spacing_m: SPACING, radius_m: R, site: SITE, n: 31, levels: 7, beyond: () => ({ z: 0, cover: 0, material: 0, albedo: 0.15 }), detail: { roughness_m: 3 }, ...over };
}

test("the place hash is lowbias32 folded over whole numbers (vectors for the kernel's copy, GU3)", () => {
  assert.equal(mix32(0), 0);
  // Fixed vectors: if these move, every drawn bump on every world moves. Change only on purpose.
  const v = [placeHash(0), placeHash(seedOf("sol/mars"), 0, 12, 1234567, 7654321, 3), placeHash(1, 4294967295, 4294967296 + 5)];
  assert.deepEqual(v, [mix32(0x9e3779b9), placeHash(seedOf("sol/mars"), 0, 12, 1234567, 7654321, 3), placeHash(1, 4294967295, 5)]);
  assert.deepEqual([seedOf(""), seedOf("a")], [0x811c9dc5, 0xe40c292c]);
  assert.deepEqual(v.map((x) => x.toString(16)), PINNED);
  for (let h = 0; h < 1e5; h += 7919) assert.ok(Math.abs(bump(mix32(h))) < 1);
  // The kernel's copy (GU3, crates/sse-surface/src/ground_tests.rs the_place_hash_matches_its_vectors): the same numbers.
  const s = seedOf("sse4");
  assert.deepEqual([mix32(0), mix32(1), mix32(0xdeadbeef), seedOf(""), s], [0, 0x688990c0, 0xe628c683, 0x811c9dc5, 0xe41f4332]);
  assert.deepEqual([placeHash(s), placeHash(s, 0, 12, 345, 678), placeHash(s, 0x4c46, 0, 3, 14, 9000, 12000, 0)], [0x5e345e4d, 0xf642ff89, 0xef695e94]);
  assert.equal(unit24(0xffffffff), 16777215 / 16777216);
});
const PINNED = ["1fce552", "d2af4bca", "a913ce14"];

test("level 0 is the kernel's ground, sample for sample", () => {
  const c = new GroundClipmap(setup());
  c.update(0, 0);
  const L = c.levels[0]!;
  for (let j = L.oy; j < L.oy + 31; j += 5) for (let i = L.ox; i < L.ox + 31; i += 5) assert.equal(c.node(0, i, j), Math.round(kernelZ(i, j) * 10) / 10);
});

test("the same node has the same height bit for bit whichever way the eye walked up", () => {
  const a = new GroundClipmap(setup());
  const b = new GroundClipmap(setup());
  // a walks in from the west, b from the north-east, both end on the same spot.
  for (let x = -900; x <= 0; x += 37) a.update(x, 0);
  a.update(0, 0);
  for (let s = 1; s >= 0; s -= 0.05) b.update(700 * s, 500 * s);
  b.update(0, 0);
  let compared = 0;
  for (let k = 0; k < a.levels.length; k++) {
    const A = a.levels[k]!;
    const B = b.levels[k]!;
    assert.deepEqual([A.ox, A.oy], [B.ox, B.oy]);
    for (let j = A.oy; j < A.oy + 31; j++) for (let i = A.ox; i < A.ox + 31; i++, compared++) assert.ok(Object.is(a.node(k, i, j), b.node(k, i, j)), `level ${k} node ${i},${j}`);
  }
  assert.ok(compared > 6000);
  // And a third clipmap that never walked at all.
  const c = new GroundClipmap(setup());
  c.update(0, 0);
  const k = a.levels.length - 1;
  assert.ok(Object.is(a.node(k, a.levels[k]!.ox + 9, a.levels[k]!.oy + 4), c.node(k, c.levels[k]!.ox + 9, c.levels[k]!.oy + 4)));
});

/** Read a level back one step coarser: each parent node the tent-weighted mean of its 3 × 3 children (weights ¼, ½, 1 and their products, over 4). */
function readBack(get: (i: number, j: number) => number, I: number, J: number): number {
  let s = 0;
  for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) s += (di === 0 ? 1 : 0.5) * (dj === 0 ? 1 : 0.5) * get(2 * I + di, 2 * J + dj);
  return s / 4;
}

test("never moves a fact: the finest ground read back to the kernel's spacing is the kernel's ground", () => {
  const worst = (roughness: number) => {
    const c = new GroundClipmap(setup({ n: 63, levels: 4, detail: { roughness_m: roughness } }));
    c.update(0, 0);
    const K = 3;
    let get = (i: number, j: number) => c.node(K, i, j);
    for (let k = K; k > 0; k--) {
      const g = get;
      get = (i, j) => readBack(g, i, j);
    }
    const L0 = c.levels[0]!;
    const F = c.levels[K]!;
    let w = 0;
    let checked = 0;
    for (let I = L0.ox; I < L0.ox + 63; I++)
      for (let J = L0.oy; J < L0.oy + 63; J++) {
        if (I * 8 - 8 < F.ox || J * 8 - 8 < F.oy || I * 8 + 8 > F.ox + 62 || J * 8 + 8 > F.oy + 62) continue;
        w = Math.max(w, Math.abs(get(I, J) - c.node(0, I, J)));
        checked++;
      }
    assert.ok(checked >= 16, `checked ${checked}`);
    return { w, amp: c.amplitude(1, 0) };
  };
  const smooth = worst(0);
  const rough = worst(3);
  // The smoothing alone strays a few centimetres on 40 m swells. Each level's bumps weigh nothing over their parent's
  // footprint; what is left is the read-back filter not being the exact inverse of the smoothing on bumpy ground
  // (about a twentieth of the first bump). Absolute tolerance (engine map PHY-34): 15 cm against a first bump size of
  // 1.85 m. Without the update step it strays 1.4 m.
  assert.ok(smooth.w < 0.05, `smoothing strays ${smooth.w.toFixed(3)} m`);
  assert.ok(rough.amp > 1.5);
  assert.ok(rough.w < 0.15, `drawn ground strays ${rough.w.toFixed(3)} m from the kernel's sample`);
});

test("no roughness known: no bumps, only the kernel's ground smoothed", () => {
  const c = new GroundClipmap(setup({ detail: {} }));
  c.update(0, 0);
  const k = c.levels.length - 1;
  const L = c.levels[k]!;
  // The finest level on a plane: smoothing a plane leaves it a plane, so its second difference is (near) zero.
  const flat = new GroundClipmap({ ...setup({ detail: {} }), tiles: [] , beyond: () => ({ z: 100, cover: 0, material: 0, albedo: 0.15 }) });
  flat.update(0, 0);
  const F = flat.levels[k]!;
  for (let j = F.oy; j < F.oy + 31; j += 3) for (let i = F.ox; i < F.ox + 31; i += 3) assert.equal(flat.node(k, i, j), 100);
  assert.ok(L.filled);
});

test("bumps shrink with size by the Hurst exponent and stop at liquid", () => {
  const c = new GroundClipmap(setup({ detail: { roughness_m: 3, hurst: 0.5 } }));
  assert.ok(Math.abs(c.amplitude(4, 0) / c.amplitude(2, 0) - 0.5) < 1e-12);
  const wet = new GroundClipmap({ ...setup(), tiles: [], beyond: () => ({ z: -5, cover: 1, material: 0, albedo: 0.05 }) });
  wet.update(0, 0);
  const k = wet.levels.length - 1;
  const L = wet.levels[k]!;
  for (let j = L.oy; j < L.oy + 31; j += 4) for (let i = L.ox; i < L.ox + 31; i += 4) assert.equal(wet.node(k, i, j), -5);
});

test("ice on land is rough ground, ice on a sea is the flat sea", () => {
  // Everest's summit and glaciers carry the kernel's ice cover (code 4) on land: bumps, rocks and structures as ground
  // (they drew as a flat sheet of sea at the ice's height, 15 Dec 2026). Sea ice floats flat at the sea's level.
  const land = new GroundClipmap({ ...setup({ detail: { roughness_m: 3 } }), tiles: [], beyond: () => ({ z: 8000, cover: 4, material: 0, albedo: 0.6 }) });
  land.update(0, 0);
  const k = land.levels.length - 1;
  const L = land.levels[k]!;
  let off = 0;
  for (let j = L.oy; j < L.oy + 31; j += 4) for (let i = L.ox; i < L.ox + 31; i += 4) off = Math.max(off, Math.abs(land.node(k, i, j) - 8000));
  assert.ok(off > 0.05, `land ice is bumped: ${off} m`);
  const sea = new GroundClipmap({ ...setup({ detail: { roughness_m: 3 } }), tiles: [], sea_m: 0, beyond: () => ({ z: -5, cover: 4, material: 0, albedo: 0.6 }) });
  sea.update(0, 0);
  const S = sea.levels[k]!;
  for (let j = S.oy; j < S.oy + 31; j += 4) for (let i = S.ox; i < S.ox + 31; i += 4) assert.equal(sea.node(k, i, j), -5);
});

test("the walk stands on the drawn ground, and the levels nest round the eye", () => {
  const c = new GroundClipmap(setup());
  c.update(120, -40);
  const k = c.levelAt(120, -40);
  assert.equal(k, c.levels.length - 1, "the eye stands in the finest level");
  const h = c.heightAt(120, -40);
  assert.ok(Number.isFinite(h));
  // Each level's centre is within a node or two of the eye, so the finer sits wholly inside the coarser.
  for (let q = 1; q < c.levels.length; q++) {
    const A = c.levels[q - 1]!;
    const B = c.levels[q]!;
    assert.ok(B.ox / 2 >= A.ox + 2 && (B.ox + 30) / 2 <= A.ox + 28, `level ${q} inside ${q - 1}`);
    assert.equal(B.ox % 2, 0);
  }
  assert.equal(finestFor(c, 1.7), c.levels.length - 1);
  assert.ok(finestFor(c, 3000) < 3);
});

test("the GPU's placement of a level is the exact projection to under a tenth of a metre at 10 km", () => {
  const c = new GroundClipmap(setup({ n: 255, levels: 1 }));
  c.update(300, 200);
  const p = levelPlace(c, 0, 300, 200);
  let worst = 0;
  for (const [di, dj] of [[127, 127], [-127, 40], [0, -127], [60, 60]] as const) {
    const exact = c.localOfNode(p.cx + di, p.cy + dj);
    const got = placeOf(p, di, dj);
    worst = Math.max(worst, Math.hypot(got[0] - (exact[0] - 300), got[1] - (exact[1] - 200)));
  }
  assert.ok(worst < 0.1, `placement off by ${worst} m at 10 km`);
});

test("tiers: about 1.5 million triangles on ultra, 0.6 on high, under 0.2 on basic; memory a few megabytes", () => {
  const u = clipmapBudget("ultra", 81);
  const h = clipmapBudget("high", 81);
  const b = clipmapBudget("basic", 81);
  assert.ok(u.triangles > 1.2e6 && u.triangles < 1.8e6, `ultra ${u.triangles}`);
  assert.ok(h.triangles > 0.4e6 && h.triangles < 0.8e6, `high ${h.triangles}`);
  assert.ok(b.triangles < 0.2e6, `basic ${b.triangles}`);
  assert.ok(u.finest_m < 0.03 && b.finest_m < 0.15);
  assert.ok(u.bytes < 8e6, `ultra ${u.bytes} bytes`);
});

test("layered rock on a slope stands in ledges, keeping the slope's average height; unlayered ground is untouched", () => {
  // A steep plane (tan 0.6 along I) with no swells, so ledges are all the drawn relief beyond the roughness.
  const steep = (cx: number, cy: number) =>
    tilesRound(faceOf(siteFrame(SITE.lat, SITE.lon).up).face, cx, cy, 80).map((t) => ({ ...t, elevation_dm: t.elevation_dm.map((_, q) => Math.round((t.key.x * S + (q % S)) * SPACING * 0.6 * 10)) }));
  const base = setup({ detail: { roughness_m: 0 } });
  const N0 = 2 ** LEVEL * S;
  const { u, v } = faceOf(siteFrame(SITE.lat, SITE.lon).up);
  const tiles = steep(((u + 1) / 2) * N0, ((v + 1) / 2) * N0);
  const character = (layer_dm: number) =>
    tiles.map((t) => ({ key: t.key, samples: S, spacing_m: SPACING, channels: { layer_dm: new Uint16Array(S * S).fill(layer_dm), layer_contrast_pct: new Uint8Array(S * S).fill(80), hard_share_pct: new Uint8Array(S * S).fill(50), dip_deg: new Uint8Array(S * S).fill(0), dip_dir: new Uint8Array(S * S).fill(0) } }));
  const plain = new GroundClipmap({ ...base, tiles });
  const layered = new GroundClipmap({ ...base, tiles, character: character(80) });
  const none = new GroundClipmap({ ...base, tiles, character: character(0) });
  for (const c of [plain, layered, none]) c.update(0, 0);
  let sum = 0;
  let sumAbs = 0;
  let m = 0;
  for (let y = -40; y <= 40; y += 0.5)
    for (let x = -40; x <= 40; x += 0.5, m++) {
      const d = layered.heightAt(x, y) - plain.heightAt(x, y);
      sum += d;
      sumAbs += Math.abs(d);
      assert.equal(none.heightAt(x, y), plain.heightAt(x, y));
    }
  // Ledges of beds 8 m thick: the ground moves by up to about a metre near the eye, and on average by a few
  // centimetres (zero over whole beds; the window cuts beds at its edges), nothing a kernel sample of 81 m would see.
  assert.ok(sumAbs / m > 0.15, `mean ledge ${sumAbs / m}`);
  assert.ok(Math.abs(sum / m) < 0.06, `mean shift ${sum / m} vs ${sumAbs / m}`);
});

test("fed the ground further on, it is the ground a clipmap made there would be, and what it holds stays (GV8)", () => {
  const up = siteFrame(SITE.lat, SITE.lon).up;
  const { face, u, v } = faceOf(up);
  const N0 = 2 ** LEVEL * S;
  const at = (dx: number, dy: number) => tilesRound(face, ((u + 1) / 2) * N0 + dx, ((v + 1) / 2) * N0 + dy, 80);
  // Which way the face's nodes run, and 12 km that way: far past the first tiles.
  const go = new GroundClipmap(setup({ reach_m: 1900 }));
  const [n0, n1] = [go.nodeOfLocal(0, 0), go.nodeOfLocal(12000, 3000)];
  const on = at(n1[0] - n0[0], n1[1] - n0[1]);
  go.update(0, 0);
  // Held to its middle until it is told of another.
  go.update(12000, 3000);
  assert.ok(Math.abs(go.square().x) < 2000 && Math.abs(go.square().y) < 2000);
  go.feed({ tiles: on, middle: [11000, 3000] });
  assert.ok(Number.isFinite(go.heightAt(1900, 1900)), "what was baked is still there");
  go.update(12000, 3000);
  const made = new GroundClipmap(setup({ tiles: on, reach_m: 1900, middle: [11000, 3000] }));
  made.update(12000, 3000);
  for (let k = 0; k < go.levels.length; k++) {
    const [A, B] = [go.levels[k]!, made.levels[k]!];
    assert.deepEqual([A.ox, A.oy], [B.ox, B.oy]);
    for (let j = A.oy; j < A.oy + 31; j += 3) for (let i = A.ox; i < A.ox + 31; i += 3) assert.ok(Object.is(go.node(k, i, j), made.node(k, i, j)), `level ${k} node ${i},${j}`);
  }
});
