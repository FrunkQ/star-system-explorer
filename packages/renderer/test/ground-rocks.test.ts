// Rocks on the baked ground (GU5): placed by a whole-number draw from the kernel's rock law, covering the kernel's
// share to within chance, laid on what is drawn and walked on (never on the chain of levels), the same whichever way
// the eye came, none where the kernel says none, under a liquid or in an opening.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mix32, low32, seedOf, unit24 } from "../src/place-noise.ts";
import { GroundClipmap, GROUND_MARCH, rockRoundness, type ClipmapSetup } from "../src/ground-clipmap.ts";
import { cellAside, CELL_HI, CELL_LO, ROCK_MIN_M, ROCK_SALT, coveredShare, golombekQ, PEBBLE_MIN_M, pebbleClasses, rockAt, rockProfile, rockShareAbove, rocksIn, rocksPerCell, stampWeight, type RockGround } from "../src/ground-rocks.ts";
import type { GroundCharacterTile } from "../src/ground-landforms.ts";
import type { InstancedMesh } from "three";
import { createRocksGpu, ROCK_FOOT } from "../src/gpu-rocks.ts";
import { NONE16 } from "../src/ground-landforms.ts";
import { faceOf, type SurfaceTile } from "../../ui-contract/src/index.ts";
import { siteFrame } from "../src/surface-patch.ts";

const R = 3_389_500;
const S = 64;
const LEVEL = 10;
const SPACING = ((Math.PI / 2) * R) / (2 ** LEVEL * S);
const SITE = { lat: 10.3, lon: 20.7 };
const kernelZ = (I: number, J: number) => 0.2 * I - 0.1 * J;

function tilesRound(face: number, cx: number, cy: number, span: number, cover = 0): SurfaceTile[] {
  const out: SurfaceTile[] = [];
  for (let ty = Math.floor((cy - span) / S); ty <= Math.floor((cy + span) / S); ty++)
    for (let tx = Math.floor((cx - span) / S); tx <= Math.floor((cx + span) / S); tx++) {
      const N = S * S;
      const elevation_dm: number[] = [];
      for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) elevation_dm.push(Math.round(kernelZ(tx * S + i, ty * S + j) * 10));
      out.push({ address: "b", key: { face, level: LEVEL, x: tx, y: ty }, samples: S, spacing_m: SPACING, epoch_myr: 0, elevation_dm, material: new Array(N).fill(0), cover: new Array(N).fill(cover), albedo: new Array(N).fill(150), slope_ddeg: new Array(N).fill(0), surface_age_myr: new Array(N).fill(3000), pending: [], hash: `${tx}/${ty}` });
    }
  return out;
}

function setup(over: Partial<ClipmapSetup> = {}, cover = 0): ClipmapSetup {
  const up = siteFrame(SITE.lat, SITE.lon).up;
  const { face, u, v } = faceOf(up);
  const N0 = 2 ** LEVEL * S;
  return { seed: seedOf("sol/mars"), tiles: tilesRound(face, ((u + 1) / 2) * N0, ((v + 1) / 2) * N0, 80, cover), level: LEVEL, samples: S, spacing_m: SPACING, radius_m: R, site: SITE, n: 31, levels: 12, beyond: () => ({ z: 0, cover: 0, material: 0, albedo: 0.15 }), detail: { roughness_m: 0 }, ...over };
}

/** Ground character with every sample's rock share (thousandths) and largest block (cm). */
function rocky(s: ClipmapSetup, share_pm: number, max_cm: number): GroundCharacterTile[] {
  return s.tiles.map((t) => ({ key: t.key, samples: S, spacing_m: SPACING, channels: { roughness_mm: new Uint16Array(S * S).fill(0), hurst_pct: new Uint8Array(S * S).fill(70), rock_share_pm: new Uint16Array(S * S).fill(share_pm), rock_max_cm: new Uint16Array(S * S).fill(max_cm) } }));
}

test("the size law is the kernel's (Golombek and Rapp 1997, as ground.rs)", () => {
  assert.equal(golombekQ(0.2), 1.79 + 0.152 / 0.2);
  assert.ok(Math.abs(rockShareAbove(0.2, 0) - 0.2) < 1e-15);
  // The kernel's largest block is where the share above falls to 1e-4 (ground.json rocks.top_share).
  const top = Math.log(0.2 / 1e-4) / golombekQ(0.2);
  assert.ok(Math.abs(rockShareAbove(0.2, top) - 1e-4) < 1e-12);
  assert.equal(rocksPerCell({ share: 0, max_m: 3, roundness: 0 }, 1), 0);
  assert.equal(rocksPerCell({ share: 0.2, max_m: 0.04, roundness: 0 }, 1), 0, "every rock under the grain size: none");
});

test("a rock is a pure function of whole numbers: body, face, class, cell", () => {
  const g = (): RockGround => ({ share: 0.3, max_m: 2, roundness: 0.5 });
  const seed = seedOf("sol/mars");
  const a = rockAt(seed, 2, 14, 123456, -789, 0.4, g);
  const b = rockAt(seed, 2, 14, 123456, -789, 0.4, g);
  assert.deepEqual(a, b);
  // The keep draw is lowbias32 folded over (seed, salt, face, class, i, j): the vector the kernel's copy (GU9) tests.
  let h = mix32((mix32((seed ^ 0x9e3779b9) >>> 0) ^ ROCK_SALT) >>> 0);
  for (const k of [2, 14, low32(123456), low32(-789)]) h = mix32((h ^ k) >>> 0);
  const lambda = rocksPerCell(g(), 0.4);
  assert.equal(a !== null, unit24(h) < lambda);
  // Its size lies in its class, its footprint is a disc of its counted width, and it sits in or beside its cell.
  let seen = 0;
  for (let i = 0; i < 4000; i++) {
    const r = rockAt(seed, 2, 14, i, 7, 0.4, g);
    if (!r) continue;
    seen++;
    assert.ok(r.d >= Math.max(ROCK_MIN_M, 0.4 * CELL_LO) - 1e-12 && r.d <= 0.4 * CELL_HI + 1e-12);
    assert.ok(Math.abs(r.a * r.b - r.d * r.d) < 1e-12);
    assert.ok(Math.abs(r.px * 2 ** 14 - i) <= 0.5 && Math.abs(r.py * 2 ** 14 - 7) <= 0.5);
    assert.ok(Math.abs(r.cos * r.cos + r.sin * r.sin - 1) < 1e-15);
    assert.equal(rockProfile(r, 0, 0), r.h);
    assert.equal(rockProfile(r, r.a / 2, 0), 0);
  }
  assert.ok(seen > 0.5 * lambda * 4000 && seen < 1.5 * lambda * 4000, `${seen} rocks for ${lambda * 4000} expected`);
});

test("the scatter covers the kernel's share between the grain size and the largest block, to within chance", () => {
  // Absolute check (not only a ratio): a 20 % rock share with blocks to 1.5 m, over 40 × 40 m.
  const k = 0.2;
  const g = (): RockGround => ({ share: k, max_m: 1.5, roundness: 0.5 });
  const sp = 10;
  const classes = [];
  for (let c = 0; c < 12; c++) if ((sp / 2 ** c) * CELL_HI > ROCK_MIN_M) classes.push(c);
  const rocks = rocksIn(seedOf("sol/mars"), 0, classes, sp, 1000, 1000, 1004, 1004, g);
  const got = coveredShare(rocks, sp, 1000, 1000, 1004, 1004);
  const want = rockShareAbove(k, ROCK_MIN_M) - rockShareAbove(k, 1.5);
  assert.ok(Math.abs(got - want) < 0.015, `covered ${got.toFixed(4)} against the law's ${want.toFixed(4)}`);
  assert.ok(want > 0.15);
});

test("rocks are laid on what is drawn and walked on, never on the chain of levels, and stand at their height", () => {
  const s = setup();
  const plain = new GroundClipmap(s);
  const with_ = new GroundClipmap({ ...s, character: rocky(s, 250, 200) });
  plain.update(0, 0);
  with_.update(0, 0);
  assert.ok(with_.rockClasses.length > 3);
  assert.ok(plain.levels.every((L, k) => L.h.every((x, q) => Object.is(x, with_.levels[k]!.h[q]))), "the bake never reads a rock");
  // The finest level is lifted where rocks stand; nowhere is it lowered.
  const fine = with_.levels[11]!;
  const lifted = fine.lf.filter((x) => x > 0).length;
  assert.ok(lifted > 20, `${lifted} nodes under rocks`);
  assert.ok(fine.lf.every((x) => x >= 0));
  // A rock near the eye shows at its own height above the ground it sits on.
  const near = with_.rocksNear(0, 0, 50, 0.1);
  assert.ok(near.length > 0);
  const r = near[0]!;
  const lift = with_.heightAt(r.x, r.y) - plain.heightAt(r.x, r.y);
  assert.ok(Math.abs(lift - r.rock.h * stampWeight(r.rock.d, with_.spacing(with_.levelAt(r.x, r.y)))) < 0.25 * r.rock.h + 0.01, `lift ${lift} for a rock ${r.rock.h} m high`);
});

test("rocks are the same bit for bit whichever way the eye walked up", () => {
  const s = setup();
  const ch = rocky(s, 300, 300);
  const a = new GroundClipmap({ ...s, character: ch });
  const b = new GroundClipmap({ ...s, character: ch });
  for (let x = -60; x <= 0; x += 2.3) a.update(x, 0);
  for (let t = 1; t >= 0; t -= 0.05) b.update(30 * t, 40 * t);
  a.update(0, 0);
  b.update(0, 0);
  let drawn = 0;
  for (let k = 0; k < a.levels.length; k++)
    for (let q = 0; q < 31 * 31; q++) {
      assert.ok(Object.is(a.levels[k]!.lf[q], b.levels[k]!.lf[q]), `level ${k} node ${q}`);
      if (a.levels[k]!.lf[q] !== 0) drawn++;
    }
  assert.ok(drawn > 100, `${drawn}`);
});

test("no rocks where the kernel says none, under a liquid, or in an opening cut into the ground", () => {
  const s = setup();
  const none = new GroundClipmap({ ...s, character: rocky(s, 0, 0) });
  none.update(0, 0);
  assert.equal(none.rockClasses.length, 0);
  assert.ok(none.levels.every((L) => L.lf.every((x) => x === 0)));
  const unknown = new GroundClipmap({ ...s, character: rocky(s, NONE16, NONE16) });
  unknown.update(0, 0);
  assert.equal(unknown.rockClasses.length, 0);
  const wet = new GroundClipmap({ ...setup({}, 1), character: rocky(s, 300, 300), sea_m: 1e4 });
  wet.update(0, 0);
  assert.ok(wet.levels.every((L) => L.lf.every((x) => x === 0)), "the sea bed is drawn smooth");
  const cut = { boxes: [[-50, -50, 50, 50] as const], at: (x: number, y: number) => (Math.abs(x) < 50 && Math.abs(y) < 50 ? 5 : 0) };
  const holed = new GroundClipmap({ ...s, character: rocky(s, 300, 300), cut });
  holed.update(0, 0);
  assert.ok(holed.rocksNear(0, 0, 1000, 0.1).every((r) => Math.abs(r.x) >= 50 || Math.abs(r.y) >= 50));
});

test("rocks are drawn as shapes only on the higher tiers; their shape follows age and slope", () => {
  assert.equal(GROUND_MARCH.basic.rocks, 0);
  assert.ok(GROUND_MARCH.high.rocks > 0 && GROUND_MARCH.ultra.rocks > GROUND_MARCH.high.rocks);
  assert.equal(rockRoundness(0, 0), 0);
  assert.equal(rockRoundness(12, 0), 1);
  assert.equal(rockRoundness(12, 35), 0);
  assert.ok(rockRoundness(6, 10) > 0.3 && rockRoundness(6, 10) < 0.4);
});

test("pinned vectors of the rock draw (the kernel's mirror, plug-in ground.rocks.golombek, must match these)", () => {
  // If these move, every rock on every world moves, and kept rocks no longer match their draw. Change only on purpose.
  const g = (): RockGround => ({ share: 0.3, max_m: 2, roundness: 0.5 });
  const seed = seedOf("sol/mars");
  const got = [0, 1, 2, 3].map((n) => rockAt(seed, 2, 14, 123450 + n, -789, 0.4, g));
  const brief = got.map((r) => (r ? [r.i, r.d.toFixed(12), r.a.toFixed(12), r.h.toFixed(12), r.cos.toFixed(12), r.sin.toFixed(12), r.p, r.shape] : null));
  assert.deepEqual(brief.slice(0, 3), [
    [123450, "0.075987819831", "0.077383327618", "0.033042828529", "-0.970142500145", "0.242535625036", 2, 11],
    [123451, "0.074589244525", "0.082541262092", "0.034512093804", "0.000000000000", "1.000000000000", 6, 3],
    [123452, "0.068240928650", "0.070310676698", "0.029154337369", "-0.242535625036", "0.970142500145", 2, 11],
  ]);
});

test("a cell looks up to half a sample aside for its ground, as the kernel's copy does", () => {
  assert.deepEqual([cellAside(1, 2, 1201, 80), cellAside(1, 2, 1202, 80), cellAside(0, 0, 5, 6), cellAside(3, 9, 123456, 789)], [[-2, -2], [-2, 1], [0, 0], [-69, -229]]);
  // Rocks lie on one half of the ground only: across the line between, their number falls off evenly, never at a step.
  const g = (px: number): RockGround | null => (Math.round(px) <= 1000 ? { share: 0.3, max_m: 2, roundness: 0.5 } : null);
  const c = 8;
  const count = (from: number, to: number) => {
    let n = 0;
    for (let i = Math.round(from * 2 ** c); i < to * 2 ** c; i++) for (let j = 0; j < 400; j++) if (rockAt(7, 0, c, i, j, 0.4, (px) => g(px))) n++;
    return n;
  };
  const at = [count(999.75, 1000), count(1000.25, 1000.5), count(1000.5, 1000.75), count(1001, 1001.25)];
  assert.ok(at[0]! > at[1]! && at[1]! > at[2]! && at[2]! > at[0]! * 0.2 && at[3] === 0, `${at}`);
});

test("the kernel's character read coarser than the tiles (as Land reads it) still reaches every node", () => {
  const s = setup();
  const coarse: GroundCharacterTile[] = s.tiles.map((t) => ({ key: t.key, samples: S / 8, spacing_m: SPACING * 8, channels: { rock_share_pm: new Uint16Array((S / 8) ** 2).fill(200), rock_max_cm: new Uint16Array((S / 8) ** 2).fill(150), roughness_mm: new Uint16Array((S / 8) ** 2).fill(700), hurst_pct: new Uint8Array((S / 8) ** 2).fill(80) } }));
  const c = new GroundClipmap({ ...s, character: coarse });
  c.update(0, 0);
  assert.ok(c.rockShare.every((x) => Math.abs(x - 0.2) < 1e-6), `every node has the kernel share: ${[...new Set(c.rockShare)]}`);
  assert.ok(c.hurstPct.every((x) => x === 80));
  assert.ok(c.rocksNear(0, 0, 100).length > 0);
});

test("a jet's sweep takes the small stones and leaves the big ones, fewer farther out; a pit takes them all (LB1)", () => {
  const s = setup();
  const c = new GroundClipmap({ ...s, character: rocky(s, 250, 200) });
  c.update(0, 0);
  const far = (r: { x: number; y: number }) => Math.hypot(r.x, r.y);
  const was = c.rocksNear(0, 0, 1e6, 0.1, 400);
  const middle: [number, number] = [SITE.lat, SITE.lon];
  const swept = { line: [middle], half_width_m: 0, side_m: 20, change: { by_m: -0.05 }, sweeps: { stone_m: 0.6, out_m: 6, bared_m: 30 } };
  c.setWorks([swept]);
  const now = c.rocksNear(0, 0, 1e6, 0.1, 400);
  const key = (r: { rock: { c: number; i: number; j: number } }) => `${r.rock.c}/${r.rock.i}/${r.rock.j}`;
  const left = new Set(now.map(key));
  const limit = (m: number) => (m <= 6 ? 0.6 : (0.6 * 36) / (m * m));
  for (const r of was) if (Math.abs(r.rock.d - limit(far(r))) > 1e-3) assert.equal(left.has(key(r)), r.rock.d > limit(far(r)), `${r.rock.d} m wide, ${far(r)} m out`);
  assert.ok(was.some((r) => far(r) < 6 && !left.has(key(r))) && was.some((r) => far(r) < 12 && left.has(key(r))));
  c.setWorks([{ line: [middle], half_width_m: 5, side_m: 1, change: { by_m: -0.4 } }]);
  assert.ok(c.rocksNear(0, 0, 1e6, 0.1, 400).every((r) => far(r) > 5));
  c.setWorks([]);
  assert.deepEqual(c.rocksNear(0, 0, 1e6, 0.1, 400).map(key), was.map(key), "taken away, the stones are back");
  // What stands high enough to foul a lander there is found, and swept ground has none of the small.
  const tall = Math.max(...was.filter((r) => far(r) < 8).map((r) => r.rock.h));
  assert.ok(c.boulderAt(0, 0, 8, 0.1) >= tall - 1e-9);
  assert.equal(c.boulderAt(0, 0, 8, 1.2), 0);
});

test("a machine so slow that each frame places one step says so until every rock is down, pebbles too", (t) => {
  let clock = 0;
  t.mock.method(performance, "now", () => (clock += 10));
  const s = setup();
  const c = new GroundClipmap({ ...s, character: rocky(s, 250, 200) });
  c.update(0, 0);
  const none = {} as never;
  const gpu = createRocksGpu(none, 400, none, none);
  const high = c.heightAt(0, 0) + 2;
  for (const z of [high, high - 1.9]) {
    const place = () => gpu.place(c, [0, 0, z], [0.6, 0, 0.8], true);
    for (let i = 0; i < 20000 && (i === 0 || gpu.busy); i++) place();
    assert.ok(!gpu.busy, "it comes to an end");
    const done = gpu.version;
    for (let i = 0; i < 200; i++) place();
    assert.equal(gpu.version, done, "nothing was left to place");
  }
});

test("rocks are placed over frames, the old ones kept until the new are ready, and end at the same rocks", () => {
  const s = setup();
  const c = new GroundClipmap({ ...s, character: rocky(s, 250, 200) });
  c.update(0, 0);
  const cap = 400;
  const none = {} as never;
  const gpu = createRocksGpu(none, cap, none, none);
  const eye: [number, number, number] = [0, 0, c.heightAt(0, 0) + 2];
  const sun: [number, number, number] = [0.6, 0, 0.8];
  let n = 0;
  for (let i = 0; i < 5000 && (i === 0 || gpu.busy); i++) n = gpu.place(c, eye, sun, true);
  assert.ok(!gpu.busy, "it comes to an end");
  assert.equal(n, cap, "as many as the tier draws");
  // The nearest for their size are the ones drawn: each drawn rock stands where the clipmap says one does.
  const at = new Set([...c.rockClasses, ...c.pebbleClasses].flatMap((k) => c.rocksNearIn(k, 0, 0, PEBBLE_MIN_M, 240, 2)).map((r) => `${Math.fround(r.x)},${Math.fround(r.y)}`));
  const drawn = () => gpu.group.children.flatMap((m) => Array.from({ length: (m as InstancedMesh).count }, (_, i) => [...(m as InstancedMesh).instanceMatrix.array.slice(i * 16 + 12, i * 16 + 14)].join(",")));
  assert.equal(drawn().length, cap);
  assert.ok(drawn().every((p) => at.has(p)));
  assert.equal(new Set(drawn()).size, cap, "none twice");
  // Nothing moves and nothing is sent while the eye stands still.
  const v = gpu.version;
  gpu.place(c, eye, sun, true);
  assert.equal(gpu.version, v);
  // From a hand's width up the pebbles are there; back up, they give their places to the boulders again.
  const small = () => gpu.group.children.flatMap((m) => Array.from({ length: (m as InstancedMesh).count }, (_, i) => (m as InstancedMesh).instanceMatrix.array.slice(i * 16, i * 16 + 3))).filter((a) => 2 * Math.hypot(...a) < 0.04).length;
  assert.equal(small(), 0);
  const settle = (at: [number, number, number]) => { for (let i = 0; i < 5000 && (i === 0 || gpu.busy); i++) gpu.place(c, at, sun, true); };
  settle([0, 0, eye[2] - 1.9]);
  assert.ok(small() > 0, "pebbles by the hand");
  settle(eye);
  assert.equal(small(), 0);
  gpu.dispose();
});

test("pebbles follow the rocks' law down to 3 mm, one class a halving, none of them a class the kernel names", () => {
  const sp = 25;
  const g: RockGround = { share: 0.2, max_m: 2, roundness: 0.5 };
  const classes = pebbleClasses(sp);
  for (const c of classes) assert.ok((sp / 2 ** c) * CELL_HI <= ROCK_MIN_M);
  const c = classes[1]!;
  const cell = sp / 2 ** c;
  const side = 200;
  const rocks = [];
  for (let i = 0; i < side; i++) for (let j = 0; j < side; j++) { const r = rockAt(7, 2, c, i, j, cell, () => g); if (r) rocks.push(r); }
  const got = rocks.reduce((a, r) => a + (Math.PI / 4) * r.a * r.b, 0) / (side * cell) ** 2;
  const want = rockShareAbove(0.2, cell * CELL_LO) - rockShareAbove(0.2, cell * CELL_HI);
  assert.ok(Math.abs(got / want - 1) < 0.1, `${got} against ${want}`);
  assert.ok(rocks.every((r) => r.d >= PEBBLE_MIN_M && r.d <= ROCK_MIN_M));
});

test("an eye over a stone is measured from its top, and from the ground beside it (an eye 4 mm up is never inside one)", () => {
  const s = setup();
  const c = new GroundClipmap({ ...s, character: rocky(s, 250, 200) });
  c.update(0, 0);
  const r = c.rocksNear(0, 0, 50, 0.3, 400)[0]!;
  assert.ok(c.rockTop(r.x, r.y, 1) >= r.z + r.rock.h - 1e-6);
  assert.ok(c.rockTop(r.x, r.y, 1.25) >= r.z + 1.25 * r.rock.h - 1e-6);
  const own = (x: number, y: number) => c.rocksIn(...c.nodeOfLocal(x, y), ...c.nodeOfLocal(x, y), [...c.rockClasses, ...c.pebbleClasses]).length;
  assert.ok(own(r.x, r.y) > 0);
  let bare = 0;
  for (let i = 0; i < 200; i++) if (Number.isNaN(c.rockTop(i * 0.11, i * 0.07, 1))) bare++;
  assert.ok(bare > 60 && bare < 200, `${bare} of 200 points bare`);
});

test("on a slope the ground's own bump never stands out over the upright rock drawn there, and the rock's foot reaches the ground", () => {
  const s = setup();
  const tiles = s.tiles.map((t) => ({ ...t, elevation_dm: t.elevation_dm.map((z) => z * 150) }));
  const c = new GroundClipmap({ ...s, tiles, n: 255, character: rocky(s, 60, 400) });
  c.update(0, 0);
  const near = c.rocksNear(0, 0, 4000).filter((r) => stampWeight(r.rock.d, c.spacing(c.levelAt(r.x, r.y))) === 1);
  assert.ok(near.length > 10, `${near.length}`);
  // The ground over the shape at the edges all round, and under its foot, as shares of the rock's height.
  const [out, under]: [number[], number[]] = [[], []];
  for (const r of near) {
    let [most, least] = [-9, 9];
    for (let t = 0; t < 2 * Math.PI; t += 0.4) {
      const [a, b] = [(0.8 * Math.cos(t) * r.rock.a) / 2, (0.8 * Math.sin(t) * r.rock.b) / 2];
      const over = (c.heightAt(r.x + r.rock.cos * a - r.rock.sin * b, r.y + r.rock.sin * a + r.rock.cos * b) - r.z) / r.rock.h;
      most = Math.max(most, over - rockProfile(r.rock, a, b) / r.rock.h);
      least = Math.min(least, over);
    }
    out.push(most);
    under.push(least);
  }
  const middle = (x: number[]) => x.sort((p, q) => p - q)[x.length >> 1]!;
  assert.ok(middle(out) < 0.05, `the ground over the rock: ${middle(out)}`);
  assert.ok(under.sort((p, q) => p - q)[Math.floor(under.length * 0.02)]! > -ROCK_FOOT, `the ground under the foot: ${under[0]}`);
});

test("where rocks lie over each other the ground stands no higher than the highest of them", () => {
  const s = setup();
  const c = new GroundClipmap({ ...s, n: 255, character: rocky(s, 400, 400) });
  c.update(0, 0);
  const near = c.rocksNear(0, 0, 4000).filter((r) => stampWeight(r.rock.d, c.spacing(c.levelAt(r.x, r.y))) === 1);
  let shared = 0;
  for (const r of near) {
    const tops = near.map((o) => [o.z, rockProfile(o.rock, o.rock.cos * (r.x - o.x) + o.rock.sin * (r.y - o.y), -o.rock.sin * (r.x - o.x) + o.rock.cos * (r.y - o.y))] as const).filter(([, up]) => up > 0);
    if (tops.length > 1) shared++;
    const top = Math.max(...tops.map(([z, up]) => z + up));
    assert.ok(c.heightAt(r.x, r.y) < top + 0.1 * r.rock.h + 0.01, `${c.heightAt(r.x, r.y) - top} m over a rock ${r.rock.h} m high`);
  }
  assert.ok(shared > 10, `${shared} rocks lie over another`);
});
