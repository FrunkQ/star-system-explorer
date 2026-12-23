// The camera bar's sums (CB1): what each view style offers, a seat's filter, the long-exposure note, the dials' stops
// beyond a phone, the sensor stepper along the spectrum, and the light each lens takes.
import { test } from "node:test";
import assert from "node:assert/strict";
import { CAMERA_PARTS, LENS_STOPS_MM, SENSOR_STEPS, barKind, barOpens, dialWindow, exposureRows, mirrorFor, multiNote, telescopeWords, lensSpans, lensStops, longNote, nearestStop, partsFor, runsWords, sensorAt, sensorName, sensorStep, shutterStops, shutterWords, spectrumAt, stopsOverEye, viewLensById, viewOptions, type ViewControlsSpec } from "../src/index.ts";

test("every view style has the shutter; a chart has only its HUD list besides; a drawing has no exposure, mode or sensor", () => {
  assert.equal(barKind("true"), "camera");
  assert.equal(barKind("wireframe"), "drawing");
  assert.equal(barKind("3d"), "drawing");
  assert.equal(barKind("chart"), "chart");
  assert.deepEqual([...partsFor("camera")], [...CAMERA_PARTS]);
  assert.deepEqual([...partsFor("chart")], ["shutter", "hud"]);
  const d = partsFor("drawing");
  for (const p of ["shutter", "lens", "hud", "framing"] as const) assert.ok(d.has(p), p);
  for (const p of ["mode", "exposure", "sensor"] as const) assert.ok(!d.has(p), p);
});

test("a seat's screen shows only the parts it is given, and a seat with no sensors never sees the sensor", () => {
  assert.deepEqual([...partsFor("camera", { parts: ["shutter", "hud"] })], ["shutter", "hud"]);
  assert.ok(!partsFor("camera", { sensors: 0 }).has("sensor"));
  assert.ok(partsFor("camera", { sensors: 2 }).has("sensor"));
  // A part the style does not offer is not given back by the seat's list.
  assert.deepEqual([...partsFor("chart", { parts: ["shutter", "exposure"] })], ["shutter"]);
});

test("Auto opens small; the eye and Manual open with every dial", () => {
  assert.equal(barOpens("auto"), "small");
  assert.equal(barOpens("eye"), "more");
  assert.equal(barOpens("manual"), "more");
});

test("the bar says how much brighter than an eye the picture is, from a whole stop up, and never for the eye", () => {
  // eye_scale 1/64: Auto draws the scene six stops brighter than an adapted eye would.
  const m = { auto_s: 1 / 60, eye_scale: 1 / 64 };
  assert.equal(stopsOverEye({ mode: "auto", comp_ev: 0, shutter_s: 1 / 125 }, m), 6);
  assert.equal(stopsOverEye({ mode: "auto", comp_ev: -2, shutter_s: 1 / 125 }, m), 4);
  // Manual at twice Auto's time: one stop more.
  assert.ok(Math.abs(stopsOverEye({ mode: "manual", comp_ev: 0, shutter_s: 1 / 30 }, m)! - 7) < 1e-9);
  assert.equal(stopsOverEye({ mode: "eye", comp_ev: 0, shutter_s: 1 / 125 }, m), null);
  assert.equal(stopsOverEye({ mode: "auto", comp_ev: 0, shutter_s: 1 / 125 }, null), null);
  assert.equal(longNote(6), "Long exposure · 6 stops brighter than your eye");
  assert.equal(longNote(1), "Long exposure · 1 stop brighter than your eye");
  assert.equal(longNote(0.3), null);
  assert.equal(longNote(null), null);
});

test("stops a phone's camera cannot give are marked: shutters past 30 s, lenses past 240 mm", () => {
  const sh = shutterStops(shutterWords);
  assert.ok(!sh.find((s) => s.value === 30)!.beyond);
  assert.ok(sh.find((s) => s.value === 60)!.beyond);
  assert.ok(sh.find((s) => s.value === 3600)!.beyond);
  const ln = lensStops();
  assert.equal(ln.find((s) => s.value === 50)!.sub, "Normal");
  assert.ok(!ln.find((s) => s.value === 150)!.beyond);
  assert.ok(ln.find((s) => s.value === 250)!.beyond);
  assert.equal(LENS_STOPS_MM[nearestStop(LENS_STOPS_MM, 53)], 50);
  // The window: two either side, and nothing past the ends.
  const w = dialWindow(ln, 0);
  assert.equal(w.length, 5);
  assert.equal(w[0], null);
  assert.equal(w[2]!.i, 0);
});

test("the sensor steps along the spectrum, short waves to long, and a blend's first step is back to its band", () => {
  const ok = () => true;
  assert.deepEqual(SENSOR_STEPS, ["xray", "uv", "eye", "near-ir", "mid-ir", "radio"]);
  const eye = viewLensById("eye")!;
  assert.equal(sensorName(eye), "Visible");
  assert.equal(sensorStep(eye, 1, ok), "near-ir");
  assert.equal(sensorStep(eye, -1, ok), "uv");
  assert.equal(sensorStep(viewLensById("xray")!, -1, ok), null);
  assert.equal(sensorStep(viewLensById("radio")!, 1, ok), null);
  // The Hubble palette is visible light: either way, one press goes back to plain Visible.
  const sho = viewLensById("sho")!;
  assert.equal(sensorAt(sho), 2);
  assert.equal(sensorStep(sho, 1, ok), "eye");
  assert.equal(sensorStep(sho, -1, ok), "eye");
  // A step skips what this view cannot draw.
  assert.equal(sensorStep(eye, 1, (l) => l.id !== "near-ir"), "mid-ir");
});

test("each lens's light is laid on the spectrum where it is, in the colour it becomes", () => {
  const eye = lensSpans(viewLensById("eye")!);
  assert.equal(eye.length, 1);
  assert.equal(eye[0]!.colour, "natural");
  const sho = lensSpans(viewLensById("sho")!);
  assert.deepEqual(sho.map((s) => s.colour), ["#ff0000", "#00ff00", "#0000ff"]);
  // An emission line is a point on the strip.
  assert.equal(sho[1]!.from_m, sho[1]!.to_m);
  // The magnetic field takes no light.
  assert.deepEqual(lensSpans(viewLensById("mag")!), []);
  assert.ok(spectrumAt(1e-11) === 0 && spectrumAt(10) === 1);
  assert.ok(spectrumAt(5e-7) > spectrumAt(1e-8) && spectrumAt(5e-7) < spectrumAt(1e-5));
});

test("Human eye holds the sensor at visible light, and the chosen sensor comes back when the camera leaves the eye", () => {
  const spec: ViewControlsSpec = { styles: { true: true }, bands: { visible: true, infrared: true } };
  const asEye = viewOptions(spec, { style: "true", seen: "free", lens: "mid-ir", camera: "eye" });
  assert.equal(asEye.lens.id, "eye");
  const auto = viewOptions(spec, { style: "true", seen: "free", lens: "mid-ir" });
  assert.equal(auto.lens.id, "mid-ir");
});

test("a composite lists each exposure, what it was for, how much longer it ran and the telescope it asks for; no other mode does", () => {
  const metered = { auto_s: 2, La_cd: 5e-3, subject: "host galaxy", longer: [{ id: "dwarfs", what: "dwarf galaxies", times: 2632, cd: 2e-6 }, { id: "streams", what: "streams", times: 1.2, cd: 1e-9 }] };
  const multi = { mode: "multi" as const, comp_ev: 0, shutter_s: 1 };
  const rows = exposureRows(multi, metered);
  assert.deepEqual(rows.map((r) => [r.id, r.what, r.says]), [["subject", "Host galaxy", "the ordinary exposure"], ["dwarfs", "Dwarf galaxies", "about 2,600 times longer"], ["streams", "Streams", "at the same exposure"]]);
  assert.equal(rows[0]!.shutter_s, 2);
  // The time runs on at the same iris and sensitivity, so the two compare.
  assert.deepEqual([rows[1]!.shutter_s, rows[1]!.f, rows[1]!.iso], [5264, 8, 100]);
  assert.deepEqual([2, 5264, 1.9 * 86400, 12 * 86400, 2.3e8].map(runsWords), ["2 s", "1.5 h", "45.6 h", "12 days", "7.3 years"]);
  assert.ok(rows.every((r) => r.telescope.length > 5));
  assert.equal(exposureRows({ ...multi, comp_ev: 1 }, metered)[0]!.shutter_s, 4, "compensation moves them all");
  assert.equal(multiNote(multi, metered), "Composite photo \u00b7 3 exposures");
  assert.equal(multiNote(multi, metered, ["dwarfs"]), "Composite photo \u00b7 2 of 3 exposures", "one switched off is still counted as there");
  assert.equal(multiNote(multi, { auto_s: 2, longer: [] }), "Composite photo \u00b7 nothing fainter to bring out");
  assert.equal(multiNote(multi, { auto_s: 2 }), null, "before the view has said");
  assert.equal(multiNote({ ...multi, mode: "auto" }, metered), null);
  assert.deepEqual(exposureRows({ ...multi, mode: "auto" }, metered), []);
});

test("the telescope is the mirror whose night's light stands five times over the sky's noise, and is never smaller than its detail needs", () => {
  // By hand: V 26 mag/arcsec2 is 4.3e-6 cd/m2; 0.176 counted photons/s/m2/arcsec2 on a sky of 10.1, in 28,800 s.
  const cd = 1.08e5 * 10 ** (-0.4 * 26);
  const s = 8.8e9 * 0.5 * 10 ** (-0.4 * 26);
  const b = 8.8e9 * 0.5 * 10 ** (-0.4 * 21.6);
  const m = mirrorFor(cd);
  const n = (Math.PI / 4) * m * m * 28800;
  assert.ok(Math.abs((s * n) / Math.sqrt((s + b) * n) - 5) < 1e-6);
  assert.ok(mirrorFor(cd, true) < m, "a smear needs less than detail");
  assert.ok(mirrorFor(cd / 10) > 5 * m, "against the sky the mirror's width goes as the faintness");
  assert.ok(Math.abs(mirrorFor(1) - 0.0692) < 1e-3, "7 cm, from diffraction, for anything bright");
  assert.equal(mirrorFor(0), Infinity);
  assert.equal(telescopeWords(2.4), "2.4 m mirror, one like Hubble's");
  assert.equal(telescopeWords(0.069), "7 cm mirror, a small telescope");
  assert.equal(telescopeWords(Infinity), "Bigger than any telescope yet");
});
