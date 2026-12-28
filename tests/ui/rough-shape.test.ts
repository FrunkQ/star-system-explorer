// OB3: a world's quick first face, its early clouds and its full look are all drawn on the same shape. The quick face
// was round and the full look flattened by its spin, so seen from low orbit everything on it moved (11 pixels on
// Earth) when the full look came.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Session } from "../../packages/ui-contract/src/session.ts";
import { gmSeat } from "../../packages/ui-contract/src/seat.ts";
import { enterSol } from "../../packages/ui-contract/src/sol.ts";
import { nodeKernel } from "../../packages/ui-contract/test/node-kernel.ts";
import { readRoughWorld, readTrueWorld, trueAirs, trueRoughAirs, type TrueAir } from "../../packages/views/body/src/true-store.ts";

test("the quick face, the early clouds and the full look share one shape", async () => {
  const k = nodeKernel();
  try {
    const packs = ["base-physics", "base-time", "base-reference"].map((p) => JSON.parse(readFileSync(new URL(`../../packs/${p}/pack.json`, import.meta.url), "utf8")));
    const session = await Session.open(k.client, gmSeat(), { id: "ob3", seed: "ob3" }, packs);
    const sys = "u:ob3/sys:sol";
    const mars = (await enterSol(session, sys)).mars!;
    const key = `${sys}|${mars}`;
    await readRoughWorld({ session } as never, sys, mars);
    let sky: TrueAir | null = null;
    await readTrueWorld({ session } as never, sys, mars, "Mars", { sky: (_tex, air) => (sky = air) });
    const full = trueAirs.get(key)!.flatten!;
    assert.ok(full > 1e-3, `Mars is flattened by its spin: ${full}`);
    assert.equal((sky as TrueAir | null)?.flatten, full, "the early clouds");
    assert.equal(trueRoughAirs.get(key)?.flatten, full, "the quick face");
  } finally {
    await k.close();
  }
});
