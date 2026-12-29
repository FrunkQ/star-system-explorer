// SF1: a ship's face. The paint is read on the processor with the very lines the GPU runs; the sheet lies on the hull;
// and from one expression to the next nothing pops.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { NUM_T } from "../src/materials/texture-recipe.ts";
import { CALM, eyePaint, FACE_STYLES, poseOf, type EyeOf, type EyePose, type FacePose, type FaceStyle, type PoseData } from "../src/faces/face-look.ts";
import { facePlaces, faceSheet, faceWorn } from "../src/faces/face-patch.ts";
import { blinkAt, FacePlay } from "../src/faces/face-play.ts";
import type { PlacedPart } from "../src/ship-build.ts";
import { brokenModel } from "../src/space-broken.ts";
import type { SpaceModel } from "../src/space-built.ts";

const pack = JSON.parse(readFileSync(new URL("../../../store-packs/ships-with-faces/pack.json", import.meta.url), "utf8"));
const faces: Record<string, PoseData> = pack.provides.other.faces.expressions;

const INK = { iris: [0.03, 0.16, 0.46], lid: [0.6, 0.55, 0.5] } as { iris: [number, number, number]; lid: [number, number, number] };
/** The paint on the right eye's side at a point. */
function paint(p: FacePose, style: FaceStyle, x: number, y: number) {
  const e = p.right as EyePose as EyeOf<number>;
  return eyePaint<number>(NUM_T, style, x, y, 0.01, e, { cross: p.stroke === "cross" ? 1 : 0, tight: p.stroke === "tight" ? 1 : 0, rings: p.rings, tremble: p.tremble, blush: p.blush, look: p.look }, INK);
}
const grey = (c: readonly number[]) => 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;

test("every expression paints a readable face in every style, and leaves the hull bare past its edge", () => {
  assert.equal(Object.keys(faces).length, 23);
  for (const style of FACE_STYLES)
    for (const [id, d] of Object.entries(faces)) {
      const p = poseOf(d);
      let dark = 0;
      let covered = 0;
      for (let i = 0; i < 40; i++)
        for (let j = 0; j < 40; j++) {
          const q = paint(p, style, (i + 0.5) * (1.35 / 40), ((j + 0.5) / 40 - 0.5) * 2.1);
          assert.ok([...q.colour, q.cover, q.wet, ...q.lean].every(Number.isFinite), `${style} ${id}`);
          assert.ok(q.cover >= -1e-9 && q.cover <= 1 + 1e-9, `${style} ${id} covers ${q.cover}`);
          if (q.cover > 0.5) (covered++, grey(q.colour) < 0.05 && dark++);
        }
      assert.ok(covered > 8 && dark > 4, `${style} ${id}: ${covered} covered, ${dark} in ink`);
      for (const [x, y] of [[1.349, 1.04], [1.349, -1.04], [0, 1.04], [0, -1.04]] as const) assert.ok(paint(p, style, x, y).cover < 0.02, `${style} ${id} reaches its sheet's edge`);
    }
});

test("an open eye is white with a dark pupil where it looks; a shut one is a lid with a line across it", () => {
  for (const style of FACE_STYLES) {
    assert.ok(grey(paint(CALM, style, 0.52, 0).colour) < 0.03, `${style}: the pupil`);
    assert.ok(grey(paint(CALM, style, 0.78, 0.05).colour) > 0.3, `${style}: the white`);
    // It looks to our right: the pupil leaves the middle for that side.
    const right = { ...CALM, look: [1, 0] as [number, number] };
    assert.ok(grey(paint(right, style, 0.52 + 0.36 * 0.42, 0).colour) < 0.03, `${style}: the pupil moves`);
    const shut = poseOf(faces.asleep!);
    const lid = paint(shut, style, 0.52, 0.12);
    assert.ok(lid.cover > 0.9 && grey(lid.colour) > 0.3, `${style}: asleep, the lid is drawn down in its own paint`);
    assert.equal(Math.round(paint(shut, style, 0.52, 0.8).cover), 0, `${style}: and the hull is bare past it`);
  }
});

test("a pack's slip is held to what can be drawn", () => {
  const p = poseOf({ w: 90, h: Number.NaN, iris: -4, look: [9, Number.NaN], stroke: "zigzag" } as unknown as PoseData);
  assert.deepEqual([p.left.w, p.left.h, p.left.iris, p.stroke, p.look], [0.5, 0.5, 0.05, "line", [0, 0]]);
});

const part = (key: string, kind: string, x0: number, length_m: number, radius_m: number): PlacedPart => ({ key, x0, y: 0, z: 0, part: { kind, shape: { length_m, radius_m } }, built: {} }) as unknown as PlacedPart;
/** A tube of triangles along x. */
function tube(x0: number, x1: number, r: number, n = 48): Float32Array {
  const out: number[] = [];
  const at = (x: number, i: number) => [x, r * Math.cos((i * 2 * Math.PI) / n), r * Math.sin((i * 2 * Math.PI) / n)];
  for (let i = 0; i < n; i++) out.push(...at(x0, i), ...at(x1, i), ...at(x1, i + 1), ...at(x0, i), ...at(x1, i + 1), ...at(x0, i + 1));
  return new Float32Array(out);
}

test("a face lies on the hull: one each side of a rocket, just off its skin", () => {
  const placed = [part("tank", "tank", 0, 20, 3), part("tip", "tank", 20, 6, 1)];
  const places = facePlaces(placed, { style: "cartoon" })!;
  assert.deepEqual(places.map((p) => [p.key, p.out]), [["tank", [0, -1, 0]], ["tank", [0, 1, 0]]]);
  const sheet = faceSheet(places[0]!, [tube(0, 20, 3)])!;
  for (let i = 0; i < sheet.positions.length; i += 3) {
    const r = Math.hypot(sheet.positions[i + 1]!, sheet.positions[i + 2]!);
    // It clears the skin and follows it round: never a flat card standing off the curve.
    assert.ok(r >= 2.98 && r < 3.25, `corner at ${r} m from the middle of a 3 m tank`);
  }
  // Something held far out in front is not its ground.
  const arm = faceSheet(places[0]!, [tube(0, 20, 3), new Float32Array([8, -30, -1, 12, -30, -1, 10, -30, 1])])!;
  assert.deepEqual(arm.positions, sheet.positions);
  assert.equal(faceSheet(places[0]!, []), null);
});

test("in a bundle of tanks each side's face is on a tank that side shows", () => {
  const bundle = [[-3, -3], [3, -3], [-3, 3], [3, 3]].map(([y, z], i) => ({ ...part(`t${i}`, "tank", 0, 12, 3), y, z })) as unknown as PlacedPart[];
  assert.deepEqual(facePlaces(bundle, { style: "cartoon" })!.map((p) => [p.key, p.at]), [["t2", [6, -6, 3]], ["t3", [6, 6, 3]]]);
});

test("a build's own choice wins over what a pack gives its design", () => {
  const wears = { "a.ship": { style: "real" as const } };
  assert.equal(faceWorn(undefined, wears, "a.ship")!.style, "real");
  assert.equal(faceWorn({ style: "cartoon" }, wears, "a.ship")!.style, "cartoon");
  assert.equal(faceWorn({ off: true }, wears, "a.ship"), null);
  assert.equal(faceWorn(undefined, wears, "another"), null);
});

test("from one expression to the next its eyes shut where a line takes their place, and settle on what was asked", () => {
  const [calm, dead] = [poseOf(faces.steady!), poseOf(faces.dead!)];
  const play = new FacePlay("x");
  // A moment with no blink of its own in it.
  let t0 = 0;
  while ([0, 0.1, 0.17, 0.2, 0.3, 0.5].some((d) => blinkAt(100 + t0 + d, 0) > 0 || play.at(calm, 100 + t0 + d).left.top > 0)) t0 += 0.05;
  const t = 100 + t0;
  assert.deepEqual(play.at(calm, t), calm);
  play.at(dead, t);
  const mid = play.at(dead, t + 0.17);
  assert.ok(mid.left.shut > 0.4 && mid.left.shut < 0.6 && mid.left.top + mid.left.bottom > 0.9, "the lids meet as the eye becomes a cross");
  assert.deepEqual(play.at(dead, t + 0.5), dead);
  // Asked for no movement, it is there at once.
  assert.deepEqual(play.at(calm, t + 0.51, true), calm);
});

test("it blinks now and then, and two craft do not blink together", () => {
  const shut = (seed: number) => Array.from({ length: 6000 }, (_, i) => blinkAt(i / 100, seed) > 0);
  const [a, b] = [shut(0.2), shut(0.7)];
  const share = a.filter(Boolean).length / a.length;
  assert.ok(share > 0.02 && share < 0.06, `${share}`);
  assert.ok(a.filter((x, i) => x && b[i]).length < a.filter(Boolean).length / 2);
});

test("a ship broken up keeps no face hanging where it was", () => {
  const whole = { key: "k", placed: [{ key: "hull" }], face: { style: "cartoon" } } as unknown as SpaceModel;
  const bits = { at_s: 5, pieces: [{ keys: ["hull"] }] } as unknown as Parameters<typeof brokenModel>[1];
  assert.equal(brokenModel(whole, bits).face, undefined);
  assert.equal(whole.face!.style, "cartoon", "and the whole ship still has its own");
});
