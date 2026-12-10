// The baked ground from the kernel's ground character and landforms (GU2 reading GU3): the kernel's per-sample numbers
// set the bumps (the same numbers draw the same ground; none draws nothing), and the landforms are stamped on what is
// drawn and walked on, at their place and size, never feeding the chain of levels, the same whichever way the eye came.
import { test } from "node:test";
import assert from "node:assert/strict";
import { seedOf } from "../src/place-noise.ts";
import { GroundClipmap, type ClipmapSetup } from "../src/ground-clipmap.ts";
import { CHARACTER_CHANNELS, LANDFORM_SHAPES, LandformStamps, NONE16, NONE8, landformProfile, unpackGroundTiles, type GroundCharacterTile, type Landform, type PackedGroundTile } from "../src/ground-landforms.ts";
import { faceOf, type SurfaceTile } from "../../ui-contract/src/index.ts";
import { siteFrame } from "../src/surface-patch.ts";

const R = 3_389_500;
const S = 64;
const LEVEL = 10;
const SPACING = ((Math.PI / 2) * R) / (2 ** LEVEL * S);
const SITE = { lat: 10.3, lon: 20.7 };
const kernelZ = (I: number, J: number) => 0.8 * I - 0.3 * J + 40 * Math.sin(I / 9) * Math.cos(J / 13);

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
  return { seed: seedOf("sol/mars"), tiles: tilesRound(face, ((u + 1) / 2) * N0, ((v + 1) / 2) * N0, 80), level: LEVEL, samples: S, spacing_m: SPACING, radius_m: R, site: SITE, n: 31, levels: 7, beyond: () => ({ z: 0, cover: 0, material: 0, albedo: 0.15 }), detail: { roughness_m: 3 }, ...over };
}

/** Ground character over the setup's tiles: every sample the same roughness (mm) and Hurst exponent (hundredths). */
function character(s: ClipmapSetup, rough_mm: number, hurst_pct: number): GroundCharacterTile[] {
  return s.tiles.map((t) => ({ key: t.key, samples: S, spacing_m: SPACING, channels: { roughness_mm: new Uint16Array(S * S).fill(rough_mm), hurst_pct: new Uint8Array(S * S).fill(hurst_pct) } }));
}

const sameLevels = (a: GroundClipmap, b: GroundClipmap) => a.levels.every((L, k) => L.h.every((x, q) => Object.is(x, b.levels[k]!.h[q])));

test("the read's packed tiles unpack to their whole numbers, little-endian, by channel", () => {
  const r = Uint16Array.from([0, 1, 258, NONE16]);
  const h = Uint8Array.from([70, 85, NONE8, 0]);
  const packed: PackedGroundTile = { key: { face: 0, level: 10, x: 1, y: 2 }, samples: 2, spacing_m: 80, packed: { roughness_mm: Buffer.from(new Uint8Array(r.buffer)).toString("base64"), hurst_pct: Buffer.from(h).toString("base64") } };
  const [t] = unpackGroundTiles([packed]);
  assert.deepEqual([...t!.channels.roughness_mm!], [0, 1, 258, NONE16]);
  assert.deepEqual([...t!.channels.hurst_pct!], [70, 85, NONE8, 0]);
  assert.equal(CHARACTER_CHANNELS[0]![0], "roughness_mm");
});

test("the kernel's numbers set the bumps: the same numbers draw the same ground, none draws nothing", () => {
  const s = setup();
  // Mars's basalt (material 0) has Hurst 0.7: a kernel saying 3 m and 70 hundredths draws what the site-wide 3 m drew.
  const site = new GroundClipmap(s);
  const kernel = new GroundClipmap({ ...s, detail: {}, character: character(s, 3000, 70) });
  site.update(0, 0);
  kernel.update(0, 0);
  assert.ok(sameLevels(site, kernel));
  // The kernel says none (under a liquid): no bumps, as no roughness at all.
  const none = new GroundClipmap({ ...s, character: character(s, NONE16, NONE8) });
  const bare = new GroundClipmap({ ...s, detail: {} });
  none.update(0, 0);
  bare.update(0, 0);
  assert.ok(sameLevels(none, bare));
  // Rougher ground, rougher bumps; a smaller Hurst exponent keeps them large further down.
  const smoother = new GroundClipmap({ ...s, character: character(s, 1000, 70) });
  const keeps = new GroundClipmap({ ...s, character: character(s, 3000, 50) });
  smoother.update(0, 0);
  keeps.update(0, 0);
  const q = 31 * 15 + 15;
  assert.ok(Math.abs(smoother.amplitudeAt(1, q) * 3 - kernel.amplitudeAt(1, q)) < 1e-12);
  assert.ok(keeps.amplitudeAt(6, q) > 2 * kernel.amplitudeAt(6, q));
});

test("the landform shapes are the kernel's (landforms.rs profile), zero beyond a half-size", () => {
  const at = (name: string, x: number, y: number) => landformProfile((LANDFORM_SHAPES as readonly string[]).indexOf(name), x, y);
  assert.equal(at("cone", 0.5, 0), 0.5);
  assert.equal(at("step", 0, 0), 0.5);
  assert.equal(at("ring", 0.8, 0), 1);
  assert.equal(at("mound", 0, 0), 1);
  assert.equal(at("fan", -0.2, 0), 0);
  assert.ok(Math.abs(at("step", -0.5, 0) - 1) < 1e-4);
  for (const name of LANDFORM_SHAPES) for (const [x, y] of [[1.01, 0], [0, 1.01], [0.75, 0.75]] as const) assert.ok(Math.abs(at(name, x, y)) < 1e-9 || (name === "step" && x < 1), `${name} at ${x},${y}`);
  assert.equal(landformProfile(-1, 0, 0), 0);
});

test("a landform is stamped where the kernel placed it, at its height, and never feeds the chain of levels", () => {
  const s = setup();
  const lf: Landform = { row: "shield-test", shape: "shield", lat_deg: SITE.lat, lon_deg: SITE.lon, size_m: 40, height_m: 10, facing_rad: 0.3 };
  const plain = new GroundClipmap(s);
  const with_ = new GroundClipmap({ ...s, landforms: [lf] });
  plain.update(0, 0);
  with_.update(0, 0);
  assert.ok(sameLevels(plain, with_), "the bake never reads a stamp");
  assert.equal(with_.stamps?.count, 1);
  const lift = (x: number, y: number) => with_.heightAt(x, y) - plain.heightAt(x, y);
  assert.ok(Math.abs(lift(0, 0) - 10) < 0.1, `lift at the centre ${lift(0, 0)}`);
  assert.ok(Math.abs(lift(10, 0) - 7.5) < 0.2, `lift half way out ${lift(10, 0)}`);
  assert.equal(lift(0, 25), 0);
  // A level too coarse to resolve it draws none of it; one with six nodes across it draws all.
  assert.equal(LandformStamps.weight(40, 20), 0);
  assert.equal(LandformStamps.weight(40, 40 / 6), 1);
  assert.ok(with_.levels[2]!.lf.every((x) => x === 0));
  assert.ok(Math.max(...with_.levels[6]!.lf) > 9.5);
});

test("the stamps are the same bit for bit whichever way the eye walked up", () => {
  const s = setup();
  const lfs: Landform[] = [];
  for (let i = 0; i < 40; i++) lfs.push({ row: "r", shape: LANDFORM_SHAPES[i % LANDFORM_SHAPES.length]!, lat_deg: SITE.lat + ((i % 7) - 3) * 2e-4, lon_deg: SITE.lon + (Math.floor(i / 7) - 3) * 2e-4, size_m: 8 + 3 * i, height_m: i % 3 === 0 ? -2 : 3, facing_rad: i });
  const a = new GroundClipmap({ ...s, landforms: lfs });
  const b = new GroundClipmap({ ...s, landforms: lfs });
  for (let x = -600; x <= 0; x += 23) a.update(x, 0);
  for (let t = 1; t >= 0; t -= 0.1) b.update(300 * t, 400 * t);
  a.update(0, 0);
  b.update(0, 0);
  let drawn = 0;
  for (let k = 0; k < a.levels.length; k++)
    for (let q = 0; q < 31 * 31; q++) {
      assert.ok(Object.is(a.levels[k]!.lf[q], b.levels[k]!.lf[q]), `level ${k} node ${q}`);
      if (a.levels[k]!.lf[q] !== 0) drawn++;
    }
  assert.ok(drawn > 500);
});

test("a landform the kernel stamped into its own heights is drawn sharp: its samples plus what they miss make its exact shape", () => {
  // Level-0 nodes 80 m apart, a 400 m cone 60 m high centred off the nodes (the kernel's samples cut its point off).
  const at = 1.37;
  const toNode = (): [number, number] => [at, at];
  const localOf = (px: number, py: number): [number, number] => [px * 80, py * 80];
  const cone: Landform = { row: "cinder-cone", shape: "cone", lat_deg: 0, lon_deg: 0, size_m: 400, height_m: 60, facing_rad: 0.3 };
  const st = new LandformStamps([], toNode, localOf, [cone]);
  assert.equal(st.count, 0, "not counted with the site's own landforms");
  assert.equal(st.residuals, 1);
  const n = 64;
  const k = 3;
  const sc = 2 ** k;
  const out = new Float32Array(n * n);
  st.stamp(out, n, k, 80 / sc, 0, 0, n - 1, n - 1);
  const exact = (x: number, y: number) => 60 * landformProfile(LANDFORM_SHAPES.indexOf("cone"), (((x - at) * 80) * Math.cos(0.3) + ((y - at) * 80) * Math.sin(0.3)) / 200, (-((x - at) * 80) * Math.sin(0.3) + ((y - at) * 80) * Math.cos(0.3)) / 200);
  // What the levels below draw from the kernel's samples: Catmull-Rom on the level-0 nodes.
  const cr = (t: number) => [(-(t ** 3) + 2 * t * t - t) / 2, (3 * t ** 3 - 5 * t * t + 2) / 2, (-3 * t ** 3 + 4 * t * t + t) / 2, (t ** 3 - t * t) / 2];
  const floorAt = (x: number, y: number) => {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const wx = cr(x - ix);
    const wy = cr(y - iy);
    let v = 0;
    for (let q = 0; q < 4; q++) for (let p = 0; p < 4; p++) v += wx[p]! * wy[q]! * exact(ix - 1 + p, iy - 1 + q);
    return v;
  };
  for (const [i, j] of [[11, 11], [8, 8], [16, 8], [13, 20], [3, 14]] as const) {
    const x = i / sc;
    const y = j / sc;
    assert.ok(Math.abs(floorAt(x, y) + out[j * n + i]! - exact(x, y)) < 1e-3, `node ${i},${j}: samples plus residual = exact`);
  }
  // On the kernel's own samples it adds nothing (never moves a fact), and its point stands where the samples blunted it.
  assert.ok(Math.abs(out[1 * sc * n + 1 * sc]!) < 1e-4 && Math.abs(out[2 * sc * n + 2 * sc]!) < 1e-4, "zero on the level-0 nodes");
  const peak = Math.round(at * sc);
  assert.ok(out[peak * n + peak]! > 5, `the cone's point is put back: ${out[peak * n + peak]}`);
});
