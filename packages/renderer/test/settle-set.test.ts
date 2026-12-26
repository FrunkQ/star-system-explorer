// A pack's set goes to the river one of its things belongs by, and a thing among hills to the roughest ground near.
import { test } from "node:test";
import assert from "node:assert/strict";
import type { River } from "../src/ground-rivers.ts";
import { BANK_ROOM_M, bankShift, metresFrom, roughest, settleSet, type SetReader } from "../src/settle-set.ts";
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
  const r = await settleSet(k, "s", "b", R, at, [...things, { design: "ship", name: "ship", east_m: 0, north_m: 0, height_km: 400 }]);
  assert.deepEqual(r.spots[0], spotBeside(at, R, 0, 0));
  assert.equal(r.spots[2], null);
  assert.match(r.says[0]!, /no river runs within 60 km/);
  const [e, n] = metresFrom(at, r.spots[1]!, R);
  assert.ok(Math.hypot(e + 2000, n - 2500) < 5);
});
