// LN1 (one lens design): one record, one list, one control. The Light control's recipes and Composite's presets are
// one list of lenses; each lives under one entry of the band switch; pressing the lit one again steps through that
// band's lenses; the lens is kept in the view choice and one per level; a view never shows a lens it cannot draw
// under that lens's name.
import { test } from "node:test";
import assert from "node:assert/strict";
import { checkLightRecipe } from "../src/light.ts";
import { checkViewLens, lensBand, lensFromOld, lensHonesty, lensRecipe, lensesInBand, viewLenses, withViewLenses, type ViewLens } from "../src/view-lens.ts";
import { choiceBand, chosenLens, deviceLens, LENS_PICKED, levelLens, levelLensKey, pickLens, readDeviceLens, readViewChoice, viewOptions, withDeviceLens, withLens, type ViewChoice, type ViewControlsSpec } from "../src/view-controls.ts";
import { FOAM_CONTROLS } from "../src/map-controls.ts";
import { blendLenses } from "../src/view-lens.ts";

const ALL: ViewControlsSpec = { styles: { chart: true, "3d": true, true: true }, bands: { visible: true, infrared: true, ultraviolet: true, xray: true, radio: true, mag: true }, composite: { "3d": true, true: true } };
const at = (style: ViewChoice["style"], more: Partial<ViewChoice> = {}): ViewChoice => ({ style, seen: "tilted", ...more });

test("one list: every shipped lens is sound, and each that paints is a sound band recipe", () => {
  const ids = viewLenses().map((l) => l.id);
  for (const id of ["symbols", "eye", "camera", "sho", "hoo", "mid-ir", "near-ir", "uv", "xray", "radio", "mag", "observatory", "hot-and-cold", "radio-over-visible"]) assert.ok(ids.includes(id), id);
  for (const l of viewLenses()) {
    assert.deepEqual(checkViewLens(l), [], l.id);
    const r = lensRecipe(l);
    if (r) assert.deepEqual(checkLightRecipe(r), [], `${l.id} as a recipe`);
  }
  assert.equal(lensRecipe(viewLenses().find((l) => l.id === "symbols")!), null, "the chart's own colours paint no light");
  assert.equal(lensRecipe(viewLenses().find((l) => l.id === "mag")!), null, "a field paints no light on a mark");
  // The blends are the composite lenses of the same list.
  assert.deepEqual(blendLenses().map((p) => p.id).slice(0, 5), ["sho", "hoo", "observatory", "hot-and-cold", "radio-over-visible"]);
});

test("each lens lives under the band its light falls in; honesty is worked out, never typed", () => {
  const of = Object.fromEntries(viewLenses().map((l) => [l.id, lensBand(l)]));
  assert.deepEqual(of, { symbols: "visible", telescope: "visible", "dark-matter": "visible", eye: "visible", camera: "visible", sho: "visible", hoo: "visible", "mid-ir": "infrared", "near-ir": "infrared", uv: "ultraviolet", xray: "xray", radio: "radio", mag: "mag", observatory: "composite", "hot-and-cold": "composite", "radio-over-visible": "composite" });
  const h = (id: string) => lensHonesty(viewLenses().find((l) => l.id === id)!);
  assert.equal(h("eye"), "actual");
  assert.equal(h("camera"), "actual-enhanced");
  assert.equal(h("sho"), "mapped");
  assert.equal(h("mid-ir"), "mapped");
  assert.equal(h("symbols"), null);
  assert.deepEqual(checkViewLens({ id: "x", name: "X", mode: "eye", layers: [], legend: "l", why: "w", honesty: "actual" }), ["honesty is worked out from the mode, never typed"]);
});

test("pressing the lit band again steps through its lenses, round to the first; another band goes to the one last used there", () => {
  let c = at("true");
  assert.equal(viewOptions(ALL, c).lens.id, "eye", "True opens on the eye");
  c = pickLens(ALL, c, "visible");
  assert.equal(c.lens, "camera");
  c = pickLens(ALL, c, "infrared");
  assert.equal(c.lens, "mid-ir", "Infrared opens on Thermal infrared");
  c = pickLens(ALL, c, "infrared");
  assert.equal(c.lens, "near-ir");
  c = pickLens(ALL, c, "infrared");
  assert.equal(c.lens, "mid-ir", "and round again");
  c = pickLens(ALL, c, "visible");
  assert.equal(c.lens, "camera", "back on Visible: the lens last used there");
  // In 3D the chart's own colours are not a picture: Visible steps through the eye and the rest only.
  const v = lensesInBand("visible").map((l) => l.id);
  let t = at("true");
  const seen: string[] = [];
  for (let i = 0; i < v.length; i++) (t = pickLens(ALL, t, "visible")), seen.push(t.lens!);
  assert.ok(!seen.includes("symbols"), `True never offers the chart's own colours: ${seen}`);
});

test("a galaxy opens in telescope colours; the eye is one press away, kept there, and never changes another level", () => {
  const GAL: ViewControlsSpec = { ...ALL, lens: "telescope" };
  const lens = (s: ViewControlsSpec, c: ViewChoice) => viewOptions(s, c).lens.id;
  let c = at("true");
  assert.equal(lens(GAL, c), "telescope", "nothing chosen");
  assert.equal(lens(GAL, at("true", { lens: "eye" })), "telescope", "the eye elsewhere is only that level's default");
  assert.equal(lens(ALL, c), "eye", "a world still opens on the eye");
  assert.equal(lens(GAL, at("true", { camera: "eye" })), "eye", "See as the eye is one press too");
  c = pickLens(GAL, c, "infrared");
  assert.equal(lens(GAL, c), "mid-ir");
  c = pickLens(GAL, c, "visible");
  assert.equal(lens(GAL, c), "telescope", "back from another band");
  c = pickLens(GAL, c, "visible");
  assert.equal(lens(GAL, c), "eye", "Visible again");
  // Kept on the device, and read back.
  const back = withDeviceLens(at("true"), readDeviceLens(JSON.stringify(deviceLens(c))));
  assert.equal(lens(GAL, back), "eye");
  // Never offered where the level has no telescope lens, whatever was kept.
  assert.equal(lens(ALL, at("true", { lens: "telescope" })), "eye");
  assert.ok(!viewOptions(ALL, at("true")).lensOk(viewLenses().find((l) => l.id === "telescope")!));
  c = withLens(back, "telescope", undefined, GAL);
  assert.equal(lens(GAL, c), "telescope");
  assert.equal(lens(ALL, c), "eye");
});

test("a view never shows a lens it cannot draw under that lens's name", () => {
  // A view that draws Visible only: Infrared chosen elsewhere shows Visible, and says so by its lens.
  const visibleOnly: ViewControlsSpec = { styles: { chart: true, "3d": true } };
  const o = viewOptions(visibleOnly, at("3d", { lens: "mid-ir" }));
  assert.equal(o.shown.band, "visible");
  assert.equal(o.lens.id, "eye", "shown as the eye, named as the eye");
  assert.equal(o.chosen.id, "mid-ir", "the choice is kept for the next view that can draw it");
  assert.equal(viewOptions(visibleOnly, at("chart", { lens: "mid-ir" })).lens.id, "symbols", "a chart falls back to its own colours");
  // The chart cannot lay composites: a composite lens falls back too; in True it draws.
  assert.equal(viewOptions({ ...ALL, composite: { chart: "flat" } }, at("chart", { lens: "observatory" })).lens.id, "symbols");
  const tr = viewOptions(ALL, at("true", { lens: "hot-and-cold" }));
  assert.equal(tr.composite, true);
  assert.deepEqual(tr.layers.map((l) => l.band), ["xray", "infrared"]);
  // A seat's sensors filter the same list (BandLimits.seat): X-ray is unseen, Visible never taken away.
  const seat = viewOptions(ALL, at("true", { lens: "xray" }), { seat: ["infrared"] });
  assert.equal(seat.shown.band, "visible");
  assert.ok(seat.bands.find((b) => b.value === "xray")!.unavailable);
});

test("the lens is kept in the view choice; choices kept before LN1 read as the lens they meant", () => {
  const c = readViewChoice(JSON.stringify({ style: "true", seen: "free", lens: "near-ir", lenses: { infrared: "near-ir", bogus: "eye", visible: "nope" } }));
  assert.equal(c.lens, "near-ir");
  assert.deepEqual(c.lenses, { infrared: "near-ir" });
  assert.equal(readViewChoice(JSON.stringify({ style: "true", seen: "free", lens: "hologram" })).lens, undefined);
  // Before LN1: a band, and the device's Light recipe.
  assert.equal(chosenLens(readViewChoice(JSON.stringify({ style: "chart", seen: "above", band: "mag" }))).id, "mag");
  assert.equal(choiceBand({ style: "chart", seen: "above", band: "infrared" }), "infrared");
  assert.equal(lensFromOld("infrared", "near-ir"), "near-ir", "the kept recipe, when it is in that band");
  assert.equal(lensFromOld("infrared", "eye"), "mid-ir", "else the band's first");
  assert.equal(lensFromOld("composite"), "observatory", "Composite's first blend");
  assert.deepEqual(readDeviceLens(null, JSON.stringify({ style: "chart", seen: "above", band: "visible" }), JSON.stringify({ recipe: "hoo" })), { lens: "hoo" });
  assert.deepEqual(readDeviceLens(null, null, JSON.stringify({ recipe: "uv" })), { lens: "uv" });
  assert.equal(readDeviceLens(null, null, null), undefined);
});

test("a kept lens is laid over whichever view choice is recalled, and nothing else moves", () => {
  const picked = withLens(at("true"), "xray");
  const kept = JSON.stringify(deviceLens(picked));
  // Another desk's or level's recalled choice, with its own old band, takes the device's lens.
  const recalled = withDeviceLens(at("chart", { band: "radio" }), readDeviceLens(kept));
  assert.equal(recalled.lens, "xray");
  assert.equal(recalled.band, undefined, "the old band gives way");
  assert.equal(recalled.style, "chart", "only the lens is laid over");
  assert.deepEqual(withDeviceLens(at("chart"), undefined), at("chart"));
});

test("each level keeps its own lens: one level's choice never shows at another, and a Workshop pick goes to the next opened", () => {
  const kept: Record<string, string> = {};
  const load = (k: string) => kept[k] ?? null;
  const keep = (level: string, c: ViewChoice) => (kept[levelLensKey(level)] = JSON.stringify(deviceLens(c)));
  const GAL: ViewControlsSpec = { ...ALL, lens: "telescope" };
  const opens = (level: string, spec: ViewControlsSpec) => viewOptions(spec, withDeviceLens(at("true", { lens: "xray" }), levelLens(load, level))).lens.id;
  // Nothing chosen yet: each level's default, whatever the recalled view choice was last seen through.
  assert.equal(opens("galaxy", GAL), "telescope");
  assert.equal(opens("system", ALL), "eye");
  // Infrared at the system stays there, and the eye asked for at the galaxy stays there.
  keep("system", withLens(at("true"), "mid-ir"));
  keep("galaxy", withLens(at("true"), "eye", undefined, GAL));
  assert.equal(opens("system", ALL), "mid-ir");
  assert.equal(opens("galaxy", GAL), "eye");
  assert.equal(opens("world", ALL), "eye", "a level never visited is not told of the system's");
  // Picked in the Workshop: the next level opened takes it.
  kept[LENS_PICKED] = JSON.stringify(deviceLens(withLens(at("true"), "xray")));
  assert.equal(opens("system", ALL), "xray");
});

test("a pack adds lenses to the one list; one that fails its check is refused with the reason", () => {
  const ok: ViewLens = { id: "test-ha", name: "H-alpha", mode: "single", layers: [{ source: { line: "ha" }, colour: "#ff2020", label: "H-alpha" }], legend: "Hydrogen light", why: "A pack's own" };
  const bad = { id: "test-bad", name: "Bad", mode: "single", layers: [], legend: "x", why: "y" } as unknown as ViewLens;
  const r = withViewLenses([ok, bad]);
  assert.deepEqual(r.added, ["test-ha"]);
  assert.equal(r.refused[0]!.id, "test-bad");
  assert.equal(lensBand(viewLenses().find((l) => l.id === "test-ha")!), "visible", "an H-alpha lens lives under Visible");
});

test("the web opens on dark matter and gas; its light is a press away, and no other level offers the lens", () => {
  const web = at("true");
  assert.equal(viewOptions(FOAM_CONTROLS, web).lens.id, "dark-matter");
  const lit = pickLens(FOAM_CONTROLS, web, "visible");
  assert.equal(viewOptions(FOAM_CONTROLS, lit).lens.id, "eye", "pressed again: the light an eye would see");
  assert.equal(viewOptions(ALL, web).lens.id, "eye", "a level that does not draw it never shows it");
  assert.equal(viewOptions(ALL, { ...web, lens: "dark-matter" }).lens.id, "eye");
  const l = viewLenses().find((x) => x.id === "dark-matter")!;
  assert.equal(lensHonesty(l), "mapped");
  assert.equal(lensRecipe(l), null, "matter paints no light on a mark");
});
