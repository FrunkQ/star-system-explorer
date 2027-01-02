// The ship builder's model (CM14a): parts clipped at their points lay out end to end and on the hull; the plans and the
// model draw a build like any ship; the totals are the kernel's ship_sums of the parts' own figures (SS1), with what
// they cannot count named;
// stretching a tank grows its room and its load by its own law; a plan's budgets count down as parts go on and go
// past zero honestly; a catalogue ship opens as parts; the palette groups by era and offers by exact year.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { designShip, needsFrom, type DesignShip, type ShipStyle } from "../src/ship-design.ts";
import { budgets, buildLayout, freePoints, fromLayout, onlyPart, placeBuild, type BuildRecipe } from "../src/ship-build.ts";
import { shipMesh } from "../src/ship-mesh.ts";
import { shipKernel, type ShipKernel } from "./ship-kernel.ts";
import { eraOf, paletteByEra, type PartsPalette } from "../../ui-contract/src/index.ts";

const json = (p: string) => JSON.parse(readFileSync(new URL(p, import.meta.url), "utf8"));
const PALETTE = json("../../../packs/base-parts/pack.json").provides.other.palette as PartsPalette;
const SHIPS = json("../../../packs/base-nav/pack.json").provides.other.nav.ships as Record<string, DesignShip>;
const PACK = json("../../../packs/base-ships/pack.json").provides.other;
const STYLES = PACK.ship_styles as Record<string, ShipStyle>;
const SHEET = json("../../../packs/base-reference/pack.json").provides.reference.substances as { id: string; phases: { density_liquid?: { v: number } } }[];
const LH2 = SHEET.find((x) => x.id === "h2")!.phases.density_liquid!.v;

let k: ShipKernel;
before(async () => (k = await shipKernel()));
after(async () => await k.close());
const YEAR = 2026;
const lay = async (r: BuildRecipe) => buildLayout(r, PALETTE, await k.sums({ build: r, year: YEAR }), YEAR);
const planNeeds = async (s: DesignShip) => needsFrom(await k.needs(s));
const old = async (ship: DesignShip) => designShip(ship, await planNeeds(ship), "spine", STYLES.spine!, 1);

const stack: BuildRecipe = {
  format: "sse.build/1",
  name: "Test tug",
  fuels: ["hydrogen"],
  crew: 2,
  parts: [
    { key: "hab", part: "habitat-4m" },
    { key: "tank", part: "tank-4m", on: "hab", place: "behind" },
    { key: "engine", part: "engine-rl10a-3", on: "tank", place: "behind" },
    { key: "rad", part: "radiator-panel", on: "tank", place: "hull", along: 0.5, clock_deg: 90 },
    { key: "dish", part: "dish", on: "hab", place: "hull", along: 0.5, clock_deg: 0 },
  ],
};

test("parts clip end to end on the axis and onto the hull, the stern at 0", async () => {
  const { placed, notes } = placeBuild(stack, PALETTE);
  assert.deepEqual(notes, []);
  const at = Object.fromEntries(placed.map((q) => [q.key, q]));
  assert.equal(Math.min(...placed.map((q) => q.x0)), 0);
  // The engine's top meets the tank's stern; the tank's nose meets the habitat's stern.
  assert.ok(Math.abs(at.engine!.x0 + at.engine!.part.shape.length_m - at.tank!.x0) < 1e-9);
  assert.ok(Math.abs(at.tank!.x0 + at.tank!.part.shape.length_m - at.hab!.x0) < 1e-9);
  // Clock 90 is towards +y: the radiator sits on the tank's surface there, the dish on top of the habitat.
  assert.ok(Math.abs(at.rad!.y - 2) < 1e-9 && Math.abs(at.rad!.z) < 1e-9);
  assert.ok(at.dish!.z > 1.99);
});

test("a part tried behind the stern leaves the build where it was", () => {
  const { placed } = placeBuild(stack, PALETTE);
  const more: BuildRecipe = { ...stack, parts: [...stack.parts, { key: "ghost", part: "tank-4m", on: "engine", place: "behind" }] };
  const trying = placeBuild(more, PALETTE, 1).placed;
  for (const q of placed) assert.equal(trying.find((t) => t.key === q.key)!.x0, q.x0, q.key);
  assert.ok(trying.find((t) => t.key === "ghost")!.x0 < 0, "the tried part hangs behind the stern");
  // Once it is on for good, the new stern is at 0.
  assert.equal(Math.min(...placeBuild(more, PALETTE).placed.map((q) => q.x0)), 0);
});

test("a build draws in the 3D model like any ship", async () => {
  const l = (await lay(stack));
  assert.ok(l.pieces.length >= 4, "parts laid out as pieces");
  const m = shipMesh(l, { segments: 12 });
  assert.ok(Object.keys(m.surfaces).length >= 3, "hull, tanks and drive surfaces");
  assert.ok(l.length_m > 12 && l.length_m < 20, `${l.length_m}`);
});

test("totals are the parts' own figures summed, and what they cannot count is named", async () => {
  const l = (await lay(stack));
  const t = l.totals;
  const tankRoom = PALETTE.parts.find((p) => p.id === "tank-4m")!.figures.volume_m3!.v;
  assert.equal(t.tank_m3.hydrogen, tankRoom);
  // Load is room times the sheet's density, nothing more.
  assert.ok(Math.abs(t.propellant_t - (tankRoom * LH2) / 1e3) < 1e-9);
  const rl10 = PALETTE.parts.find((p) => p.id === "engine-rl10a-3")!.figures;
  assert.equal(t.thrust_n, rl10.thrust_n!.v);
  assert.equal(t.exhaust_km_s, rl10.exhaust_km_s!.v);
  // Every part weighs by its own figure, its wall, its kind's row or the truss rule, and says which: nothing is left
  // uncounted here (a part with none is named instead, ship-masses.test.ts).
  assert.deepEqual(t.unmassed, [], t.missing.join(" | "));
  for (const k of ["hab", "tank", "engine", "rad", "dish"]) assert.ok(t.mass_said[k], k);
  assert.equal(l.record.exhaust_km_s, rl10.exhaust_km_s!.v);
  assert.ok(l.record.wet_t > l.record.dry_t);
});

test("stretching a tank grows its room and its load by its own law", async () => {
  const long: BuildRecipe = { ...stack, parts: stack.parts.map((b) => (b.key === "tank" ? { ...b, length_m: 16 } : b)) };
  const a = (await lay(stack)).totals;
  const b = (await lay(long)).totals;
  assert.ok(Math.abs(b.tank_m3.hydrogen! / a.tank_m3.hydrogen! - 2) < 1e-9);
  assert.ok(b.length_m > a.length_m + 7.9);
});

test("a plan's budgets count down as parts go on, and go past zero honestly", async () => {
  const plan: DesignShip = { ...SHIPS["nuclear-thermal"]!, name: "Plan", crew: 2 };
  const empty = (await lay({ ...stack, parts: stack.parts.slice(0, 1) })).totals;
  const some = (await lay(stack)).totals;
  const pn = await planNeeds(plan);
  const b0 = budgets(pn, empty);
  const b1 = budgets(pn, some);
  const tank0 = b0.find((b) => b.id === "tanks")!;
  const tank1 = b1.find((b) => b.id === "tanks")!;
  assert.equal(tank0.left, tank0.need);
  assert.ok(tank1.left < tank0.left);
  const big: BuildRecipe = { ...stack, parts: stack.parts.map((b) => (b.key === "tank" ? { ...b, length_m: 4000 } : b)) };
  const over = budgets(pn, (await lay(big)).totals).find((b) => b.id === "tanks")!;
  assert.ok(over.left < 0, "overshoot shown, not clipped");
});

test("free points offer the open ends and the hull, not what is taken", async () => {
  const { placed } = placeBuild(stack, PALETTE);
  const free = freePoints(stack, placed);
  assert.ok(free.some((f) => f.key === "hab" && f.place === "front"));
  assert.ok(!free.some((f) => f.key === "hab" && f.place === "behind"), "the habitat's stern holds the tank");
  assert.ok(!free.some((f) => f.key === "tank" && f.place === "behind"), "the tank's stern holds the engine");
  // One point on each part's hull, clear of what is there; the part is slid along and round from it.
  for (const k of ["hab", "tank"]) assert.equal(free.filter((f) => f.key === k && f.place === "hull").length, 1, `${k}'s hull`);
  assert.ok(!free.some((f) => f.key === "tank" && f.place === "hull" && f.clock_deg === 90), "the radiator is there");
  // Copies round the hull: fewer starting clocks, each drop places them all.
  assert.ok(freePoints(stack, placed, { sym: 2 }).filter((f) => f.key === "hab" && f.place === "hull").every((f) => f.clock_deg === 0 || f.clock_deg === 90));
  // With a part in hand, only the points it can use: a room joins a room at its ports, a panel goes on a hull.
  const by = (id: string) => freePoints(stack, placed, { part: PALETTE.parts.find((p) => p.id === id)! });
  assert.ok(!by("radiator-panel").some((f) => f.place === "port" || f.flip));
  assert.ok(by("node-4").some((f) => f.key === "hab" && f.place === "port") && !by("node-4").some((f) => f.key === "hab" && f.place === "hull"));
});

test("a catalogue ship laid out by the old generator opens as parts, and redraws about the same size", async () => {
  const ship: DesignShip = { ...SHIPS["nuclear-thermal"]!, crew: 4 };
  const was = await old(ship);
  const { recipe, notes } = fromLayout(was, ship, PALETTE);
  assert.ok(recipe.parts.length >= 3, JSON.stringify(recipe.parts));
  assert.ok(recipe.parts.some((b) => b.part === "tech-nuclear-thermal"), "its drive is the tech part for its fuel");
  assert.ok(recipe.parts.some((b) => b.part.startsWith("tank-")));
  const l = (await lay(recipe));
  assert.ok(Math.abs(l.length_m - was.length_m) / was.length_m < 0.35, `${l.length_m} vs ${was.length_m}`);
  assert.equal(l.totals.tank_m3.hydrogen !== undefined, true);
  void notes;
});

test("the palette groups by era (any length, future eras too) and offers by exact first-flight year", async () => {
  const eras = PALETTE.eras!;
  assert.ok(eras.some((e) => e.future) && eras.some((e) => !e.future));
  const lengths = new Set(eras.filter((e) => e.from !== undefined && e.to !== undefined).map((e) => e.to! - e.from!));
  assert.ok(lengths.size > 1, "eras vary in length");
  const saturn = PALETTE.parts.find((p) => p.id === "stage-saturn-s-ic")!;
  assert.equal(eraOf(saturn, eras)?.id, "space-race");
  const in1965 = paletteByEra(PALETTE, 1965).flatMap((g) => g.parts.map((p) => p.id));
  assert.ok(!in1965.includes("stage-saturn-s-ic"), "the picker reads the exact year: not flown by 1965");
  assert.ok(paletteByEra(PALETTE, 1967).some((g) => g.era?.id === "space-race" && g.parts.some((p) => p.id === "stage-saturn-s-ic")));
  assert.ok(!in1965.includes("tech-fusion-torch"));
  assert.ok(paletteByEra(PALETTE, 2100).some((g) => g.era?.id === "fusion" && g.parts.some((p) => p.id === "tech-fusion-torch")));
  assert.equal(paletteByEra(PALETTE, 1965)[0]!.label, "Shapes");
});

test("a catalogue ship opened as parts keeps its own drive and structure until the parts' figures are read, and says so", async () => {
  const ship: DesignShip = { ...SHIPS["nuclear-thermal"]!, crew: 4 };
  const { recipe } = fromLayout(await old(ship), ship, PALETTE);
  const l = (await lay(recipe));
  assert.equal(l.record.exhaust_km_s, ship.exhaust_km_s);
  assert.ok(Math.abs(l.totals.dry_t - ship.dry_t) < 1e-9, `${l.totals.dry_t} vs ${ship.dry_t}`);
  assert.ok(l.notes.some((n) => n.includes("carried over from the catalogue record")));
  assert.ok(l.notes.some((n) => n.includes("catalogue ship")));
  // The push is the record's: the same thrust on the record's own full mass.
  assert.ok(Math.abs(l.totals.thrust_n - ship.accel_g * ship.wet_t * 1e3 * 9.80665) / l.totals.thrust_n < 1e-9);
});

test("fit-out shielding weighs its areal mass over the crew rooms' outer shell, and the record carries it", async () => {
  const r: BuildRecipe = { format: "sse.build/1", name: "Shielded", shield_g_cm2: 10, fittings: { couch: 2 }, parts: [{ key: "hab", part: "habitat-4m" }] };
  const bare = (await lay({ ...r, shield_g_cm2: undefined }));
  const l = (await lay(r));
  // The 4 m can is 8 m long: side 2 pi 2 8 plus two ends pi 2^2 is 40 pi m2; 10 g/cm2 is 100 kg/m2, so 12.566 t.
  assert.ok(Math.abs(l.totals.crew_area_m2 - 40 * Math.PI) < 1e-9, `${l.totals.crew_area_m2}`);
  assert.ok(Math.abs(l.totals.shield_t - 12.566370614359172) < 1e-9, `${l.totals.shield_t}`);
  assert.ok(Math.abs(l.totals.dry_t - bare.totals.dry_t - 12.566370614359172) < 1e-9);
  assert.equal(l.record.shield_g_cm2, 10);
  assert.notEqual(bare.record.shield_g_cm2, 10, "no shield fitted: the record carries the planner's default, not this one");
  assert.equal(bare.needs.shield_t, 0, "and its needs weigh no shield");
  assert.match(l.totals.shield_said, /^12\.6 t of shielding: 10 g\/cm2/);
});

test("a capsule that comes home alone is its build with nothing else left, standing where it began", () => {
  const b = { format: "sse.build/1", name: "x", parts: [{ key: "sm", part: "a" }, { key: "dm", part: "b", on: "sm", place: "front", length_m: 2 }] } as unknown as BuildRecipe;
  assert.deepEqual(onlyPart(b, "dm")!.parts, [{ key: "dm", part: "b", length_m: 2 }]);
  assert.equal(onlyPart(b, undefined), b);
  assert.equal(onlyPart(b, "gone"), b);
});
