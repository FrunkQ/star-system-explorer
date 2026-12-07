// Wireframe looks (WF1): pressing Wireframe while it is shown cycles Lines, Vector, Flat, Flat lit; the button says
// which; the look is kept and read back safely, and one device look is laid over every recalled view.
import { test } from "node:test";
import assert from "node:assert/strict";
import { pickStyle, readViewChoice, viewOptions, withDeviceWire, type ViewControlsSpec } from "../src/view-controls.ts";
import { nextWireLook, readWireLook, WIRE_LOOKS } from "../src/wire-look.ts";

const spec: ViewControlsSpec = { styles: { chart: true, "3d": true, true: true, wireframe: true } };

test("the looks cycle in order, round to the first", () => {
  assert.deepEqual(WIRE_LOOKS, ["lines", "vector", "flat", "flat-lit"]);
  assert.equal(nextWireLook(undefined), "vector");
  assert.equal(nextWireLook("flat-lit"), "lines");
});

test("the first press on Wireframe shows it; each press after moves to the next look", () => {
  let c = pickStyle({ style: "chart", seen: "tilted" }, "wireframe", "chart");
  assert.equal(c.style, "wireframe");
  assert.equal(c.wire, undefined, "the first press keeps the look last used");
  assert.equal(viewOptions(spec, c).shown.wire, "lines");
  assert.equal(viewOptions(spec, c).styles[3]!.label, "Wireframe · Lines");
  const seen: string[] = [];
  for (let i = 0; i < 4; i++) {
    c = pickStyle(c, "wireframe", viewOptions(spec, c).shown.style);
    seen.push(viewOptions(spec, c).shown.wire);
  }
  assert.deepEqual(seen, ["vector", "flat", "flat-lit", "lines"]);
  assert.equal(viewOptions(spec, { ...c, style: "chart" }).styles[3]!.label, "Wireframe", "not shown: just Wireframe");
  // Another style keeps the look for next time.
  assert.equal(pickStyle({ ...c, wire: "flat" }, "true", "wireframe").wire, "flat");
});

test("a view that cannot draw Wireframe never cycles the look", () => {
  const noWire: ViewControlsSpec = { styles: { chart: true, wireframe: "not yet" } };
  const c = { style: "wireframe" as const, seen: "tilted" as const, wire: "flat" as const };
  assert.equal(viewOptions(noWire, c).shown.style, "chart");
  assert.equal(pickStyle(c, "wireframe", viewOptions(noWire, c).shown.style).wire, "flat");
});

test("the look is read back safely and the device's look laid over a recalled view", () => {
  assert.equal(readViewChoice(JSON.stringify({ style: "wireframe", seen: "above", wire: "vector" })).wire, "vector");
  assert.equal(readViewChoice(JSON.stringify({ style: "wireframe", seen: "above", wire: "neon" })).wire, undefined);
  assert.equal(readWireLook("nonsense"), "lines");
  assert.equal(withDeviceWire({ style: "chart", seen: "above", wire: "lines" }, "flat-lit").wire, "flat-lit");
  assert.deepEqual(withDeviceWire({ style: "chart", seen: "above" }, null), { style: "chart", seen: "above" });
});

test("a view that draws Wireframe as Lines only says so: no cycle, no look named", () => {
  const linesOnly: ViewControlsSpec = { styles: { chart: true, wireframe: true }, wireLooks: "Lines only here" };
  const c = { style: "wireframe" as const, seen: "tilted" as const, wire: "vector" as const };
  const o = viewOptions(linesOnly, c);
  assert.equal(o.shown.wire, "lines");
  assert.equal(o.styles[3]!.label, "Wireframe");
  assert.equal(pickStyle(c, "wireframe", "wireframe", linesOnly).wire, "vector", "the device's look is kept for other views");
});
