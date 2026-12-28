// Where a walk starts beside a landed craft: on its deck where there is room, since the deck's edge hides a low one.
import { test } from "node:test";
import assert from "node:assert/strict";
import { standOnDeck } from "../src/ground-tracks.ts";

test("one stands on the deck beside a craft that leaves room, on the asked side, and off it where there is none", () => {
  const [x, y] = standOnDeck(12, 4, 1)!;
  assert.ok(Math.hypot(x, y) < 12 - 1, "on the deck");
  assert.ok(y - 4 >= 4 && x > 0, "clear of its side, toward its nose");
  assert.equal(standOnDeck(12, 4, -1)![1], -y);
  assert.equal(standOnDeck(12, 9, 1), null, "too wide a craft");
});
