import assert from "node:assert/strict";
import { test } from "node:test";
import { PRESENT_S, type GalaxyChart, type GalaxyMotion, type GalaxyTails, type TailDisc } from "../../ui-contract/src/index.ts";
import { readPulled } from "../../shell/src/journey/pulled.ts";

const MYR = 1e6 * 365.25 * 86400;
const now = Number(PRESENT_S);
const chart = {} as GalaxyChart;
const motion = { satellites: [], strands: [] } as unknown as GalaxyMotion;
const tails = (to_s: number): GalaxyTails => {
  const disc = { of: "host", from_s: now - 600 * MYR, to_s, tick_s: 4 * MYR } as TailDisc;
  return { address: "g", meetings: [{ with: "m1", fate: "merged", ends_s: now - 300 * MYR, stars_msun: 1e9, passes: [], discs: [disc] }] };
};

test("the Grand Zoom's galaxy keeps a collision's tails where they still show today, and only there", async () => {
  const still = tails(now - MYR);
  const read = (t: GalaxyTails) => ({ galaxyTails: async () => t, galaxyMotion: async () => motion });
  assert.deepEqual(await readPulled(read(still), chart), { motion, tails: still });
  assert.equal(await readPulled(read(tails(now - 100 * MYR)), chart), null, "gone 100 million years ago");
  assert.equal(await readPulled({}, chart), null, "a session that reads no tails");
});
