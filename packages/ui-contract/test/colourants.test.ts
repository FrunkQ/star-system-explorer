// TC1: a world's hand-set colourant factors travel with Copy air and Paste air.
import { test } from "node:test";
import assert from "node:assert/strict";
import { airClip, COLOURANT_FIELD, colourantFactors, pasteEdits, readAirClip } from "../src/index.ts";

const jupiter = { "atmosphere.composition.h2": 0.898, "atmosphere.composition.he": 0.102, [COLOURANT_FIELD + "chromophore"]: 2, [COLOURANT_FIELD + "sulphur_haze"]: 0.5 };

test("the clip carries the colourant factors and reads them back", () => {
  const c = airClip(jupiter, "Jupiter", 165, 124)!;
  assert.deepEqual(c.colourants, { chromophore: 2, sulphur_haze: 0.5 });
  assert.deepEqual(readAirClip(JSON.stringify(c)), c);
  // A clip from a world with none set carries none, so older clips and new ones read alike.
  assert.equal(airClip({ "atmosphere.composition.h2": 1 }, "plain", null, null)!.colourants, undefined);
  // Nonsense in a kept clip is dropped, not pasted.
  const bad = readAirClip(JSON.stringify({ ...c, colourants: { chromophore: -1, "x.y": 2, ok: 3 } }))!;
  assert.deepEqual(bad.colourants, { ok: 3 });
});

test("pasting sets the clip's factors and returns the target's own to nature", () => {
  const saturn = { "atmosphere.composition.h2": 0.96, "atmosphere.composition.he": 0.04, [COLOURANT_FIELD + "phosphorus_haze"]: 3 };
  const { edits } = pasteEdits(saturn, airClip(jupiter, "Jupiter", 165, 124)!, true);
  const by = Object.fromEntries(edits.filter((e) => e.field.startsWith(COLOURANT_FIELD)).map((e) => [e.field.slice(COLOURANT_FIELD.length), e.value]));
  assert.deepEqual(by, { chromophore: 2, sulphur_haze: 0.5, phosphorus_haze: 1 });
  assert.deepEqual(colourantFactors(saturn), { phosphorus_haze: 3 });
});
