// OC1: how a current line looks on the climate's map (warm, cold, or too slight to tell).
import { test } from "node:test";
import assert from "node:assert/strict";
import { currentKinds, currentTone, type CurrentLine } from "../../packages/ui-contract/src/climate.ts";

test("a current is warm or cold past one kelvin against its basin, mild under", () => {
  assert.equal(currentTone(4.2), "warm");
  assert.equal(currentTone(1), "warm");
  assert.equal(currentTone(-3), "cold");
  assert.equal(currentTone(0.4), "mild");
  assert.equal(currentTone(-0.99), "mild");
});

test("the map says which currents it draws: turning, right round the world, or both", () => {
  const line = (part: string, speed_m_s?: number): CurrentLine => ({ gyre: "g", part, warm_k: 0, season_k: [], transport_m3_s: 1e7, speed_m_s, points: [] });
  const gyre = line("interior");
  assert.equal(currentKinds([gyre]), "gyres driven by the wind; arrows show the flow");
  // A water world has no coast to turn a gyre, so the word is not used of it.
  assert.doesNotMatch(currentKinds([line("round", 0.05), line("round", -0.31)]), /gyre/);
  assert.match(currentKinds([line("round", 0.05), line("round", -0.31)]), /right round the world.*\(5 to 31 cm a second at the surface\)/);
  assert.match(currentKinds([gyre, line("round", 0.02)]), /gyres between the coasts, and currents right round the world.*\(2 cm a second/);
});
