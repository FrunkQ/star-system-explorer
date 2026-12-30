// A giant on the Body globe wears its True face (the kernel's seen_rgb, globe-face.ts `withFace`); its tiles are only
// its grey cloud deck. Step C's world layer baked the GPU's face pictures from the tiles and so drew all four giants
// grey (7 Dec 2026). The picture the GPU bakes must carry the colour worn, not the tiles under it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { cubeDirection, type SurfaceTile } from "../../ui-contract/src/index.ts";
import { globeScene, underWorn } from "../src/globe-scene.ts";
import { withFace } from "../src/globe-face.ts";
import { prepare } from "../src/surface.ts";
import type { Plan } from "../src/recipe.ts";
import type { TrueTexture } from "../src/true-look.ts";

/** Six level-0 tiles of plain cloud deck: no cover, no relief, the grey a giant's tiles read as. */
function deck(): SurfaceTile[] {
  const s = 16;
  const n = s * s;
  return [0, 1, 2, 3, 4, 5].map((face) => ({ address: "giant", key: { face, level: 0, x: 0, y: 0 }, samples: s, spacing_m: 4_000_000, epoch_myr: 0, elevation_dm: Array(n).fill(0), material: Array(n).fill(0), cover: Array(n).fill(0), albedo: Array(n).fill(500), slope_ddeg: Array(n).fill(0), surface_age_myr: Array(n).fill(0), pending: [], hash: `h${face}` }));
}

/** A face of one colour, laid out as true-look.ts `equirect` lays it (a giant's seen_rgb). */
function face(rgb: [number, number, number]) {
  const width = 64;
  const height = 32;
  const data = new Uint8Array(width * height * 4);
  for (let k = 0; k < width * height; k++) data.set([...rgb, 255], k * 4);
  return { width, height, data };
}

const plan = { render_scale: 1, passes: [{ pass: "relief-globe", params: { lighting: "physical" } }] } as unknown as Plan;

/** The mean of the face pictures the GPU bakes, and of the flat picture the plain fallback draws. */
function drawn(t: TrueTexture) {
  const sum = [0, 0, 0];
  let n = 0;
  for (const f of t.faces?.faces ?? []) {
    if (!f) continue;
    for (let k = 0; k < f.n * f.n; k++) for (let c = 0; c < 3; c++) sum[c] += f.rgba[k * 4 + c]!;
    n += f.n * f.n;
  }
  return { faces: n ? sum.map((v) => Math.round(v / n)) : null, flat: t.mean };
}

const sceneSurface = (shown: ReturnType<typeof prepare>) => {
  const item = globeScene({ shown, plan, lon: 0, lat: 0, air: null, aurora: null, shape: null }).scene.items[0]!;
  return item.surface!.texture as TrueTexture;
};

test("a giant's True globe is baked in its seen colour, not its tiles' grey", () => {
  const seen: [number, number, number] = [196, 152, 104];
  const prepared = prepare(deck(), "survey", 1);
  const own = drawn(sceneSurface(prepared));
  // The deck alone is grey: the colour can only come from the face.
  assert.ok(Math.abs(own.faces![0]! - own.faces![2]!) < 12, `tiles alone ${own.faces}`);
  const worn = drawn(sceneSurface(withFace(prepared, face(seen), cubeDirection)));
  assert.ok(worn.faces, "the GPU still bakes face pictures");
  for (let c = 0; c < 3; c++) {
    assert.ok(Math.abs(worn.faces![c]! - seen[c]) <= 2, `baked faces ${worn.faces} against seen ${seen}`);
    assert.ok(Math.abs(worn.flat[c]! - seen[c]) <= 2, `flat picture ${worn.flat} against seen ${seen}`);
  }
});

test("weather over ground keeps the ground's relief; a face is drawn flat", () => {
  const tiles = deck().map((t) => ({ ...t, elevation_dm: t.elevation_dm.map((_, k) => (k % 16) * 1000) }));
  const prepared = prepare(tiles, "survey", 1);
  // Weather (weather.ts `withWeather`) recolours the ground and keeps its normals, so it marks itself "relief".
  const wx = { ...prepared, faces: prepared.faces.map((f) => f && { ...f, rgb: new Uint8ClampedArray(f.rgb).fill(230) }), worn: "relief" as const };
  const hw = sceneSurface(wx).faces!.faces[0]!.height_m;
  assert.ok(Math.max(...hw) > 1000, "weather keeps the ground's heights");
  const hf = sceneSurface(withFace(prepared, face([10, 20, 30]), cubeDirection)).faces!.faces[0]!.height_m;
  assert.equal(Math.max(...hf), 0, "a face has no relief");
});

test("a giant wearing its face keeps the store's rings, in True and in the chart", () => {
  const prepared = prepare(deck(), "survey", 1);
  const shown = withFace(prepared, face([200, 180, 140]), cubeDirection);
  const R = 58_232_000;
  const grey = { width: 2, height: 1, data: new Uint8Array(8).fill(90), mean: [90, 90, 90] as [number, number, number] };
  const stored = { key: "saturn", star: false, colour: "grey", radius_m: R, surface: grey, rings: [{ inner_m: 1.24 * R, outer_m: 2.27 * R, optical_depth: 1 }] } as never;
  const kept = underWorn(stored)!;
  assert.ok(kept.rings?.length, "the rings stay");
  assert.equal(kept.surface, undefined, "the store's ground under the face goes");
  const t = globeScene({ shown, plan, lon: 0, lat: 0, air: null, aurora: null, shape: null, stored: kept });
  const item = t.scene.items[0]!;
  assert.ok(item.rings, "True draws the rings");
  assert.ok(t.camera.ortho!.height > 4, `the frame holds the rings: ${t.camera.ortho!.height}`);
  const worn = drawn(item.surface!.texture as TrueTexture);
  assert.ok(Math.abs(worn.faces![0]! - 200) <= 2, `and wears the face: ${worn.faces}`);
  const chart = { render_scale: 1, passes: [{ pass: "relief-globe", params: {} }] } as unknown as Plan;
  assert.ok((globeScene({ shown, plan: chart, lon: 0, lat: 0, air: null, aurora: null, shape: null, stored: kept }).scene.rings ?? []).length >= 2, "the chart draws the ring edges");
});
