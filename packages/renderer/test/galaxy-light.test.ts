import { test } from "node:test";
import assert from "node:assert/strict";
import { galaxyLightCloud, lightFacePicture } from "../src/galaxy-light.ts";
import type { GalaxyChart, GalaxyLight, GalaxyLightPart, LightPart } from "../../ui-contract/src/index.ts";

// Test data, not physics: a disc of rings with old and young light, a bulge, one torn satellite's stream, two
// log-spiral arms. Only the sums matter here: the emitters must carry exactly the light the kernel gave each part.
const part = (w: number, rgb: [number, number, number]): LightPart => ({
  seen_w: w,
  linear_srgb: rgb,
  bands: { visible: w, infrared: 2 * w, ultraviolet: 0.5 * w, xray: 1e-6 * w, radio: 1e-9 * w },
  star_formation_kg_s: 0,
  stars_msun: 1e9,
  gas_msun: 1e8,
});
const edges = [0.2, 0.5, 1, 1.6, 2.4, 3.4, 4.6, 6, 7.6, 9.4, 11.4, 13.6, 16];
const rings: GalaxyLightPart[] = edges.slice(0, -1).map((e, i) => ({
  part: "ring",
  index: i,
  inner_kpc: e,
  outer_kpc: edges[i + 1]!,
  tau_v: 0.3,
  metal_ratio: 1,
  old: part(1e35 * Math.exp(-e / 3), [1, 0.8, 0.6]),
  young: part(2e34 * Math.exp(-e / 5), [0.6, 0.8, 1]),
}));
const bulge: GalaxyLightPart = { part: "bulge", half_kpc: 1, light: part(5e35, [1, 0.75, 0.5]) };
const stream: GalaxyLightPart = {
  part: "remains",
  from: "sat",
  kind: "stream",
  stars_msun: 3e8,
  per_msun: part(1e26, [1, 0.8, 0.6]),
  blobs: [
    [20, 0, 2, 1, 1, 1, 0, 0, 0, 1e8],
    [22, 5, 3, 1, 1, 1, 0, 0, 0, 2e8],
  ],
};
const sat: GalaxyLightPart = { part: "satellite", address: "sat2", at_kpc: [60, -20, 10], half_kpc: 0.8, light: part(3e33, [1, 0.85, 0.7]) };
const light = (marks: unknown[] = []) => ({ light: { at_s: 4.35e17, children: [...rings, bulge, stream, sat], shape_kpc: { disc_scale: 3, outer: 16, bulge_half: 1 } } as unknown as GalaxyLight, marks });
const spiral = (off: number) => Array.from({ length: 80 }, (_, i) => [1.5 * Math.exp(0.035 * i), off + 0.12 * i] as [number, number]);
const chartOf = (marks: unknown[]) =>
  ({ key: "test", halo: "test", arms: [spiral(0), spiral(Math.PI)], arm_contrast: 0.6, disc_kpc: 3, barred: false, at_gyr: 13.8, assembly: { marks } }) as unknown as GalaxyChart;

const sum = (a: Float64Array) => a.reduce((s, v) => s + v, 0);
const partsIn = (band: "visible" | "infrared") => {
  const k = band === "visible" ? 683 : 1;
  const ringSum = rings.reduce((s, r) => (r.part === "ring" ? s + (band === "visible" ? r.old.seen_w + r.young.seen_w : r.old.bands.infrared + r.young.bands.infrared) : s), 0);
  const b = band === "visible" ? 5e35 : 1e36;
  const st = (band === "visible" ? 1e26 : 2e26) * 3e8;
  return { disc: k * ringSum, bulge: k * b, remains: k * st, satellites: k * (band === "visible" ? 3e33 : 6e33) };
};

test("the emitters carry exactly the light of the kernel's parts, in each band", () => {
  for (const band of ["visible", "infrared"] as const) {
    const c = galaxyLightCloud(chartOf([]), light().light, band);
    const want = partsIn(band);
    const total = want.disc + want.bulge + want.remains + want.satellites;
    assert.ok(Math.abs(sum(c.lum) / total - 1) < 1e-9, `${band}: ${sum(c.lum)} vs ${total}`);
    assert.ok(Math.abs(c.shares.bulge - want.bulge / total) < 1e-9);
    assert.ok(Math.abs(c.shares.remains - want.remains / total) < 1e-9);
    assert.ok(Math.abs(c.shares.satellites - want.satellites / total) < 1e-9);
    assert.ok(c.reach_kpc > 22, "the stream reaches past the disc");
  }
});

test("the same chart and light give the same emitters", () => {
  const a = galaxyLightCloud(chartOf([]), light().light);
  const b = galaxyLightCloud(chartOf([]), light().light);
  assert.deepEqual(a.at, b.at);
  assert.deepEqual(a.rgb, b.rgb);
});

test("a disturbed history makes the outer disc ragged but keeps its light", () => {
  const calm = galaxyLightCloud(chartOf([]), light().light);
  const marks = [{ kind: "lopsided", began_gyr: 13, fades_gyr: 0, strength: 0.8, caused_by: "sat", shape: {} }];
  const hit = galaxyLightCloud(chartOf(marks), light().light);
  assert.ok(Math.abs(sum(hit.lum) / sum(calm.lum) - 1) < 1e-9);
  // The outer disc's light, summed in sectors as wide as the rag's own size, moves round the disc against the calm
  // disc's own sectors (taken as the ratio, so the arms' own pattern, which both share, cancels).
  const sectors = (c: ReturnType<typeof galaxyLightCloud>) => {
    const v = new Array<number>(12).fill(0);
    for (let i = 0; i < c.lum.length; i++) {
      const x = c.at[3 * i]!;
      const y = c.at[3 * i + 1]!;
      const r = Math.hypot(x, y);
      if (r > 10 && r < 16) v[Math.floor(((Math.atan2(y, x) + Math.PI) / (2 * Math.PI)) * 12) % 12]! += c.lum[i]!;
    }
    return v;
  };
  const spread = (a: number[], b: number[]) => {
    const q = a.map((x, i) => x / b[i]!);
    const m = q.reduce((s, x) => s + x, 0) / q.length;
    return Math.sqrt(q.reduce((s, x) => s + (x - m) ** 2, 0) / q.length) / m;
  };
  const still = sectors(calm);
  assert.ok(spread(sectors(hit), still) > 0.15, `${spread(sectors(hit), still)}`);
  assert.ok(spread(sectors(galaxyLightCloud(chartOf([]), light().light)), still) < 1e-9);
});

test("the face picture is brightest at the middle and black far out", () => {
  const c = galaxyLightCloud(chartOf([]), light().light);
  const w = 64;
  const p = lightFacePicture(c, w, 20);
  const at = (x: number, y: number) => p[(y * w + x) * 4]! + p[(y * w + x) * 4 + 1]! + p[(y * w + x) * 4 + 2]!;
  assert.ok(at(32, 32) > at(32 + 20, 32));
  assert.equal(at(0, 0), 0);
});

test("each ring's gas glow adds exactly its light where the young stars lie, in visible only, and turns them pink", () => {
  const glow = (w: number) => ({ ionising_per_s: 1e52, power_w: 12 * w, seen_w: w, linear_srgb: [1, 0, 0.03] as [number, number, number], lines: [] });
  const glowing = rings.map((r) => (r.part === "ring" ? { ...r, glow: glow(0.1 * r.young.seen_w) } : r));
  const lit = { ...light().light, children: [...glowing, bulge, stream, sat] } as GalaxyLight;
  const plain = galaxyLightCloud(chartOf([]), light().light);
  const pink = galaxyLightCloud(chartOf([]), lit);
  const added = 683 * rings.reduce((s, r) => (r.part === "ring" ? s + 0.1 * r.young.seen_w : s), 0);
  assert.ok(Math.abs(sum(pink.lum) - sum(plain.lum) - added) < 1e-9 * sum(pink.lum), "the glow's lumens, exactly");
  assert.ok(Math.abs(pink.shares.glow - added / sum(pink.lum)) < 1e-9);
  assert.equal(plain.shares.glow, 0);
  // Redder: the whole cloud's red over green, by lumens, rises.
  const redness = (c: typeof pink) => {
    let r = 0;
    let g = 0;
    for (let i = 0; i < c.lum.length; i++) {
      const y = 0.2126 * c.rgb[3 * i]! + 0.7152 * c.rgb[3 * i + 1]! + 0.0722 * c.rgb[3 * i + 2]! || 1;
      r += (c.lum[i]! * c.rgb[3 * i]!) / y;
      g += (c.lum[i]! * c.rgb[3 * i + 1]!) / y;
    }
    return r / g;
  };
  assert.ok(redness(pink) > redness(plain) * 1.01, `${redness(pink)} vs ${redness(plain)}`);
  // Infrared ignores it.
  assert.ok(Math.abs(sum(galaxyLightCloud(chartOf([]), lit, "infrared").lum) / sum(galaxyLightCloud(chartOf([]), light().light, "infrared").lum) - 1) < 1e-12);
});
