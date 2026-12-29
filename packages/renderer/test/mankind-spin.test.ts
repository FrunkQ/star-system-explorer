// The For All Mankind ships that turn for weight (FAM1, HC10): the floors measured on the build, the rates and weights
// the kernel's.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { packDesigns } from "../src/assembly.ts";
import { frameOf, placeBuild } from "../src/ship-build.ts";
import { withFloors, type ShipState } from "../src/ship-states.ts";
import { bundlePack, type PartsPalette } from "../../ui-contract/src/index.ts";
import { shipKernel } from "./ship-kernel.ts";

const json = (p: string) => JSON.parse(readFileSync(new URL(`../../../${p}`, import.meta.url), "utf8"));
/** A store pack with the files it lists in it, as it goes on the store. */
const bundled = (dir: string) => bundlePack(json(`${dir}/pack.json`), (rel: string) => json(`${dir}/${rel}`), (d: string) => readdirSync(new URL(`../../../${dir}/${d}`, import.meta.url)).map((f) => d + f)).pack as object;

test("USS Bradford's crew wheels give Mars's weight and leave the hull still; the wheels of the stations give what they say", async () => {
  const [flown, show] = [bundled("store-packs/spaceflight-parts"), bundled("store-packs/for-all-mankind-parts")];
  const parts = [json("packs/base-parts/pack.json").provides.other.palette.parts, ...["parts", "craft-parts", "rockets"].map((f) => json(`store-packs/spaceflight-parts/builds/${f}.json`).parts), json("store-packs/for-all-mankind-parts/pack.json").provides.other.palette.parts].flat();
  const palette = { parts } as PartsPalette;
  const designs = packDesigns([json("store-packs/for-all-mankind-parts/pack.json")]);
  const k = await shipKernel(["base-sol", json("store-packs/starship-parts/pack.json"), flown, show]);
  try {
    const turning = async (id: string) => {
      const d = designs.find((x) => x.id.endsWith(id))!;
      const states = withFloors(d.states as ShipState[], placeBuild(d.build, palette).placed);
      return (await k.sums({ build: d.build, states } as never)).states!.find((s) => s.id === "turning")!;
    };
    const b = await turning("uss-bradford");
    assert.equal(b.spin, undefined, "the hull itself does not turn");
    assert.deepEqual(b.sections!.map((s) => s.axis), [[1, 0, 0], [-1, 0, 0]]);
    for (const s of b.sections!) {
      assert.equal(s.decks.length, 2);
      for (const deck of s.decks) assert.ok(Math.abs(deck.felt_g! - 0.38) < 1e-6 && Math.abs(deck.radius_m! - 27.2) < 0.5, JSON.stringify(deck));
      // sqrt(0.38 g0 / 27.2 m), in turns a minute.
      assert.ok(Math.abs(s.rpm! - 3.53) < 0.02, `${s.rpm}`);
    }
    const { placed } = placeBuild(designs.find((x) => x.id.endsWith("uss-bradford"))!.build, palette);
    const pod = (key: string) => frameOf(placed.find((q) => q.key === key)!).c[0];
    assert.ok(Math.abs(pod("pod-1-1") - pod("pod-2-3")) > 16, "the pods, 16 m long, pass clear of the other wheel's");
    assert.ok(Math.abs(b.turning_left ?? NaN) < 1e-6, `${b.turning_left}`);
    for (const [id, g] of [["phoenix-2012", 0.38], ["polaris-hotel", 0.92], ["international-space-port", 0.38]] as const) {
      const { decks } = (await turning(id)).spin!;
      const most = Math.max(...decks.map((d) => d.felt_g!));
      assert.ok(Math.abs(most - g) < 1e-6, `${id}: ${most}`);
    }
  } finally {
    await k.close();
  }
});
