// The level line (track UF1b): eight levels, the level a place is at, the target's names, where a press goes, and each
// level's ways of looking folded in from the old rail (one render engine design 17.1, 17.3).
import { test } from "node:test";
import assert from "node:assert/strict";
import { FILAMENT_WEB_ID, LEVELS, LOCAL_GALAXY_SCREEN, WHOLE_WEB_ID, checkScreen, levelLine, levelOfPlace, placeSteps, railOf, waysOf, type Place, type ScreenDoc } from "../src/index.ts";

test("eight levels, the whole web on the left and the ground on the right", () => {
  assert.deepEqual(LEVELS, ["web", "filament", "nearby", "galaxy", "local", "system", "world", "ground"]);
});

test("today's places stand behind the levels", () => {
  assert.equal(levelOfPlace({ scale: "web", system: "" }), "filament");
  assert.equal(levelOfPlace({ scale: "web", system: "", id: "web:100" }), "filament");
  assert.equal(levelOfPlace({ scale: "web", system: "", id: WHOLE_WEB_ID }), "web", "the whole web is the Web level (UF2)");
  assert.equal(levelOfPlace({ scale: "cluster", system: "" }), "nearby");
  assert.equal(levelOfPlace({ scale: "galaxy", system: "" }), "galaxy");
  assert.equal(levelOfPlace({ scale: "galaxy", system: "", screen: LOCAL_GALAXY_SCREEN }), "local");
  assert.equal(levelOfPlace({ scale: "system", system: "" }), "system");
  assert.equal(levelOfPlace({ scale: "world", system: "", world: "w" }), "world");
  assert.equal(levelOfPlace({ scale: "world", system: "", world: "w", screen: "cutaway" }), "world");
  assert.equal(levelOfPlace({ scale: "world", system: "", world: "w", screen: "surface" }), "ground");
  assert.equal(levelOfPlace(null), null, "the Workshop is no level");
});

const line = (here: Place, trail: Place | null = null, world: { address: string; name: string } | null = null) =>
  levelLine(here, placeSteps(here, trail, { system: "Kestrel", above: { galaxy: { id: "home", name: "Our galaxy" } } }), { system: "Kestrel", world });

test("at a system with nothing chosen: World and Ground name nothing and open the system's list", () => {
  const ls = line({ scale: "system", system: "" });
  assert.deepEqual(ls.map((c) => c.current), [false, false, false, false, false, true, false, false]);
  assert.deepEqual(ls[0]!.place, { scale: "web", system: "", id: WHOLE_WEB_ID }, "the whole web is drawn (UF2)");
  assert.equal(ls[0]!.quiet, undefined);
  assert.deepEqual(ls[1]!.place, { scale: "web", system: "" }, "Filament opens on the slice it last showed");
  assert.equal(ls[3]!.name, "Our galaxy");
  assert.deepEqual(ls[3]!.place, { scale: "galaxy", system: "", id: "home" });
  assert.deepEqual(ls[4]!.place, { scale: "galaxy", system: "", id: "home", screen: LOCAL_GALAXY_SCREEN });
  assert.equal(ls[4]!.name, "Round Kestrel");
  for (const c of ls.slice(6)) assert.deepEqual([c.name, c.place, c.opens, c.below], [null, null, "system", true]);
});

test("Web and Filament share the web's place: the whole web is Web's, a slice the Filament's", () => {
  const at = (id: string) => levelLine({ scale: "web", system: "", id }, placeSteps({ scale: "web", system: "", id }, null, { system: "Kestrel", above: { web: { id, name: `Slice ${id}` } } }), { system: "Kestrel" });
  const whole = at(WHOLE_WEB_ID);
  assert.ok(whole[0]!.current && !whole[1]!.current);
  assert.equal(whole[1]!.name, null, "no slice of its own yet");
  assert.deepEqual(whole[1]!.place, { scale: "web", system: "", id: FILAMENT_WEB_ID });
  const slice = at("web:50");
  assert.ok(slice[1]!.current && !slice[0]!.current);
  assert.equal(slice[1]!.name, "Slice web:50");
  assert.equal(slice[1]!.place?.id, "web:50");
  assert.equal(slice[0]!.place?.id, WHOLE_WEB_ID);
});

test("a world chosen is the target: World goes to it, Ground lands on it", () => {
  const ls = line({ scale: "system", system: "" }, null, { address: "b:2", name: "Tarn" });
  assert.deepEqual(ls[6]!.place, { scale: "world", system: "", world: "b:2" });
  assert.equal(ls[6]!.name, "Tarn");
  assert.deepEqual(ls[7]!.place, { scale: "world", system: "", world: "b:2", screen: "surface" });
  assert.equal(ls[7]!.name, null, "no site chosen yet");
});

test("up at the galaxy the trail keeps the world below as the target", () => {
  const ls = line({ scale: "galaxy", system: "", id: "home" }, { scale: "world", system: "", world: "b:2" });
  assert.ok(ls[3]!.current);
  assert.equal(ls[6]!.place?.world, "b:2");
  assert.ok(ls[6]!.below);
});

test("on the ground, World goes back up to the globe and Ground says whose ground it is", () => {
  const ls = line({ scale: "world", system: "", world: "b:2", screen: "surface", site: { lat_deg: -12.5, lon_deg: 40 } }, null, { address: "b:2", name: "Tarn" });
  assert.ok(ls[7]!.current);
  assert.equal(ls[7]!.name, "On Tarn");
  assert.deepEqual(ls[6]!.place, { scale: "world", system: "", world: "b:2", screen: "body" });
});

test("a level's ways of looking: where two share a scale, the lower one's own and the table's", () => {
  const doc = (id: string, rail: ScreenDoc["rail"]): ScreenDoc => ({ schema: "sse.screen/1", id, label: id, audience: "gm", layout: "chart-room", theme: "t", symbology: "s", vocab: "plain", items: [], rail });
  const screens: Record<string, ScreenDoc> = {
    galaxy: doc("galaxy", [{ scale: "galaxy", group: "look", label: "Galaxy chart", order: 1 }]),
    systems: doc("systems", [{ scale: "galaxy", level: "local", group: "look", label: "Your systems", order: 2 }]),
    board: doc("board", [{ scale: "galaxy", group: "table", label: "Switchboard", order: 1 }, { scale: "world", group: "table", label: "Switchboard", order: 1 }]),
    globe: doc("globe", [{ scale: "world", group: "look", label: "Globe", order: 1 }]),
    land: doc("land", [{ scale: "world", level: "ground", group: "travel", label: "Land", order: 2 }]),
  };
  const shown = (level: Parameters<typeof waysOf>[0], scale: "galaxy" | "world") => waysOf(level, railOf(screens, scale)).flatMap((g) => g.lines.map((l) => l.screen));
  assert.deepEqual(shown("galaxy", "galaxy"), ["galaxy", "board"]);
  assert.deepEqual(shown("local", "galaxy"), ["systems", "board"]);
  assert.deepEqual(shown("world", "world"), ["globe", "board"]);
  assert.deepEqual(shown("ground", "world"), ["land", "board"]);
  // A rail entry can name only a lower level of its own scale.
  const bad = checkScreen(doc("x", [{ scale: "system", level: "ground", group: "look", label: "X", order: 1 }]), []);
  assert.ok(!bad.ok && bad.errors.some((e) => /level ground is not a level of scale system/.test(e)));
});

test("the world selected at the system wins over the world the GM came from", () => {
  const ls = line({ scale: "system", system: "" }, { scale: "world", system: "", world: "b:2" }, { address: "b:5", name: "Jupiter" });
  assert.equal(ls[6]!.name, "Jupiter");
  assert.deepEqual(ls[6]!.place, { scale: "world", system: "", world: "b:5" });
});

test("in the Workshop (no place) the levels keep the system on the chart", () => {
  const ls = levelLine(null, [], { system: "The Solar System", viewing: "u:kestrel/sys:sol" });
  assert.deepEqual(ls[5]!.place, { scale: "system", system: "u:kestrel/sys:sol" });
  assert.ok(ls.every((c) => !c.current));
});

test("on a world with no ground the last level reads Depths (21.2), once the view there says so; elsewhere Ground", () => {
  const here: Place = { scale: "world", system: "", world: "b:5", screen: "surface" };
  const steps = placeSteps(here, null, { system: "Sol" });
  const giant = levelLine(here, steps, { system: "Sol", world: { address: "b:5", name: "Jupiter" }, depths: true });
  assert.equal(giant[7]!.word, "Depths");
  assert.equal(giant[7]!.level, "ground", "the same level, its word from the world");
  assert.deepEqual(giant[7]!.place, { scale: "world", system: "", world: "b:5", screen: "surface" });
  assert.equal(levelLine(here, steps, { system: "Sol", world: { address: "b:5", name: "Jupiter" } })[7]!.word, "Ground");
  assert.ok(giant.slice(0, 7).every((c) => c.word !== "Depths"));
});
