// A pack's set goes to the river one of its things belongs by, and a thing among hills to the roughest ground near.
import { test } from "node:test";
import assert from "node:assert/strict";
import type { River } from "../src/ground-rivers.ts";
import { BANK_ROOM_M, bankShift, craterOn, metresFrom, roughest, settleSet, type SetReader } from "../src/settle-set.ts";
import { flatOnceWorked } from "../src/base-round.ts";
import { roundDam } from "../src/settle-dam.ts";
import type { Patch } from "../src/surface-patch.ts";
import { spotBeside } from "../../ui-contract/src/index.ts";

const R = 6.2e6;
const at = { lat_deg: -2.5, lon_deg: 139.2 };
/** A river through points in metres east and north of the site, 40 m wide, its bank 5 m over its bed. */
const river = (pts: [number, number][], state = "flowing"): River => ({
  id: 1,
  state,
  style: "straight",
  slope: 0.001,
  vertices: pts.map(([e, n]) => ({ ...spotBeside(at, R, e, n), z_m: 98, bank_m: 100, width_m: 30, depth_m: 3, channel_width_m: 40, channel_depth_m: 4, speed_m_s: 1, heading_rad: 0 })),
});
const things = [{ design: "pad", name: "pad", east_m: 0, north_m: 0 }, { design: "station", name: "station", east_m: -2000, north_m: 2500, near: "river" as const }];

test("the whole set moves so that the thing by the river stands on its bank, on the side it was", () => {
  const { shift, across } = bankShift([river([[-20000, 9000], [20000, 9000]])], at, R, things, 1)!;
  // 20 m of half channel, 10 m of bank (5 m at one in two), and the room round the station.
  assert.ok(Math.abs(shift[0]) < 5, `${shift}`);
  assert.ok(Math.abs(shift[1] - (9000 - 30 - BANK_ROOM_M - 2500)) < 5, `${shift}`);
  // Straight across the water, as far from it.
  assert.ok(Math.hypot(across[0] + 2000, across[1] - (9000 + 30 + BANK_ROOM_M)) < 5, `${across}`);
});

test("a dry bed is no river, and a river that would run through the pad sends the station to the other bank or on", () => {
  assert.equal(bankShift([river([[-20000, 9000], [20000, 9000]], "dry")], at, R, things, 1), null);
  // A bend: past the station's stretch the river turns down through where the pad would stand.
  const bent = [river([[-20000, 9000], [0, 9000], [0, -20000]])];
  const [e, n] = bankShift(bent, at, R, things, 1)!.shift;
  const clear = (x: number, y: number) => Math.min(x < 0 ? Math.abs(y - 9000) : Math.hypot(x, y - 9000), y < 9000 ? Math.abs(x) : Infinity);
  for (const t of things) assert.ok(clear(t.east_m + e, t.north_m + n) >= 30 + BANK_ROOM_M - 5, `${t.name} ${e} ${n}`);
});

test("among hills means the roughest ground within reach, not the highest", () => {
  const n = 91;
  const half_m = 4500;
  const step_m = 100;
  const height_m = new Float32Array(n * n);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const [x, y] = [i * step_m - half_m, j * step_m - half_m];
      // Smooth ground rising to the west, higher there than the one steep hill at (2000, 1000).
      height_m[j * n + i] = -0.06 * x + 200 * Math.exp(-((x - 2000) ** 2 + (y - 1000) ** 2) / 600 ** 2);
    }
  const r = roughest({ n, half_m, step_m, height_m } as unknown as Patch, 4000, 500)!;
  assert.ok(Math.hypot(r.x - 2000, r.y - 1000) < 900 && r.relief_m > 80, JSON.stringify(r));
});

test("a world with no river near keeps the set where it was put and says so; what orbits has no spot", async () => {
  const k = { groundCharacter: async () => ({ ok: true, ground: { rivers: [] } }), surfaceTilesAt: async () => ({ ok: false, code: "x", message: "" }) } as unknown as SetReader;
  const r = await settleSet(k, "s", "b", R, at, { things: [...things, { design: "ship", name: "ship", east_m: 0, north_m: 0, height_km: 400 }] });
  assert.deepEqual(r.spots[0], spotBeside(at, R, 0, 0));
  assert.equal(r.spots[2], null);
  assert.match(r.says[0]!, /no river runs within 60 km/);
  const [e, n] = metresFrom(at, r.spots[1]!, R);
  assert.ok(Math.hypot(e + 2000, n - 2500) < 5);
});

test("a dam takes the set to its valley and turns it with the river: station and tower at the wall's ends, the base on the flood plain", async () => {
  // A river running north; the wall 200 m across it at the site, its lake to the south, so up the valley is south and
  // the set's own end, on the right looking up it, is the west one.
  const wall = [spotBeside(at, R, -100, 0), spotBeside(at, R, 100, 0)].map((p): [number, number] => [p.lat_deg, p.lon_deg]);
  const lake = { level_m: 57, spills: false, runs_on: false, area_m2: 1, volume_m3: 1, deepest_m: 57, reaches_m: 2900, middle: [at.lat_deg, at.lon_deg], cell_m: 100, rows: Array.from({ length: 28 }, (_, i) => [-29 + i, -1, 1]) };
  const cut = (y: number) => ({ ...Object.fromEntries((["at", "left", "right"] as const).map((key, i) => [key, ((p) => [p.lat_deg, p.lon_deg])(spotBeside(at, R, [0, -300, 300][i]!, y))])), level_m: 1, deep_m: 1, flow_m3_s: 1, speed_m_s: 1, along_m: y, after_s: 1 });
  const dam = { wall, length_m: 200, crest_m: 160, foot_m: 100, foot: [at.lat_deg, at.lon_deg], lake, flood: { spill: { cuts: [500, 1500, 2500, 3500].map(cut), places: [] } } };
  const asked: { storm?: unknown; freeboard_m?: number }[] = [];
  const k = {
    groundCharacter: async () => ({ ok: true, ground: { rivers: [river([[0, -20000], [0, 20000]])] } }),
    readDams: async (a: { storm?: unknown }) => (asked.push(a), { ok: true, read: { body: "b", label: "B", gravity_m_s2: 9, dams: [dam] } }),
    surfaceTilesAt: async () => ({ ok: false, code: "no", message: "no" }),
  } as unknown as SetReader;
  const set = [
    { design: "pad", name: "pad", east_m: -100, north_m: -160 },
    { design: "base", name: "base", east_m: 0, north_m: 0, near: "flood plain" as const, level_m: 30 },
    { design: "station", name: "station", east_m: -1500, north_m: 2000, near: "dam" as const, level_m: 40 },
    { design: "tower", name: "tower", east_m: 0, north_m: 0, near: "dam's far end" as const },
    { design: "drums", name: "drums", east_m: 0, north_m: 0, near: "below the dam" as const, level_m: 30 },
    { design: "wreck", name: "wreck", east_m: -500, north_m: 12000, near: "hills" as const, buried: 0.3 },
  ];
  const r = await settleSet(k, "s", "b", R, spotBeside(at, R, 2000, -100), { things: set, dam: { name: "Low Dam", height_m: 60, freeboard_m: 2, basin: { long_m: 1000, half_m: 250, deep_m: 20 } } });
  const xy = r.spots.map((s) => metresFrom(at, s!, R));
  const is = (i: number, x: number, y: number) => assert.ok(Math.hypot(xy[i]![0] - x, xy[i]![1] - y) < 5, `${set[i]!.name} ${xy[i]}`);
  is(2, -120, 0);
  is(3, 110, 0);
  // Down the river, on the station's side: 30 m of channel and bank, then the pad.
  is(4, -60, 120);
  // 2.5 km down the river, dug into the hill at the flood's edge, its north to the river; the pad keeps its place by it.
  is(1, -315, 2500);
  is(0, -475, 2600);
  // 1 km to the west of north and 10 km up the valley of the station, turned with it: up is south, so west is its right.
  is(5, -120 - 1000, -10000);
  assert.equal(r.spots[5]!.buried, 0.3);
  assert.deepEqual([0, 1, 2, 3, 4, 5].map((i) => r.spots[i]!.faces_deg), [90, 90, 180, 180, 180, 180]);
  assert.ok(asked.some((a) => a.storm && a.freeboard_m === 2));
  assert.deepEqual(r.works.map((w) => w.name), ["Low Dam", "Low Dam basin", "base ground", "station ground", "tower ground", "drums ground"]);
  assert.equal(r.works[0]!.shape.freeboard_m, 2);
  assert.deepEqual(r.works.map((w) => (w.shape.change as { to_m: number[] }).to_m[0]), [160, 37, -1.5, 160, 160, 103]);
  // The basin runs along the lake, clear of the wall, by digging alone.
  const basin = r.works[1]!.shape;
  assert.equal(basin.only, "dig");
  assert.ok(basin.line.every(([la, lo]) => ((p) => p[1] < -300 && p[1] > -1700 && Math.abs(p[0]) < 20)(metresFrom(at, { lat_deg: la, lon_deg: lo }, R))));
  assert.match(r.says.join("; "), /base on the flood plain below Low Dam; moved .* station is at the end of Low Dam/);
});

test("two things on the flood plain that belong together stand together, each at its own height over the flood", () => {
  const at0 = spotBeside(at, R, 0, 0);
  const p = (x: number, y: number): [number, number] => ((s) => [s.lat_deg, s.lon_deg])(spotBeside(at0, R, x, y));
  const cut = (y: number) => ({ at: p(0, y), left: p(-300, y), right: p(300, y), level_m: 20, deep_m: 1, flow_m3_s: 1, speed_m_s: 1, along_m: y, after_s: 1 });
  const dam = { wall: [p(-100, 0), p(100, 0)], length_m: 200, crest_m: 160, foot_m: 100, foot: p(0, 0), lake: { level_m: 57, middle: p(0, -1500), reaches_m: 2900, cell_m: 100, rows: Array.from({ length: 28 }, (_, i) => [-29 + i, -1, 1]) }, flood: { spill: { cuts: [1000, 2000, 3000].map(cut), places: [] } } } as unknown as Parameters<typeof roundDam>[0];
  const plain = { near: "flood plain" as const };
  const pad = { design: "pad", name: "pad", east_m: 0, north_m: 0, level_m: 26, flood_deep_m: -2, ...plain };
  const base = { design: "base", name: "base", east_m: 150, north_m: 0, level_m: 38, flood_deep_m: 2.5, ...plain };
  const farm = { design: "farm", name: "farm", east_m: 0, north_m: 900, ...plain };
  const station = { design: "station", name: "station", east_m: 0, north_m: 2000, near: "dam" as const };
  const r = roundDam(dam, { name: "Dam", height_m: 60 } as Parameters<typeof roundDam>[1], [pad, base, farm, station], [], R);
  const [a, b, c] = [pad, base, farm].map((t) => metresFrom(at0, r.spots.get(t)!, R)) as [number, number][];
  assert.ok(Math.abs(Math.hypot(b[0] - a[0], b[1] - a[1]) - 150) < 1, `${a} and ${b}`);
  assert.ok(Math.abs(b[0] - a[0]) < 1, "along the valley, not into the river or the hill");
  assert.ok(Math.hypot(c[0] - a[0], c[1] - a[1]) > 900, "one that belongs farther off goes by the flood's own steps");
  const to = (name: string) => (r.works.find((w) => w.name === name)!.shape.change as { to_m: number[] }).to_m[0];
  assert.deepEqual([to("pad ground"), to("base ground")], [22, 17.5]);
  const track = r.works.find((w) => w.name === "pad to base")!.shape;
  assert.deepEqual((track.change as { to_m: number[] }).to_m, [22, 17.5], "a made-up track from one's ground to the other's");
  assert.deepEqual(track.line.map(([la, lo]) => Math.round(Math.abs(metresFrom(at0, { lat_deg: la, lon_deg: lo }, R)[1] - a[1]))), [22, 116]);
  // A river close by the base's middle: the base moves back from it until its levelled ground leaves the banks alone.
  const by = roundDam(dam, { name: "Dam", height_m: 60 } as Parameters<typeof roundDam>[1], [pad, base, station], [river([[b[0] + 20, -20000], [b[0] + 20, 20000]])], R);
  const moved = metresFrom(at0, by.spots.get(base)!, R);
  assert.ok(Math.abs(moved[1] - b[1]) < 1 && moved[0] < b[0] - 30, `${moved}`);
  assert.deepEqual(by.spots.get(pad), r.spots.get(pad), "the pad stays");
  assert.ok(!r.works.some((w) => /farm/.test(w.name) && w.kind === "track"));
});

test("a vehicle is parked on the ground as it will be: on the top of what is levelled, never on its banks", () => {
  const p = (x: number, y: number): [number, number] => ((s) => [s.lat_deg, s.lon_deg])(spotBeside(at, R, x, y));
  const works = [
    { line: [p(0, 0)], half_width_m: 40, side_m: 20, change: { to_m: [5] } },
    { line: [p(40, 0), p(140, 0)], half_width_m: 4, side_m: 20, change: { to_m: [5, 9] } },
    { line: [p(0, 300)], half_width_m: 40, side_m: 20, change: { to_m: [5] }, only: "fill" as const },
  ];
  // The old ground: too steep everywhere east of the middle.
  const fit = flatOnceWorked((x) => x < 0, works, at, R)!;
  assert.deepEqual([[30, 0], [50, 0], [-50, 0], [-70, 0], [90, 15], [0, 300], [-10, 300]].map(([x, y]) => fit(x!, y!)), [true, false, false, true, false, false, true]);
  assert.equal(flatOnceWorked(undefined, [], at, R), undefined);
});

test("a light on the track between two that stand together stays on it when the second moves back from the river", async () => {
  const wall = [spotBeside(at, R, -100, 0), spotBeside(at, R, 100, 0)].map((p): [number, number] => [p.lat_deg, p.lon_deg]);
  const ll = (x: number, y: number) => ((p) => [p.lat_deg, p.lon_deg])(spotBeside(at, R, x, y));
  const dam = { wall, length_m: 200, crest_m: 160, foot_m: 100, foot: [at.lat_deg, at.lon_deg], lake: { level_m: 57, middle: ll(0, -1500), reaches_m: 2900, cell_m: 100, rows: Array.from({ length: 28 }, (_, i) => [-29 + i, -1, 1]) }, flood: { spill: { cuts: [{ at: ll(0, 2000), left: ll(-100, 2000), right: ll(100, 2000), level_m: 1, along_m: 2000 }], places: [] } } };
  // The river bends toward the base, which comes first or second down the valley.
  const bend = river([[0, -20000], [0, 1990], [-90, 2100], [-90, 2300], [0, 20000]]);
  const k = { groundCharacter: async () => ({ ok: true, ground: { rivers: [bend] } }), readDams: async () => ({ ok: true, read: { body: "b", label: "B", gravity_m_s2: 9, dams: [dam] } }), surfaceTilesAt: async () => ({ ok: false, code: "no", message: "no" }) } as unknown as SetReader;
  const set = [
    { design: "pad", name: "pad", east_m: 0, north_m: 0, near: "flood plain" as const, level_m: 26 },
    { design: "base", name: "base", east_m: -150, north_m: 0, near: "flood plain" as const, level_m: 48 },
    { design: "light", name: "track light", east_m: -75, north_m: 10 },
    { design: "light", name: "pad light", east_m: 6, north_m: 19 },
    { design: "station", name: "station", east_m: 0, north_m: 2000, near: "dam" as const, level_m: 40 },
  ];
  const r = await settleSet(k, "s", "b", R, at, { things: set, dam: { name: "Dam", height_m: 60 } });
  const [pad, base, light, padLight] = r.spots.map((s) => metresFrom(at, s!, R)) as [number, number][];
  const way = Math.hypot(base![0] - pad![0], base![1] - pad![1]);
  const off = Math.abs((light![0] - pad![0]) * (base![1] - pad![1]) - (light![1] - pad![1]) * (base![0] - pad![0])) / way;
  assert.ok(way > 152, `the base moved back: ${way}`);
  assert.ok(off < 12, `${off} m off the track`);
  assert.ok(Math.abs(Math.hypot(padLight![0] - pad![0], padLight![1] - pad![1]) - Math.hypot(6, 19)) < 1);
});

test("a crater is a hollow with a rim all round, of the size asked for, and not a pit too steep to build in", () => {
  const n = 161;
  const half_m = 2400;
  const step_m = 30;
  const land = (h: (x: number, y: number) => number) => {
    const height_m = new Float32Array(n * n);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) height_m[j * n + i] = h(i * step_m - half_m, j * step_m - half_m);
    return { n, half_m, step_m, height_m, cover: new Uint8Array(n * n) } as unknown as Patch;
  };
  const bowl = (x: number, y: number, r: number, deep: number) => (e: number, m: number) => -deep * Math.max(0, 1 - ((e - x) ** 2 + (m - y) ** 2) / (r * r));
  // Two craters on a gentle slope: only the one that fits is taken, wherever the other is.
  const [small, wide] = [bowl(-900, 600, 200, 60), bowl(700, -500, 700, 180)];
  const p = land((x, y) => 0.01 * x + small(x, y) + wide(x, y));
  const a = craterOn(p, 150, 300)!;
  assert.ok(Math.hypot(a.x + 900, a.y - 600) < 60 && a.deep_m > 40, JSON.stringify(a));
  const b = craterOn(p, 500, 900)!;
  assert.ok(Math.hypot(b.x - 700, b.y + 500) < 150, JSON.stringify(b));
  // A slope, a valley open at both ends and a shaft are none.
  assert.equal(craterOn(land((x) => 0.1 * x), 200, 600), null);
  assert.equal(craterOn(land((x) => 0.0004 * x * x), 200, 600), null);
  assert.equal(craterOn(land(bowl(0, 0, 200, 400)), 180, 260), null);
});
