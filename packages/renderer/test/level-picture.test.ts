// UR4b: the wheel from one level to the next, in the one picture behind them.
import { test } from "node:test";
import assert from "node:assert/strict";
import { closingIn, LEVEL_WIDTHS, levelOfWidth, pageHand } from "../src/stage/level-picture.ts";
import { pageSlideCam } from "../src/stage/control.ts";
import type { Level } from "../../ui-contract/src/index.ts";

/** The levels a wheel passes, turned from one width to another a notch at a time. */
function turned(from: Level, w: number, to: number): Level[] {
  const seen: Level[] = [from];
  const step = to < w ? 1 / 1.15 : 1.15;
  for (; step < 1 ? w > to : w < to; w *= step) {
    const next = levelOfWidth(seen.at(-1)!, w);
    if (next !== seen.at(-1)) seen.push(next);
  }
  return seen;
}

test("one turn of the wheel goes through every level, in and out", () => {
  assert.deepEqual(turned("web", 600, 0.05), ["web", "filament", "nearby", "galaxy"]);
  assert.deepEqual(turned("galaxy", 0.05, 600), ["galaxy", "nearby", "filament", "web"]);
});

test("a hand at rest on a join never flicks between two levels", () => {
  for (const [i, l] of LEVEL_WIDTHS.entries()) {
    const next = LEVEL_WIDTHS[i + 1];
    if (!next) continue;
    assert.ok(next.up! >= 1.2 * l.down!, `${l.level} to ${next.level}`);
    const w = l.down! * 0.999;
    assert.equal(levelOfWidth(l.level, w), next.level);
    assert.equal(levelOfWidth(next.level, w), next.level, "and there it stays");
  }
  assert.equal(levelOfWidth("world", 100), "world", "a level that is not in the picture is left alone");
});

test("zooming in closes on home: there by the join, never past it, and zooming out leaves the view where it is", () => {
  let [off, d]: [[number, number, number], number] = [[30, -40, 5], 400];
  const end = 60;
  while (d > end) {
    const to = Math.max(end, d / 1.15);
    const next = closingIn(off, d, to, end);
    assert.ok(Math.hypot(...next) <= Math.hypot(...off));
    // On the page too home only ever comes nearer the middle.
    assert.ok(Math.hypot(...next) / to <= Math.hypot(...off) / d);
    [off, d] = [next, to];
  }
  assert.ok(Math.hypot(...off) < 1e-9);
  assert.deepEqual(closingIn([1, 2, 3], 10, 20, 5), [1, 2, 3]);
});

test("a chart page is the same hand: its distance is its width, it slides a pixel for a pixel, and closes on home (UR4e)", () => {
  let [w, at]: [number, [number, number]] = [200, [10, -20]];
  const hand = pageHand({ width: () => w, at: () => at, put: (x, a) => ((w = x), (at = a)), least: () => 20, widest: () => 330, home: () => ({ at: [40, 60], by: 24 }) });
  assert.ok(Math.abs(2 * hand.get().dist * Math.tan(hand.fovY() / 2) - 200) < 1e-9);
  hand.set(pageSlideCam(hand.get(), 50, 0, hand.fovY(), 500));
  assert.ok(Math.abs(at[0] - -10) < 1e-9 && at[1] === -20, "a tenth of the page to the right brings what is to its left");
  while (w > 24) hand.set(hand.zoom!(hand.get(), 1 / 1.15));
  assert.ok(Math.hypot(at[0] - 40, at[1] - 60) < 1e-6, `home is in the middle by the join (${at})`);
  for (let i = 0; i < 40; i++) hand.set(hand.zoom!(hand.get(), 1.15));
  assert.equal(w, 330, "it ends just past the join going out");
});
