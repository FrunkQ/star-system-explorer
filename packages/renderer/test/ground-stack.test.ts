// DN1: the stack of fact levels between the globe and the fact floor (ground-stack.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import { AHEAD_HALF_TILES, AHEAD_TILES, aheadPlan, finestLevel, levelCentre, levelSpacing, onSquare, squareHalf, stackPlan, STACK_HALF_TILES, STACK_LEVELS, STACK_TOP, wantedAt } from "../src/ground-stack.ts";
import { groundAhead } from "../src/close-up.ts";
import { composePatch, composePatchSteps, directionFace, faceDirection, samplePatch, type TileKey } from "../src/texture-ladder.ts";
import { sampleColour, type SurfaceTile } from "../../ui-contract/src/index.ts";

const R = 3.39e6;
const S = 256;
const toward: [number, number, number] = [0.6, 0.48, 0.64];
const norm = (v: number[]): [number, number, number] => {
  const l = Math.hypot(v[0]!, v[1]!, v[2]!);
  return [v[0]! / l, v[1]! / l, v[2]! / l];
};

test("the live levels slide with height: coarse to fine, at most six, none above level 3, never past the cap", () => {
  let lastFinest = 0;
  // From 5,000 km to 50 m, looking straight down with a 1,000-pixel screen and a 45° lens (m a pixel ≈ height / 1,200).
  for (let h = 5e6; h >= 50; h /= 2) {
    const plan = stackPlan({ toward, m_per_px: h / 1200 }, R, S, 8);
    const ls = plan.map((l) => l.level);
    assert.ok(ls.length <= STACK_LEVELS);
    assert.ok(ls.every((l, i) => l >= STACK_TOP && l <= 8 && (i === 0 || l === ls[i - 1]! + 1)), `h ${h}: ${ls}`);
    const finest = ls.at(-1) ?? 0;
    assert.ok(finest >= lastFinest, "finer as the eye comes down");
    lastFinest = finest;
    for (const l of plan) assert.ok(l.keys.length >= 1 && l.keys.length <= 4);
  }
  assert.equal(lastFinest, 8, "the floor reached near the ground");
  // The crossings are high (3.1a): on Mars the first fact level begins about one radius up, and the floor's 80 m
  // spacing is wanted from about 100 km up.
  assert.equal(stackPlan({ toward, m_per_px: 12e6 / 1200 }, R, S, 8).length, 0, "12,000 km: the globe alone");
  assert.ok(stackPlan({ toward, m_per_px: 3.4e6 / 1200 }, R, S, 8).length > 0, "one radius up: the stack has begun");
  assert.equal(finestLevel(100e3 / 1200, R, S, 8), 8, "100 km: the floor wanted");
  assert.ok(levelSpacing(8, R, S) > 75 && levelSpacing(8, R, S) < 90, "level 8 on Mars is the 80 m floor");
});

test("a level's centre stays put until the eye has moved a quarter tile at its level", () => {
  const L = 6;
  const a = levelCentre(toward, L);
  const tile = Math.PI / 2 / 2 ** L;
  // A nudge of a twentieth of a tile keeps the centre, wherever it lands in the snap cell (most of the time).
  let kept = 0;
  for (let k = 0; k < 20; k++) {
    const d = norm([toward[0] + (k * tile) / 400, toward[1], toward[2]]);
    if (levelCentre(d, L).id === a.id) kept++;
  }
  assert.ok(kept >= 15, `kept ${kept} of 20`);
  const far = norm([toward[0] + tile, toward[1], toward[2]]);
  assert.notEqual(levelCentre(far, L).id, a.id);
  // The point is always within an eighth of a tile of its level's centre (plus the equiangular stretch).
  for (let k = 0; k < 50; k++) {
    const d = norm([toward[0] + Math.sin(k) * 0.2, toward[1] + Math.cos(k * 1.3) * 0.2, toward[2]]);
    const c = levelCentre(d, L).centre;
    const ang = Math.acos(Math.min(1, c[0] * d[0] + c[1] * d[1] + c[2] * d[2]));
    assert.ok(ang < 0.2 * tile, `${ang / tile} tiles`);
  }
});

const tileOf = (k: TileKey): SurfaceTile =>
  ({
    key: { ...k },
    samples: S,
    spacing_m: levelSpacing(k.level, R, S),
    hash: `${k.face}/${k.level}/${k.x}/${k.y}`,
    // Height and colour vary sample by sample, keyed to the tile, so a picture laid from the wrong place shows.
    elevation_dm: Array.from({ length: S * S }, (_, i) => ((i * 7 + k.x * 13 + k.y * 17) % 997) * 10),
    cover: new Array(S * S).fill(0),
    material: Array.from({ length: S * S }, (_, i) => (i + k.x + k.y) % 3),
    albedo: Array.from({ length: S * S }, (_, i) => 150 + ((i * 3 + k.x) % 300)),
  }) as unknown as SurfaceTile;

test("each live level is covered round the eye by the tiles it reads, and shows the kernel's own sample colours", () => {
  const plan = stackPlan({ toward, m_per_px: 30 }, R, S, 8);
  assert.ok(plan.length >= 4);
  for (const l of plan) {
    const tiles = l.keys.map(tileOf);
    const p = composePatch(tiles, l.centre, R, 128, STACK_HALF_TILES, l)!;
    assert.equal(p.level, l.level);
    // Read round the eye out to 0.3 of a tile each way: inside the picture and on a read tile.
    const tile = Math.PI / 2 / 2 ** l.level;
    const f = directionFace(toward);
    for (const [du, dv] of [[0, 0], [0.3, 0], [-0.3, 0], [0, 0.3], [0, -0.3], [0.3, 0.3], [-0.3, -0.3]] as const) {
      const d = faceDirection(f.face, f.u + (du * tile) / (Math.PI / 4), f.v + (dv * tile) / (Math.PI / 4));
      const s = samplePatch(p, d);
      assert.ok(s && s.rgba[3] === 255, `level ${l.level} at (${du}, ${dv}): read`);
    }
    // At a sample's centre the texel is that sample's colour (a 256 square of 256-sample tiles: one texel a sample).
    const q = composePatch(tiles, l.centre, R, S, STACK_HALF_TILES, l)!;
    const t = tiles[0]!;
    const n = 1 << l.level;
    let checked = 0;
    for (const [i, j] of [[40, 40], [128, 128], [200, 31]] as const) {
      const d = faceDirection(t.key.face, -1 + (2 * (t.key.x + (i + 0.5) / S)) / n, -1 + (2 * (t.key.y + (j + 0.5) / S)) / n);
      const s = samplePatch(q, d);
      if (!s || !s.rgba[3]) continue;
      const want = sampleColour(t, j * S + i, 1);
      for (let c = 0; c < 3; c++) assert.ok(Math.abs(s.rgba[c]! - want[c]!) <= 40, `level ${l.level} sample (${i}, ${j}) channel ${c}: ${s.rgba[c]} vs ${want[c]}`);
      checked++;
    }
    assert.ok(checked >= 1);
  }
});

test("a level laid in steps is the same picture as laid at once, and yields every row", () => {
  const l = stackPlan({ toward, m_per_px: 30 }, R, S, 8).at(-1)!;
  const tiles = l.keys.map(tileOf);
  const once = composePatch(tiles, l.centre, R, 64, STACK_HALF_TILES, l)!;
  const steps = composePatchSteps(tiles, l.centre, R, 64, STACK_HALF_TILES, l);
  let yields = 0;
  let r = steps.next();
  while (!r.done) ((yields += 1), (r = steps.next()));
  assert.ok(yields >= 64, `${yields} yields`);
  assert.deepEqual(r.value!.rgba, once.rgba);
  assert.deepEqual(r.value!.normal, once.normal);
});

test("DN2: the speed cap gives up one level for each doubling of speed, and none at rest", async () => {
  const { speedCap, tilesWanted, aimAhead } = await import("../src/ground-stack.ts");
  assert.equal(speedCap(0, R, S, 3.5), 30, "at rest: no cap");
  assert.equal(speedCap(1000, R, S, null), 30, "nothing measured yet: no cap");
  const a = speedCap(2000, R, S, 3.5);
  const b = speedCap(4000, R, S, 3.5);
  const c = speedCap(8000, R, S, 3.5);
  assert.equal(a - b, 1);
  assert.equal(b - c, 1);
  // Orbital speed on Mars (3.4 km/s) at the cloud's measured 3.5 tiles a second keeps the 80 m floor (level 8), as the
  // speed tests found; fifteen times that (a fast free camera) does not.
  assert.ok(speedCap(3400, R, S, 3.5) >= 8);
  assert.ok(speedCap(50000, R, S, 3.5) <= 5);
  // The rule is speed over spacing: the same tiles a second at twice the speed and twice the spacing.
  assert.ok(Math.abs(tilesWanted(2000, 100, S) - tilesWanted(4000, 200, S)) < 1e-12);
  // Aim ahead: the centre moves along the motion by the lead time, and stays on the sphere.
  const p = aimAhead([1, 0, 0], [0, 0.01, 0], 2);
  assert.ok(Math.abs(Math.hypot(...p) - 1) < 1e-12 && p[1] > 0.019 && p[1] < 0.021);
  assert.deepEqual(aimAhead([1, 0, 0], null, 2), [1, 0, 0]);
});

// ------------------------------------------------------------------ OB2: the ground in the picture

const EARTH_R = 6.371e6;
/** A camera 400 km up over (0, 0, 1), its look tipped `tip` from straight down, the world of radius 1. */
const orbit = (tip_deg: number) => {
  const d = 1 + 4e5 / EARTH_R;
  const t = (tip_deg * Math.PI) / 180;
  return { eye: [0, 0, d] as [number, number, number], look: [Math.sin(t), 0, d - Math.cos(t)] as [number, number, number], fovY: 0.8, width: 1920, height: 1080 };
};

test("OB2: the ground ahead is named only when the point under the eye is out of the picture, and lies on the world in it", () => {
  assert.equal(groundAhead(orbit(5), [0, 0, 0], 1, EARTH_R), undefined, "looking down: the point below is in the picture");
  const a = groundAhead(orbit(60), [0, 0, 0], 1, EARTH_R)!;
  assert.ok(a.length > 20, `${a.length} places`);
  for (const p of a) {
    assert.ok(Math.abs(Math.hypot(...(p.toward as [number, number, number])) - 1) < 1e-9);
    // All ahead (toward +x), none under the eye, none past the horizon (acos(R / (R + h)) = 19.8 degrees round).
    const round = Math.acos(p.toward[2]!);
    assert.ok(p.toward[0]! > 0 && round > 0.02 && round < 0.346, `${round}`);
    // Never finer than the same pixels straight down, 0.313 km.
    assert.ok(p.m_per_px > 313, `${p.m_per_px}`);
  }
  assert.deepEqual(groundAhead(orbit(150), [0, 0, 0], 1, EARTH_R), [], "looking up: no ground");
});

test("OB2: beside a ship every level goes to the ground in the picture that wants it, nearest first, few enough to hold", () => {
  const a = groundAhead(orbit(60), [0, 0, 0], 1, EARTH_R)!;
  const plan = aheadPlan(a, EARTH_R, S, 8);
  const want = wantedAt(a, EARTH_R, S, 8);
  assert.deepEqual(plan.map((l) => l.level), [3, 4, 5, 6].slice(0, plan.length));
  assert.ok(plan.length >= 3);
  assert.ok(plan.reduce((n, l) => n + l.keys.length, 0) <= AHEAD_TILES);
  // The ground each square covers, of the ground that wants it; the levels under the eye covered none of it.
  const covers = (l: (typeof plan)[number]) => {
    const half = squareHalf(l.level, AHEAD_HALF_TILES);
    const of = a.filter((_, i) => want[i]! >= l.level);
    return of.filter((p) => { const at = onSquare(l, half, p.toward); return at && Math.max(Math.abs(at[0]), Math.abs(at[1])) <= 0.85; }).length / of.length;
  };
  assert.ok(covers(plan[0]!) > 0.7, `level 3 covers ${covers(plan[0]!)}`);
  assert.ok(covers(plan[1]!) > 0.4, `level 4 covers ${covers(plan[1]!)}`);
  // Nearest the eye first.
  const near = [...a].sort((x, y) => x.m_per_px - y.m_per_px)[0]!.toward;
  for (const l of plan) {
    const d = l.keys.map((k) => { const n = 1 << k.level; const c = faceDirection(k.face, -1 + (2 * (k.x + 0.5)) / n, -1 + (2 * (k.y + 0.5)) / n); return c[0] * near[0]! + c[1] * near[1]! + c[2] * near[2]!; });
    for (let i = 1; i < d.length; i++) assert.ok(d[i]! <= d[i - 1]! + 1e-12);
  }
  assert.deepEqual(aheadPlan([], EARTH_R, S, 8), []);
});
