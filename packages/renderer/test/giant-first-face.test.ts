// A giant shows its own colours at once (9 Dec 2026). Its whole True face (storms read closer, curls, stirring) takes
// several seconds, twenty or more on a busy laptop, and until it lands a view drew the giant's grey deck tiles: the
// trailer's grey-banded Jupiter and grey Neptune. `readTrueFace`'s `first` hands over the coloured decks as soon as
// they are worked out, before the rest. And a big globe is round at its limb whatever the recipe's segments.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { readTrueFace, type AirLook } from "../src/true-air.ts";
import { limbSegments } from "../src/limb.ts";
import { Session } from "../../ui-contract/src/session.ts";
import { gmSeat } from "../../ui-contract/src/seat.ts";
import { readSol, solBatches, solSourceText } from "../../ui-contract/src/sol.ts";
import { nodeKernel } from "../../ui-contract/test/node-kernel.ts";

const text = (p: string) => readFileSync(new URL(`../../../${p}`, import.meta.url), "utf8");

test("a giant's coloured decks come first, before its closer detail, and are the colours of the whole face", async () => {
  const k = nodeKernel();
  try {
    const packs = ["base-physics", "base-time", "base-reference"].map((p) => JSON.parse(text(`packs/${p}/pack.json`)));
    const s = await Session.open(k.client, gmSeat(), { id: "first", seed: "first" }, packs);
    const sys = "u:first/sys:sol";
    const sheet = readSol(JSON.parse(text("packs/base-sol/pack.json")))!;
    const { batches, addresses } = solBatches(sheet, sys);
    for (const b of batches) await s.send({ kind: "set_values", edits: b.edits, at_yr: 0, evidence: "catalogued", source: solSourceText(sheet, b.source) });
    const neptune = (addresses as Record<string, string>)["neptune"]!;
    const order: string[] = [];
    let first: AirLook | null = null;
    const read = readTrueFace(s as never, sys, neptune, {
      first: (l) => {
        order.push("first");
        first = l;
      },
    }).then((f) => (order.push("whole"), f));
    const whole = await read;
    assert.deepEqual(order, ["first", "whole"], "the coloured decks are handed over before the whole face");
    assert.ok(first && typeof whole !== "string");
    const f = first as AirLook;
    // Absolute: Neptune is blue, never the grey stand-in (sRGB means).
    const [r, g, b] = f.tex.mean ?? [0, 0, 0];
    assert.ok(b > r + 40 && b > g, `Neptune's first face is blue: ${f.tex.mean}`);
    // The whole face is built on the same decks: its mean colour within a few steps of the first's.
    const m = whole.tex.mean ?? [0, 0, 0];
    for (let c = 0; c < 3; c++) assert.ok(Math.abs(m[c]! - f.tex.mean![c]!) < 25, `first ${f.tex.mean} whole ${m}`);
  } finally {
    k.close?.();
  }
});

test("a globe's segments keep its limb round at any size on screen", () => {
  // Each facet's bulge under half a pixel.
  for (const px of [40, 220, 900, 4000]) {
    const n = limbSegments(px);
    assert.ok((px / 2) * (1 - Math.cos(Math.PI / n)) <= 0.5, `${px} px at ${n} segments`);
  }
  assert.ok(limbSegments(220) > 16, "the card's globe needs more than the governor's floor of 16");
  assert.equal(limbSegments(1), 16);
});
