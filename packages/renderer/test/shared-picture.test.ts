// UR4: several levels in one picture, and the galaxies nearby in 3D by quick type.
import { test } from "node:test";
import assert from "node:assert/strict";
import { drawnWhole, sharedFinish, togetherAs } from "../src/stage/shared.ts";
import { veiled } from "../src/gpu-light-cloud.ts";
import { farAxes, farGalaxies, farLight, farLonger, farParts, movedGalaxies } from "../src/galaxies-far.ts";
import type { NearGalaxy } from "../../ui-contract/src/index.ts";

const galaxy = (more: Partial<NearGalaxy> = {}): NearGalaxy => ({ address: "u:k/cell:0.0.-1/halo:1", morphology: "disc", halo_mass_msun: 1e12, stellar_mass_msun: 4e10, sfr_msun_yr: 2, distance_mpc: 4, dir: [0.6, 0.64, 0.48], half_light_kpc: 4, axis_ratio: 0.5, inclination_deg: 60, position_angle_deg: 30, b_v: 0.7, abs_v: -21, seen_at_gyr: 13.7, satellite: false, orbit_words: [], ...more });
const cloud = (key: string) => ({ key, at: new Float32Array(3), sigma: new Float32Array(1), rgb: new Float32Array(3), origin: [0, 0, 0] as [number, number, number], scale: 2, pixel_sr: 1e-6 });
const part = (key: string, light: number, more = {}) => ({ light, scene: { look: "true" as const, items: [], rings: [], ground: "#000", lightClouds: [cloud(key)], ...more }, camera: { forward: [1, 0, 0] as [number, number, number], up: [0, 0, 1] as [number, number, number], fovY: key === "front" ? 0.5 : 0.9 } });

test("levels in one picture: their light is added by their shares, through the front one's camera", () => {
  const got = togetherAs([part("back", 0.25), part("front", 0.75, { finish: { exposure: 3 } }), part("coming", 0)])!;
  assert.deepEqual(got.scene.lightClouds!.map((c) => [c.key, c.alpha, c.scale]), [["coming", 0, 2], ["front", 0.75, 6], ["back", 0.25, 2]]);
  assert.equal(got.camera.fovY, 0.5, "one not yet up never takes the camera");
  assert.equal(got.scene.finish!.exposure, 1, "each level's own exposure is in its light, never told twice");
  assert.equal(togetherAs([]), null);
});

test("the finish goes from one level's to the next's with no jump", () => {
  const at = (b: number) => sharedFinish([{ light: 1 - b, finish: { exposure: 1, stretch: 20 } }, { light: b, finish: { exposure: 1, stretch: 5 } }])!.stretch!;
  assert.ok(Math.abs(at(0) - 20) < 1e-9 && Math.abs(at(1) - 5) < 1e-9);
  for (let b = 0.05; b <= 1; b += 0.05) assert.ok(at(b) < at(b - 0.05) && at(b) > at(b - 0.05) * 0.7, `at ${b}`);
});

test("a level's first trace of light does not change how the others are printed", () => {
  const plain = { exposure: 1 };
  const at = (b: number) => sharedFinish([{ light: 1, finish: plain }, { light: b, finish: { exposure: 1, stretch: 0.2 } }])!;
  // What the finish makes of light `l` (finish.ts): the contrast about middle grey, then the stretch.
  const shown = (l: number, f: { stretch?: number; print?: number }) => (f.stretch ? l + (Math.asinh((l * (l / 0.18) ** 0.35) / f.stretch) * f.stretch - l) * f.print! : l);
  for (const l of [0.005, 0.03, 0.2, 1, 50]) assert.ok(Math.abs(shown(l, at(0.002)) / shown(l, at(0)) - 1) < 0.01, `light of ${l}`);
  assert.equal(at(1).print, 1, "a print once the level printed so is all there");
  assert.equal(sharedFinish([{ light: 1, finish: { exposure: 1, stretch: 5 } }])!.print, 1);
  assert.equal(sharedFinish([{ light: 0.1, finish: { exposure: 1, stretch: 5 } }])!.print, 1, "one coming up by itself is a print from the start");
});

test("a galaxy by quick type keeps its light, whatever its type and however it is turned", () => {
  for (const morphology of ["disc", "barred", "elliptical", "lenticular", "irregular", "dwarf", "one not known"]) {
    const g = galaxy({ morphology });
    assert.ok(Math.abs(farParts(g).reduce((s, b) => s + b.share, 0) - 1) < 1e-3, morphology);
    const f = farGalaxies([g]);
    let lumens = 0;
    // The green of a colour is not its light, so the check is of the whole against one known: 8 pi^2 sigma^2 L.
    for (let i = 0; i < f.sigma.length; i++) lumens += 8 * Math.PI ** 2 * (f.sigma[i]! * 3.0857e22) ** 2 * (0.2126 * f.rgb[3 * i]! + 0.7152 * f.rgb[3 * i + 1]! + 0.0722 * f.rgb[3 * i + 2]!);
    const sun = 3.828e26 * 93;
    assert.ok(Math.abs(Math.log10(lumens / (farLight(g) * sun))) < 0.1, `${morphology}: ${lumens / sun} suns of ${farLight(g)}`);
    // Its emitters keep their volume, turned.
    for (let i = 0; i < f.sigma.length; i++) {
      const [a, b, c, d, e, h] = f.shape.subarray(6 * i, 6 * i + 6) as unknown as number[];
      const det = a! * (b! * c! - h! * h!) - d! * (d! * c! - h! * e!) + e! * (d! * h! - b! * e!);
      assert.ok(Math.abs(Math.sqrt(det) / f.sigma[i]! ** 3 - 1) < 0.02, `${morphology} part ${i}`);
    }
  }
});

test("it lies on the sky as the kernel says: tipped by its inclination, long along its position angle", () => {
  for (const [i, pa] of [[0, 0], [60, 30], [90, 120]] as const) {
    const g = galaxy({ inclination_deg: i, position_angle_deg: pa });
    const { long, across, pole } = farAxes(g);
    const dot = (a: readonly number[], b: readonly number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
    assert.ok(Math.abs(Math.abs(dot(pole, g.dir)) - Math.cos((i * Math.PI) / 180)) < 1e-9);
    assert.ok(Math.abs(dot(long, g.dir)) < 1e-9 && Math.abs(dot(long, across)) < 1e-9 && Math.abs(dot(long, pole)) < 1e-9);
    // North up: the long axis leans from it by the position angle.
    const north = [0, 0, 1].map((z, q) => z - g.dir[2] * g.dir[q]!);
    assert.ok(Math.abs(dot(long, north) / Math.hypot(...north) - Math.cos((pa * Math.PI) / 180)) < 1e-9);
  }
});

test("a galaxy goes from its place in the web to its own, whole; and one that is a point is exposed longer", () => {
  const f = farGalaxies([galaxy(), galaxy({ address: "b", distance_mpc: 7 })]);
  const by = (i: number) => (i === 0 ? ([1, -2, 0.5] as [number, number, number]) : null);
  assert.deepEqual(movedGalaxies(f, by, 0), f.at);
  const half = movedGalaxies(f, by, 0.5);
  for (let i = 0; i < f.of.length; i++) for (let q = 0; q < 3; q++) assert.ok(Math.abs(half[3 * i + q]! - f.at[3 * i + q]! - (f.of[i] === 0 ? [0.5, -1, 0.25][q]! : 0)) < 1e-6);
  assert.equal(farLonger(0), 1);
  assert.ok(farLonger(1e-2) > farLonger(1e-3));
});

test("a level told in other axes than the one in front is turned into its", () => {
  const axes = [[0, 1, 0], [1, 0, 0], [0, 0, -1]];
  const back = part("back", 0.5, { stars: { key: "s", dirs: new Float32Array(3), share: new Float32Array(3) } });
  const front = part("front", 0.5);
  const told = togetherAs([back, { ...front, camera: { ...front.camera, axes } }])!;
  assert.deepEqual(told.scene.lightClouds!.map((c) => [c.key, c.lies]), [["front", undefined], ["back", [[0, 1, 0], [1, 0, 0], [0, 0, -1]]]]);
  assert.deepEqual(told.scene.stars!.lies, [[0, 1, 0], [1, 0, 0], [0, 0, -1]]);
  assert.equal(togetherAs([back, front])!.scene.lightClouds![1]!.lies, undefined);
});

test("a wider level's light is drawn before the dust of the one in front of it, and a level with dust of its own keeps its layers", () => {
  const dust = { at: new Float32Array(3), sigma: new Float32Array(1), depth: new Float32Array(3), shape: new Float32Array(6) };
  const of = (key: string, dusty: boolean) => ({ ...part(key, 1), scene: { ...part(key, 1).scene, lightClouds: [{ key, at: new Float32Array(3), sigma: new Float32Array(1), rgb: new Float32Array(3), origin: [0, 0, 0] as [number, number, number], scale: 1, pixel_sr: 1, ...(dusty ? { dust } : {}) }] } });
  const flags = (a: boolean, b: boolean) => Object.fromEntries(togetherAs([of("web", a), of("disc", b)])!.scene.lightClouds!.map((c) => [c.key, !!c.behind]));
  assert.deepEqual(flags(false, true), { disc: false, web: true });
  assert.deepEqual(flags(true, true), { disc: false, web: false });
});

test("the web's galaxies seen through our disc are at the disc's exposure, and beside it at their own", () => {
  const cloud = { at: new Float32Array(3), sigma: new Float32Array(1), rgb: new Float32Array(3), pixel_sr: 1 };
  const dust = { at: new Float32Array(3), sigma: new Float32Array(1), depth: new Float32Array(3), shape: new Float32Array(6) };
  const scene = (key: string, c: object) => ({ ...part(key, 1).scene, lightClouds: [{ key, ...cloud, ...c }] });
  // The eye is 40 over the disc, which has a scale length of 3; the web is metered a thousand times longer.
  const disc = { ...part("disc", 1), scene: scene("disc", { origin: [0, 0, 40], scale: 2, dust, disc: 3 }) } as Parameters<typeof togetherAs>[0][number];
  const web = { ...part("web", 1), scene: scene("web", { origin: [0, 0, 0], scale: 2000, points: new Float32Array(3), points_rgb: new Float32Array(3) }) } as typeof disc;
  const veilIn = (front: typeof disc, back: typeof disc) => togetherAs([back, front])!.scene.lightClouds!.find((c) => c.key === "web")!.veil!;
  const v = veilIn(disc, web);
  assert.ok(Math.abs(veiled(v, [0, 0, -1]) - 1e-3) < 1e-9);
  assert.equal(veiled(v, [1, 0, -1]), 1);
  assert.equal(veiled(v, [0, 0, 1]), 1, "what is behind the eye's back is not behind the disc");
  const part_way = veiled(v, [19.5 / 40, 0, -1]);
  assert.ok(part_way > 1e-3 && part_way < 1, String(part_way));
  // Seen edge on it is thin: just over it the sky is whole.
  const edge = veilIn({ ...disc, scene: scene("disc", { origin: [40, 0, 0], scale: 2, dust, disc: 3 }) } as typeof disc, web);
  assert.ok(veiled(edge, [-1, 0, 0]) < 2e-3);
  assert.equal(veiled(edge, [-1, 0, 0.1]), 1);
  // In a web told in other axes it is the same line of sight; and a disc half come up dims by half as many stops.
  const turned = veilIn({ ...disc, camera: { ...disc.camera, axes: [[0, 0, 1], [1, 0, 0], [0, 1, 0]] } } as typeof disc, web);
  const down = [0, 1, 2].map((i) => -turned.normal[i]!) as [number, number, number];
  assert.ok(Math.abs(veiled(turned, down) - 1e-3) < 1e-9);
  assert.deepEqual(turned.eye, turned.normal.map((n) => 40 * n));
  assert.ok(Math.abs(veilIn({ ...disc, light: 0.5 }, web).to - Math.sqrt(1e-3)) < 1e-9);
  // A web metered no longer than the disc needs no veil.
  assert.equal(togetherAs([{ ...web, scene: scene("web", { origin: [0, 0, 0], scale: 1, points: new Float32Array(3), points_rgb: new Float32Array(3) }) } as typeof disc, disc])!.scene.lightClouds!.find((c) => c.key === "web")!.veil, null);
});

test("whoever asks for a level's whole picture while it is being looked at is answered by it, unless the level has changed", () => {
  const told: string[] = [];
  const level = { stamp: 3, ready: false, waiting: [() => void told.push("late")] };
  drawnWhole(level, 2, [() => void told.push("early")]);
  assert.deepEqual([told, level.ready, level.waiting.length], [["early"], false, 1], "changed since: the late one waits for the next picture");
  drawnWhole(level, 3, []);
  assert.deepEqual([told, level.ready, level.waiting.length], [["early", "late"], true, 0]);
});
