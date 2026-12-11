// Composite (exotic objects design 6A, XO17; Alex 24 Nov: "the composite view should be everywhere!"): the last entry
// of the band switch on every view, blends as data (the tick list gave way to the Sensors maker, CB3), honest legend,
// seat and phone limits.
import { test } from "node:test";
import assert from "node:assert/strict";
import { baseBand, readViewChoice, viewOptions, VIEW_BAND_WORDS, type ViewControlsSpec } from "../src/view-controls.ts";
import { PHONE_LAYERS, compositeLegend, fitMix } from "../src/composite.ts";
import { blendLenses, lensLayers, viewLensById } from "../src/view-lens.ts";

const OBSERVATORY = { layers: lensLayers(viewLensById("observatory")!) };

const all: ViewControlsSpec = { styles: { chart: true, "3d": true, true: true }, bands: { visible: true, infrared: true, ultraviolet: true, xray: true, radio: true, mag: true }, composite: { chart: true, "3d": true, true: true } };
const two: ViewControlsSpec = { styles: { true: true }, bands: { visible: true, infrared: true }, composite: { true: true } };

test("Composite is the band switch's last entry and shows the Observatory mix on its first press", () => {
  const o = viewOptions(all, { style: "true", seen: "tilted", band: "composite" });
  assert.equal(o.bands.at(-1)!.value, "composite");
  assert.equal(o.bands.at(-1)!.unavailable, undefined);
  assert.equal(o.composite, true);
  assert.deepEqual(o.layers.map((l) => l.band), ["xray", "visible", "infrared", "radio"]);
  assert.equal(o.shown.band, "visible", "a view that draws one band shows the mix's Visible layer");
});

test("a single band is one layer, so every view reads layers the same way", () => {
  const o = viewOptions(all, { style: "true", seen: "tilted", band: "xray" });
  assert.equal(o.composite, false);
  assert.deepEqual(o.layers, [{ band: "xray", colour: "#b36bff" }]);
});

test("a mix is cut to what the view draws, so the same choice works on every view", () => {
  const o = viewOptions(two, { style: "true", seen: "above", band: "composite" });
  assert.deepEqual(o.layers.map((l) => l.band), ["visible", "infrared"], "Observatory on a view with two bands");
  const notYet = viewOptions({ ...two, composite: undefined }, { style: "true", seen: "above", band: "composite" });
  assert.equal(notYet.composite, false, "a view that does not lay layers yet says so and shows one band");
  assert.match(notYet.bands.at(-1)!.unavailable!, /coming to this view/);
  const visibleOnly = viewOptions({ styles: { true: true }, composite: { true: true } }, { style: "true", seen: "above", band: "composite" });
  assert.equal(visibleOnly.composite, false);
  assert.equal(visibleOnly.shown.band, "visible");
});

test("a seat ticks only the bands its sensors carry; Composite is never a way round that", () => {
  const o = viewOptions(all, { style: "true", seen: "tilted", band: "composite" }, { seat: ["visible", "infrared"] });
  assert.deepEqual(o.layers.map((l) => l.band), ["visible", "infrared"]);
  assert.match(o.bands.find((b) => b.value === "xray")!.unavailable!, /sensors/);
  assert.equal(viewOptions(all, { style: "true", seen: "tilted", band: "xray" }, { seat: ["visible"] }).shown.band, "visible");
});

test("a phone lays at most two bands of a blend", () => {
  const o = viewOptions(all, { style: "true", seen: "tilted", band: "composite" }, { maxLayers: PHONE_LAYERS });
  assert.equal(o.layers.length, 2);
});

test("the legend lists every layer and its colour and says mapped once any band but Visible is in", () => {
  const l = compositeLegend(OBSERVATORY, VIEW_BAND_WORDS);
  assert.equal(l.text, "Composite: X-ray violet · Visible actual · Infrared red · Radio orange · each band scaled to its own brightest · mapped");
  assert.equal(l.mapped, true);
  assert.equal(compositeLegend({ layers: [{ band: "visible", colour: "natural" }] }, VIEW_BAND_WORDS).mapped, false);
});

test("bad colours and repeated bands are cut when a blend is laid", () => {
  assert.deepEqual(fitMix({ layers: [{ band: "xray", colour: "nonsense" }, { band: "xray", colour: "#123456" }] }, { can: ["xray"] }).layers, [{ band: "xray", colour: "#b36bff" }]);
});

test("the built-in blends are the composite lenses of the one list", () => {
  assert.deepEqual(
    blendLenses().filter((l) => l.origin === "shipped").map((l) => l.name),
    ["Hubble palette (SHO)", "Bicolour (HOO)", "Observatory", "Hot and cold", "Radio over visible"],
  );
});

test("an old choice's band still reads; baseBand gives the one band where only one is used", () => {
  const c = readViewChoice(JSON.stringify({ style: "true", seen: "tilted", band: "composite", composite: { layers: [{ band: "xray", colour: "#b36bff" }] } }));
  assert.equal(c.band, "composite");
  assert.equal("composite" in c, false, "the tick list's mix is not read: no V4 backward compatibility (Alex, 2 Dec)");
  assert.equal(baseBand({ style: "chart", seen: "above", band: "composite" }), "visible");
  assert.equal(baseBand(undefined), "visible");
});
