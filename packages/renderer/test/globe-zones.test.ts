import assert from "node:assert/strict";
import { test } from "node:test";
import { cubeDirection, drain, inSlices, whileSo, withZone, zoneAt, type ZoneMap } from "../../ui-contract/src/index.ts";
import { wearing, withZones, zoneColoursSteps } from "../src/globe-zones.ts";

const n = 8;
const codes = Array.from({ length: 6 * n * n }, (_, i) => ((i * 7) % 5 < 2 ? "." : (i * 7) % 5 < 4 ? "a" : "b")).join("");
const zones: ZoneMap = { n, codes, areas: [{ area: "desert", label: "Desert", because: "", share: 0.5 }, { area: "tundra", label: "Tundra", because: "", share: 0.5 }], extremes: [] };
const s = 24;
const surface = () => ({ faces: Array.from({ length: 6 }, (_, f) => (f === 3 ? null : { s, rgb: Uint8ClampedArray.from({ length: s * s * 3 }, (_, i) => (i * 13 + f) % 256) })) });

test("the zones a row at a time are the zones at once, and the ground's own colours are left alone", async () => {
  const p = surface();
  const before = structuredClone(p);
  const atOnce = withZones(p, zones, cubeDirection);
  const sliced = wearing(p, await inSlices(zoneColoursSteps(p.faces, zones, cubeDirection)));
  assert.deepEqual(sliced, atOnce);
  assert.deepEqual(p, before);
  assert.notDeepEqual(atOnce.faces[0]!.rgb, p.faces[0]!.rgb, "land is coloured");
  assert.equal(atOnce.faces[3], null);
});

test("a zone's colour sits where the natural outline puts it: only where zoneAt finds land", () => {
  for (let k = 0; k < 400; k++) {
    const d = cubeDirection(k % 6, -1 + ((k * 37) % 200) / 100, -1 + ((k * 91) % 200) / 100);
    const c = withZone([10, 20, 30], zones, d);
    assert.equal(c.join() !== "10,20,30", zoneAt(zones, d) !== null, `at ${d}`);
  }
});

test("steps nobody wants any more are given up", () => {
  let left = 3;
  assert.equal(drain(whileSo(zoneColoursSteps(surface().faces, zones, cubeDirection), () => left-- > 0)), null);
  assert.equal(left, -1);
});
