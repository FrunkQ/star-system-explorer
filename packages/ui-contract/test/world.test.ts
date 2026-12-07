// V6 cutaway in Node: the kernel builds a world stack for a world of a grown
// system from its own results and words it (one ladder, the kernel's), and
// the cut's radii keep shells in order on both scales.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { checkWorldStack, cutRadius, formatKm, regionCounts, type WorldStack } from "../src/world.ts";
import { Session } from "../src/session.ts";
import { gmSeat } from "../src/seat.ts";
import { nodeKernel } from "./node-kernel.ts";

const tarn = JSON.parse(readFileSync(new URL("../../../tests/fixtures/worlds/tarn.json", import.meta.url), "utf8")) as WorldStack;

test("the kernel checks a given stack and builds none for a body it cannot resolve", async () => {
  const k = nodeKernel();
  try {
    const s = await Session.open(k.client, gmSeat(), { id: "kestrel", seed: "k" }, [JSON.parse(readFileSync(new URL("../../../packs/base-physics/pack.json", import.meta.url), "utf8"))]);
    const given = await s.readWorldStack({ stack: tarn });
    assert.ok(given.ok);
    assert.equal(given.result.source, "given");
    assert.deepEqual(given.result.invalid, []);
    assert.deepEqual(checkWorldStack(given.result.stack), []);
    assert.equal(given.result.ladder.length, 9, "the kernel words Tarn's nine Strata lines");
    assert.ok(given.result.notes.some((x) => x.startsWith("brine-ocean: ")));
    // The mock-up campaign's Tarn is a picture, not a world the kernel resolves: no stack, and why.
    const none = await s.readWorldStack({ body: "u:kestrel/sys:1/body:3" });
    assert.ok(!none.ok && none.code === "no_world_stack", JSON.stringify(none));
  } finally {
    await k.close();
  }
});

test("km words and region counts", () => {
  assert.equal(formatKm(-2_900_000), "−2,900");
  assert.equal(formatKm(400_000), "+400");
  assert.equal(formatKm(-400), "−0.4");
  assert.equal(formatKm(0), "0");
  assert.match(regionCounts(tarn), /9 plates/);
});

test("cut radii keep order and the log scale shows a 3 km lid", () => {
  for (const scale of ["true", "log"] as const) {
    const top = cutRadius(tarn, 120_000, scale);
    const surf = cutRadius(tarn, 0, scale);
    const lid = cutRadius(tarn, -3000, scale);
    const centre = cutRadius(tarn, -tarn.radius_m, scale);
    assert.equal(top, 1);
    assert.ok(top > surf && surf > lid && lid > centre && centre >= 0, scale);
  }
  // To scale the lid is a hair; on the log scale it is a visible band (more than 2% of the radius).
  assert.ok(cutRadius(tarn, 0, "true") - cutRadius(tarn, -3000, "true") < 0.001);
  assert.ok(cutRadius(tarn, 0, "log") - cutRadius(tarn, -3000, "log") > 0.02);
});
