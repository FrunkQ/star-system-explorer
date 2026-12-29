// Where a walk starts beside a landed craft: on its deck where there is room, since the deck's edge hides a low one.
import { test } from "node:test";
import assert from "node:assert/strict";
import { standOnDeck, standToWatch } from "../src/ground-tracks.ts";

test("one stands on the deck beside a craft that leaves room, on the asked side, and off it where there is none", () => {
  const [x, y] = standOnDeck(12, 4, 1)!;
  assert.ok(Math.hypot(x, y) < 12 - 1, "on the deck");
  assert.ok(y - 4 >= 4 && x > 0, "clear of its side, toward its nose");
  assert.equal(standOnDeck(12, 4, -1)![1], -y);
  assert.equal(standOnDeck(12, 9, 1), null, "too wide a craft");
});

test("a camera waiting for a craft stands on the bare yard ahead of it, or on the raised pad, never beyond either", () => {
  const yard = [{ ax: 100, ay: 50, bx: 100, by: 50, r: 20 }] as unknown as Parameters<typeof standToWatch>[0];
  const [x, y] = standToWatch(yard, [101, 50], [3, 0], 8)!;
  const far = Math.hypot(x - 100, y - 50);
  assert.ok(far < 20 && far > 15, `near the yard's edge, ${far} m`);
  assert.ok(x > 100 && Math.abs(y - 50) > 5, "ahead of it, a little off its line");
  const on = standToWatch(yard, [101, 50], [3, 0], 8, 12)!;
  assert.ok(Math.hypot(on[0] - 100, on[1] - 50) < 12, "on the pad");
  assert.equal(standToWatch(yard, [101, 50], [3, 0], 25), null, "too small a yard");
  assert.equal(standToWatch([], [0, 0], [1, 0], 8), null, "no yard");
});
