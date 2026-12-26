// The kinds of land a world has and a place of each: only what the kernel's reads show is there, the places deep inside it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { COVERS, direction, faceOf, MATERIALS, type SurfaceTile } from "../src/globe.ts";
import { deepestIn, findLand, landOf, readLand, thickestWoods, type LandReader } from "../src/land-kinds.ts";
import type { LivingRead, LivingTile } from "../src/living.ts";
import { dirOfLatLon, zoneCell, zoneCellCentre, type ZoneMap } from "../src/planet-map.ts";
import type { PointOfInterest } from "../src/points-of-interest.ts";

const N = 33;
const FACES = [0, 1, 2, 3, 4, 5];
/** Six faces of one ground, with `at` changing samples by direction. */
const ground = (at: (d: readonly number[]) => { material?: (typeof MATERIALS)[number]; cover?: (typeof COVERS)[number]; slope?: number } = () => ({})): SurfaceTile[] =>
  FACES.map((face) => {
    const [material, cover, slope_ddeg] = [new Uint8Array(N * N), new Uint8Array(N * N), new Uint16Array(N * N)];
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        const x = at(direction(face, -1 + (2 * i) / (N - 1), -1 + (2 * j) / (N - 1)));
        material[j * N + i] = MATERIALS.indexOf(x.material ?? "regolith");
        cover[j * N + i] = COVERS.indexOf(x.cover ?? "none");
        slope_ddeg[j * N + i] = x.slope ?? 50;
      }
    return { key: { face, level: 0, x: 0, y: 0 }, samples: N, material, cover, slope_ddeg } as unknown as SurfaceTile;
  });
/** Two climates parted by latitude, one a pack made up. */
const ZONES: ZoneMap = {
  n: 16,
  codes: Array.from({ length: 6 * 256 }, (_, c) => (Math.abs(zoneCellCentre(16, c)[2]) > 0.5 ? "a" : "b")).join(""),
  areas: [
    { area: "ice-cap", label: "Ice cap", because: "Snow outlasts the summer.", share: 0.5 },
    { area: "methane-marsh", label: "Methane marsh", because: "Methane pools.", share: 0.5 },
  ],
  extremes: [],
};
function woods(f: number, stands: { i: number; j: number; closure: number; canopy_m: number }[]): LivingTile {
  const [closure, ground, moist, canopy_dm] = [new Uint8Array(N * N), new Uint8Array(N * N), new Uint8Array(N * N), new Uint16Array(N * N)];
  for (const w of stands)
    for (let j = w.j - 2; j <= w.j + 2; j++)
      for (let i = w.i - 2; i <= w.i + 2; i++) {
        closure[j * N + i] = Math.round(w.closure * 255);
        moist[j * N + i] = 230;
        canopy_dm[j * N + i] = w.canopy_m * 10;
      }
  return { key: { face: f, level: 0, x: 0, y: 0 }, samples: N, closure, ground, moist, canopy_dm } as unknown as LivingTile;
}
const LIFE = { alive: true, land_life: true, why: [], tiles: FACES.map((f) => woods(f, f === 0 ? [{ i: 8, j: 8, closure: 0.9, canopy_m: 40 }, { i: 24, j: 24, closure: 0.8, canopy_m: 25 }] : f === 2 ? [{ i: 16, j: 16, closure: 0.4, canopy_m: 50 }] : [])) } as LivingRead;
const mark = (id: string, kind: string, size_m: number, name: string | null = null): PointOfInterest => ({ id, kind, size_m, name, lat_deg: 10, lon_deg: 20, notable: true, from: "register" });
const ids = (l: { kinds: { id: string }[] }) => l.kinds.map((k) => k.id);

test("a bare world offers no woods, and no climate or rock that is the same everywhere", () => {
  const bare = landOf(ground(), { ...ZONES, codes: "a".repeat(6 * 256) }, { alive: false, land_life: false, why: ["nothing lives"], tiles: [] }, [mark("c1", "crater", 5000)]);
  assert.deepEqual(ids(bare), ["landform:flat", "landform:crater"]);
  // Two rocks part it, so they are offered.
  assert.deepEqual(ids(landOf(ground((d) => ({ material: d[0]! > 0.5 ? "basalt" : "regolith" })), null, null)), ["ground:regolith", "ground:basalt", "landform:flat"]);
});

test("a world's climates are the pack's own, whatever they are, and shares are of the land, not the sea", () => {
  const l = landOf(ground((d) => ({ cover: d[2]! < -0.1 ? "hydrocarbon" : "none" })), ZONES, null);
  assert.deepEqual(ids(l).sort(), ["climate:ice-cap", "climate:methane-marsh", "landform:flat"]);
  assert.equal(l.kinds.find((k) => k.id === "climate:methane-marsh")!.label, "Methane marsh");
  assert.ok(Math.abs(l.kinds.reduce((a, k) => a + (k.share ?? 0), 0) - 1) < 1e-9);
  // Nowhere it names is under the sea.
  for (const k of l.kinds) for (const p of deepestIn(l, k.id)) assert.ok(dirOfLatLon(p.lat_deg, p.lon_deg)[2] > -0.15, `${k.id} at ${p.lat_deg}`);
});

test("a kind's place is deep inside it, and the next ones lie apart", () => {
  const l = landOf(ground(), ZONES, null);
  const caps = deepestIn(l, "climate:ice-cap");
  assert.ok(Math.abs(caps[0]!.lat_deg) > 75, JSON.stringify(caps[0]));
  assert.ok(caps.length > 1);
  assert.ok(Math.abs(deepestIn(l, "climate:methane-marsh")[0]!.lat_deg) < 10);
  for (const p of caps) assert.ok(l.of[zoneCell(l, dirOfLatLon(p.lat_deg, p.lon_deg))]!.includes("climate:ice-cap"));
});

const rain = (wet: (lat: number) => number) => async (q: { lat?: number }) => ({ ok: true, data: { lat_deg: q.lat, lon_deg: 0, now: { temperature_k: 300, pressure_bar: 1, clouds: [], in_the_air: [], falling_mm_day: wet(q.lat!) } } });
const kernel = (o: Partial<Record<keyof LandReader, unknown>> = {}) =>
  ({
    surfaceTiles: async () => ({ ok: true, tiles: ground() }),
    surveyClimate: async () => ({ ok: false, code: "x", message: "" }),
    livingCover: async () => ({ ok: true, living: LIFE }),
    weather: rain(() => 0),
    planDescent: async (q: { lat_deg: number }) => ({ ok: true, plan: { site: { slope_deg: Math.abs(q.lat_deg), local_slope_deg: 0, under_liquid: null } } }),
    ...o,
  }) as unknown as LandReader;
const WHERE = { system: "s", body: "b", day: 0 };

test("thick woods go to the ones it rains on, and a second look to the next", async () => {
  const [tall, low] = thickestWoods(LIFE);
  assert.ok(tall!.canopy_m === 40 && low!.canopy_m === 25 && thickestWoods(LIFE).length === 2, "open woods are not thick ones");
  const k = kernel({ weather: rain((lat) => (Math.abs(lat - low!.lat_deg) < 8 ? 12 : 0)) });
  const r = await readLand(k, WHERE);
  assert.ok(r.ok && ids(r.land).includes("living:woods") && ids(r.land).includes("living:open-woods"));
  const first = await findLand(k, WHERE, r.land, "living:woods");
  assert.ok(first.ok && first.at.lat_deg === low!.lat_deg && /25 m .* 12 mm a day/.test(first.at.says), JSON.stringify(first));
  const next = await findLand(k, WHERE, r.land, "living:woods", { turn: 1 });
  assert.ok(next.ok && next.at.lat_deg === tall!.lat_deg && /nothing is falling/.test(next.at.says));
  const round = await findLand(k, WHERE, r.land, "living:woods", { turn: 2 });
  assert.ok(round.ok && round.at.lat_deg === low!.lat_deg);
});

test("flat ground is the spot the kernel calls least sloping; a landform can be asked for by size", async () => {
  const k = kernel();
  const l = landOf(ground(), ZONES, null, [mark("a", "crater", 900_000), mark("b", "crater", 30_000), mark("c", "crater", 2_000), mark("d", "crater", 200_000, "Tycho")]);
  const flat = await findLand(k, WHERE, l, "landform:flat");
  assert.ok(flat.ok && /slopes/.test(flat.at.says));
  const named = await findLand(k, WHERE, l, "landform:crater");
  assert.ok(named.ok && named.at.label === "Tycho");
  const fits = await findLand(k, WHERE, l, "landform:crater", { size_m: [1000, 5000] });
  assert.ok(fits.ok && fits.at.size_m === 2000 && fits.at.label === "Crater", "one with no name goes by what it is");
  const none = await findLand(k, WHERE, l, "landform:crater", { size_m: [1, 2] });
  assert.ok(!none.ok && /size/.test(none.why));
  const absent = await findLand(k, WHERE, l, "living:woods");
  assert.ok(!absent.ok);
});

test("the cells asked of a tile are the ones under them", () => {
  // Basalt on one side of the world only: its places are there.
  const l = landOf(ground((d) => ({ material: d[1]! > 0.2 ? "basalt" : "regolith" })), null, null);
  for (const p of deepestIn(l, "ground:basalt")) assert.ok(dirOfLatLon(p.lat_deg, p.lon_deg)[1] > 0.2);
  assert.equal(faceOf(dirOfLatLon(0, 90)).face, 2);
});
