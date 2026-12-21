// The Flight HUD (TV6): figures said in words in the HUD's order, the bars that say "committed" and "short", the
// "Why?" line, and the HUD's tick boxes (one switch, a tick per element, kept while the HUD is off).
import { test } from "node:test";
import assert from "node:assert/strict";
import { clockWords, figureBar, figureValue, hudFigures, lightDelayWords, speedWords, whyWords, type FlightFigure, type FlightFiguresRead } from "../src/flight-hud.ts";
import { readViewChoice, type ViewChoice, type ViewControlsSpec } from "../src/view-controls.ts";
import { hudList, hudOn as hudElementOn, withHudTick as withHudElement } from "../src/hud.ts";

const fig = (id: FlightFigure["id"], value: number, unit: FlightFigure["unit"], extra: Partial<FlightFigure> = {}): FlightFigure => ({ id, label: id, value, unit, words: "", why: { inputs: [], words: "" }, ...extra });

test("figures read in the HUD's order, each in its own words", () => {
  const r: FlightFiguresRead = { construct: "c", at_s: 0, words: "", notes: [], figures: [fig("g_now", 0, "g"), fig("braking", 792_800, "m"), fig("dv_tanks", 4390, "m/s"), fig("next_burn", 1329, "s")] };
  assert.deepEqual(hudFigures(r).map((f) => f.id), ["dv_tanks", "next_burn", "braking", "g_now"]);
  assert.deepEqual(hudFigures(null), []);
  assert.equal(figureValue(fig("dv_tanks", 4390, "m/s")), "4.39 km/s");
  assert.equal(speedWords(3.25), "3.3 m/s");
  assert.equal(figureValue(fig("next_burn", 1329, "s")), "in 22 min 09 s");
  assert.equal(figureValue(fig("next_burn", 0, "s", { under_way: true })), "now");
  assert.equal(figureValue(fig("braking", 792_800, "m")), "793 km");
  assert.equal(figureValue(fig("g_now", 0, "g")), "0.00 g");
  assert.equal(clockWords(10.4 * 86400), "10 days 9 h");
  assert.equal(clockWords(100.4 * 86400), "100 days");
  assert.equal(clockWords(5 * 3600 + 12 * 60), "5 h 12 min");
  assert.equal(lightDelayWords(13 * 60 + 15), "13 min 15 s");
});

test("bars: Δv against the tanks, braking against the range, g against the crew's limit", () => {
  assert.deepEqual(figureBar(fig("dv_needed", 3750, "m/s", { of_tanks: 0.854 })), { share: 0.854, over: false });
  assert.deepEqual(figureBar(fig("dv_needed", 3750, "m/s", { short_m_s: 200 })), { share: 1, over: true });
  assert.deepEqual(figureBar(fig("braking", 2e6, "m", { of_range: 1.4, committed: true })), { share: 1, over: true });
  assert.deepEqual(figureBar(fig("g_peak", 4.5, "g", { limit_g: 3 })), { share: 1, over: true });
  assert.equal(figureBar(fig("speed_target", 4330, "m/s")), null);
});

test("Why? says the equation, what it was given and its words", () => {
  const f = fig("braking", 792_800, "m", { why: { block: "sse.flight.braking_distance", shown: "d = v² / 2a", inputs: [{ name: "speed against Mars", value: 4330, unit: "m/s" }], words: "held steady" } });
  assert.equal(whyWords(f), "d = v² / 2a · speed against Mars 4.33 km/s · held steady");
});

test("HUD ticks: on shows the ticked elements, off shows none and keeps the ticks; a quiet element never shows", () => {
  const spec: ViewControlsSpec = { styles: { chart: true }, hud: true, hudDraws: ["tracks", "flight", "why", "trajectory", "horizon"] };
  const c: ViewChoice = { style: "chart", seen: "above" };
  assert.equal(hudElementOn(spec, c, true, "flight"), true);
  assert.equal(hudElementOn(spec, c, false, "flight"), false);
  assert.equal(hudElementOn(spec, c, true, "horizon"), false, "the horizon waits on the camera views");
  const off = withHudElement(c, "tracks", false);
  assert.deepEqual(off.hudOff, ["tracks"]);
  assert.equal(hudElementOn(spec, off, true, "tracks"), false);
  assert.equal(hudElementOn(spec, { ...off, hud: false }, false, "flight"), false);
  assert.deepEqual(withHudElement({ ...off, hud: false }, "flight", true).hudOff, ["tracks"], "kept while the HUD is off");
  assert.equal(withHudElement(off, "tracks", true).hudOff, undefined);
  // Kept on the device and read back.
  assert.deepEqual(readViewChoice(JSON.stringify(off)).hudOff, ["tracks"]);
  assert.equal(readViewChoice(JSON.stringify({ ...c, hudOff: [3] })).hudOff, undefined);
  // Why? starts unticked: ticking it keeps it in the ticked list, unticking empties it.
  assert.equal(hudElementOn(spec, c, true, "why"), false);
  const why = withHudElement(c, "why", true, true);
  assert.deepEqual(why.hudOn, ["why"]);
  assert.equal(hudElementOn(spec, why, true, "why"), true);
  assert.deepEqual(readViewChoice(JSON.stringify(why)).hudOn, ["why"]);
  assert.equal(withHudElement(why, "why", false, true).hudOn, undefined);
  // The flight elements in the one list's order (one render engine design 19.3; the inset map dropped).
  assert.deepEqual(hudList(spec, "system").filter((e) => spec.hudDraws!.includes(e.id)).map((e) => e.label), ["Tracks", "Flight", "Why?", "Trajectory", "Horizon"]);
});
