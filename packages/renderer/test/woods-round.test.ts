// What the ear is told of the woods round it (FS2): the map is asked in its own steps, not in metres, and a clearing
// quiets them without silencing them. The landing film's jungle had no trees to hear (1 Jan 2027).
import assert from "node:assert/strict";
import { test } from "node:test";
import { GroundClipmap } from "../src/ground-clipmap.ts";

const NODE_M = 16;
/** Woods 20 m tall everywhere but within `clear_m` of the site, on a map of 401 nodes about it. */
const round = (clear_m: number, x = 0, y = 0, plants: unknown = {}) =>
  GroundClipmap.prototype.woodsRound.call(
    {
      plants,
      levels: [{ filled: true }],
      nodeOfLocal: (ex: number, ey: number) => [5000 + ex / NODE_M, 5000 + ey / NODE_M],
      growthAt: (px: number, py: number) => {
        const [i, j] = [px - 5000, py - 5000];
        if (Math.abs(i) > 200 || Math.abs(j) > 200) return null;
        return { closure: Math.hypot(i, j) * NODE_M < clear_m ? 0 : 0.8, low: 0, moist: 1, canopy_m: 20 };
      },
    } as unknown as GroundClipmap,
    x,
    y,
  );

test("the woods round a listener are found in metres, and a clearing only quiets them", () => {
  const among = round(0)!;
  assert.ok(Math.abs(among.closure - 0.8) < 1e-9 && Math.abs(among.canopy_m - 20) < 1e-9);
  const clearing = round(60)!;
  assert.ok(clearing.closure > 0.2 && clearing.closure < 0.6, `${clearing.closure}`);
  assert.equal(round(5000), null);
  assert.equal(round(0, 0, 0, null), null);
});
