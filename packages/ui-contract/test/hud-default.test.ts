// The HUD on by default, so things are labelled, and kept level by level like the lens (Alex, 22 Dec 2026).
import { test } from "node:test";
import assert from "node:assert/strict";
import { deviceHud, hudChipWord, hudList, hudOn, hudPresetOf, levelHudKey, withHudPreset, withHudTick, withLevelHud } from "../src/hud.ts";
import { frontView } from "../src/postcard.ts";
import { viewOptions, type ViewChoice, type ViewControlsSpec } from "../src/view-controls.ts";
import { FOAM_CONTROLS } from "../src/map-controls.ts";
import { SYSTEM_CHART_CONTROLS } from "../../views/system-chart/src/controls.ts";
import { GALAXY_CONTROLS } from "../../views/galaxy-chart/src/controls.ts";

const inTrue: ViewChoice = { style: "true", seen: "free" };
const inChart: ViewChoice = { style: "chart", seen: "above" };
const draws = (spec: ViewControlsSpec, c: ViewChoice, id: string) => hudOn(spec, c, viewOptions(spec, c).shown.hud, id);

test("untouched, True opens with its names and no lines; a chart keeps its lines", () => {
  for (const spec of [SYSTEM_CHART_CONTROLS, GALAXY_CONTROLS]) {
    assert.equal(draws(spec, inTrue, "names"), true);
    assert.equal(draws(spec, inTrue, "orbits"), false);
    assert.equal(draws(spec, inTrue, "scale"), false);
    assert.equal(draws(spec, inChart, "orbits"), true);
  }
  assert.equal(hudChipWord(inTrue, true, hudList(SYSTEM_CHART_CONTROLS, "system")), "Names");
});

test("untouched, the web keeps its own light: Structures recolours it, so it waits to be asked for", () => {
  assert.equal(draws(FOAM_CONTROLS, inTrue, "structure"), false);
  const list = hudList(FOAM_CONTROLS, "web");
  assert.equal(hudPresetOf(inTrue, true, list), "off", "nothing on the web is named yet, so the chip says nothing shows");
  assert.equal(draws(FOAM_CONTROLS, withHudPreset(inTrue, "lines", list), "scale"), true);
});

test("the first tick moves only its own element", () => {
  const c = withHudTick(inTrue, "scale", true);
  assert.equal(draws(SYSTEM_CHART_CONTROLS, c, "scale"), true);
  assert.equal(draws(SYSTEM_CHART_CONTROLS, c, "names"), true);
  assert.equal(draws(SYSTEM_CHART_CONTROLS, c, "orbits"), false);
});

test("each level keeps its own HUD, whatever the recalled choice had", () => {
  const kept: Record<string, string> = {};
  const load = (k: string) => kept[k] ?? null;
  kept[levelHudKey("system")] = JSON.stringify(deviceHud({ ...inTrue, hud: false }));
  assert.equal(withLevelHud(inTrue, load, "system").hud, false);
  const galaxy = withLevelHud({ ...inTrue, hud: false, hudOff: ["names"] }, load, "galaxy");
  assert.equal(draws(GALAXY_CONTROLS, galaxy, "names"), true, "the system's Off is not the galaxy's");
  assert.deepEqual(withLevelHud({ ...inTrue, hud: false }, load, null), { ...inTrue, hud: false }, "the Workshop has no level");
});

test("a photograph has labels only where the HUD was chosen", () => {
  assert.equal(frontView(inTrue).hud, false);
  assert.equal(frontView({ ...inTrue, hud: true }).hud, true);
  assert.equal(frontView(inChart).hud, undefined, "a chart card keeps its own look");
});
