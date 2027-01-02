// The standard view controls (rule 12): every option always listed, the gaps quiet with reasons, a flat chart turning
// into 3D, the kept choice read back safely.
import { test } from "node:test";
import assert from "node:assert/strict";
import { CAMERA_FILTERS, gradeFor, gradeNote, liftCss } from "../src/camera-filters.ts";
import { chartIsTurned, firstView, flatChart, pickScale, pickSeen, pickStyle, readViewChoice, viewOptions, WHY_TRUE_HELD, type ViewChoice, type ViewControlsSpec } from "../src/view-controls.ts";

const system: ViewControlsSpec = { styles: { chart: true, "3d": true, true: WHY_TRUE_HELD }, flat: true };

test("every option is listed in the same order; what a view cannot do says why", () => {
  const o = viewOptions(system, { style: "chart", seen: "tilted" });
  assert.deepEqual(o.styles.map((x) => x.label), ["Chart 2D", "True", "Wireframe"], "Chart says it is flat; 3D is its other face, not an entry");
  assert.deepEqual(o.seen.map((x) => x.label), ["Above", "Tilted", "Edge-on", "Free"]);
  assert.equal(o.styles[1]!.unavailable, WHY_TRUE_HELD);
  assert.match(o.styles[2]!.unavailable!, /not drawn here yet/);
  assert.deepEqual(o.shown, { style: "chart", seen: "above", scale: "readable", hud: true, sky: true, behind: null, band: "visible", framed: 0, exposure: "eye", skyLight: "lifted", ev: 0, relief: 1, grade: null, wire: "lines", camera: { mode: "auto", comp_ev: 0, shutter_s: 1 / 125 } }, "a flat chart is seen from above");
  assert.ok(o.seen.every((x) => !x.unavailable), "turning a flat chart is offered when it has 3D");
});

test("turning a flat chart makes it 3D; a fixed view on 3D stays 3D", () => {
  const c = pickSeen(system, { style: "chart", seen: "tilted" }, "edge");
  assert.deepEqual(c, { style: "3d", seen: "edge", framed: 1 });
  assert.deepEqual(pickSeen(system, c, "free"), { style: "3d", seen: "free", framed: 1 });
  assert.deepEqual(pickSeen(system, { style: "chart", seen: "tilted" }, "above"), { style: "chart", seen: "tilted", framed: 1 });
  assert.deepEqual(pickStyle(c, "chart"), { style: "chart", seen: "edge", framed: 1 });
});

test("Chart laid in space (18.10): three styles, Above the flat page, turned the old 3D; a kept 3D is Chart turned", () => {
  const web: ViewControlsSpec = { styles: { chart: true, true: true, wireframe: true }, flat: true, chartTurns: true, scale: { readable: true, real: true }, hud: true };
  const flat = viewOptions(web, { style: "chart", seen: "tilted" });
  assert.deepEqual(flat.styles.map((x) => x.label), ["Chart 2D", "True", "Wireframe"], "no 3D entry: the Style chip has three");
  assert.equal(flat.shown.seen, "above", "Chart opens on the flat page");
  assert.ok(flat.seen.every((x) => !x.unavailable), "and can be turned from it");
  assert.equal(chartIsTurned(web, { style: "chart", seen: "tilted" }), false);
  // Turning it: the same Chart, kept as 3D so a view without the fold reads it as before.
  const tilted = pickSeen(web, { style: "chart", seen: "tilted" }, "edge");
  assert.equal(tilted.style, "3d");
  assert.equal(tilted.seen, "edge");
  const t = viewOptions(web, tilted);
  assert.equal(t.shown.style, "chart", "shown as Chart");
  assert.equal(t.shown.seen, "edge");
  assert.ok(chartIsTurned(web, tilted));
  assert.equal(t.shown.scale, "readable");
  assert.equal(viewOptions(web, { ...tilted, scale: "real" }).shown.scale, "real", "Real is drawn turned or flat");
  assert.equal(t.styles[0]!.label, "Chart 3D");
  // Chart pressed again lays it flat, and again turns it; Above lays it flat too.
  const pressed = pickStyle(tilted, "chart", "chart", web);
  assert.equal(viewOptions(web, pressed).styles[0]!.label, "Chart 2D");
  assert.ok(chartIsTurned(web, pickStyle(pressed, "chart", "chart", web)));
  const back = pickSeen(web, tilted, "above");
  assert.equal(back.style, "chart");
  assert.equal(viewOptions(web, back).shown.seen, "above");
  // A choice kept as 3D from another view is this view's Chart, seen from where it was seen.
  assert.ok(chartIsTurned(web, { style: "3d", seen: "tilted" }));
  assert.equal(chartIsTurned(web, { style: "3d", seen: "above" }), false, "3D seen from above is the flat page");
  // True and Wireframe turn as before.
  assert.equal(pickSeen(web, { style: "true", seen: "tilted" }, "above").style, "true");
});

test("Chart pressed again turns it in 3D, and again lays it flat, by one rule at every level (Alex, 1 Jan 2027)", () => {
  const flat = pickStyle({ style: "true", seen: "free", hud: false }, "chart", "true", system);
  assert.equal(flat.style, "chart", "from another style it opens flat");
  assert.equal(viewOptions(system, flat).chartCycles, true);
  const turned = pickStyle(flat, "chart", "chart", system);
  assert.deepEqual([turned.style, turned.seen, turned.hud], ["3d", "tilted", false], "turned it is tilted, and the rest of the choice is kept");
  const o = viewOptions(system, turned);
  assert.deepEqual([o.styles[0]!.label, o.styleEntry, o.shown.style], ["Chart 3D", "chart", "3d"]);
  assert.equal(pickStyle(turned, "chart", "3d", system).style, "chart");
  // Only one face: a press changes nothing, and the button says why where there is a reason.
  const page = flatChart("This is a slice");
  const c = { style: "chart", seen: "tilted" } as const;
  assert.deepEqual(pickStyle(c, "chart", "chart", page), c);
  assert.match(viewOptions(page, c).styles[0]!.hint!, /This is a slice/);
  // A players' part that draws only the turned chart still offers Chart.
  const seat: ViewControlsSpec = { styles: { chart: "Its own part", "3d": true, wireframe: true } };
  const s = viewOptions(seat, { style: "wireframe", seen: "free" });
  assert.equal(s.styles[0]!.unavailable, undefined);
  assert.equal(viewOptions(seat, pickStyle({ style: "wireframe", seen: "free" }, "chart", "wireframe", seat)).shown.style, "3d");
});

test("picking a fixed Seen from reframes, even the one shown; Free keeps the hands' view (Alex, 24 Nov)", () => {
  const a = pickSeen(system, { style: "3d", seen: "free" }, "tilted");
  const b = pickSeen(system, a, "tilted");
  assert.equal(b.seen, "tilted");
  assert.ok((b.framed ?? 0) > (a.framed ?? 0), "re-picking the view shown frames it again");
  assert.equal(pickSeen(system, b, "free").framed, b.framed, "Free does not move the camera");
  assert.equal(viewOptions(system, b).shown.framed, b.framed);
});

test("a style a view cannot draw falls back to Chart, and the choice is kept for the next view", () => {
  const galaxy = flatChart();
  const o = viewOptions(galaxy, { style: "3d", seen: "free" });
  assert.deepEqual(o.shown, { style: "chart", seen: "above", scale: "readable", hud: true, sky: true, behind: null, band: "visible", framed: 0, exposure: "eye", skyLight: "lifted", ev: 0, relief: 1, grade: null, wire: "lines", camera: { mode: "auto", comp_ev: 0, shutter_s: 1 / 125 } });
  assert.ok(o.seen.slice(1).every((x) => x.unavailable), "a flat-only view cannot be turned");
  assert.equal(o.turnable, false);
  assert.deepEqual(viewOptions(system, { style: "3d", seen: "free" }).shown, { style: "3d", seen: "free", scale: "readable", hud: true, sky: true, behind: null, band: "visible", framed: 0, exposure: "eye", skyLight: "lifted", ev: 0, relief: 1, grade: null, wire: "lines", camera: { mode: "auto", comp_ev: 0, shutter_s: 1 / 125 } });
});

test("a kept choice is read back safely", () => {
  assert.deepEqual(readViewChoice('{"style":"3d","seen":"edge"}'), { style: "3d", seen: "edge", scale: "readable" }, "a choice kept before Scale reads as Readable");
  assert.deepEqual(readViewChoice('{"style":"3d","seen":"edge","scale":"real"}'), { style: "3d", seen: "edge", scale: "real" });
  assert.deepEqual(readViewChoice('{"style":"sepia","seen":7,"scale":"huge"}'), { style: "chart", seen: "tilted", scale: "readable" });
  assert.deepEqual(readViewChoice("oops"), { style: "chart", seen: "tilted", scale: "readable" });
});

test("a first visit opens in True on every device (alpha), and nothing kept reads as the first view", () => {
  assert.equal(firstView().style, "true");
  assert.equal(firstView("low").style, "true", "phones are not gated during the alpha");
  assert.deepEqual(readViewChoice(null, firstView()), { style: "true", seen: "tilted", scale: "readable" });
  assert.deepEqual(readViewChoice('{"style":"chart","seen":"above"}', firstView()), { style: "chart", seen: "above", scale: "readable" }, "a kept choice wins");
  assert.deepEqual(readViewChoice(null), { style: "chart", seen: "tilted", scale: "readable" }, "views without a first view keep the default");
});

test("Scale: Readable by default, Real where a view draws it; Real turns a flat chart into 3D, which is always Readable", () => {
  const o = viewOptions(system, { style: "3d", seen: "free" });
  assert.deepEqual(o.scales.map((x) => x.label), ["Readable", "Real"]);
  assert.match(o.scales[1]!.unavailable!, /not drawn to scale/i, "a view that does not say it draws Real lists it quiet");
  assert.equal(viewOptions(system, { style: "3d", seen: "free", scale: "real" }).shown.scale, "readable");
  const both: ViewControlsSpec = { styles: { chart: true, "3d": true, true: true }, flat: true, scale: { readable: true, real: true } };
  assert.equal(viewOptions(both, { style: "3d", seen: "free", scale: "real" }).shown.scale, "real");
  assert.equal(viewOptions(both, { style: "chart", seen: "above", scale: "real" }).shown.scale, "readable", "the flat chart is a diagram");
  assert.deepEqual(pickScale(both, { style: "chart", seen: "above" }, "real"), { style: "3d", seen: "tilted", scale: "real" });
  assert.deepEqual(pickScale(both, { style: "true", seen: "free" }, "real"), { style: "true", seen: "free", scale: "real" });
});

test("HUD: on in every style until chosen (Alex, 22 Dec 2026), one choice through every style once made", () => {
  const spec: ViewControlsSpec = { styles: { chart: true, "3d": true, true: true }, flat: true, hud: true };
  assert.equal(viewOptions(spec, { style: "true", seen: "free" }).shown.hud, true);
  assert.equal(viewOptions(spec, { style: "3d", seen: "free" }).shown.hud, true);
  assert.equal(viewOptions(spec, { style: "3d", seen: "free", hud: false }).shown.hud, false);
  assert.equal(viewOptions(spec, { style: "true", seen: "free", hud: true }).shown.hud, true);
  // One HUD over every style (design 19): the switch is never offered in one style and withheld in another.
  assert.equal(viewOptions(spec, { style: "chart", seen: "above", hud: false }).shown.hud, false, "Chart has the same HUD");
  const none = viewOptions({ styles: { chart: true }, flat: true }, { style: "chart", seen: "above", hud: false });
  assert.equal(none.shown.hud, true, "a view without a HUD keeps its labels");
  assert.match(none.huds[0]!.unavailable!, /always shows its labels/);
  assert.equal(readViewChoice('{"style":"true","seen":"free","hud":false}').hud, false);
  assert.equal(readViewChoice('{"style":"true","seen":"free"}').hud, undefined);
});

test("Lens: Visible by default; the others listed quiet until a view declares them; a kept band reads back", () => {
  const o = viewOptions(system, { style: "chart", seen: "above", band: "xray" });
  assert.deepEqual(o.bands.map((b) => b.label), ["Visible", "Infrared", "Ultraviolet", "X-ray", "Radio", "Composite"], "Mag is the Field switch, not a lens");
  assert.match(o.bands[5]!.unavailable!, /needs two bands/, "Composite is listed on every view, quiet where only one band is drawn");
  assert.equal(o.shown.band, "visible");
  assert.match(o.bands[3]!.unavailable!, /X-ray is not drawn here yet/);
  const lit: ViewControlsSpec = { styles: { chart: true, true: true }, bands: { visible: true, xray: true, mag: true } };
  assert.equal(viewOptions(lit, { style: "true", seen: "above", band: "xray" }).shown.band, "xray");
  assert.equal(readViewChoice('{"style":"chart","seen":"above","band":"mag"}').band, "mag");
  assert.equal(readViewChoice('{"style":"chart","seen":"above","band":"gamma"}').band, undefined);
});

test("the Lens is True's alone; Chart, 3D and Wireframe keep their own look; the field is drawn in any style", () => {
  const lit: ViewControlsSpec = { styles: { chart: true, "3d": true, true: true, wireframe: true }, bands: { visible: true, xray: true, mag: true } };
  const xray = { seen: "above" as const, lens: "xray" };
  assert.equal(viewOptions(lit, { style: "true", ...xray }).lensOn, true);
  for (const style of ["chart", "3d", "wireframe"] as const) {
    const o = viewOptions(lit, { style, ...xray });
    assert.equal(o.lensOn, false, style);
    assert.equal(o.shown.band, "visible", `${style} keeps its own look`);
    assert.equal(o.line, "", `${style} has no lens line`);
  }
  assert.equal(viewOptions(lit, { style: "true", ...xray }).shown.band, "xray", "the lens comes back in True");
  for (const style of ["chart", "3d", "true"] as const) assert.equal(viewOptions(lit, { style, seen: "above", field: true }).shown.band, "mag", `${style} draws the field`);
  assert.equal(viewOptions(lit, { style: "chart", seen: "above", lens: "mag" }).fieldOn, true, "a Mag kept from before reads as the field on");
  assert.equal(viewOptions(lit, { style: "chart", seen: "above", lens: "mag", field: false }).shown.band, "visible");
  assert.equal(viewOptions({ ...lit, bands: { visible: true } }, { style: "chart", seen: "above", field: true }).fieldOn, false, "no field where the view draws none");
});

test("Scale on a flat slice: Real is drawn flat when the view says it can; a flat chart that turns shows Real in 3D", () => {
  const slice: ViewControlsSpec = { ...flatChart("A slice"), scale: { readable: true, real: true } };
  assert.equal(viewOptions(slice, { style: "chart", seen: "above", scale: "real" }).shown.scale, "real");
  assert.deepEqual(pickScale(slice, { style: "chart", seen: "above" }, "real"), { style: "chart", seen: "above", scale: "real" });
  assert.equal(viewOptions(flatChart(), { style: "chart", seen: "above", scale: "real" }).shown.scale, "readable", "Real not declared");
  assert.equal(viewOptions({ ...system, scale: { readable: true, real: true } }, { style: "chart", seen: "above", scale: "real" }).shown.scale, "readable", "the system's flat log chart");
});

test("the band switch reads its words from the master sheet's Bands table, one view row per band", async () => {
  const { SHEET_BANDS } = await import("../src/sheet.ts");
  const { VIEW_BANDS, VIEW_BAND_WORDS, VIEW_BAND_PLAIN } = await import("../src/view-controls.ts");
  const views = SHEET_BANDS.filter((b) => b.kind === "view").map((b) => b.view_id);
  assert.deepEqual([...VIEW_BANDS].sort(), [...views].sort() as string[]);
  assert.equal(VIEW_BAND_WORDS.xray, "X-ray");
  assert.equal(VIEW_BAND_PLAIN.infrared, "heat light");
});

test("True draws faint light at its true brightness (Alex 9 Dec 2026: Eye over Long); the camera opens in Auto, with Human eye and Manual its other settings", () => {
  const spec = { styles: { chart: true as const, true: true as const }, long: true as const };
  assert.equal(viewOptions(spec, { style: "true", seen: "free" }).shown.exposure, "eye");
  // Alex, 22 Dec 2026: the starfield always there. Auto lifts the sky; the eye and Manual show it as bright as it is.
  assert.equal(viewOptions(spec, { style: "true", seen: "free" }).shown.skyLight, "lifted");
  assert.equal(viewOptions(spec, { style: "true", seen: "free", camera: "eye" }).shown.skyLight, "eye");
  assert.equal(viewOptions(spec, { style: "true", seen: "free", camera: "manual", shutter_s: 30 }).shown.skyLight, "camera");
  assert.equal(viewOptions(spec, { style: "true", seen: "free" }).shown.camera.mode, "auto", "views open in Auto");
  const eye = viewOptions(spec, { style: "true", seen: "free", camera: "eye" });
  assert.equal(eye.shown.camera.mode, "eye");
  assert.equal(readViewChoice(JSON.stringify({ style: "true", seen: "free", camera: "eye" })).camera, "eye", "a postcard keeps the eye");
  assert.equal(viewOptions(spec, { style: "chart", seen: "above", camera: "eye" }).shown.camera.mode, "auto", "a chart has no camera setting");
  assert.equal("exposure" in readViewChoice(JSON.stringify({ style: "true", seen: "free", exposure: "long" })), false, "the old lift is not a view choice");
});

test("Stops and Relief are True's, with the Lens: read back safely, said on the lens line, relief only where a view shades by it", () => {
  const spec: ViewControlsSpec = { styles: { chart: true, true: true }, bands: { visible: true, infrared: true }, long: true };
  const t = viewOptions(spec, { style: "true", seen: "above", lens: "mid-ir", ev: 1, relief: 5 });
  assert.equal(t.shown.ev, 1);
  assert.equal(t.reliefOn, false, "no Relief control where the view draws true slopes only");
  assert.equal(t.shown.relief, 1);
  assert.match(t.line, /\+1 EV$/);
  const r = viewOptions({ ...spec, relief: true }, { style: "true", seen: "above", lens: "mid-ir", relief: 5 });
  assert.equal(r.shown.relief, 5);
  assert.match(r.line, /Raised ×5, shading only/);
  const c = viewOptions({ ...spec, relief: true }, { style: "chart", seen: "above", ev: 2, relief: 5 });
  assert.deepEqual([c.shown.ev, c.shown.relief, c.line], [0, 1, ""], "a chart keeps its own look");
  assert.equal(readViewChoice('{"style":"true","seen":"above","ev":7,"relief":3}').ev, undefined, "only the offered stops");
  assert.equal(readViewChoice('{"style":"true","seen":"above","ev":0.25}').ev, undefined, "thirds only");
  assert.ok(Math.abs(readViewChoice('{"style":"true","seen":"above","ev":-1.3333333}').ev! + 4 / 3) < 1e-3, "a third read back");
  assert.equal(readViewChoice('{"style":"true","seen":"above","ev":-2,"relief":10}').relief, 10);
});

test("the camera (Alex, 9 Dec 2026): auto by default, Manual holds a shutter step, words a camera would write", () => {
  const spec: ViewControlsSpec = { styles: { chart: true, true: true }, long: true };
  assert.deepEqual(viewOptions(spec, { style: "true", seen: "free" }).shown.camera, { mode: "auto", comp_ev: 0, shutter_s: 1 / 125 });
  const m = viewOptions(spec, { style: "true", seen: "free", camera: "manual", shutter_s: 30 });
  assert.equal(m.shown.camera.mode, "manual");
  assert.equal(m.shown.camera.shutter_s, 30);
  assert.match(m.line, /Manual 30 s/);
  assert.equal(viewOptions(spec, { style: "true", seen: "free", camera: "manual", shutter_s: 7 }).shown.camera.mode, "auto", "only offered steps");
  assert.equal(viewOptions(spec, { style: "chart", seen: "above", camera: "manual", shutter_s: 30 }).shown.camera.mode, "auto", "a chart has no camera");
  assert.deepEqual(readViewChoice('{"style":"true","seen":"free","camera":"manual","shutter_s":0.004}').shutter_s, 1 / 250, "kept as the step");
  assert.equal(readViewChoice('{"style":"true","seen":"free","camera":"manual"}').camera, undefined, "manual needs a time");
});

test("several exposures in one picture (Alex, 23 Dec 2026): only where the view draws it, in True and visible light, and a postcard keeps it", () => {
  const spec: ViewControlsSpec = { styles: { chart: true, true: true }, multi: true, bands: { visible: true, infrared: true } };
  const mode = (s: ViewControlsSpec, c: object) => viewOptions(s, { style: "true", seen: "free", camera: "multi", ...c }).shown.camera.mode;
  assert.equal(mode(spec, {}), "multi");
  assert.equal(mode({ ...spec, multi: false }, {}), "auto");
  assert.equal(mode(spec, { style: "chart" }), "auto");
  assert.equal(mode(spec, { band: "infrared" }), "auto");
  assert.equal(readViewChoice(JSON.stringify({ style: "true", seen: "free", camera: "multi" })).camera, "multi");
  assert.deepEqual(readViewChoice(JSON.stringify({ style: "true", seen: "free", camera: "multi", hidden: ["dwarfs"] })).hidden, ["dwarfs"], "what was switched off stays off");
  assert.equal(readViewChoice(JSON.stringify({ style: "true", seen: "free", hidden: [3] })).hidden, undefined);
});

test("a postcard's view keeps the date of the weather that was on, and nothing that is not a date", () => {
  const kept = (weather: unknown) => readViewChoice(JSON.stringify({ style: "true", seen: "free", weather })).weather;
  assert.deepEqual(kept({ day: 3.5, at_s: 302400, other: 1 }), { day: 3.5, at_s: 302400 });
  assert.deepEqual(kept({ day: 0 }), { day: 0 });
  assert.equal(kept({ at_s: 5 }), undefined);
  assert.equal(kept("today"), undefined);
});

test("A plain colour behind: only with the Sky off, black is no colour, and both are remembered (US3)", () => {
  const spec: ViewControlsSpec = { styles: { chart: true, true: true }, sky: true };
  const green = { style: "true", seen: "free", sky: false, behind: "#00B140" } as const;
  assert.equal(viewOptions(spec, green).shown.behind, "#00b140");
  assert.equal(viewOptions(spec, { ...green, sky: true }).shown.behind, null);
  assert.equal(viewOptions(spec, { ...green, behind: "#000000" }).shown.behind, null);
  assert.equal(viewOptions(spec, { ...green, behind: "red" }).shown.behind, null);
  const read = readViewChoice(JSON.stringify(green));
  assert.deepEqual([read.sky, read.behind], [false, "#00b140"]);
  assert.equal(readViewChoice(JSON.stringify({ ...green, sky: true })).sky, undefined, "on is the default, so not kept");
});

test("a filter is kept with its strength, lies under the wheel, and an unknown one is dropped", () => {
  const silver = CAMERA_FILTERS.find((f) => f.id === "silver")!;
  assert.equal(new Set(CAMERA_FILTERS.map((f) => f.id)).size, CAMERA_FILTERS.length);
  const read = (v: object) => readViewChoice(JSON.stringify({ style: "true", seen: "above", ...v }));
  assert.deepEqual([read({ filter: "silver", filterAmount: 0.5 }).filter, read({ filter: "silver", filterAmount: 0.5 }).filterAmount], ["silver", 0.5]);
  assert.equal(read({ filter: "sepia-o-matic" }).filter, undefined);
  assert.equal(gradeNote(7, silver, 0.5), "Enhanced \u00b7 Silver 50% \u00b7 contrast +7");
  assert.ok(Math.abs(gradeFor(7, silver)!.power - 1.8 * 2.4) < 1e-9);
  assert.equal(gradeFor(0, silver, 0), null);
  assert.equal(liftCss(gradeFor(7, undefined)), null);
  assert.equal(liftCss(gradeFor(0, silver)), "rgb(5, 5, 6)");
});

test("the contrast wheel is offered where True draws it, in visible light through a camera, and is said as enhanced", () => {
  const spec: ViewControlsSpec = { styles: { chart: true, true: true }, grade: true, bands: { visible: true, infrared: true } };
  const of = (more: Partial<ViewChoice>, s = spec) => viewOptions(s, { style: "true", seen: "above", contrast: 7, ...more });
  assert.ok(Math.abs(of({}).shown.grade!.power - 2.4) < 1e-9);
  assert.match(of({}).line, /enhanced.*contrast \+7/);
  assert.equal(of({}).enhanced, "Enhanced \u00b7 contrast +7");
  const natural = of({ contrast: undefined });
  assert.equal(natural.shown.grade, null, "Natural draws nothing extra");
  assert.doesNotMatch(natural.line, /enhanced|contrast/);
  for (const off of [{ camera: "eye" as const }, { lens: "mid-ir" }, { style: "chart" as const }]) assert.equal(of(off).shown.grade, null, JSON.stringify(off));
  assert.equal(of({}, { ...spec, lens: "dark-matter" }).shown.grade, null, "colours that are a key are left alone");
  assert.equal(of({}, { ...spec, grade: undefined }).gradeOn, false);
  const read = (contrast: unknown) => readViewChoice(JSON.stringify({ style: "true", seen: "above", contrast })).contrast;
  assert.deepEqual([read(7), read(0), read(99), read("yes")], [7, undefined, undefined, undefined], "a postcard keeps it");
});
