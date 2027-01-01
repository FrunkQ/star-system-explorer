// Wireframe looks (WF1): pressing Wireframe while it is shown cycles Lines, Vector, Flat, Flat lit; the button says
// which; the look is kept and read back safely, and one device look is laid over every recalled view.
import { test } from "node:test";
import assert from "node:assert/strict";
import { pickStyle, readViewChoice, viewOptions, withDeviceWire, type ViewControlsSpec } from "../src/view-controls.ts";
import { DEFAULT_WIRE_DETAIL, nextWireLook, readWireDetail, readWireLook, WIRE_DETAILS, WIRE_LOOKS, wireStride } from "../src/wire-look.ts";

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
  assert.equal(viewOptions(spec, c).styles.find((x) => x.value === "wireframe")!.label, "Wireframe · Lines");
  const seen: string[] = [];
  for (let i = 0; i < 4; i++) {
    c = pickStyle(c, "wireframe", viewOptions(spec, c).shown.style);
    seen.push(viewOptions(spec, c).shown.wire);
  }
  assert.deepEqual(seen, ["vector", "flat", "flat-lit", "lines"]);
  assert.equal(viewOptions(spec, { ...c, style: "chart" }).styles.find((x) => x.value === "wireframe")!.label, "Wireframe", "not shown: just Wireframe");
  // Another style keeps the look for next time.
  assert.equal(pickStyle({ ...c, wire: "flat" }, "true", "wireframe").wire, "flat");
});

test("how many cells Wireframe draws is kept with the look, and goes to whole powers of two of the grid's own", () => {
  assert.equal(viewOptions(spec, { style: "wireframe", seen: "tilted" }).shown.wireDetail, undefined, "only where it can be chosen");
  assert.equal(viewOptions({ ...spec, wireDetail: true }, { style: "wireframe", seen: "tilted" }).shown.wireDetail, DEFAULT_WIRE_DETAIL);
  assert.equal(readViewChoice(JSON.stringify({ style: "wireframe", wireDetail: 4 })).wireDetail, 4);
  assert.equal(readViewChoice(JSON.stringify({ style: "wireframe", wireDetail: 9 })).wireDetail, undefined);
  assert.equal(withDeviceWire({ style: "wireframe", seen: "tilted" }, "flat", "0").wireDetail, 0);
  assert.equal(withDeviceWire({ style: "wireframe", seen: "tilted" }, null, null).wireDetail, undefined);
  assert.equal(readWireDetail("x"), DEFAULT_WIRE_DETAIL);
  // The baked ground's three sizes, at each step: never finer than a step up, and every one at the last.
  for (const cells of [94, 158, 254]) {
    const s = WIRE_DETAILS.map((_, d) => wireStride(cells, d));
    assert.deepEqual([...s].sort((a, b) => b - a), s);
    assert.equal(s.at(-1), 1);
    assert.ok(s.every((x) => Number.isInteger(Math.log2(x))));
  }
  assert.equal(wireStride(48, undefined), 1, "a grid with few cells keeps them");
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
  assert.equal(o.styles.find((x) => x.value === "wireframe")!.label, "Wireframe");
  assert.equal(pickStyle(c, "wireframe", "wireframe", linesOnly).wire, "vector", "the device's look is kept for other views");
});
