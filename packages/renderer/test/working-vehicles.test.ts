// Every ground vehicle the packs hold (scripts/spaceflight/working_vehicles.py, rovers_mars.py) stands on its wheels, not
// on its tail, says how it drives, and wears a shape of its own that the form check takes.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { builtModel, driveFigures, placeBuild } from "../src/index.ts";
import { Box3 } from "three";
import { checkForm, formPieces } from "../src/part-form.ts";

const read = (p: string) => JSON.parse(readFileSync(new URL(`../../../${p}`, import.meta.url), "utf8"));
const base = read("packs/base-parts/pack.json").provides.other;
const packs = ["store-packs/spaceflight-parts", "store-packs/starship-parts", "store-packs/mothership-ships", "store-packs/another-bug-hunt", "store-packs/starship-to-mars-craft", "store-packs/for-all-mankind-parts", "packs/space-opera"].map((p) => read(`${p}/pack.json`).provides.other);
const palette = { ...base.palette, parts: [...base.palette.parts, ...packs.flatMap((p) => p.palette?.parts ?? []), ...read("store-packs/spaceflight-parts/builds/craft-parts.json").parts] };
const vehicles = [base, ...packs].flatMap((p) => p.designs.filter((d: { vehicle?: { moves: string } }) => d.vehicle));

/** Wheels, and between what lengths it is, m. */
const KNOWN: Record<string, [number, number, number]> = {
  badger: [6, 9, 11], marmot: [6, 7, 8], walrus: [8, 12, 13.5], tortoise: [16, 13, 14], "fan.starship-to-mars-craft.mole": [6, 9, 10], "fan.another-bug-hunt.capybara": [8, 8.5, 9.5],
  "fan.mothership-ships.comoco-sawtooth": [8, 8, 9], sojourner: [6, 0.6, 0.75], "mars-exploration-rover": [6, 1.3, 1.8], perseverance: [6, 2.7, 3.4], zhurong: [6, 1.7, 2.2],
  // The styled ones a base keeps (styled_vehicles.py, GV5): plain, retrofuturistic, Soviet.
  hare: [4, 3, 6], camel: [6, 7, 13], ox: [6, 7, 12], otter: [6, 7, 12], rhino: [4, 7, 12], giraffe: [6, 7, 15],
  swallow: [4, 3, 6], swan: [6, 7, 14], "so.pelican": [6, 7, 13], "so.stork": [6, 7, 15],
  zayats: [4, 3, 6], byk: [6, 7, 12], vydra: [6, 7, 12], "fan.for-all-mankind-parts.verblyud": [6, 7, 13], "fan.for-all-mankind-parts.nosorog": [4, 7, 12], "fan.for-all-mankind-parts.zhuravl": [6, 7, 15],
};

test("every vehicle stands on its wheels and can be driven", () => {
  for (const [end, [wheels, short, long]] of Object.entries(KNOWN)) {
    const d = vehicles.find((x) => x.id === end || x.id === `sse.spaceflight-parts.${end}`);
    assert.ok(d, `${end} is in a pack: ${vehicles.map((x) => x.id)}`);
    const m = builtModel(d.made.build, palette, {})!;
    assert.equal(m.wheels?.length, wheels, `${end} stands on its wheels`);
    const L = m.bounds[1][0] - m.bounds[0][0];
    assert.ok(L > 0.9 * short && L < long, `${end} is ${L} m long`);
    const f = driveFigures(placeBuild(d.made.build, palette).placed);
    assert.ok(typeof f !== "string", `${end}: ${f}`);
    // It sits low enough not to go over on a slope of one in two.
    assert.ok(f.track_width / 2 > f.weight_height / 2, `${end} balances ${f.weight_height} m up on wheels ${f.track_width} m apart`);
  }
});

test("their shapes are forms the check takes, as long as their parts and light enough to draw", () => {
  for (const d of vehicles.filter((x) => Object.keys(KNOWN).some((k) => x.id.endsWith(k))))
    for (const row of d.made.build.parts) {
      const p = palette.parts.find((x: { id: string }) => x.id === row.part);
      assert.ok(p, `${d.id}: ${row.part}`);
      if (!p.form) {
        assert.match(p.id, /^roof-/, `${p.id} has no shape of its own`);
        continue;
      }
      assert.deepEqual(checkForm(p.form), [], p.id);
      const [box, pieces] = [new Box3(), formPieces(p.form, p.shape, 36)];
      for (const q of pieces) (q.geometry.computeBoundingBox(), box.union(q.geometry.boundingBox!));
      assert.ok(box.max.x - box.min.x > 0.85 * p.shape.length_m, `${p.id} is drawn as long as it says`);
      const corners = pieces.reduce((n, q) => n + q.geometry.attributes.position!.count, 0);
      assert.ok(corners / 3 <= 9000, `${p.id}: ${corners / 3} triangles`);
    }
});
