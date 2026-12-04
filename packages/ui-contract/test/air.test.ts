// The Air box's mix (ED8): shares that always sum to one; one gas traded against the rest, which keep their proportions.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { airMix, formulaOf, mixEdits, retrade, substanceNames } from "../src/air.ts";

const earth = { "atmosphere.composition.n2": 0.7808, "atmosphere.composition.o2": 0.2095, "atmosphere.composition.ar": 0.00934, "atmosphere.composition.co2": 0.00042, "atmosphere.surface_pressure": 101400 };

test("the mix reads the composition facts, largest first", () => {
  assert.deepEqual(airMix(earth).map((g) => g.gas), ["n2", "o2", "ar", "co2"]);
  assert.deepEqual(airMix({ "body.mass": 1 }), []);
});

test("setting one gas trades it against the rest, which keep their proportions; the sum stays one", () => {
  const m = airMix(earth);
  const r = retrade(m, "co2", 0.01);
  const sum = r.reduce((t, g) => t + g.share, 0);
  assert.ok(Math.abs(sum - 1) < 1e-12, `sums to one: ${sum}`);
  const get = (g: string) => r.find((x) => x.gas === g)!.share;
  assert.equal(get("co2"), 0.01);
  assert.ok(Math.abs(get("n2") / get("o2") - 0.7808 / 0.2095) < 1e-9, "nitrogen to oxygen as before");
  // A new gas joins the same way; one edit per field that moved.
  const ch4 = retrade(m, "ch4", 0.05);
  assert.equal(ch4.find((g) => g.gas === "ch4")!.share, 0.05);
  const e = mixEdits(m, ch4);
  assert.equal(e.length, 5);
  assert.equal(e.find((x) => x.field === "atmosphere.composition.ch4")!.before, null);
  // All of one gas: the rest go to zero and stay listed, so Undo can put them back.
  const all = retrade(m, "co2", 1);
  assert.equal(all[0]!.gas, "co2");
  assert.ok(all.slice(1).every((g) => g.share === 0));
});

test("names from the data sheet, formulas written out", () => {
  const ref = JSON.parse(readFileSync(new URL("../../../packs/base-reference/pack.json", import.meta.url), "utf8"));
  const n = substanceNames([ref]);
  assert.equal(n.get("co2"), "carbon dioxide");
  assert.equal(formulaOf("co2"), "CO₂");
  assert.equal(formulaOf("so2"), "SO₂");
  assert.equal(formulaOf("ar"), "Ar");
  assert.equal(formulaOf("ch4"), "CH₄");
});

test("Kinds for air come from the catalogued Solar System: Venus, Titan, Earth, Mars, Triton, Pluto, thickest first", async () => {
  const { readSol } = await import("../src/sol.ts");
  const { airKinds, airKindEdits, gasesToAdd } = await import("../src/air.ts");
  const sol = readSol(JSON.parse(readFileSync(new URL("../../../packs/base-sol/pack.json", import.meta.url), "utf8")));
  const k = airKinds(sol);
  // Titan's air is catalogued from Huygens (IG2), 1467 hPa, so it sits between Venus and Earth.
  // Triton's air is catalogued from Voyager 2 and the 2017 occultation (PQ10b), 1.41 Pa, just above Pluto's 1.3 Pa.
  assert.deepEqual(k.map((x) => x.id), ["venus", "titan", "earth", "mars", "triton", "pluto"]);
  assert.equal(k[2]!.label, "Like Earth");
  assert.equal(k[2]!.pressure_pa, 101400);
  // Mars's air on Earth: the pressure, Mars's gases, and Earth's methane and hydrogen (not in Mars's list) to nothing.
  const e = airKindEdits({ ...earth, "atmosphere.composition.ch4": 1.94e-6 }, k[3]!);
  assert.equal(e[0]!.field, "atmosphere.surface_pressure");
  assert.equal(e.find((x) => x.field === "atmosphere.composition.ch4")!.value, 0);
  assert.ok(e.find((x) => x.field === "atmosphere.composition.xe"));
  const names = new Map([["co2", "carbon dioxide"], ["nh3", "ammonia"]]);
  assert.deepEqual(gasesToAdd(names, airMix(earth)).map((g) => g.gas), ["nh3"]);
});

test("Add a gas offers what can be in an air, not ions, rock or rocket fuel", async () => {
  const { gasNames } = await import("../src/air.ts");
  const ref = JSON.parse(readFileSync(new URL("../../../packs/base-reference/pack.json", import.meta.url), "utf8"));
  const g = gasNames([ref], ["so2", "ne"]);
  for (const x of ["co2", "ch4", "nh3", "n2", "o2", "ar", "he", "xe", "so2", "ne"]) assert.ok(g.has(x), x);
  for (const x of ["h+", "sio2", "glucose", "mmh", "n2h4", "h2o2"]) assert.ok(!g.has(x), x);
});

// Copy air, Paste air (parity audit P4, row A8). A stand-in for the kernel's phase reading: methane's vapour curve from
// the data sheet's own Fray and Schmitt (2009) coefficients, condensed wherever its partial pressure is above it.
const sheet = JSON.parse(readFileSync(new URL("../../../packs/base-reference/pack.json", import.meta.url), "utf8"));
const ch4 = sheet.provides.reference.substances.find((s: { id: string }) => s.id === "ch4").phases.vapour_pressure.coeffs as number[];
const pSatCh4 = (t: number) => 1e5 * Math.exp(ch4.reduce((sum, c, i) => sum + c / t ** i, 0));
let asked = 0;
const fakePhase = async (gas: string, p: number, t: number) => {
  asked++;
  if (gas !== "ch4") return null;
  return p > pSatCh4(t) ? "ch4.solid" : "ch4.vapour";
};
const neptune = { kind: "sse.air/1" as const, from: "Neptune", pressure_pa: null, mix: [{ gas: "h2", share: 0.8 }, { gas: "he", share: 0.19 }, { gas: "ch4", share: 0.015 }], t_k: 72, teff_k: 59 };

test("a copied air is the mix and pressure as data, and reads back; anything else is not a clip", async () => {
  const { airClip, readAirClip } = await import("../src/air.ts");
  const c = airClip(earth, "Earth", 288, 255)!;
  assert.equal(c.from, "Earth");
  assert.equal(c.pressure_pa, 101400);
  assert.deepEqual(c.mix.map((g) => g.gas), ["n2", "o2", "ar", "co2"]);
  assert.deepEqual(readAirClip(JSON.stringify(c)), c);
  // A world with no ground (no surface pressure) copies its mix alone; no air, no clip.
  assert.equal(airClip({ "atmosphere.composition.h2": 0.9, "atmosphere.composition.he": 0.1 }, "Saturn", 134, 95)!.pressure_pa, null);
  assert.equal(airClip({ "body.mass": 1 }, "Moon", 250, 270), null);
  for (const bad of ["", "{}", "not json", JSON.stringify({ kind: "sse.air/2", from: "x", mix: [] }), JSON.stringify({ ...c, mix: [] })]) assert.equal(readAirClip(bad), null, bad);
});

test("pasting gives the mix alone; the pressure comes with it, or the world keeps its own, or gets the 1 bar level", async () => {
  const { pasteEdits } = await import("../src/air.ts");
  const mars = { "atmosphere.surface_pressure": 636, "atmosphere.composition.co2": 0.951, "atmosphere.composition.n2": 0.0259, "atmosphere.composition.ar": 0.0194 };
  // Neptune has no ground: Mars keeps its 636 Pa, takes Neptune's three gases, and its own go to nothing.
  const n = pasteEdits(mars, neptune, false);
  assert.equal(n.pressure, "own");
  assert.ok(!n.edits.some((e) => e.field === "atmosphere.surface_pressure"));
  assert.equal(n.edits.find((e) => e.field === "atmosphere.composition.ch4")!.value, 0.015);
  assert.equal(n.edits.find((e) => e.field === "atmosphere.composition.co2")!.value, 0);
  assert.equal(n.edits.length, 6);
  // On airless ground it comes at the 1 bar level its mix was read at; on a giant there is no surface pressure to set.
  const bare = pasteEdits({}, neptune, false);
  assert.equal(bare.pressure, "one-bar");
  assert.equal(bare.edits.find((e) => e.field === "atmosphere.surface_pressure")!.value, 100000);
  assert.equal(pasteEdits({}, neptune, true).pressure, "none");
  // Earth's air onto Mars brings Earth's pressure.
  const { airClip } = await import("../src/air.ts");
  const e = pasteEdits(mars, airClip(earth, "Earth", 288, 255)!, false);
  assert.equal(e.pressure, "clip");
  assert.equal(e.edits.find((x) => x.field === "atmosphere.surface_pressure")!.value, 101400);
});

test("the air is asked at the ground and, above 0.1 bar, at the top of the weather", async () => {
  const { airLevels } = await import("../src/air.ts");
  // Thin Mars air: the ground only.
  assert.deepEqual(airLevels(636, 214, 210).map((l) => l.where), ["ground"]);
  // Titan: 1.47 bar at 93.7 K; the top at 0.1 bar sits at the skin temperature, 82 / 2^(1/4) = 69 K (measured 70 K).
  const titan = airLevels(146700, 93.65, 82);
  assert.equal(titan[1]!.p_pa, 10000);
  assert.ok(Math.abs(titan[1]!.t_k - 68.95) < 0.1, `${titan[1]!.t_k}`);
  // No emission temperature: the ground only, never the dry adiabat alone (it would freeze Titan's nitrogen at 44 K).
  assert.equal(airLevels(146700, 93.65, null).length, 1);
  // A giant is read at its 1 bar level.
  assert.equal(airLevels(null, 72, 59)[0]!.p_pa, 100000);
});

test("condensation temperature by bisection on the phase reading", async () => {
  const { condensesBelow } = await import("../src/air.ts");
  // Methane at 1,500 Pa (Neptune's 1 bar level) condenses below about 79 K on its vapour curve.
  const t = (await condensesBelow(fakePhase, "ch4", 1500))!;
  assert.ok(Math.abs(pSatCh4(t) - 1500) / 1500 < 0.01, `${t}`);
  assert.ok(t > 75 && t < 85, `${t}`);
  assert.equal(await condensesBelow(fakePhase, "h2", 1500), null);
});

test("Neptune's air pasted on Mars says methane will not condense there, and by how much it is too warm", async () => {
  const { airNeeds, needWords } = await import("../src/air.ts");
  asked = 0;
  // Mars after the paste: 636 Pa, 214 K. Methane at 9.5 Pa condenses below about 55 K, so Mars is about 160 K too warm.
  const n = await airNeeds(neptune, { p_pa: 636, t_k: 214, teff_k: 210 }, fakePhase);
  assert.equal(n.length, 1, "only methane has phases in the stand-in");
  assert.equal(n[0]!.there, true, "methane makes cloud on Neptune");
  assert.equal(n[0]!.here, false);
  assert.ok(n[0]!.by_k > 150 && n[0]!.by_k < 170, `${n[0]!.by_k}`);
  assert.ok(asked < 200, `asked the kernel ${asked} times`);
  const words = needWords(n, "Neptune", (g) => (g === "ch4" ? "methane" : g), (k) => `${Math.round(k)} K`);
  assert.match(words[0]!, /^Methane will not condense here: 1[56]\d K too warm \(it makes cloud on Neptune\)\.$/);
  // On a world as cold as Uranus it takes the look.
  const uranus = await airNeeds(neptune, { p_pa: null, t_k: 76, teff_k: 59 }, fakePhase);
  assert.match(needWords(uranus, "Neptune", () => "methane", String)[0]!, /should take Neptune's look: methane condenses here/);
  // A clip with no temperature says nothing rather than guess.
  assert.deepEqual(await airNeeds({ ...neptune, t_k: null }, { p_pa: 636, t_k: 214, teff_k: 210 }, fakePhase), []);
});

test("a gas that stays a gas on the source but condenses here is too cold, by the warming every level needs", async () => {
  const { airNeeds, needWords } = await import("../src/air.ts");
  // Titan's air at 69 K at its top keeps methane only partly; on a 40 K world everything freezes.
  const titanClip = { kind: "sse.air/1" as const, from: "Warm", pressure_pa: 146700, mix: [{ gas: "n2", share: 0.99 }, { gas: "ch4", share: 0.01 }], t_k: 150, teff_k: 140 };
  const n = await airNeeds(titanClip, { p_pa: 146700, t_k: 40, teff_k: 35 }, fakePhase);
  assert.equal(n[0]!.there, false);
  assert.equal(n[0]!.here, true);
  assert.ok(n[0]!.by_k > 20, `${n[0]!.by_k}`);
  assert.match(needWords(n, "Warm", () => "methane", (k) => `${Math.round(k)} K`)[0]!, /^Methane condenses here, where it stays a gas on Warm: \d+ K too cold/);
});
