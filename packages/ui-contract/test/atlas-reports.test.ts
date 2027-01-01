// AT17: the reports say what the app knows today. What follows from known facts is worked out from the audience's own
// scene alone; lines most things lack are printed only when known; the Scientific and Real estate editions; and a copy
// may leave sections out without a trace.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { PlayerFact, PlayerScene, Vocab } from "../src/player-scene.ts";
import { atlasContents, buildPage, checkEdition, pageText, readBook, resolveEdition, testRender, withVoice, SHIPPED_EDITIONS, type AtlasOptions, type AtlasPage, type EditionDoc } from "../src/atlas/index.ts";
import { constant } from "../src/sheet.ts";

const root = new URL("../../../", import.meta.url);
const json = (p: string) => JSON.parse(readFileSync(new URL(p, root), "utf8"));
const VOCABS: Record<string, Vocab> = { plain: json("packages/shell/src/documents/vocab.plain.json"), guide: json("packages/shell/src/documents/vocab.guide.json") };

const SYS = "u:t/sys:sol";
const EARTH = `${SYS}/body:earth`;
const subject = (address: string, facts: Record<string, PlayerFact["value"]>) => ({ address, view: "survey", tags: [], facts: Object.entries(facts).map(([field, value]) => ({ field, value }) as PlayerFact) });
/** The Solar System as the record keeps it: what was measured, and none of what follows. */
const sol = (audience: string): PlayerScene => ({
  audience,
  scope: SYS,
  subjects: [
    subject(SYS, { name: "The Solar System" }),
    subject(`${SYS}/belt:main`, { name: "Main belt", "body.kind": "belt", "orbit.host": `${SYS}/star:sun`, "body.radius_inner": 3.1e11, "body.radius_outer": 4.9e11 }),
    subject(`${SYS}/belt:ring`, { name: "Earth's ring", "body.kind": "ring", "orbit.host": EARTH }),
    subject(EARTH, { name: "Earth", "body.kind": "planet", "body.mass": 5.9722e24, "body.radius": 6371000, "orbit.semi_major_axis": 149598000000, "orbit.host": `${SYS}/star:sun`, "atmosphere.composition.n2": 0.7808, "atmosphere.composition.o2": 0.2095, "atmosphere.composition.ar": 0.00934, "atmosphere.composition.co2": 0.00042, "atmosphere.surface_pressure": 101400, "planet.surface_temperature": 288 }),
    subject(`${EARTH}/body:moon`, { name: "Moon", "body.kind": "moon", "body.mass": 7.346e22, "body.radius": 1737400, "orbit.semi_major_axis": 384400000, "orbit.host": EARTH }),
    subject(`${SYS}/star:sun`, { name: "Sun", "body.kind": "star", "body.mass": 1.9884e30, "body.radius": 695700000, "star.luminosity": 3.828e26 }),
  ],
});
const change = (scene: PlayerScene, address: string, f: (facts: PlayerFact[]) => PlayerFact[]): PlayerScene => ({ ...scene, subjects: scene.subjects.map((s) => (s.address === address ? { ...s, facts: f(s.facts) } : s)) });
const page = (scene: PlayerScene, address: string, edition = "sse.edition.survey", more: Partial<AtlasOptions> = {}): AtlasPage => {
  const ed = resolveEdition(edition);
  const opts = { vocab: VOCABS[ed.vocab]!, ...more };
  const book = readBook(scene);
  return withVoice(buildPage(book, address, ed, opts)!, book, ed, opts);
};
const rows = (p: AtlasPage) => Object.fromEntries(p.blocks.flatMap((b) => (b.type === "facts" ? b.rows : [])).map((r) => [r.field, r]));
const headings = (p: AtlasPage) => p.blocks.flatMap((b) => (b.type === "facts" || b.type === "table" || b.type === "story" ? [b.title] : []));

test("a surveyed world's report says its year, its gravity and its air, which the record keeps only the makings of", () => {
  const r = rows(page(sol("everyone"), EARTH));
  assert.equal(r["orbit.period"]!.text, "365 d");
  assert.equal(r["body.surface_gravity"]!.text, "1 g");
  assert.equal(r["body.bulk_density"]!.text, "5.51 g/cm³");
  assert.equal(r["body.escape_velocity"]!.text, "11.2 km/s");
  assert.equal(r["atmosphere.composition_label"]!.text, "N2-O2");
  assert.match(r["atmosphere.makeup"]!.text, /^N₂ 78\.1%, O₂ 20\.9%, Ar /);
  const g = (constant("G") * 5.9722e24) / 6371000 ** 2;
  assert.ok(Math.abs((r["body.surface_gravity"]!.figure!.si as number) - g) < 1e-9);
  const moon = page(sol("everyone"), `${EARTH}/body:moon`);
  assert.equal(rows(moon)["orbit.period"]!.text, "27.3 d");
  assert.equal(rows(moon)["orbit.period"]!.label, "Time round", "a moon's time round is no year");
  assert.ok(!pageText(moon).includes("from its star"));
});

test("no book says about before a figure, in tables or in sentences, at any depth", () => {
  for (const e of SHIPPED_EDITIONS) for (const depth of ["curious", "science"] as const) {
    const said = pageText(page(sol("everyone"), EARTH, e.id, { depth }));
    assert.ok(!/\babout [\d.]/i.test(said), `${e.id}: ${said.match(/.{20}\babout [\d.]+.*/i)?.[0]}`);
    assert.match(said, /\d/);
  }
});

test("nothing is worked out from what the audience was not given, and a withheld line stays withheld", () => {
  const all = sol("everyone");
  const without = (field: string) => rows(page(change(all, EARTH, (fs) => fs.filter((f) => f.field !== field)), EARTH));
  for (const f of ["body.surface_gravity", "body.bulk_density", "body.escape_velocity"]) {
    assert.equal(without("body.mass")[f], undefined, f);
    assert.equal(without("body.radius")[f], undefined, f);
  }
  const sunless = rows(page(change(all, `${SYS}/star:sun`, (fs) => fs.filter((f) => f.field !== "body.mass")), EARTH));
  assert.equal(sunless["orbit.period"]!.state, "gap", "no year without the star's mass");
  // A band is not a number, and a placeholder is not a value.
  const banded = rows(page(change(all, EARTH, (fs) => fs.map((f) => (f.field === "body.mass" ? { field: f.field, band: [5e24, 7e24] } : f))), EARTH));
  assert.equal(banded["body.surface_gravity"], undefined);
  const hidden = change(all, EARTH, (fs) => [...fs, { field: "body.surface_gravity", placeholder: "GM only" }, { field: "orbit.period", placeholder: "GM only" }]);
  assert.equal(rows(page(hidden, EARTH))["body.surface_gravity"], undefined, "told it is withheld, the Atlas does not work round it");
  assert.equal(rows(page(hidden, EARTH))["orbit.period"]!.state, "gap");
  // What the table was told wins over what follows.
  const told = change(all, EARTH, (fs) => [...fs, { field: "orbit.period", value: 86400 * 100 }]);
  assert.equal(rows(page(told, EARTH))["orbit.period"]!.text, "100 d");
});

test("a surveyed star's type is said from the kernel's class, unless a type was written or is withheld", () => {
  const sun = `${SYS}/star:sun`;
  const classed = (more: PlayerFact[] = []) => change(sol("everyone"), sun, (fs) => [...fs, { field: "star.spectral_class", value: "G2 V" }, { field: "star.effective_temperature", value: 5772 }, ...more]);
  const type = (x: PlayerScene, at = sun) => rows(page(x, at))["star.spectral_type"];
  assert.equal(type(classed())!.text, "G2 V");
  assert.equal(type(classed(), SYS)!.text, "G2 V", "and on its system's page");
  assert.match(rows(page(classed(), sun))["star.effective_temperature"]!.text, /K$/);
  assert.equal(type(classed([{ field: "star.spectral_type", value: "G2V" }]))!.text, "G2V");
  assert.equal(type(classed([{ field: "star.spectral_type", placeholder: "GM only" }])), undefined);
  // The two player data packs give the same four measurements at the same rung.
  for (const p of ["packages/shell/src/documents/kestrel.player-data.pack.json", "packs/traveller/pack.json"]) {
    const f = json(p).provides.other.observe.disclosure.fields;
    for (const k of ["body.rotation_period", "body.obliquity", "star.effective_temperature", "star.spectral_class"]) assert.equal(f[k], "surveyed", `${p}: ${k}`);
  }
});

test("the GM's card is read for the GM's own book and for nobody else's", () => {
  const card = { system: SYS, title: "Sol", subjects: [{ address: `${SYS}/star:sun`, label: "Sun", facts: [{ field: "spectral", value: "G2 V" }] }, { address: EARTH, label: "Earth", facts: [{ field: "surface_k", value: 288 }] }] } as never;
  assert.deepEqual(readBook(sol("everyone"), card), readBook(sol("everyone")));
  const gm = readBook(sol("gm"), card);
  const sun = gm.subjects.find((s) => s.address === `${SYS}/star:sun`)!;
  assert.equal(sun.facts.find((f) => f.field === "star.spectral_type")!.value, "G2 V");
});

test("lines most things lack are printed only when known: no gap, whether there is a value or not", () => {
  const all = sol("everyone");
  const withheld = change(all, EARTH, (fs) => [...fs, { field: "life.present", placeholder: "GM only" }, { field: "body.rotation_period", placeholder: "GM only" }]);
  for (const d of SHIPPED_EDITIONS) assert.deepEqual(page(withheld, EARTH, d.id), page(all, EARTH, d.id), d.id);
  const known = rows(page(change(all, EARTH, (fs) => [...fs, { field: "life.present", value: true }, { field: "body.rotation_period", value: 86164 }]), EARTH));
  assert.equal(known["life.present"]!.text, "yes");
  assert.equal(known["body.rotation_period"]!.text, "23.9 h");
});

test("the system page speaks for its star in the star's own units; belts and rings have their own places", () => {
  const scene = sol("everyone");
  const p = page(scene, SYS);
  const r = rows(p);
  assert.deepEqual([r["body.mass"]!.text, r["star.luminosity"]!.text], ["1 M☉", "1 L☉"]);
  const names = (key: string, q = p) => q.blocks.flatMap((b) => (b.type === "table" && b.key === key ? b.rows.map((x) => x.cells[0]!.text) : []));
  assert.deepEqual(names("section.worlds"), ["Earth"], "neither the star nor a belt is listed as a world");
  assert.deepEqual(names("section.belts"), ["Main belt"]);
  const earth = page(scene, EARTH);
  assert.deepEqual([names("section.moons", earth), names("section.rings", earth)], [["Moon"], ["Earth's ring"]]);
  const plate = p.blocks.find((b) => b.type === "plate")!;
  assert.ok(plate.type === "plate");
  assert.deepEqual(plate.names, ["Earth"]);
  // A reader who has not found Earth has its ring under the star, and nothing names Earth.
  const lost: PlayerScene = { ...scene, subjects: scene.subjects.filter((s) => !s.address.startsWith(EARTH)) };
  assert.ok(atlasContents(readBook(lost)).some((l) => l.title === "Earth's ring" && l.level === 1));
});

test("every edition draws the Solar System with the Survey atlas's figures", () => {
  const scenes = [readBook(sol("gm")), readBook(sol("everyone"))];
  for (const d of SHIPPED_EDITIONS) assert.deepEqual(testRender(d, scenes, VOCABS), [], d.id);
});

test("Scientific adds lines and never a gap; its headings count what is printed", () => {
  const scene = sol("everyone");
  const survey = Object.values(rows(page(scene, EARTH))).filter((r) => r.state === "gap").map((r) => r.field);
  const sci = page(scene, EARTH, "sse.edition.scientific");
  assert.deepEqual(Object.values(rows(sci)).filter((r) => r.state === "gap").map((r) => r.field), survey);
  const tilted = change(scene, EARTH, (fs) => [...fs, { field: "orbit.eccentricity", value: 0.0167 }]);
  assert.equal(rows(page(tilted, EARTH, "sse.edition.scientific"))["orbit.eccentricity"]!.text, "0.0167");
  for (const id of ["sse.edition.scientific", "sse.edition.company"]) {
    for (const leave_out of [[], ["section.orbit"]]) headings(page(scene, EARTH, id, { leave_out })).forEach((h, i) => assert.ok(h.startsWith(`${i + 1}. `), `${id}: ${h}`));
  }
});

test("Real estate puts location first, never says a gap, and reads its patter off the facts", () => {
  const p = page(sol("everyone"), EARTH, "sse.edition.estate");
  assert.equal(headings(p)[0], "Location and aspect");
  assert.ok(Object.values(rows(p)).every((r) => r.state !== "gap"));
  const t = p.blocks.find((b) => b.type === "title")!;
  assert.ok(t.type === "title" && t.verdict?.text === "Ready to move into" && t.verdict.why.length === 3, JSON.stringify(t));
  // A table nobody has filled in lists its names alone, and a hidden value leaves the same page as no value.
  const moon = `${EARTH}/body:moon`;
  const blank = change(sol("everyone"), moon, (fs) => fs.filter((f) => f.field === "name" || f.field === "body.kind" || f.field === "orbit.host"));
  const moons = (x: AtlasPage) => x.blocks.find((b) => b.type === "table" && b.key === "section.moons");
  const names = moons(page(blank, EARTH, "sse.edition.estate"));
  assert.ok(names?.type === "table" && names.columns.length === 1 && names.rows.length === 1, JSON.stringify(names));
  const hidden = change(blank, moon, (fs) => [...fs, { field: "body.mass", placeholder: "GM only" }]);
  assert.deepEqual(moons(page(hidden, EARTH, "sse.edition.estate")), names);
  assert.ok(p.blocks.some((b) => b.type === "note" && /buyers should satisfy themselves/.test(b.text)));
});

test("a section left out leaves no trace, and the plates may be off; unset, nothing changes", () => {
  const scene = sol("everyone");
  const whole = page(scene, EARTH, "sse.edition.company");
  assert.deepEqual(page(scene, EARTH, "sse.edition.company", { leave_out: [], plates: true }), whole);
  const cut = page(scene, EARTH, "sse.edition.company", { leave_out: ["section.world", "section.hazards", "section.people"] });
  const said = pageText(cut);
  assert.ok(!/Hazards|Resources|Settlement/i.test(said), said);
  assert.ok(whole.blocks.some((b) => b.type === "note") && !cut.blocks.some((b) => b.type === "note"), "the last bar takes its note with it");
  assert.ok(page(scene, SYS).blocks.some((b) => b.type === "plate"));
  assert.ok(!page(scene, SYS, undefined, { plates: false }).blocks.some((b) => b.type === "plate"));
});

test("the loader reads what an edition adds and refuses a field nobody knows", () => {
  const base: EditionDoc = { schema: "sse.edition/1", id: "x.adds", name: "Adds", description: "adds" };
  assert.deepEqual(checkEdition({ ...base, adds: { world: { "section.world": ["body.albedo"] } } }), []);
  assert.match(checkEdition({ ...base, adds: { world: { "section.world": ["body.shoe_size"] } } }).join(" "), /not a fact the Atlas knows/);
  assert.match(checkEdition({ ...base, adds: { planet: {} } as never }).join(" "), /no page kind "planet"/);
});
