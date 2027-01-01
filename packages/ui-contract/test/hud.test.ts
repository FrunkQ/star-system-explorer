// The one HUD (one render engine design 19, track UF1c): one list in one order, each element at the levels where it
// means something, offered the same in every style; the chip's quick choices; the chart's layers under the same ticks.
import { test } from "node:test";
import assert from "node:assert/strict";
import { HUD_ITEMS, WHY_HUD_NOT_YET, hudChipWord, hudLayerOn, hudList, hudOn, hudPresetOf, hudPresets, withHudPreset, withHudTick } from "../src/hud.ts";
import { LEVELS } from "../src/levels.ts";
import { viewOptions, type ViewChoice, type ViewControlsSpec, type ViewStyle } from "../src/view-controls.ts";
import { SYSTEM_CHART_CONTROLS } from "../../views/system-chart/src/controls.ts";
import { GALAXY_CONTROLS, YOUR_SYSTEMS_CONTROLS } from "../../views/galaxy-chart/src/controls.ts";
import { FOAM_CONTROLS } from "../src/map-controls.ts";
import { CLUSTER_CONTROLS } from "../../views/cluster-map/src/controls.ts";
import { BODY_CONTROLS, STAR_CONTROLS } from "../../views/body/src/controls.ts";
import { SURFACE_CONTROLS } from "../../views/surface/src/controls.ts";

const system: ViewControlsSpec = SYSTEM_CHART_CONTROLS;
const c: ViewChoice = { style: "chart", seen: "above" };

test("one list, one order, every id once, every element at one level or more", () => {
  const ids = HUD_ITEMS.map((e) => e.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.deepEqual(ids.slice(0, 5), ["names", "scale", "orbits", "places", "unsurveyed"], "19.3's order");
  assert.ok(!ids.includes("inset"), "the inset map is dropped: the level line answers where the path is");
  for (const e of HUD_ITEMS) {
    assert.ok(e.levels.length > 0, e.id);
    for (const l of e.levels) assert.ok(LEVELS.includes(l), `${e.id}: ${l}`);
  }
});

test("19.3 by level: names everywhere, paths from the galaxy to the world, landing at the world and the ground", () => {
  const at = (l: (typeof LEVELS)[number]) => hudList(system, l).map((e) => e.id);
  assert.ok(LEVELS.every((l) => at(l).includes("names")));
  assert.deepEqual(LEVELS.filter((l) => at(l).includes("orbits")), ["nearby", "galaxy", "local", "system", "world"], "our satellites' orbits at Galaxies nearby (UF2)");
  assert.deepEqual(LEVELS.filter((l) => at(l).includes("tracks")), ["local", "system", "world", "ground"]);
  assert.deepEqual(LEVELS.filter((l) => at(l).includes("landing")), ["world", "ground"]);
  assert.deepEqual(LEVELS.filter((l) => at(l).includes("structure")), ["web", "filament"]);
});

test("an element the view does not draw one by one is listed quiet with the reason; waiting ones keep theirs", () => {
  const sys = hudList(system, "system");
  assert.equal(sys.find((e) => e.id === "names")!.can, true);
  assert.equal(sys.find((e) => e.id === "places")!.can, WHY_HUD_NOT_YET);
  assert.match(String(sys.find((e) => e.id === "horizon")!.can), /way down to the ground/);
  // No level (a postcard's own controls): only what the view draws.
  assert.deepEqual(hudList(FOAM_CONTROLS, null).map((e) => e.id), ["scale", "structure", "life"]);
  // Where there is nothing of an element over a view yet, it says so rather than "drawn as one piece".
  const web = hudList(FOAM_CONTROLS, "web");
  assert.match(String(web.find((e) => e.id === "names")!.can), /Nothing on the web is named/);
  assert.equal(web.find((e) => e.id === "scale")!.can, true);
  const near = hudList(CLUSTER_CONTROLS, "nearby");
  assert.deepEqual(near.filter((e) => e.can === true).map((e) => e.id), ["names", "scale", "orbits"]);
  assert.match(String(near.find((e) => e.id === "places")!.can), /not marked/);
});

test("a view says its HUD once: the same switch in every style it draws", () => {
  for (const spec of [system, GALAXY_CONTROLS, YOUR_SYSTEMS_CONTROLS, FOAM_CONTROLS, CLUSTER_CONTROLS, BODY_CONTROLS, SURFACE_CONTROLS]) {
    const styles = (Object.keys(spec.styles) as ViewStyle[]).filter((s) => spec.styles[s] === true);
    const offered = styles.map((style) => viewOptions(spec, { style, seen: "above" }).huds.some((h) => !h.unavailable));
    assert.ok(offered.every((x) => x === offered[0]), "never in one style and not another");
  }
});

test("each view draws only elements that mean something at its level", () => {
  const pairs: [ViewControlsSpec, (typeof LEVELS)[number]][] = [[system, "system"], [GALAXY_CONTROLS, "galaxy"], [YOUR_SYSTEMS_CONTROLS, "local"], [FOAM_CONTROLS, "filament"], [FOAM_CONTROLS, "web"], [CLUSTER_CONTROLS, "nearby"], [BODY_CONTROLS, "world"], [SURFACE_CONTROLS, "ground"]];
  for (const [spec, level] of pairs) {
    const here = hudList(spec, level).map((e) => e.id);
    for (const id of spec.hudDraws ?? []) assert.ok(here.includes(id), `${id} at ${level}`);
  }
});

test("quick choices: Off, Names, Names and lines; Off and On where the view draws no names or lines", () => {
  const sys = hudList(system, "system");
  assert.deepEqual(hudPresets(sys), ["off", "names", "lines"]);
  assert.deepEqual(hudPresets(hudList(FOAM_CONTROLS, "filament")), ["off", "lines"], "the web draws its grid and the cube's edges (UF2)");
  assert.deepEqual(hudPresets(hudList(CLUSTER_CONTROLS, "nearby")), ["off", "names", "lines"]);
  assert.deepEqual(hudPresets(hudList(GALAXY_CONTROLS, "galaxy")), ["off", "names", "lines"]);
  assert.equal(hudPresetOf(c, false, sys), "off");
  assert.equal(hudPresetOf(c, true, sys), "lines", "every element ticked by default");
  const names = withHudPreset(c, "names", sys);
  assert.equal(names.hud, true);
  assert.deepEqual(names.hudOff, ["orbits", "scale"]);
  assert.equal(hudPresetOf(names, true, sys), "names");
  assert.equal(hudChipWord(names, true, sys), "Names");
  assert.equal(hudOn(system, names, true, "names"), true);
  assert.equal(hudOn(system, names, true, "orbits"), false);
  assert.equal(hudOn(system, names, true, "tracks"), true, "the quick choices leave the other elements' ticks alone");
  const lines = withHudPreset(names, "lines", sys);
  assert.equal(lines.hudOff, undefined);
  assert.equal(hudChipWord(lines, true, sys), "Names and lines");
  assert.equal(withHudPreset(lines, "off", sys).hud, false);
  assert.equal(hudChipWord(lines, false, sys), "Off");
  // A mix of the viewer's own: no quick choice, the count of what shows.
  const mine = withHudTick(c, "names", false);
  assert.equal(hudPresetOf(mine, true, sys), null);
  assert.equal(hudChipWord(mine, true, sys), `${sys.filter((e) => e.can === true && !e.startsOff).length - 1} shown`);
});

test("a chart's layers follow the same ticks: HUD off hides them all, a tick off hides its own", () => {
  assert.equal(hudLayerOn(system, c, false, "labels"), false);
  assert.equal(hudLayerOn(system, c, false, "bodies"), true, "not an overlay layer");
  assert.equal(hudLayerOn(system, c, true, "labels"), true);
  const noNames = withHudTick(c, "names", false);
  assert.equal(hudLayerOn(system, noNames, true, "labels"), false);
  assert.equal(hudLayerOn(system, withHudTick(c, "scale", false), true, "range"), false, "range rings belong to the grid");
  // A view that does not draw the element one by one keeps the layer with the HUD.
  assert.equal(hudLayerOn({ styles: { chart: true }, hud: true }, noNames, true, "labels"), true);
});

test("the World level (UF3): the globe draws its grid one by one; every other element of 19.3's World row says why", () => {
  const world = hudList(BODY_CONTROLS, "world");
  assert.deepEqual(world.map((e) => e.id), ["names", "scale", "orbits", "places", "unsurveyed", "tracks", "flight", "why", "trajectory", "horizon", "landing", "outside", "hull", "depth", "range-markers", "colour-card", "light-meter", "listen"], "19.3's World column, with 21.5's and 21.6's");
  assert.deepEqual(world.filter((e) => e.can === true).map((e) => e.id), ["scale"]);
  // No element at the World level is left with the generic "as one piece": each says where it is or what it waits for.
  for (const e of world.filter((x) => x.can !== true)) assert.notEqual(e.can, WHY_HUD_NOT_YET, e.id);
  assert.match(String(world.find((e) => e.id === "names")!.can), /Points of interest/);
  assert.match(String(world.find((e) => e.id === "landing")!.can), /Ground level/);
  assert.deepEqual(hudPresets(world), ["off", "lines"]);
  // The one tick turns the grid off in every style the globe draws.
  for (const style of ["chart", "true", "wireframe"] as const) {
    assert.equal(hudOn(BODY_CONTROLS, { style, seen: "tilted", hud: true }, true, "scale"), true, style);
    assert.equal(hudOn(BODY_CONTROLS, withHudTick({ style, seen: "tilted" }, "scale", false), true, "scale"), false, style);
  }
  // A star's disc has no grid; its reasons say so.
  assert.deepEqual(hudList(STAR_CONTROLS, "world").filter((e) => e.can === true), []);
  assert.match(String(hudList(STAR_CONTROLS, "world").find((e) => e.id === "scale")!.can), /star/);
});

test("the Ground level (UF4): names, grid, the film's gates and horizon, landing, outside and depth drawn one by one; the Aids start off; every other element says why", () => {
  const ground = hudList(SURFACE_CONTROLS, "ground");
  assert.deepEqual(ground.map((e) => e.id), ["names", "scale", "places", "unsurveyed", "tracks", "flight", "why", "trajectory", "horizon", "landing", "outside", "hull", "depth", "range-markers", "colour-card", "light-meter", "listen"], "19.3's Ground column, with 21.5's and 21.6's");
  assert.deepEqual(ground.filter((e) => e.can === true).map((e) => e.id), ["names", "scale", "trajectory", "horizon", "landing", "outside", "depth"]);
  for (const e of ground.filter((x) => x.can !== true)) assert.notEqual(e.can, WHY_HUD_NOT_YET, e.id);
  assert.match(String(ground.find((e) => e.id === "hull")!.can), /followed craft/);
  // The four Aids are optional: off until ticked (question 27).
  assert.deepEqual(ground.filter((e) => e.startsOff).map((e) => e.id), ["why", "range-markers", "colour-card", "light-meter", "listen"]);
  assert.deepEqual(hudPresets(ground), ["off", "names", "lines"]);
  // Three styles: Chart lies flat (the contour map) or turned ("3d", CF1), and the same tick turns an element off in every style.
  assert.deepEqual(viewOptions(SURFACE_CONTROLS, { style: "chart", seen: "free" }).styles.map((o) => o.value), ["chart", "true", "wireframe"]);
  assert.equal(viewOptions(SURFACE_CONTROLS, { style: "3d", seen: "free" }).shown.style, "3d");
  for (const style of ["chart", "3d", "true", "wireframe"] as const) {
    const on: ViewChoice = { style, seen: "free", hud: true };
    for (const id of ["names", "scale", "trajectory", "horizon", "landing", "outside", "depth"]) {
      assert.equal(hudOn(SURFACE_CONTROLS, on, true, id), true, `${id} in ${style}`);
      assert.equal(hudOn(SURFACE_CONTROLS, withHudTick(on, id, false), true, id), false, `${id} off in ${style}`);
    }
    assert.equal(hudOn(SURFACE_CONTROLS, on, true, "hull"), false, "the hull waits for a followed craft");
  }
});
