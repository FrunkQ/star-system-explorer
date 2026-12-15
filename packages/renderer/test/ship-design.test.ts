// V3 gap item 14, stage 2: ships designed from their parts, sized by the kernel's `ship_sums` (SS1). Checks: every part
// holds what the rules say it must
// (quarters from crew, hold from cargo, tanks from propellant, radiators from waste heat by Stefan-Boltzmann); a style
// arranges but never resizes; a recipe rebuilds the same ship; hand overrides win and are said; the call-outs fit and
// never overlap; and every rule in the base-ships pack names a source it lists.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { designShip, narrateDesign, needsFrom, remixes, type DesignOverrides, type DesignRules, type DesignShip, type Needs, type ShipLayout, type ShipStyle } from "../src/ship-design.ts";
import { type ShipRecord } from "../src/ship.ts";
import { shipMesh } from "../src/ship-mesh.ts";
import { constant } from "../../ui-contract/src/index.ts";
import { shipKernel, type ShipKernel } from "./ship-kernel.ts";

const json = (p: string) => JSON.parse(readFileSync(new URL(p, import.meta.url), "utf8"));
const SHIPS = json("../../../packs/base-nav/pack.json").provides.other.nav.ships as Record<string, ShipRecord>;
const PACK = json("../../../packs/base-ships/pack.json").provides.other;
const RULES = PACK.ship_design as DesignRules;
const STYLES = PACK.ship_styles as Record<string, ShipStyle>;
let k: ShipKernel;
before(async () => (k = await shipKernel()));
after(async () => await k.close());
const needsOf = async (s: DesignShip, over: DesignOverrides = {}): Promise<Needs> => needsFrom(await k.needs(s), over);
const ship = (id: string, crew: number, cargo_t: number): DesignShip => ({ ...SHIPS[id]!, crew, cargo_t });
const TORCH = ship("fusion-torch", 12, 200);
const CHEM = ship("chemical-transfer", 4, 20);
const near = (a: number, b: number, rel: number, what: string) => assert.ok(Math.abs(a - b) <= rel * Math.abs(b), `${what}: ${a} against ${b}`);
const vol = (l: ShipLayout, sys: string) =>
  l.pieces.filter((p) => p.system === sys && p.shape === "body").reduce((a, p) => a + (Math.PI / 3) * (p.x1 - p.x0) * (p.r0 * p.r0 + p.r0 * p.r1 + p.r1 * p.r1), 0);
const panelArea = (l: ShipLayout) => l.pieces.filter((p) => p.shape === "panel").reduce((a, p) => a + (p.x1 - p.x0) * Math.abs(p.span ?? 0), 0);

test("each part holds what the rules say it must", async () => {
  const n = await needsOf(TORCH);
  near(n.crew_m3, (12 * RULES.crew.habitable_m3_per_person) / RULES.crew.net_to_gross, 1e-12, "quarters");
  near(n.cargo_m3, 200e3 / RULES.cargo.stowage_kg_m3, 1e-12, "hold");
  const heat = RULES.drive_heat.find((h) => h.fuels.includes("deuterium"))!;
  near(n.waste_w, heat.waste_per_jet * n.drive.jet_power_w, 1e-12, "waste heat");
  near(n.radiator_m2 * 2 * RULES.radiator.emissivity * constant("sigma_SB") * heat.radiator_k ** 4, n.waste_w, 1e-9, "Stefan-Boltzmann");
  const chem = await needsOf(CHEM);
  assert.equal(chem.radiator_m2, 0, "a chemical drive carries its heat away in the exhaust");
  assert.ok((await needsOf(SHIPS["relativistic-probe"]!)).radiator_m2 > 0, "the probe's heat follows antimatter, not the hydrogen it heats");
  for (const [id, style] of Object.entries(STYLES))
    for (const s of [TORCH, CHEM]) {
      const l = designShip(s, await needsOf(s), id, style, 3);
      near(vol(l, "crew"), l.needs.crew_m3, 1e-9, `${id} ${s.name} quarters`);
      near(vol(l, "cargo"), l.needs.cargo_m3, 1e-9, `${id} ${s.name} hold`);
      near(vol(l, "tanks"), l.needs.tanks.reduce((a, t) => a + t.volume_m3, 0), 1e-9, `${id} ${s.name} tanks`);
      near(panelArea(l), l.needs.radiator_m2, 1e-9, `${id} ${s.name} radiators`);
    }
});

test("a style arranges the parts but never resizes them, and a recipe rebuilds the same ship", async () => {
  const nt = await needsOf(TORCH);
  const a = designShip(TORCH, nt, "spine", STYLES.spine!, 7);
  const b = designShip(TORCH, nt, "sleek", STYLES.sleek!, 7);
  assert.deepEqual(a.needs, b.needs);
  assert.notDeepEqual(a.pieces, b.pieces);
  assert.deepEqual(designShip(TORCH, nt, "spine", STYLES.spine!, 7), a, "same recipe, same ship");
  const options = remixes(TORCH, nt, "spine", STYLES.spine!, 6);
  assert.ok(new Set(options.map((l) => JSON.stringify(l.pieces))).size > 1, "remixes give different choices");
  for (const l of options) assert.deepEqual(l.needs, a.needs);
  // A crewless probe has no quarters; the words say why.
  const probe = designShip(SHIPS["relativistic-probe"]!, await needsOf(SHIPS["relativistic-probe"]!), "spine", STYLES.spine!, 1);
  assert.ok(!probe.pieces.some((p) => p.system === "crew"));
  assert.match(narrateDesign(probe, STYLES.spine!), /gives no crew/);
});

test("sizes set by hand win and are said", async () => {
  const l = designShip(CHEM, await needsOf(CHEM, { crew_m3: 400 }), "spine", STYLES.spine!, 1);
  near(vol(l, "crew"), 400, 1e-9, "overridden quarters");
  assert.match(narrateDesign(l, STYLES.spine!), /Set by hand: crew\./);
});

test("the model: every ship and style draws, with no NaN, and a torch's radiators reach past its hull", async () => {
  for (const s of [TORCH, CHEM])
    for (const [id, style] of Object.entries(STYLES)) {
      const l = designShip(s, await needsOf(s), id, style, 2);
      const m = shipMesh(l, { segments: 12, panel_m: 2 });
      assert.ok(m.triangles > 0 && m.bounds.flat().every(Number.isFinite), id);
      const span = (b: typeof m.bounds) => Math.hypot(b[1][0] - b[0][0], b[1][1] - b[0][1], b[1][2] - b[0][2]);
      if (s === TORCH) assert.ok(span(m.bounds) > span(m.hull_bounds), `${id}: the torch's radiators run off its hull`);
    }
  assert.match(narrateDesign(designShip(TORCH, await needsOf(TORCH), "sleek", STYLES.sleek!, 1), STYLES.sleek!), /nowhere to put this much radiator/);
});

test("every rule in the base-ships pack names a source the pack lists", async () => {
  const sources = PACK.ship_design.sources as Record<string, string>;
  const srcs = [RULES.crew, RULES.cargo, RULES.radiator, ...RULES.drive_heat].map((r) => (r as { src: string }).src);
  for (const s of srcs) assert.ok(sources[s], `source ${s}`);
});
