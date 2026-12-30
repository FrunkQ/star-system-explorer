// The units engine (ED1a): one way to say every figure and read it back, from figures-said.json over the master
// data sheet's Units table. Examples are the editing design's own (section 3C).
import { test } from "node:test";
import assert from "node:assert/strict";
import table from "../src/figures-said.json" with { type: "json" };
import { constant } from "../src/sheet.ts";
import {
  FIGURE_KINDS,
  SCALE_CLASSES,
  UNIT_FAMILIES,
  chosenReading,
  nextReading,
  readFigure,
  readingsFor,
  say,
  sayText,
  significantFigures,
  waitingUnits,
  withChoice,
  type About,
} from "../src/figures.ts";

const AU = constant("au");
const YR = constant("yr_julian");
const planetOrbit: About = { class: "planet", what: "orbit" };
const moonOrbit: About = { class: "moon", what: "orbit" };

// Units the table names that the sheet's Units table does not hold yet. The data sheet thread is adding them; when a
// row lands, take it off this list. A new unit the table names must be on the sheet or listed here, so a typo fails.
// Units the table names that the sheet does not hold yet. Empty since the data sheet's MP31 (PR 419) added them.
const WAITING: string[] = [];

test("every unit the table names is on the sheet, or is a known wait", () => {
  for (const u of waitingUnits()) assert.ok(WAITING.includes(u), `"${u}" is neither a sheet unit nor a listed wait`);
});

test("the table is well formed: families, classes and keys", () => {
  const fams = new Set(UNIT_FAMILIES.map((f) => f.id));
  const classes = new Set(SCALE_CLASSES.map((c) => c.id));
  for (const [kind, k] of Object.entries(table.kinds)) {
    for (const [key, rs] of Object.entries(k.say as Record<string, { id: string; family: string }[]>)) {
      const cls = key.split(".")[0]!;
      assert.ok(key === "default" || cls === "*" || classes.has(cls), `${kind} ${key}: no scale class "${cls}"`);
      assert.equal(new Set(rs.map((r) => r.id)).size, rs.length, `${kind} ${key}: reading ids repeat`);
      for (const r of rs) assert.ok(fams.has(r.family), `${kind} ${key} ${r.id}: no family "${r.family}"`);
      // Imperial is there for those who want it, never a default (Alex, 24 Nov 14:56).
      assert.notEqual(rs[0]!.family, "imperial", `${kind} ${key}: imperial first`);
    }
  }
});

test("figures read comfortably and climb their rungs as they grow", () => {
  assert.equal(sayText(384_400e3, "length", moonOrbit), "384 thousand km");
  assert.equal(sayText(1.2e9, "length", moonOrbit), "1.2 million km");
  assert.equal(sayText(0.52 * AU, "length", planetOrbit), "0.52 AU");
  assert.equal(sayText(1.2e9, "length", planetOrbit), "1.2 million km");
  assert.equal(sayText(AU, "length", planetOrbit), "1 AU");
  // A world's size in km, metres only for what you could stand beside; never megametres.
  assert.equal(sayText(6_371e3, "length", { class: "planet", what: "size" }), "6,370 km");
  assert.equal(sayText(250, "length", { class: "site", what: "size" }), "250 m");
  assert.equal(sayText(5.2e3, "length", { class: "site", what: "size" }), "5.2 km");
  // Masses by scale class: Earths for a planet, Jupiters for a giant, Suns for a star.
  assert.equal(sayText(0.82 * constant("M_earth"), "mass", { class: "planet", what: "mass" }), "0.82 M⊕");
  assert.equal(sayText(constant("M_jup"), "mass", { class: "giant", what: "mass" }), "1 MJ");
  assert.equal(sayText(constant("M_sun"), "mass", { class: "star", what: "mass" }), "1 M☉");
  // Air in bar and millibar; Pluto's in microbar; inside a world in GPa.
  assert.equal(sayText(101_325, "pressure"), "1.01 bar");
  assert.equal(sayText(600, "pressure"), "6 mbar");
  assert.equal(sayText(1.15, "pressure"), "11.5 µbar");
  assert.equal(sayText(3.6e11, "pressure", { what: "inside" }), "360 GPa");
  // Kelvin, and °C for places people stand.
  assert.equal(sayText(288, "temperature"), "288 K");
  assert.equal(sayText(288.15, "temperature", { class: "site" }), "15 °C");
  // Time spans climb hours, days, years, Myr, Gyr.
  assert.equal(sayText(31 * 3600, "time"), "31 h");
  assert.equal(sayText(687 * 86_400, "time"), "687 d");
  assert.equal(sayText(4.57e9 * YR, "time"), "4.57 Gyr");
  assert.equal(sayText(45, "time"), "45 s");
  // Light of a star in Suns; watts take prefixes, then an exponent on the plain unit.
  assert.equal(sayText(constant("L_sun"), "power", { class: "star", what: "light" }), "1 L☉");
  assert.equal(sayText(constant("L_sun"), "power"), "3.83 × 10²⁶ W");
  assert.equal(sayText(2.5e6, "power"), "2.5 MW");
  // Small bodies: kg with an exponent.
  assert.equal(sayText(9.38e20, "mass", { class: "small", what: "mass" }), "9.38 × 10²⁰ kg");
  // Angles in degrees, or degrees minutes seconds.
  assert.equal(sayText((23.44 * Math.PI) / 180, "angle"), "23.4°");
  assert.equal(sayText((23.4392811 * Math.PI) / 180, "angle", undefined, { reading: "dms" }), "23° 26′ 21.4″");
});

test("depth: words at Curious, exponents at Engine, 'about' on computed figures", () => {
  assert.equal(sayText(384_400e3, "length", moonOrbit, { depth: "curious" }), "about 384 thousand km");
  assert.equal(sayText(384_400e3, "length", moonOrbit, { depth: "engine" }), "3.84 × 10⁵ km");
  assert.equal(sayText(0.82 * constant("M_earth"), "mass", { class: "planet", what: "mass" }, { depth: "curious" }), "about 0.82 Earth masses");
  assert.equal(sayText(constant("M_earth"), "mass", { class: "planet", what: "mass" }, { depth: "curious", source: "catalogued", sig: 1 }), "1 Earth mass");
  assert.equal(sayText(4.57e9 * YR, "time", undefined, { depth: "curious" }), "about 4.57 billion years");
});

test("honest precision: typed figures keep every digit, nothing gains digits by conversion", () => {
  assert.equal(significantFigures("0.01671022"), 7);
  assert.equal(significantFigures("149.6"), 4);
  assert.equal(significantFigures("1,200"), 2);
  assert.equal(significantFigures("1.000"), 4);
  assert.equal(sayText(0.01671022, "share", undefined, { reading: "fraction", source: "typed", sig: 7 }), "0.01671022");
  assert.equal(sayText(AU, "length", planetOrbit, { source: "typed", sig: 4 }), "1.000 AU");
  const r = readFigure("149.6 million km", "length");
  assert.ok(r.ok);
  if (r.ok) assert.equal(sayText(r.si, "length", planetOrbit, { source: "typed", sig: r.sig }), "1.000 AU");
});

test("boundaries are sticky, and a drag holds its rung", () => {
  const near = 0.0099 * AU; // just under where AU takes over for a planet's orbit
  const a = say(near, "length", planetOrbit);
  assert.equal(a.unit, "million km");
  const up = say(0.0104 * AU, "length", planetOrbit, { prev: a.rung });
  assert.equal(up.unit, "million km", "a small step past the line does not flip the unit");
  const far = say(0.0115 * AU, "length", planetOrbit, { prev: a.rung });
  assert.equal(far.unit, "AU");
  const back = say(0.0095 * AU, "length", planetOrbit, { prev: far.rung });
  assert.equal(back.unit, "AU", "and not on the way back either");
  const held = say(3 * AU, "length", planetOrbit, { hold: a.rung });
  assert.equal(held.unit, "million km", "held for the length of a drag");
});

test("click steps the reading, and the choice is remembered per kind and class", () => {
  const giant: About = { class: "giant", what: "mass" };
  const ids = readingsFor("mass", giant).map((r) => r.id);
  assert.deepEqual(ids.slice(0, 2), ["jupiter", "earth"]);
  assert.equal(nextReading("mass", giant, "jupiter"), "earth");
  assert.equal(nextReading("mass", giant, ids[ids.length - 1]!), "jupiter", "round again");
  assert.equal(sayText(constant("M_jup"), "mass", giant, { reading: "earth" }), "318 M⊕");
  let c = withChoice(undefined, "length", planetOrbit, "si");
  c = withChoice(c, "length", moonOrbit, "scientific");
  assert.equal(chosenReading(c, "length", planetOrbit), "si");
  assert.equal(chosenReading(c, "length", { class: "planet", what: "size" }), "scientific", "size is its own choice");
  assert.equal(chosenReading(c, "length", moonOrbit), "scientific");
  assert.deepEqual(withChoice(c, "length", planetOrbit, null), {}, "Use the scheme's");
});

test("typing reads any unit of the kind, with words, prefixes and exponents", () => {
  const near = (got: ReturnType<typeof readFigure>, si: number) => {
    assert.ok(got.ok, JSON.stringify(got));
    if (got.ok) assert.ok(Math.abs(got.si - si) <= Math.abs(si) * 1e-12, `${got.si} against ${si}`);
  };
  near(readFigure("149.6 million km", "length"), 149.6e9);
  near(readFigure("1.2 Gm", "length"), 1.2e9);
  near(readFigure("0.005 AU", "length"), 0.005 * AU);
  near(readFigure("1.5", "length", { unit: "au" }), 1.5 * AU);
  near(readFigure("3.2 × 10¹⁹ kg", "mass"), 3.2e19);
  near(readFigure("3.2e19 kg", "mass"), 3.2e19);
  near(readFigure("3.2 x 10^19 kg", "mass"), 3.2e19);
  near(readFigure("500 g", "mass"), 0.5);
  near(readFigure("2 Earth masses", "mass"), 2 * constant("M_earth"));
  near(readFigure("20 °C", "temperature"), 293.15);
  near(readFigure("23.934 h", "time"), 23.934 * 3600);
  near(readFigure("365.256 d", "time"), 365.256 * 86_400);
  near(readFigure("1 day 2 h", "time"), 93_600);
  near(readFigure("4.57 billion years", "time"), 4.57e9 * YR);
  near(readFigure("11.5 µbar", "pressure"), 1.15);
  near(readFigure("2 GPa", "pressure"), 2e9);
  near(readFigure("about 384 thousand km", "length"), 384e6);
  near(readFigure("−12 km", "length"), -12e3);
  near(readFigure("23.4°", "angle"), (23.4 * Math.PI) / 180);
  assert.equal(readFigure("12 parsnips", "length").ok, false);
  assert.equal(readFigure("12", "length").ok, false, "a bare number needs the unit on screen");
});

test("a figure of another kind is told apart, so a period can become a distance", () => {
  const r = readFigure("300 d", "length");
  assert.equal(r.ok, false);
  if (!r.ok) assert.deepEqual(r.as, { kind: "time", si: 300 * 86_400 });
});

test("the Moon's tilt as published, '23d 26m'", () => {
  const r = readFigure("23d 26m", "angle");
  assert.ok(r.ok);
  if (r.ok) assert.ok(Math.abs(r.si - ((23 + 26 / 60) * Math.PI) / 180) < 1e-12);
});

test("everything said reads back to the value, within what was shown", () => {
  const cases: [string, About | undefined, number[]][] = [
    ["length", planetOrbit, [3e7, 1e9, 0.39 * AU, 30 * AU, 5e4 * AU]],
    ["length", moonOrbit, [9.4e6, 384.4e6, 2.3e10]],
    ["length", { class: "planet", what: "size" }, [2.4e6, 6.371e6, 7e7]],
    ["length", { class: "neighbourhood" }, [4.2 * 9.4607e15, 3e18]],
    ["mass", { class: "planet", what: "mass" }, [3.3e23, 5.97e24, 1e26]],
    ["mass", { class: "star", what: "mass" }, [2e29, 2e30, 3e31]],
    ["pressure", undefined, [1, 600, 101_325, 9.2e6]],
    ["temperature", undefined, [40, 288, 5772]],
    ["temperature", { class: "site" }, [250, 300]],
    ["time", undefined, [30, 7200, 2e5, 6e7, 3e14, 1.4e17]],
    ["power", undefined, [3, 2e6, 4e26]],
    ["density", undefined, [5514, 687]],
    ["gravity", undefined, [3.7, 9.81, 24.8]],
    ["speed", undefined, [11, 29_780]],
    ["field", undefined, [3e-5, 4e-4]],
    ["angle", undefined, [0.1, 3.0]],
  ];
  for (const [kind, about, values] of cases) {
    for (const reading of readingsFor(kind, about)) {
      for (const depth of ["curious", "science", "engine"] as const) {
        for (const v of values) {
          const s = say(v, kind, about, { reading: reading.id, depth });
          const back = readFigure(s.text, kind);
          assert.ok(back.ok, `${kind} ${reading.id} ${depth}: "${s.text}" did not read back: ${JSON.stringify(back)}`);
          if (back.ok) assert.ok(Math.abs(back.si - v) <= Math.abs(v) * 0.006, `${kind} ${reading.id} ${depth}: "${s.text}" read back as ${back.si}, not ${v}`);
        }
      }
    }
  }
});

test("every kind has a reading on the sheet today", () => {
  for (const kind of FIGURE_KINDS) assert.ok(readingsFor(kind).length > 0, kind);
});

// ED1a part 2: a card's facts through the engine.
import { factUnit, readFact, sayFact } from "../src/figures.ts";
import { subjectClass } from "../src/handles.ts";

test("a scene's unit symbols are the sheet's units, a unit's own symbol first", () => {
  assert.equal(factUnit("AU")?.unit, "au");
  assert.equal(factUnit("M⊕")?.kind, "mass");
  assert.equal(factUnit("g")?.unit, "gee", "g on a card is the gee, not a gram");
  assert.equal(factUnit("d")?.unit, "day", "d is a day, not a degree");
  assert.equal(factUnit("μT")?.unit, "ut", "Greek mu and the micro sign are one");
  assert.equal(factUnit("dex"), null);
  assert.equal(factUnit(undefined), null);
});

test("a card's facts are said like the same value anywhere else", () => {
  const f = (field: string, value: number, unit: string, source = "derived") => ({ field, value, unit, source });
  assert.equal(sayFact(f("a_au", 1.524, "AU", "catalogued"), "planet", { depth: "science" })?.text, "1.524 AU");
  assert.equal(sayFact(f("a_au", 1.524, "AU", "catalogued"), "planet", { depth: "curious" })?.text, "about 1.52 AU");
  assert.equal(sayFact(f("a_au", 0.00257, "AU"), "moon", { depth: "science" })?.text, "384 thousand km", "a moon's orbit in thousand km");
  assert.equal(sayFact(f("mass_earth", 0.10700000000000001, "M⊕", "catalogued"), "planet", { depth: "science" })?.text, "0.107 M⊕", "float noise gains no figures");
  assert.equal(sayFact(f("surface_k", 288.15, "K"), "planet", { depth: "science" })?.text, "15 °C", "a world's surface reads in °C");
  assert.equal(sayFact(f("teff_k", 5772, "K"), "star", { depth: "science" })?.text, "5,770 K");
  assert.equal(sayFact(f("luminosity_sun", 1, "L☉"), "star", { depth: "curious" })?.text, "about 1 Sun");
  assert.equal(sayFact({ field: "metallicity", value: -0.08, unit: "dex" }, "star"), null, "a unit the sheet lacks keeps the scene's text");
  assert.equal(sayFact({ field: "name", value: "Tarn" }, "planet"), null);
});

test("typing over a card's fact takes any unit of its kind, and a bare number in the unit on screen", () => {
  const orbit = { field: "a_au", value: 1, unit: "AU" };
  const r = readFact(orbit, "412 thousand km");
  assert.ok(r?.ok && Math.abs(r.value * constant("au") - 4.12e8) < 1);
  const c = readFact({ field: "surface_k", value: 288, unit: "K" }, "15", "degc");
  assert.ok(c?.ok && Math.abs(c.value - 288.15) < 1e-9);
  const bad = readFact(orbit, "3 kg");
  assert.ok(bad && !bad.ok);
});

test("a subject's scale class", () => {
  assert.equal(subjectClass({ kind: "planet", facts: [{ field: "mass_earth", value: 317.8 }] }), "giant");
  assert.equal(subjectClass({ kind: "planet", facts: [{ field: "mass_earth", value: 0.8 }] }), "planet");
  assert.equal(subjectClass({ kind: "moon" }), "moon");
  assert.equal(subjectClass({ kind: "belt" }), "ring");
});

// ED1a part 2c: numbers with no unit, rounding for keys, and a story's figures without "about".
import { drawn, roundTo, sayNumber } from "../src/figures.ts";
import { sheetUnitFactor } from "../src/sheet.ts";

test("a number with no unit is written by the engine too", () => {
  assert.equal(sayNumber(0.0523, 2), "0.052");
  assert.equal(sayNumber(-0.08, 2, { decimals: 2 }), "−0.08");
  assert.equal(sayNumber(1234.5, 4), "1,235");
  assert.equal(sayNumber(-0.001, 2, { decimals: 2 }), "0.00", "no minus on a rounded zero");
  assert.equal(sayNumber(1.5, 0, { upTo: 2 }), "1.5", "upTo drops trailing zeros");
  assert.equal(sayNumber(1234.567, 0, { upTo: 1 }), "1,234.6");
  assert.equal(sayNumber(3, 0, { upTo: 2 }), "3");
  assert.equal(roundTo(1.23456789, 3), 1.23);
  assert.equal(say(4.57e9 * sheetUnitFactor("yr"), "time", undefined, { depth: "curious", about: false }).text, "4.57 billion years");
});

test("a drawing coordinate is plain digits for the browser, never grouped", () => {
  assert.equal(drawn(1234.56), "1234.6");
  assert.equal(drawn(-2.345, 2), "-2.35");
});

// "Seen from": a size as the angle it spans from its host, an orbit as the host seen from it, in the host's radii,
// and as light travel time. One mechanism (`Reading.through`), offered only where the host is known.
import { hostView } from "../src/handles.ts";
import type { HostView } from "../src/figures.ts";

const EARTH_FROM_MOON: HostView = { name: "Earth", radius_m: 6371e3, a_m: 384_400e3, e: 0.0549 };
const SUN_FROM_EARTH: HostView = { name: "Sun", radius_m: 695_700e3, a_m: AU, e: 0.0167 };

test("a size reads as the angle it spans from its host, nearest and farthest", () => {
  const moon: About = { class: "moon", what: "size", host: EARTH_FROM_MOON };
  assert.ok(!readingsFor("length", { class: "moon", what: "size" }).some((r) => r.id === "sky"), "no host, no sky reading");
  assert.equal(nextReading("length", moon, "scientific"), "sky", "a moon's sky size is one press away");
  // The Moon from Earth's centre: about 29.5′ at apogee, 32.9′ at perigee for a = 384,400 km, e = 0.0549.
  const s = say(1737.4e3, "length", moon, { reading: "sky" });
  assert.equal(s.text, "29.5′ to 32.9′ from Earth");
  assert.ok(s.text.endsWith(s.unit), "the unit is the pressable end of the figure");
  assert.equal(say(1737.4e3, "length", { ...moon, host: { ...EARTH_FROM_MOON, e: 0 } }, { reading: "sky" }).text, "31.1′ from Earth", "a round orbit is one figure");
  assert.equal(say(1737.4e3, "length", moon, { reading: "sky", depth: "curious" }).text, "about 29.5′ to 32.9′ from Earth");
  // A small moon far out climbs down to arcseconds; a big near one up to degrees.
  assert.match(say(5e3, "length", moon, { reading: "sky" }).text, /″ from Earth$/);
  assert.match(say(60_000e3, "length", moon, { reading: "sky" }).text, /° from Earth$/);
});

test("an orbit reads as the host seen from it, in the host's radii, and as light time", () => {
  const earth: About = { class: "planet", what: "orbit", host: SUN_FROM_EARTH };
  assert.equal(say(AU, "length", earth, { reading: "host_sky" }).text, "Sun 31.4′ to 32.5′ wide");
  assert.equal(say(AU, "length", earth, { reading: "host_sky", depth: "curious" }).text, "Sun about 31.4′ to 32.5′ wide", "Curious says about after the name");
  assert.equal(say(AU, "length", earth, { reading: "host_radii" }).text, "215 Sun radii");
  assert.equal(say(AU, "length", earth, { reading: "light" }).text, "8.32 light minutes");
  assert.equal(say(384_400e3, "length", { class: "moon", what: "orbit", host: EARTH_FROM_MOON }, { reading: "host_radii" }).text, "60.3 Earth radii");
  assert.equal(say(384_400e3, "length", moonOrbit, { reading: "light" }).text, "1.28 light seconds", "light time needs no host");
  const noRadius: About = { ...earth, host: { name: "Sun", a_m: AU, e: 0 } };
  assert.deepEqual(readingsFor("length", noRadius).map((r) => r.id), ["scientific", "light", "si", "imperial"], "no host radius, no reading that needs one");
});

test("typing back through a seen-from reading sets the length that gives it", () => {
  const radius = { field: "radius_earth", value: 0.2724, unit: "R⊕", source: "derived" };
  const R = constant("R_earth_mean");
  const back = (t: string, unit: string) => {
    const r = readFact(radius, t, unit, EARTH_FROM_MOON);
    assert.ok(r?.ok, t);
    return r.ok ? r.value * R : NaN;
  };
  // Half a degree from 384,400 km is a radius of 384,400 × tan(0.25°) = 1,677 km.
  assert.ok(Math.abs(back("0.5°", "arcmin") - 1677.3e3) < 1e3);
  assert.ok(Math.abs(back("30", "arcmin") - 1677.3e3) < 1e3, "a bare number is in the arcminutes on screen");
  assert.ok(Math.abs(back("29.5′ to 32.9′ from Earth", "arcmin") - 1737e3) < 5e3, "the figure as shown reads back");
  const r = readFact(radius, "30", "arcmin", EARTH_FROM_MOON);
  assert.ok(r?.ok && r.through, "marked as read through the host");
  const orbit = { field: "a_au", value: 1, unit: "AU" };
  const au = (t: string, unit?: string) => {
    const x = readFact(orbit, t, unit, SUN_FROM_EARTH);
    assert.ok(x?.ok, t);
    return x.ok ? x.value : NaN;
  };
  assert.ok(Math.abs(au("Sun 1° wide", "arcmin") - 0.5329) < 1e-3, "type how big the star looks, get the orbit");
  assert.ok(Math.abs(au("215 Sun radii", "one") - 1) < 1e-3);
  assert.ok(Math.abs(au("100", "one") - 0.4651) < 1e-3, "a bare number in the host's radii");
  assert.ok(Math.abs(au("8.32 light minutes") - 1) < 1e-3, "light time reads anywhere a length does");
  assert.ok(Math.abs(au("10", "min") - 1.2023) < 1e-3, "a bare number in the light minutes on screen");
});

test("a scene subject's host for the seen-from readings", () => {
  const scene = {
    subjects: [
      { address: "s", kind: "star", label: "Kestrel", facts: [{ field: "mass_sun", value: 0.82, unit: "M☉" }] },
      { address: "p", kind: "planet", label: "Tarn", parent: "s", orbit: { a_au: 0.52 }, facts: [{ field: "radius_earth", value: 0.95, unit: "R⊕" }, { field: "eccentricity", value: 0.04 }] },
      { address: "m", kind: "moon", label: "Hasp", parent: "p", orbit: { a_au: 0.002754 }, facts: [{ field: "eccentricity", value: 0.003 }] },
    ],
  };
  const hasp = hostView(scene, scene.subjects[2]!)!;
  assert.equal(hasp.name, "Tarn");
  assert.ok(Math.abs(hasp.radius_m! - 0.95 * constant("R_earth_mean")) < 1);
  assert.equal(hasp.e, 0.003);
  const tarn = hostView(scene, scene.subjects[1]!)!;
  assert.equal(tarn.name, "Kestrel");
  assert.equal(tarn.radius_m, undefined, "a star with no radius in the scene");
  assert.equal(hostView(scene, scene.subjects[0]!), undefined, "the primary has no host");
  // A pericentre is one distance: its host is given no eccentricity.
  const peri = sayFact({ field: "peri_au", value: 0.9833, unit: "AU" }, "planet", { choices: { "length|planet.orbit": "host_sky" }, host: SUN_FROM_EARTH });
  assert.equal(peri?.text, "Sun 32.5′ wide");
});

test("a size typed in kilometres is kept as typed, in the radii a scene counts in (ED16)", () => {
  const radius = { field: "radius_earth", value: 0.53, unit: "R⊕", source: "derived" };
  const r = readFact(radius, "9000 km", "km");
  assert.ok(r?.ok);
  // The write scales by Earth's mean radius (intent.ts), so reading must divide by the same one.
  assert.ok(Math.abs((r.ok ? r.value : NaN) * constant("R_earth_mean") - 9000e3) < 1);
});

test("a decimal comma is a decimal, a thousands comma is not (ED16)", () => {
  const mass = { field: "mass_earth", value: 0.1, unit: "M⊕", source: "derived" };
  const read = (t: string) => {
    const r = readFact(mass, t);
    return r?.ok ? r.value : NaN;
  };
  assert.ok(Math.abs(read("0,63") - 0.63) < 1e-9);
  assert.ok(Math.abs(read("1,250") - 1250) < 1e-6);
  assert.ok(Math.abs(read("1,250,000") - 1.25e6) < 1e-3);
});

test("a figure a person typed shows every digit they gave; a computed one still shows three (ED16)", () => {
  const size = (km: number, source: string) => {
    const value = Number(((km * 1000) / constant("R_earth_mean")).toPrecision(12));
    return sayFact({ field: "radius_earth", value, unit: "R⊕", display: `${Number(value.toPrecision(3))} R⊕`, source }, "planet", {})!.text;
  };
  assert.equal(size(9000, "authored"), "9,000 km");
  assert.equal(size(5123, "authored"), "5,123 km");
  assert.equal(size(6051.84, "authored"), "6,051.84 km");
  assert.equal(size(5123, "resolved"), "5,120 km");
  assert.equal(sayFact({ field: "mass_earth", value: 0.6342, unit: "M⊕", display: "0.634 M⊕", source: "authored" }, "planet", {})!.text, "0.6342 M⊕");
});
