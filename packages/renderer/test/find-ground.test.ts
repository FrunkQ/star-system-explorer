// Finding a jungle: the thickest, wettest woods on the whole-world tiles, then the one it rains on now.
import { test } from "node:test";
import assert from "node:assert/strict";
import type { LivingRead, LivingTile } from "../../ui-contract/src/index.ts";
import { findJungle, findSetting, stormOver, stormPaths, thickestWoods, type SettingReader } from "../src/find-ground.ts";
import { faceDirection } from "../src/texture-ladder.ts";
import type { LivingReader } from "../src/living-look.ts";

const N = 33;
/** One face with round woods on it: where (sample), how closed, how tall. */
function face(f: number, woods: { i: number; j: number; closure: number; canopy_m: number; moist: number }[]): LivingTile {
  const closure = new Uint8Array(N * N);
  const canopy_dm = new Uint16Array(N * N);
  const moist = new Uint8Array(N * N);
  for (const w of woods)
    for (let j = w.j - 2; j <= w.j + 2; j++)
      for (let i = w.i - 2; i <= w.i + 2; i++) {
        closure[j * N + i] = Math.round(w.closure * 255);
        canopy_dm[j * N + i] = w.canopy_m * 10;
        moist[j * N + i] = Math.round(w.moist * 255);
      }
  return { key: { face: f, level: 0, x: 0, y: 0 }, samples: N, closure, canopy_dm, moist } as unknown as LivingTile;
}
const read = (tiles: LivingTile[], land_life = true) => ({ land_life, why: ["nothing came ashore"], tiles }) as unknown as LivingRead;
const reader = (r: LivingRead): LivingReader => ({ livingCover: async () => ({ ok: true, living: r }) });
const at = (f: number, i: number, j: number) => {
  const d = faceDirection(f, -1 + (2 * i) / (N - 1), -1 + (2 * j) / (N - 1));
  return { lat: (Math.asin(d[2]) * 180) / Math.PI, lon: (Math.atan2(d[1], d[0]) * 180) / Math.PI };
};

const TILES = [face(0, [{ i: 8, j: 8, closure: 0.9, canopy_m: 40, moist: 0.9 }, { i: 24, j: 24, closure: 0.8, canopy_m: 25, moist: 0.8 }]), face(2, [{ i: 16, j: 16, closure: 0.4, canopy_m: 50, moist: 1 }])];

test("the thickest woods come first, one place for each wood, and open ground is not one", () => {
  const w = thickestWoods(read(TILES));
  assert.equal(w.length, 2);
  const best = at(0, 8, 8);
  assert.ok(Math.hypot(w[0]!.lat_deg - best.lat, w[0]!.lon_deg - best.lon) < 8, JSON.stringify(w[0]));
  assert.ok(w[0]!.canopy_m === 40 && w[1]!.canopy_m === 25);
});

test("of those it takes the one it rains on, else the thickest", async () => {
  const second = at(0, 24, 24);
  const wet = await findJungle(reader(read(TILES)), "s", "b", async (lat) => (Math.abs(lat - second.lat) < 8 ? 12 : 0));
  assert.ok(wet.ok && wet.at.canopy_m === 25 && wet.rain_mm_day === 12);
  const dry = await findJungle(reader(read(TILES)), "s", "b", async () => 0);
  assert.ok(dry.ok && dry.at.canopy_m === 40 && dry.rain_mm_day === 0);
});

test("a world with nothing on its land, or no woods, says so", async () => {
  const bare = await findJungle(reader(read([], false)), "s", "b", async () => 0);
  assert.ok(!bare.ok && /nothing came ashore/.test(bare.why));
  const open = await findJungle(reader(read([TILES[1]!])), "s", "b", async () => 0);
  assert.ok(!open.ok && /no wood closes/.test(open.why));
});

// A storm track is [day, latitude, longitude]; this one crosses the second wood on day 12, from 30 degrees to its east.
const second = at(0, 24, 24);
const storm = (size_km: number, strength: number, off_deg: number, born = 6) => ({
  id: `s-${off_deg}-${born}`, kind: "tropical-cyclone", lat_deg: second.lat + off_deg, lon_deg: second.lon + 30, size_km, strength, born, ends: born + 9, why: "",
  track: [[born, second.lat + off_deg, second.lon + 30], [born + 6, second.lat + off_deg, second.lon], [born + 9, second.lat + off_deg, second.lon - 15]],
});
const R = 6.2e6;
const setting = (storms: object[], rain: (lat: number) => number, flow = false): SettingReader =>
  ({
    ...reader(read(TILES)),
    weather: async (q: { want: string; lat?: number }) =>
      q.want === "systems" ? { ok: true, data: storms } : { ok: true, data: { lat_deg: q.lat, lon_deg: 0, now: { temperature_k: 300, pressure_bar: 1, clouds: [], in_the_air: [], falling_mm_day: rain(q.lat!) } } },
    surfaceTiles: async () => ({ ok: flow, tiles: [] }),
    surfaceTilesAt: async () => ({ ok: false, code: "x", message: "" }),
    groundCharacter: async () => ({ ok: true, ground: { rivers: [] } }),
  }) as unknown as SettingReader;
const where = { system: "s", body: "b", day: 0, radius_m: R };

test("a storm is on a place once its middle is near, not when its edge brushes by; one already there is not coming", () => {
  const d = [Math.cos((second.lat * Math.PI) / 180) * Math.cos((second.lon * Math.PI) / 180), Math.cos((second.lat * Math.PI) / 180) * Math.sin((second.lon * Math.PI) / 180), Math.sin((second.lat * Math.PI) / 180)];
  const over = (s: object[], day = 0) => stormOver(stormPaths(s as never, day), day, d, R);
  const hit = over([storm(600, 50, 0)])!;
  assert.ok(hit.in_days > 9 && hit.in_days < 12 && Math.abs(hit.worst_in_days - 12) < 0.2, JSON.stringify(hit));
  // 6 degrees off is 650 km: past the edge of a 600 km storm.
  assert.equal(over([storm(600, 50, 6)]), null);
  assert.equal(over([storm(600, 50, 0)], 12), null);
  // Of two, the tight hard one, though the wide weak one is there sooner.
  assert.ok(over([storm(3500, 40, 0, 0), storm(600, 50, 0)])!.worst_in_days > 11);
});

test("a set that wants a storm goes where the kernel's own rain is heaviest, not to the tallest woods", async () => {
  const wet = await findSetting(setting([storm(600, 50, 0)], (lat) => (Math.abs(lat - second.lat) < 8 ? 60 : 1)), where, ["storm"]);
  assert.ok(wet.ok && wet.at.canopy_m === 25 && wet.at.storm?.rain_mm_day === 60, JSON.stringify(wet));
  // No storm in reach: the best woods there are, and no storm claimed.
  const calm = await findSetting(setting([], () => 0), where, ["storm"]);
  assert.ok(calm.ok && calm.at.canopy_m === 40 && calm.at.storm === undefined, JSON.stringify(calm));
});

test("a storm that hardly rains does not end the search: it looks on for one that soaks a place", async () => {
  // Thirty woods on one face, a storm over every one, and only the shortest woods get real rain from it.
  const many = face(0, Array.from({ length: 30 }, (_, q) => ({ i: 3 + 5 * (q % 6), j: 3 + 5 * Math.floor(q / 6), closure: 0.9, canopy_m: q === 17 ? 20 : 30, moist: 0.9 })));
  const short = thickestWoods(read([many]), 999, 1).find((w) => w.canopy_m === 20)!;
  const over = { ...storm(9000, 50, 0), track: [[6, 0, -150], [12, 0, 0], [15, 0, 60]] };
  const k = { ...setting([over], (lat) => (Math.abs(lat - short.lat_deg) < 0.01 ? 45 : 5)), livingCover: async () => ({ ok: true, living: read([many]) }) } as unknown as SettingReader;
  const r = await findSetting(k, where, ["storm"]);
  assert.ok(r.ok && r.at.storm?.rain_mm_day === 45, JSON.stringify(r));
});

test("it stops looking once a few places have all that is wanted: each river scan costs the GM time", async () => {
  // Thirty woods on one face, each with a river beside it.
  const many = face(0, Array.from({ length: 30 }, (_, q) => ({ i: 3 + 5 * (q % 6), j: 3 + 5 * Math.floor(q / 6), closure: 0.9, canopy_m: 30, moist: 0.9 })));
  let scans = 0;
  const vertex = { z_m: 1, bank_m: 2, width_m: 30, depth_m: 3, channel_width_m: 40, channel_depth_m: 4, speed_m_s: 1, heading_rad: 0 };
  const k = {
    ...setting([], () => 0),
    livingCover: async () => ({ ok: true, living: read([many]) }),
    groundCharacter: async (q: { site: { lat_deg: number; lon_deg: number } }) => {
      scans++;
      const { lat_deg, lon_deg } = q.site;
      return { ok: true, ground: { rivers: [{ id: 1, state: "flowing", style: "straight", slope: 0.01, vertices: [{ lat_deg, lon_deg, ...vertex }, { lat_deg: lat_deg + 0.1, lon_deg, ...vertex }] }] } };
    },
  } as unknown as SettingReader;
  const r = await findSetting(k, where, ["river"]);
  assert.ok(r.ok && r.at.river_m !== undefined, JSON.stringify(r));
  assert.ok(scans > 0 && scans <= 6, `${scans} scans`);
});
