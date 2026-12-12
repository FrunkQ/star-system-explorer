// The Sensors maker's sums (camera bar CB3): a blend is a composite lens of the one list, made from the lens in use,
// kept in a pack that goes out and comes back exactly, refused with words when it is unsound, and carried whole by a
// view choice (so a postcard reopens in it anywhere).
import { test } from "node:test";
import assert from "node:assert/strict";
import { BLEND_PREFIX, MOST_LAYERS, addLayer, blendId, blendNotes, blendPack, blendProblems, blendsFromPack, copyBlend, layerFor, moveLayer, newBlend, readBlends, removeLayer, setLayer, sourceWords, wavelengthWords } from "../src/blend.ts";
import { blendLenses, lensesInBand, viewLensById, viewLenses, withViewLenses, withoutViewLenses, type ViewLens } from "../src/view-lens.ts";
import { chosenLens, deviceLens, readDeviceLens, readViewChoice, viewOptions, withDeviceLens, withLens, type ViewChoice, type ViewControlsSpec } from "../src/view-controls.ts";
import { frontView } from "../src/postcard.ts";

const ALL: ViewControlsSpec = { styles: { chart: true, "3d": true, true: true }, bands: { visible: true, infrared: true, ultraviolet: true, xray: true, radio: true, mag: true }, composite: { "3d": true, true: true } };
const TRUE: ViewChoice = { style: "true", seen: "free", scale: "real" };

test("a new blend starts from the lens in use, named as the viewer's own", () => {
  const sho = newBlend(viewLensById("sho"));
  assert.equal(sho.name, "Hubble palette (SHO) (mine)");
  assert.ok(sho.id.startsWith(BLEND_PREFIX));
  assert.equal(sho.origin, "mine");
  assert.deepEqual(sho.layers.map((x) => x.source), viewLensById("sho")!.layers.map((x) => x.source));
  assert.deepEqual(blendProblems(sho), []);
  // One band: Visible beneath it.
  const xr = newBlend(viewLensById("xray"));
  assert.deepEqual(xr.layers.map((x) => x.source), [{ view: "visible" }, { band: "xray" }]);
  // The eye: Observatory's bands.
  const eye = newBlend(viewLensById("eye"));
  assert.equal(eye.name, "My blend");
  assert.equal(eye.layers.length, 4);
  // A new blend never copies the original's layer objects (editing the draft cannot change the built-in).
  sho.layers[0]!.colour = "#000000";
  assert.notEqual(viewLensById("sho")!.layers[0]!.colour, "#000000");
});

test("ids never clash: a taken id gets a number, and a built-in's id is refused", () => {
  assert.equal(blendId("Deep sky"), "blend-deep-sky");
  assert.equal(blendId("Deep sky", ["blend-deep-sky"]), "blend-deep-sky-2");
  assert.equal(blendId("Deep sky", ["blend-deep-sky", "blend-deep-sky-2"]), "blend-deep-sky-3");
  assert.equal(blendId("!!!"), "blend-blend");
  const bad = { ...newBlend(viewLensById("sho")), id: "sho" };
  assert.ok(blendProblems(bad).some((p) => /starts with "blend-"/.test(p)));
  assert.ok(blendProblems(bad).some((p) => /built-in/.test(p)));
  assert.equal(withViewLenses([{ ...viewLensById("sho")!, name: "Mine now", origin: "mine" }]).refused[0]!.why[0], "sho is a built-in lens");
  assert.equal(viewLensById("sho")!.name, "Hubble palette (SHO)");
});

test("layers are added, recoloured, re-sourced, moved and removed; the most is MOST_LAYERS, said in words", () => {
  let b = newBlend(viewLensById("hoo"));
  const added = addLayer(b);
  assert.ok(!("refused" in added));
  b = added as ViewLens;
  assert.equal(b.layers.length, 3);
  assert.deepEqual(b.layers[2]!.source, { view: "infrared" }, "the first whole band not in it yet");
  b = setLayer(b, 2, { source: { line: "nii" } });
  assert.equal(b.layers[2]!.label, sourceWords({ line: "nii" }), "the label follows the source while it is the source's name");
  b = setLayer(b, 2, { label: "Nitrogen" });
  b = setLayer(b, 2, { source: { line: "sii" } });
  assert.equal(b.layers[2]!.label, "Nitrogen", "a label the viewer typed stays");
  b = moveLayer(b, 2, -1);
  assert.equal(b.layers[1]!.label, "Nitrogen");
  assert.equal(moveLayer(b, 0, -1), b, "nothing moves past the top");
  b = removeLayer(b, 1);
  assert.equal(b.layers.length, 2);
  let full = b;
  while (full.layers.length < MOST_LAYERS) full = addLayer(full) as ViewLens;
  assert.match((addLayer(full) as { refused: string }).refused, /at most 6 layers/);
  assert.deepEqual(blendProblems(removeLayer(b, 0)).filter((p) => /two layers/.test(p)).length, 1, "a blend needs two layers");
});

test("unsound drafts are refused in words", () => {
  const b = newBlend(viewLensById("sho"));
  assert.ok(blendProblems({ ...b, name: "" }).includes("name is required"));
  assert.ok(blendProblems(setLayer(b, 0, { colour: "red" })).some((p) => /#rrggbb/.test(p)));
  assert.ok(blendProblems(setLayer(b, 0, { source: { from_m: 5e-7, to_m: 4e-7 } })).some((p) => /0 < from_m < to_m/.test(p)));
  assert.ok(blendProblems(setLayer(b, 0, { source: { field: "magnetic" } })).some((p) => /Field switch/.test(p)));
  assert.ok(blendProblems({ ...b, mode: "single" }).some((p) => /composite/.test(p)));
});

test("notes say how the blend is drawn: one picture per band, and a phone's two", () => {
  const sho = newBlend(viewLensById("sho"));
  assert.match(blendNotes(sho)[0]!, /drawn there as one band/);
  const obs = newBlend(viewLensById("observatory"));
  assert.match(blendNotes(obs, 2).at(-1)!, /A phone draws 2 bands at once/);
  assert.deepEqual(blendNotes(newBlend(viewLensById("hot-and-cold")), 2), []);
});

test("a pack of blends goes out and comes back unchanged; a bad blend in it is named, never half loaded", () => {
  const a = newBlend(viewLensById("sho"));
  const b = copyBlend(newBlend(viewLensById("observatory")), "Wide eyes", [a.id]);
  const pack = blendPack([a, b], { id: "mine.blends" });
  assert.equal(pack.format, "sse.pack/2");
  const text = JSON.stringify(pack);
  assert.ok(!text.includes('"origin"'), "where it came from is never packed");
  const back = blendsFromPack(JSON.parse(text));
  assert.deepEqual(back.problems, []);
  assert.deepEqual(
    back.blends.map(({ origin: _o, ...x }) => x),
    [a, b].map(({ origin: _o, ...x }) => x),
  );
  assert.ok(back.blends.every((x) => x.origin === "pack"));
  assert.deepEqual(blendPack(back.blends, { id: "mine.blends" }), pack, "out and back is exact");
  const bad = JSON.parse(text);
  bad.provides.other.blends[1].layers[0].colour = "teal";
  const r = blendsFromPack(bad);
  assert.equal(r.blends.length, 1);
  assert.match(r.problems[0]!, /blend-wide-eyes: layer colour teal/);
  assert.deepEqual(blendsFromPack({ provides: {} }), { blends: [], problems: [] });
  assert.deepEqual(readBlends([a, { id: "x" }]).map((x) => x.id), [a.id]);
});

test("the viewer's own blends join the one list beside the built-ins, and leave it", () => {
  const mine = { ...newBlend(viewLensById("observatory")), name: "Test blend", id: "blend-test-list" };
  withViewLenses([mine]);
  assert.ok(blendLenses().some((l) => l.id === "blend-test-list" && l.origin === "mine"));
  assert.ok(lensesInBand("composite").some((l) => l.id === "blend-test-list"));
  withoutViewLenses((l) => l.id === "blend-test-list");
  assert.equal(viewLensById("blend-test-list"), undefined);
  assert.equal(viewLenses().filter((l) => l.origin === "shipped").length, 14, "shipped lenses never leave");
});

test("a choice carries the viewer's own blend whole: a postcard reopens in it where it is not on the list", () => {
  const b = { ...newBlend(viewLensById("observatory")), id: "blend-carried", name: "Carried" };
  withViewLenses([b]);
  const c = withLens(TRUE, b.id);
  assert.equal(c.lens, "blend-carried");
  assert.equal(c.blend?.name, "Carried");
  assert.equal("origin" in c.blend!, false);
  // Kept on the device and on a card, then read where the blend is not on the list.
  const kept = JSON.stringify(c);
  const dev = JSON.stringify(deviceLens(c));
  withoutViewLenses((l) => l.id === "blend-carried");
  const back = readViewChoice(kept);
  assert.equal(back.lens, "blend-carried");
  assert.equal(back.blend?.origin, "card");
  assert.equal(chosenLens(back).name, "Carried");
  assert.deepEqual(viewOptions(ALL, back).layers.map((l) => l.band), ["xray", "visible", "infrared", "radio"]);
  assert.equal(readDeviceLens(dev)?.blend?.name, "Carried");
  assert.equal(chosenLens(withDeviceLens(TRUE, readDeviceLens(dev))).name, "Carried");
  // The carried blend stays with the choice until another lens is chosen.
  assert.equal(withLens(back, "blend-carried").blend?.name, "Carried");
  const other = withLens(back, "observatory");
  assert.equal(other.blend, undefined);
  assert.equal(other.lens, "observatory");
  // A postcard's front taken in True keeps it; a chart card carries no lens.
  assert.equal(frontView(back).blend?.name, "Carried");
  assert.equal(frontView({ ...back, style: "chart" }).blend, undefined);
  // A built-in lens is carried by its id alone.
  assert.equal(withLens(TRUE, "observatory").blend, undefined);
  // A card without a blend opens on its lens id.
  assert.equal(chosenLens(readViewChoice(JSON.stringify({ ...TRUE, lens: "hoo" }))).id, "hoo");
  // A carried record that is unsound is dropped, and the lens it named with it.
  const broken = JSON.parse(kept);
  broken.blend.layers = [];
  assert.equal(readViewChoice(JSON.stringify(broken)).lens, undefined);
});

test("words for layers: whole bands, sheet bands, lines and ranges", () => {
  assert.equal(sourceWords({ view: "infrared" }), "Infrared");
  assert.equal(sourceWords({ band: "near-ir" }), "Near infrared");
  assert.equal(sourceWords({ line: "ha" }), "H-alpha 656.3 nm");
  assert.equal(sourceWords({ from_m: 4e-7, to_m: 4.5e-7 }), "400 nm to 450 nm");
  assert.equal(wavelengthWords(2.2e-6), "2.2 µm");
  assert.equal(wavelengthWords(0.21), "210 mm");
  assert.equal(layerFor({ view: "visible" }).colour, "natural");
  assert.equal(layerFor({ view: "radio" }).colour, "#ff9a1f");
});
