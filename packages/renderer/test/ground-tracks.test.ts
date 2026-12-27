// Where a walk starts beside a landed craft: far enough back to see it over the edge of the deck it stands on.
import { test } from "node:test";
import assert from "node:assert/strict";
import { standToSee } from "../src/ground-tracks.ts";

test("a low craft on a raised deck is seen from farther back, and nothing else moves the eye", () => {
  // A deck 4 m above the ground and 12 m to its edge: from 31 m a 5 m craft is half hidden.
  const flat = () => 1.7;
  const d = standToSee(31, flat, 4, 5, 12);
  assert.ok(d > 31 && d <= 77.5, `${d}`);
  const hidden = (at: number) => (2.3 * (at / (at - 12)) - 2.3) / 5;
  assert.ok(hidden(d) <= 0.2 && hidden(31) > 0.2, `${hidden(d)}`);
  assert.equal(standToSee(31, flat, 4, 12, 12), 31, "a tall one is seen from where it was");
  assert.equal(standToSee(31, flat, 4, 5, 0), 31, "no deck");
  assert.equal(standToSee(31, () => 6, 4, 5, 12), 31, "the eye over the deck");
  // Ground that falls away as fast as the eye backs off: the best there is, and never past the end.
  const falling = standToSee(31, (b) => 1.7 - b, 4, 5, 12);
  assert.ok(falling >= 31 && falling <= 77.5);
});
