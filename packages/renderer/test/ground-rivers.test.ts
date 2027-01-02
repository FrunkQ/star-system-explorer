// The kernel's rivers on the baked ground (GU3c): the channel is carved into what is drawn and walked on, at the
// kernel's bankfull width and depth, never feeding the chain of levels; the water is a ribbon at its surface carrying
// the flow; froth follows the Froude number.
import { test } from "node:test";
import assert from "node:assert/strict";
import { seedOf } from "../src/place-noise.ts";
import { GroundClipmap, type ClipmapSetup } from "../src/ground-clipmap.ts";
import { RIVER_BANK_SLOPE, RIVER_FROTH_MAX, riverFroth, riverMesh, riverWaterAt, type River, type RiverVertex } from "../src/ground-rivers.ts";
import { faceOf, type SurfaceTile } from "../../ui-contract/src/index.ts";
import { siteFrame } from "../src/surface-patch.ts";

const R = 6_371_000;
const S = 64;
const LEVEL = 10;
const SPACING = ((Math.PI / 2) * R) / (2 ** LEVEL * S);
const SITE = { lat: 20.26, lon: 106.88 };
const GROUND = 100;

function flatTiles(face: number, cx: number, cy: number, span: number): SurfaceTile[] {
  const out: SurfaceTile[] = [];
  for (let ty = Math.floor((cy - span) / S); ty <= Math.floor((cy + span) / S); ty++)
    for (let tx = Math.floor((cx - span) / S); tx <= Math.floor((cx + span) / S); tx++) {
      const N = S * S;
      out.push({ address: "b", key: { face, level: LEVEL, x: tx, y: ty }, samples: S, spacing_m: SPACING, epoch_myr: 0, elevation_dm: new Array(N).fill(GROUND * 10), material: new Array(N).fill(4), cover: new Array(N).fill(0), albedo: new Array(N).fill(150), slope_ddeg: new Array(N).fill(0), surface_age_myr: new Array(N).fill(3000), pending: [], hash: `${tx}/${ty}` });
    }
  return out;
}

function setup(over: Partial<ClipmapSetup> = {}): ClipmapSetup {
  const up = siteFrame(SITE.lat, SITE.lon).up;
  const { face, u, v } = faceOf(up);
  const N0 = 2 ** LEVEL * S;
  return { seed: seedOf("sol/earth"), tiles: flatTiles(face, ((u + 1) / 2) * N0, ((v + 1) / 2) * N0, 60), level: LEVEL, samples: S, spacing_m: SPACING, radius_m: R, site: SITE, n: 31, levels: 6, beyond: () => ({ z: GROUND, cover: 0, material: 4, albedo: 0.15 }), detail: {}, ...over };
}

/** Which way each triangle of a flat sheet faces: up is positive. */
const facing = (m: { positions: Float32Array; indices: Uint32Array }) =>
  Array.from({ length: m.indices.length / 3 }, (_, t) => {
    const [a, b, c] = [0, 1, 2].map((k) => m.indices[t * 3 + k]! * 3) as [number, number, number];
    const p = m.positions;
    return (p[b]! - p[a]!) * (p[c + 1]! - p[a + 1]!) - (p[b + 1]! - p[a + 1]!) * (p[c]! - p[a]!);
  });

/** A straight river running east through the site: lat fixed, lon from west to east. */
function eastward(state: River["state"], over: Partial<RiverVertex> = {}): River {
  const dlon = 400 / ((R * Math.cos((SITE.lat * Math.PI) / 180) * Math.PI) / 180);
  const vertices: RiverVertex[] = [];
  for (let i = -5; i <= 5; i++) vertices.push({ lat_deg: SITE.lat, lon_deg: SITE.lon + i * dlon, z_m: GROUND - 2, bank_m: GROUND, width_m: 60, depth_m: 3, channel_width_m: 80, channel_depth_m: 4, speed_m_s: 1.3, heading_rad: 0, ...over });
  return { id: 1, state, style: "meandering", liquid: "water", slope: 1e-4, vertices };
}

const local = (d: [number, number, number]): [number, number] => {
  const f = siteFrame(SITE.lat, SITE.lon);
  const up = d[0] * f.up[0] + d[1] * f.up[1] + d[2] * f.up[2];
  return [(R * (d[0] * f.east[0] + d[1] * f.east[1] + d[2] * f.east[2])) / up, (R * (d[0] * f.north[0] + d[1] * f.north[1] + d[2] * f.north[2])) / up];
};

test("a river's channel is carved at the kernel's bankfull width and depth, and never feeds the chain", () => {
  const plain = new GroundClipmap(setup());
  const cut = new GroundClipmap(setup({ rivers: [eastward("flowing")] }));
  plain.update(0, 0);
  cut.update(0, 0);
  assert.ok(plain.levels.every((L, k) => L.h.every((x, q) => Object.is(x, cut.levels[k]!.h[q]))), "the bake never reads a carve");
  // Bed at the centre: the water's surface less its depth (98 − 3 = 95 m), 5 m below the flat ground.
  assert.ok(Math.abs(cut.heightAt(0, 0) - 95) < 0.2, `centre ${cut.heightAt(0, 0)}`);
  // At the bankfull edge (40 m out): the bed plus the bankfull depth, 99 m.
  assert.ok(Math.abs(cut.heightAt(0, 40) - 99) < 0.3, `edge ${cut.heightAt(0, 40)}`);
  // The bank climbs at its slope and meets the ground 1 m higher: 2 m further out.
  assert.ok(Math.abs(cut.heightAt(0, 40 + 1 / RIVER_BANK_SLOPE) - GROUND) < 0.3);
  assert.equal(cut.heightAt(0, 80), plain.heightAt(0, 80));
  assert.equal(cut.carves?.count, 10);
});

test("the water is a ribbon at its surface carrying the flow; ice is dry and white; a dry bed has none", () => {
  const m = riverMesh([eastward("flowing")], local, R, 9.8)!;
  assert.equal(m.wet.every((w) => w === 1), true);
  // The middle vertex (on the site): at the surface; the curve drops the far ones.
  assert.ok(Math.abs(m.positions[10 * 3 + 2]! - 98) < 0.01);
  assert.deepEqual([m.flow[0], m.flow[1], Math.round(m.flow[2]! * 10) / 10], [1, 0, 1.3]);
  // 0.55 of the water's 60 m either side of the line.
  assert.ok(Math.abs(Math.abs(m.positions[10 * 3 + 1]!) - 33) < 0.5);
  assert.ok(facing(m).every((a) => a > 0), "it faces the sky: a sheet facing down is never drawn");
  const ice = riverMesh([eastward("frozen")], local, R, 9.8)!;
  assert.ok(ice.wet.every((w) => w === 0) && ice.flow.every((f) => f === 0) && ice.albedo[0]! > 0.5);
  assert.equal(riverMesh([eastward("dry", { width_m: 0, depth_m: 0, speed_m_s: 0 })], local, R, 9.8), null);
  // The walk stands on the water, not the bed, and on the ground off it.
  assert.ok(Math.abs(riverWaterAt([eastward("flowing")], local)(0, 10) - 98) < 1e-6);
  assert.ok(Number.isNaN(riverWaterAt([eastward("flowing")], local)(0, 40)));
});

test("the water found near by is what asking every stretch of every river finds", () => {
  const rivers = [eastward("flowing"), eastward("frozen", { width_m: 900, z_m: 97 }), eastward("dry", { width_m: 5000 })];
  const water = riverWaterAt(rivers, local);
  const all = (x: number, y: number): number => {
    let best = Number.NaN;
    for (const r of rivers.slice(0, 2))
      for (let i = 0; i + 1 < r.vertices.length; i++) {
        const [a, b] = [r.vertices[i]!, r.vertices[i + 1]!];
        const [p, q] = [a, b].map((v) => local([Math.cos((v.lat_deg * Math.PI) / 180) * Math.cos((v.lon_deg * Math.PI) / 180), Math.cos((v.lat_deg * Math.PI) / 180) * Math.sin((v.lon_deg * Math.PI) / 180), Math.sin((v.lat_deg * Math.PI) / 180)])) as [[number, number], [number, number]];
        const [bx, by] = [q[0] - p[0], q[1] - p[1]];
        const t = Math.min(1, Math.max(0, ((x - p[0]) * bx + (y - p[1]) * by) / (bx * bx + by * by)));
        if (Math.hypot(x - p[0] - t * bx, y - p[1] - t * by) > (a.width_m + t * (b.width_m - a.width_m)) / 2) continue;
        best = Number.isNaN(best) ? a.z_m + t * (b.z_m - a.z_m) : Math.max(best, a.z_m + t * (b.z_m - a.z_m));
      }
    return best;
  };
  let wet = 0;
  for (let x = -6000; x <= 6000; x += 370) for (let y = -700; y <= 700; y += 23) {
    const [got, want] = [water(x, y), all(x, y)];
    if (!Number.isNaN(want)) wet++;
    assert.ok(Object.is(got, want) || Math.abs(got - want) < 1e-9, `${x}, ${y}: ${got} against ${want}`);
  }
  assert.ok(wet > 100);
});

test("froth follows the Froude number: none in calm flow, the most where the flow breaks", () => {
  assert.equal(riverFroth(1.3, 7.6, 9.8), 0);
  assert.equal(riverFroth(5, 1, 9.8), RIVER_FROTH_MAX);
  const mid = riverFroth(2.8, 1, 9.8);
  assert.ok(mid > 0 && mid < RIVER_FROTH_MAX);
  assert.equal(riverFroth(0, 1, 9.8), 0);
});
