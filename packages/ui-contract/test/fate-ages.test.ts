// A look-ahead's scrubber says each snapshot's age with enough figures to tell it from its neighbours: at the Sun's
// end twenty-two snapshots in a row read "12.73 Gyr", a red giant in some and a white dwarf in others (3 Dec 2026).
import { test } from "node:test";
import assert from "node:assert/strict";
import { fmtAge, fmtAgeAmong } from "../src/fate.ts";

test("crowded snapshots each get their own label", () => {
  const ages = [12_729.6, 12_731.2, 12_731.9, 12_732.4, 12_733.0];
  const labels = ages.map((a, i) => fmtAgeAmong(a, ages[i - 1], ages[i + 1]));
  assert.equal(new Set(labels).size, ages.length, labels.join(", "));
});

test("spread-out snapshots keep the usual figures", () => {
  assert.equal(fmtAgeAmong(12_840, 12_780, 12_890), fmtAge(12_840));
  assert.equal(fmtAgeAmong(450, 300, 600), fmtAge(450));
});
