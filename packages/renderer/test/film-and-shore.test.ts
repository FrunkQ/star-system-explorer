// What a film of a shore showed (GD2, 29 Dec 2026): pictures drawn small on a busy computer, and light and sand that
// changed in one picture as the sea went.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { LIBRARY } from "../src/passes.ts";
import type { RecipeDoc } from "../src/recipe.ts";
import { TrueRun } from "../src/true-run.ts";
import { viewLooks } from "../src/ground-air.ts";
import { GroundClipmap, type ClipmapSetup } from "../src/ground-clipmap.ts";
import { seedOf } from "../src/place-noise.ts";
import { COVER_WATER, groundColours, openGround, seenAt, type Patch } from "../src/surface-patch.ts";
import type { SurfaceTile } from "../../ui-contract/src/index.ts";

const LAND: RecipeDoc = JSON.parse(readFileSync(new URL("../src/recipes/land-true.json", import.meta.url), "utf8"));
const caps = { backend: "webgpu", compute: true, half_float: true, textures_3d: true, max_texture: 8192, timestamps: true, memory_gb: 8, screen_px: 1920 * 1080, pixel_ratio: 2, reduced_motion: false, save_data: false, adapter: "test" } as const;
const PROBE = { schema: "sse.render-probe/1", key: "k", backend: "webgpu", method: "timestamp", scenes_ms: { fill: 1, march: 1, geometry: 1 }, factors: { fill: 0.05, march: 0.05, geometry: 0.05 }, steady: true } as const;

test("a film's pictures are drawn at the full size however slow the frames; without it they shrink", async () => {
  const slow = async (film: boolean) => {
    const r = new TrueRun({ recipe: LAND, library: LIBRARY, pixels: 1920 * 1080, sharpest: 2, backend: "webgpu", source: "render.land", device: { caps: async () => caps, speed: async () => PROBE, quality: () => "full", heatCeiling: () => null, heatDown: () => false, onChange: () => () => {} } });
    await r.place();
    for (let i = 0, t = 0; i < 200; i++) r.frame(400, (t += 400), 300);
    if (film) r.update({ film: true });
    for (let i = 0, t = 1e6; i < 200; i++) r.frame(400, (t += 400), 300);
    return [r.ratio(true), r.ratio(false), r.settings(true).render_scale];
  };
  assert.deepEqual(await slow(true), [2, 2, 1]);
  assert.ok((await slow(false))[0]! < 2);
});

/** A beach falling 1 m in 20 towards +y, kernel samples 40 m apart, the sea at `sea`. */
function beach(sea: number): Patch {
  const [n, half_m] = [41, 800];
  const p = { n, half_m, step_m: 40, spacing_m: 40, level: 9, height_m: new Float32Array(n * n), floor_m: new Float32Array(n * n), cover: new Uint8Array(n * n), material: new Uint8Array(n * n), albedo: new Float32Array(n * n), missing: 0, tiles: 1 } as unknown as Patch;
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const k = j * n + i;
      const z = -(-half_m + j * 40) / 20;
      const wet = z < sea;
      ((p.floor_m[k] = z), (p.height_m[k] = wet ? sea : z), (p.cover[k] = wet ? COVER_WATER : 0), (p.albedo[k] = wet ? 0.06 : 0.24));
    }
  return p;
}

test("the water's edge is where the ground rises through it, not where a sample turns wet", () => {
  const p = beach(-0.5); // the shore at y = 10, between the samples at 0 (dry) and 40 (wet)
  assert.equal(seenAt(p, 0, 9, -0.45).wet, false);
  assert.equal(seenAt(p, 0, 11, -0.55).wet, true);
  assert.equal(seenAt(p, 0, 30, -0.45).point.albedo, p.albedo[20 * 41 + 20], "sand standing out of a wet sample's cell is seen as sand");
});

test("the water's edge moves on evenly as a falling sea leaves a sample, where the drawn ground lies a little lower", () => {
  // The drawn ground 0.3 m under the samples' own slope; the sea leaves the sample at y = 40 (z = -2) between these two.
  const edge = (sea: number) => {
    let y = 0;
    while (!seenAt(beach(sea), 0, y, -y / 20 - 0.3).wet) y += 0.25;
    return y;
  };
  assert.ok(Math.abs(edge(-1.98) - 33.75) < 0.5, `${edge(-1.98)}`);
  assert.ok(Math.abs(edge(-2.02) - edge(-1.98)) < 1.5, `${edge(-1.98)} to ${edge(-2.02)}`);
});

test("ground under a sea takes the open ground's own colour, not only its brightness", () => {
  const t = { cover: [0, 0, 1], material: [1, 1, 1], albedo: [200, 240, 60], ground_rgb: Float32Array.of(200, 150, 100, 200, 150, 100, NaN, NaN, NaN) } as unknown as SurfaceTile;
  const o = openGround([t])(1)!;
  assert.equal(o.albedo, 220);
  assert.ok(o.bare![0] > o.bare![1] && o.bare![1] > o.bare![2]);
  assert.equal(openGround([{ ...t, ground_rgb: undefined } as unknown as SurfaceTile])(1)!.bare, undefined);
});

test("the camera's looks turn from water to sand little by little as a sea goes down", () => {
  const share = (sea: number) => {
    const p = beach(sea);
    const looks = viewLooks({ eye: [0, -20, 2.7], forward: [0, 1, 0.1], up: [0, 0, 1], fovY: Math.PI / 3, aspect: 16 / 9 }, (_x, y) => -y / 20, (x, y) => {
      const s = seenAt(p, x, y, -y / 20);
      return { albedo: s.point.albedo, wet: s.wet };
    });
    return looks.reduce((x, l) => x + Number(l.hit?.wet ?? 0), 0);
  };
  let most = 0;
  let was = share(1);
  const first = was;
  for (let sea = 0.98; sea > -4; sea -= 0.02) {
    const now = share(sea);
    ((most = Math.max(most, Math.abs(now - was))), (was = now));
  }
  assert.ok(first > 3 && was < first / 2, `${first} looks of water at first, ${was} at the end`);
  assert.ok(most < 1, `${most} of a look at most from one picture to the next`);
});

const S = 256;
function shoreClip(depth_m: number): GroundClipmap {
  const site = { lat: 4.5, lon: 30 };
  const z = -depth_m;
  const point = (cover: number) => ({ z, cover, material: 1, albedo: cover ? 0.06 : 0.24 });
  const tile = { key: { face: 5, level: 9, x: 0, y: 0 }, samples: S, spacing_m: 40, radius_m: 3e6, elevation_dm: new Int32Array(S * S), cover: new Uint8Array(S * S), material: new Uint8Array(S * S).fill(1), albedo: new Uint16Array(S * S).fill(240), slope_ddeg: new Uint16Array(S * S), surface_age_myr: new Uint16Array(S * S) } as unknown as SurfaceTile;
  const o: ClipmapSetup = { seed: seedOf("x"), tiles: [tile], level: 9, samples: S, spacing_m: 40, radius_m: 3e6, site, n: 31, levels: 3, sea_m: 0, air: true, beyond: () => point(depth_m > 0 ? COVER_WATER : 0), detail: { roughness_m: 3, rock_share: 0.1 } };
  const c = new GroundClipmap(o);
  c.update(0, 0);
  return c;
}

test("a sea's bed is coloured as the open ground it is where it stands out, and its bumps come out as the water leaves", () => {
  const [dry, edge, near, deep] = [0, 0.001, 0.25, 5].map(shoreClip) as [GroundClipmap, GroundClipmap, GroundClipmap, GroundClipmap];
  const sand = groundColours({ z: 0, cover: 0, material: 1, albedo: 0.24, depth: 0 }).albedo;
  for (const c of [dry, edge, near, deep]) for (let b = 0; b < 3; b++) assert.ok(Math.abs(c.look[b]! - sand[b]!) < 1e-6);
  assert.equal(new Set([dry, edge, near, deep].map((c) => c.grain[3])).size, 1, "as rough to the light");
  const bump = (c: GroundClipmap) => c.amplitudeAt(1, 0);
  assert.ok(bump(dry) > 0 && Math.abs(bump(edge) / bump(dry) - 1) < 0.01 && Math.abs(bump(near) / bump(dry) - 0.5) < 0.01);
  assert.equal(bump(deep), 0, "deep under, flat: a rough shelf grows no islands");
});
