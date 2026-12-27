// TP11: the reader every True face is read through, answering for one world as it is at another date of its star's life.
import { test } from "node:test";
import assert from "node:assert/strict";
import { faceUnder } from "../../ui-contract/src/index.ts";
import { readerThen } from "../src/face-then.ts";
import type { FaceReader } from "../src/true-air.ts";
import { COVER_ICE, COVER_WATER } from "../src/surface-patch.ts";

const W = "sys:s/body:w";
/** A face of four samples: deep sea, shallow sea, ice on land, bare land. */
const tile = (face: number) => ({ key: { face, level: 0, x: 0, y: 0 }, samples: 2, elevation_dm: Int32Array.from([-40000, -1000, 5000, 3000]), cover: Uint8Array.from([COVER_WATER, COVER_WATER, COVER_ICE, 0]), material: Uint8Array.from([0, 0, 1, 1]), albedo: Uint16Array.from([60, 60, 600, 280]) });
const cell = { lat_deg: 0, lon_deg: 0, layers: [{ cloud_cover: 0.4, cloud_type: "cumulus", condensate: "water", optical_depth: 5, wind_m_s: [1, 0], turbulence: 0 }], precip_kind: "rain", precip_mm_day: 3, temp_offset_k: 0, lightning_km2_yr: 1, aerosols: [] };
const then = { hot: { pressure_bar: 0.5, gases: { n2: 1 }, t_surface_k: 900 }, steam: { pressure_bar: 100, gases: { n2: 0.01, h2o: 0.99 }, t_surface_k: 580 } };
function reader(said: object) {
  const asked: { under?: unknown }[] = [];
  const k = {
    secret: 7,
    async surfaceTiles() {
      return { ok: true, tiles: [0, 1, 2, 3, 4, 5].map(tile), refused: [] };
    },
    async livingCover(ask: { under?: object }) {
      asked.push(ask);
      return { ok: true, living: { tiles: [], land_life: false, then: { ...ask.under, ...said } } };
    },
    async weather() {
      return { ok: true, data: { key: {}, n: 1, cells: [cell] } };
    },
    async resolvedSystem() {
      return { ok: true, result: { surfaces: [{ address: W, gravity_m_s2: 9.8, reference_radius_m: 6e6, t_surface_now_k: 288 }], facts: { [W]: { "atmosphere.surface_pressure": 101325, "atmosphere.composition.o2": 0.2, "body.radius": 6e6 } } } };
    },
    async campaignNow(this: { secret: number }) {
      return { ok: true, at_s: BigInt(this.secret) };
    },
  };
  return { k: k as unknown as FaceReader, asked };
}
const field = { want: "field", system: "sys:s", body: W };

test("with the sea gone its floor is bare, no ice is left on hot ground, the sky is clear and the air is that date's", async () => {
  const { k, asked } = reader(then.hot);
  const r = await readerThen(k, "sys:s", W, { starlight: 90, sea_left: 0, air_left: 0.5, steam_pa: 0 });
  const t = await r.surfaceTiles("sys:s", W);
  assert.ok(t.ok);
  assert.deepEqual([...t.tiles[0]!.cover], [0, 0, 0, 0]);
  assert.deepEqual([...t.tiles[0]!.albedo], [280, 280, 280, 280], "a dry floor is as bright as this world's open ground, not as the sea or the ice was");
  const today = await k.surfaceTiles("sys:s", W);
  assert.ok(today.ok);
  assert.notEqual(t.tiles[0]!.hash, today.tiles[0]!.hash, "the GPU keeps a picture until a tile's name moves: a dry world under today's name draws today's sea");
  const w = await r.weather(field);
  assert.ok(w.ok);
  assert.deepEqual((w.data as { cells: { layers: unknown[]; precip_mm_day: number }[] }).cells.map((c) => [c.layers.length, c.precip_mm_day]), [[0, 0]]);
  const s = await r.resolvedSystem!("sys:s");
  assert.ok(s.ok);
  assert.equal(s.result.facts[W]!["atmosphere.surface_pressure"], 5e4);
  assert.deepEqual(s.result.facts[W]!["atmosphere.composition_label"], { N2: 1 });
  assert.equal((s.result.surfaces[0] as unknown as { t_surface_now_k: number }).t_surface_now_k, 900);
  await r.livingCover!({ system: "sys:s", body: W, tiles: [] });
  assert.equal((asked.at(-1)!.under as { sea_left: number }).sea_left, 0, "what grows is asked for that date");
  // The session's own methods keep their session, and another world is today's.
  assert.equal(((await r.campaignNow()) as { at_s: bigint }).at_s, 7n);
  assert.deepEqual([...((await r.surfaceTiles("sys:s", "sys:s/body:x")) as { tiles: { cover: Uint8Array }[] }).tiles[0]!.cover], [COVER_WATER, COVER_WATER, COVER_ICE, 0]);
});

test("while the sea boils it stands lower and one deck of cloud closes the sky", async () => {
  const { k } = reader(then.steam);
  const r = await readerThen(k, "sys:s", W, { starlight: 1.3, sea_left: 0.6, air_left: 1, steam_pa: 9.9e6 });
  const t = await r.surfaceTiles("sys:s", W);
  assert.ok(t.ok);
  assert.deepEqual([...t.tiles[0]!.cover], [COVER_WATER, 0, 0, 0], "the shallows are dry, the deep is not");
  const w = await r.weather(field);
  assert.ok(w.ok);
  const [deck] = (w.data as { cells: { layers: { cloud_cover: number; optical_depth: number }[] }[] }).cells[0]!.layers;
  assert.ok(deck!.cloud_cover > 0.99 && deck!.optical_depth > 50, JSON.stringify(deck));
});

test("a date that shows nothing new from space asks for no new face", () => {
  assert.equal(faceUnder(undefined), null);
  assert.equal(faceUnder({ starlight: 1.004 }), null);
  assert.equal(faceUnder({ gone: "swallowed", starlight: 3 }), null);
  const a = faceUnder({ starlight: 1.3, sea_left: 0.8512, air_left: 1, steam_pa: 3e6 })!;
  assert.equal(faceUnder({ starlight: 1.301, sea_left: 0.8513, air_left: 1, steam_pa: 3.001e6 })!.key, a.key);
  assert.notEqual(faceUnder({ starlight: 1.3, sea_left: 0.7, air_left: 1, steam_pa: 3e6 })!.key, a.key);
});
