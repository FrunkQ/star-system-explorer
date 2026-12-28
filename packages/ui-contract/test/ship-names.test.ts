// Names of ships on the system chart (views/system-chart ship-names.ts): twelve tankers at one depot read.
import assert from "node:assert/strict";
import { test } from "node:test";
import { shipNames, type Named } from "../../views/system-chart/src/ship-names.ts";

const at = (n: number, x = 100, y = 100): Named[] => Array.from({ length: n }, (_, i) => ({ id: `s${i}`, name: `Tanker ${i + 1}`, x: x + (i % 3) * 0.5, y: y + (i % 2) * 0.5, sel: false }));
const apart = (l: ReturnType<typeof shipNames>) =>
  l.every((a, i) => l.every((b, k) => k <= i || Math.abs(a.y - b.y) >= 12.5 || a.x + a.text.length * 6 <= b.x || b.x + b.text.length * 6 <= a.x));

test("one ship's name stands where it always has", () => {
  assert.deepEqual(shipNames(at(1)), [{ id: "s0", text: "Tanker 1", x: 109, y: 114 }]);
});

test("twelve at one world: a few names in lines, the rest counted, none on another", () => {
  const l = shipNames(at(12));
  assert.equal(l.length, 5);
  assert.equal(l.at(-1)!.text, "and 8 more");
  assert.ok(apart(l), JSON.stringify(l));
});

test("the chosen one of twelve is written, whichever it is", () => {
  const ships = at(12);
  ships[10]!.sel = true;
  assert.equal(shipNames(ships)[0]!.text, "Tanker 11");
});

test("a ship's name steps past a world's, and the chosen one is written however many are in the way", () => {
  const world = (y: number) => ({ x0: 90, x1: 200, y });
  assert.equal(shipNames(at(1), [world(114)])[0]!.y, 127);
  const chosen = at(1).map((s) => ({ ...s, sel: true }));
  assert.equal(shipNames(chosen, [114, 127, 140, 153].map(world))[0]!.text, "Tanker 1");
  assert.equal(shipNames(at(1), [114, 127, 140, 153].map(world))[0]!.text, "and 1 more");
});

test("ships at two worlds are counted apart", () => {
  const l = shipNames([...at(6), ...at(6, 400, 300).map((s) => ({ ...s, id: `b${s.id}` }))]);
  assert.equal(l.filter((x) => x.text === "and 2 more").length, 2);
  assert.ok(apart(l));
});
