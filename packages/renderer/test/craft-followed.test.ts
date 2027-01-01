import { test } from "node:test";
import assert from "node:assert/strict";
import { CraftModels, CRAFTS_MOST } from "../../views/system-chart/src/crafts-here.ts";
import type { ShipsAt } from "../../ui-contract/src/index.ts";

// A craft a pack flies is drawn beside its world when it is the one looked at (LP6), and never crowds out the campaign's own.

const ship = (construct: string, source: string, x = 7e6) => ({ construct, name: construct, source, kind: "orbit", words: "in orbit around Earth", with: "earth", r_m: [1.5e11, x, 0], v_m_s: [0, 0, 7e3], near: { with: "earth", r_m: [x, 0, 0], v_m_s: [0, 7e3, 0] } });
const now = (ships: object[]) => ({ at_s: 0, ships, elsewhere: [], gathered: [], notes: [] }) as unknown as ShipsAt;

test("a pack's craft is placed only when it is asked for", () => {
  const all = now([ship("own", "record"), ship("ship-43", "history")]);
  assert.deepEqual(CraftModels.placed(all).map((c) => c.id), ["own"]);
  assert.deepEqual(CraftModels.placed(all, null, ["ship-43"]).map((c) => c.id), ["ship-43", "own"]);
});

test("the one asked for is never left out for want of room", () => {
  const crowd = now([...Array.from({ length: CRAFTS_MOST + 5 }, (_, i) => ship(`c${i}`, "record")), ship("ship-43", "history")]);
  const placed = CraftModels.placed(crowd, null, ["ship-43"]);
  assert.equal(placed.length, CRAFTS_MOST);
  assert.equal(placed[0]!.id, "ship-43");
});

test("what is built with it is what flies within sight of it", () => {
  const placed = CraftModels.placed(now([ship("near", "record", 7.01e6), ship("far", "record", 8e6), ship("ship-43", "history")]), null, ["ship-43"]);
  assert.deepEqual(CraftModels.besides(placed, ["ship-43"]).sort(), ["near", "ship-43"]);
  assert.deepEqual(CraftModels.besides(placed, []), []);
});
