// GD2: a world's ground at another date: the sea lower in the same basins, the steam over it, and the air that is left.
import { test } from "node:test";
import assert from "node:assert/strict";
import type { LivingRead, SurfaceTile } from "../../ui-contract/src/index.ts";
import { airFactsThen, CHAR, flamesOver, hazeUnder, readLiving, seaStandsAt, steamSky, withSeaAt } from "../src/index.ts";

const N = 32;
/** A face whose left half is a sea growing evenly from nothing to 4 km deep, a lake on a hill, sea ice in one corner. */
const face = (f: number): SurfaceTile => {
  const elevation_dm = new Int32Array(N * N);
  const cover = new Uint8Array(N * N);
  for (let k = 0; k < N * N; k++) {
    const i = k % N;
    elevation_dm[k] = i < N / 2 ? -Math.round((40000 * (i + 0.5)) / (N / 2)) : 5000;
    cover[k] = i < N / 2 ? 1 : 0;
  }
  cover[N - 1] = 1;
  cover[15] = 4;
  return { key: { face: f, level: 0, x: 0, y: 0 }, samples: N, spacing_m: 1e5, elevation_dm, cover, material: new Uint8Array(N * N), albedo: new Uint16Array(N * N), snow: new Uint8Array(N * N) } as unknown as SurfaceTile;
};
const map = [0, 1, 2, 3, 4, 5].map(face);

test("the sea stands where the world's own basins hold what is left of it", () => {
  assert.equal(seaStandsAt(map, 1), 0);
  assert.equal(seaStandsAt(map, 0), Number.NEGATIVE_INFINITY);
  // A wedge: what is left of its volume falls as the square of the depth left, near enough for the cube's own weights.
  const half = seaStandsAt(map, 0.25);
  assert.ok(half < -1700 && half > -2300, `${half}`);
  const run = [0.95, 0.7, 0.4, 0.1].map((s) => seaStandsAt(map, s));
  assert.ok(run.every((z, i) => z < (run[i - 1] ?? 0)), run.join());
  assert.equal(seaStandsAt([{ ...map[0]!, cover: new Uint8Array(N * N) }], 0.5), 0, "no sea, nothing to lower");
});

test("ground above the new shore is bare, the rest still sea, and the ice has gone with the cold", () => {
  assert.equal(withSeaAt(map, 0), map, "today's ground is handed back as it is");
  const [t] = withSeaAt(map, -2000);
  for (let i = 0; i < N / 2; i++) assert.equal(t!.cover[i], map[0]!.elevation_dm[i]! / 10 < -2000 ? 1 : 0, `column ${i}`);
  assert.equal(t!.cover[N - 1], 0, "the lake on the hill has boiled dry");
  assert.equal(t!.snow, undefined);
  // A lake's own depth goes with its water (L7j).
  const lake_dm = new Uint32Array(N * N);
  lake_dm[N - 1] = 300;
  assert.equal(withSeaAt([{ ...map[0]!, lake_dm }], -2000)[0]!.lake_dm![N - 1], 0);
  assert.equal(map[0]!.cover[15], 4, "the map itself is untouched");
});

const world = { gravity_m_s2: 9.8, radius_m: 6e6 };
test("the air at a date is the kernel's, gas by gas, but for steam deeper than the light tables follow", () => {
  const f = airFactsThen(world, { pressure_bar: 1, gases: { n2: 0.4, o2: 0.1, h2o: 0.5 }, steam_pa: 5e4, t_surface_k: 400 })!;
  assert.ok(Math.abs(f.pressure_pa - 1e5) < 1e-6);
  assert.deepEqual([f.composition.N2, f.composition.O2, f.composition.H2O].map((x) => Math.round(x! * 1000)), [400, 100, 500]);
  assert.equal(f.temperature_k, 400);
  assert.equal(airFactsThen(world, { pressure_bar: 0, gases: {}, steam_pa: 0, t_surface_k: 400 }), null, "no air at all");
  const deep = airFactsThen(world, { pressure_bar: 271, gases: { n2: 0.8 / 271, o2: 0.2 / 271, h2o: 270 / 271 }, steam_pa: 2.7e7, t_surface_k: 1700 })!;
  assert.ok(deep.pressure_pa <= 2.0001e5, "the light tables are never asked about a deep sea of steam");
  assert.ok(Math.abs(deep.composition.N2! - 0.4) < 1e-6, "the gases under it keep their weight");
});

test("steam closes the sky, and the deeper it is the darker the ground under it", () => {
  assert.equal(steamSky(100, 1, 1, 9.8), null);
  const [thin, boil, deep] = [2.7e4, 1e5, 2.7e7].map((pa) => steamSky(pa, 0.9, 1 + pa / 1e5, 9.8, 100)!.deck!);
  assert.ok(thin!.cover < 0.5 && boil!.cover > thin!.cover && deep!.cover > 0.99, `${thin!.cover} ${boil!.cover} ${deep!.cover}`);
  assert.ok(deep!.optical_depth > 2 * boil!.optical_depth);
  assert.ok(boil!.base_m > 100 && steamSky(1e7, 0, 100, 9.8)!.deck!.base_m > boil!.base_m, "held higher over dry hot ground");
  // The last wisp hides nothing.
  assert.ok(steamSky(1, 0, 1e-5, 9.8)!.deck!.optical_depth < 0.1);
});

test("today's dust goes as the steam's cloud closes, never all in one step", () => {
  const dust = { tau: 0.4, albedo: [0.9, 0.8, 0.7], g: 0.7 };
  assert.equal(hazeUnder(dust, 0), dust);
  assert.equal(hazeUnder(dust, 1), null);
  assert.equal(hazeUnder(null, 0.3), null);
  let was = dust.tau;
  for (let pa = 1e3; pa < 2e5; pa *= 1.005) {
    const tau = hazeUnder(dust, steamSky(pa, 0.9, 1 + pa / 1e5, 9.8)?.deck?.cover ?? 0)?.tau ?? 0;
    assert.ok(tau <= was && was - tau < 0.05 * dust.tau, `${pa} Pa: ${was} to ${tau}`);
    was = tau;
  }
  assert.ok(was < 0.02 * dust.tau, `${was} left under a closed sky`);
});

test("plants the heat has just killed stand burnt where they stood, and flames stand only on plants", async () => {
  const colours = [{ lineage: "flora", label: "", word: "green", rgb: [0.05, 0.2, 0.04] }];
  const tiles = [{ key: { face: 0, level: 0, x: 0, y: 0 } }] as unknown as LivingRead["tiles"];
  const reader = (burning: boolean) => ({
    livingCover: async (a: { under?: object }) => ({ ok: true as const, living: { alive: true, land_life: true, tiles: a.under ? [] : tiles, why: [], ...(a.under ? { then: { t_surface_k: 340, burning } } : { look: { colours, kinds: [] } }) } as unknown as LivingRead }),
  });
  const under = { starlight: 1.1, sea_left: 0.99, air_left: 1, steam_pa: 2e4 };
  const burnt = await readLiving(reader(true), "s", "b", tiles, under);
  assert.deepEqual(burnt!.look!.colours[0]!.rgb, CHAR);
  assert.equal(burnt!.tiles.length, 1);
  assert.equal((await readLiving(reader(false), "s", "b", tiles, under))!.tiles.length, 0, "once the fire is over nothing stands");
  const f = flamesOver((x) => (x > 0 ? 0.9 : 0), () => 12, 4);
  assert.ok(f.length > 100 && f.every((x) => x.at[0] > 0 && x.at[2] === 12 && x.tall_m > 1), `${f.length}`);
  assert.deepEqual(f, flamesOver((x) => (x > 0 ? 0.9 : 0), () => 12, 4), "the same every time");
});
