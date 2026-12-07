// Part masses in the builder (CM14c part 3), worked out by the kernel's ship_sums (SS1, crates/sse-nav/src/build.rs):
// a tank's wall comes from the thin-wall block on the tank's own cited pressure and factors and the data sheet's alloy
// row; the build then counts it, says where it came from, and stops saying the tank needs a mass. An engine with a
// cited dry mass counts it too; a generic part weighs by its kind's cited row; a truss by the strongest alloy flown by
// the year; a part with none still needs one.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildLayout, type BuildRecipe } from "../src/ship-build.ts";
import type { PartsPalette } from "../../ui-contract/src/index.ts";
import { shipKernel, type ShipKernel } from "./ship-kernel.ts";

const PALETTE = JSON.parse(readFileSync(new URL("../../../packs/base-parts/pack.json", import.meta.url), "utf8")).provides.other.palette as PartsPalette;
let k: ShipKernel;
before(async () => (k = await shipKernel()));
after(async () => await k.close());
const totals = async (r: BuildRecipe, year = 2026) => buildLayout(r, PALETTE, await k.sums({ build: r, year }), year).totals;
const nameOf = (id: string) => PALETTE.parts.find((p) => p.id === id)!.name;

test("a 4 m tank's wall comes from its cited pressure and factors and the sheet's alloy, through the block", async () => {
  const r: BuildRecipe = { format: "sse.build/1", name: "tank", parts: [{ key: "t", part: "tank-4m" }] };
  const t = await totals(r);
  const m = t.mass_from.t!;
  assert.equal(m.how, "wall");
  if (m.how !== "wall") return;
  assert.equal(m.block, "sse.ship.tank_wall_mass");
  // 40 psia, Al 2219-T87 at the lower of 476 MPa / 1.4 and 393 MPa / 1.25, 2840 kg/m3, 100.53 m3, a long cylinder.
  assert.ok(Math.abs(m.stress_pa - 314.4e6) < 1e5, "allowed stress is yield over 1.25");
  assert.ok(Math.abs(m.kg - 500.9) < 1.5, `wall ${m.kg} kg`);
  assert.deepEqual(t.unmassed, [], "the tank no longer needs a mass");
  assert.ok(Math.abs(t.dry_t - m.kg / 1e3) < 1e-9);
  assert.match(t.mass_said.t!, /^501 kg, wall from the thin-wall pressure block/);
});

test("an engine with a cited dry mass counts it; a part with none still needs one", async () => {
  const r: BuildRecipe = { format: "sse.build/1", name: "pair", parts: [{ key: "e", part: "engine-j-2" }, { key: "s", part: "heat-shield", on: "e", place: "front" }] };
  const t = await totals(r);
  assert.ok(Math.abs(t.dry_t - 1.438) < 1e-9, `J-2 ${t.dry_t} t`);
  assert.match(t.mass_said.e!, /^1\.4 t, dry mass from wiki-engines/);
  assert.deepEqual(t.unmassed, [nameOf("heat-shield")], "shields have no kind row, so they still need a mass");
  assert.ok(t.missing.some((x) => x.startsWith("No mass given for")));
});

test("a landing leg weighs one Apollo lunar module leg; a dish weighs Voyager's by the disc of its aperture", async () => {
  const r: BuildRecipe = { format: "sse.build/1", name: "lander", parts: [{ key: "h", part: "habitat-4m" }, { key: "l", part: "landing-leg", on: "h", place: "hull", along: 0.1, clock_deg: 90 }, { key: "d", part: "dish-voyager-2", on: "h", place: "hull", along: 0.5, clock_deg: 270 }, { key: "e", part: "engine-rl10a-3", on: "h", place: "behind" }] };
  const t = await totals(r);
  assert.deepEqual(t.unmassed, []);
  // 486.5 lb over four legs is 55.2 kg; Voyager's 50.9 kg of dish structure is its own dish's mass exactly; the RL10A-3C is 131 kg.
  assert.match(t.mass_said.l!, /^55 kg, mass from nasa-tnd6850/);
  assert.match(t.mass_said.d!, /^51 kg, by its kind: Voyager's high-gain antenna/);
  assert.match(t.mass_said.e!, /^131 kg, dry mass from wiki-rl10/);
});

test("a generic part with no mass of its own weighs as its kind's cited row says, by its own figure", async () => {
  const r: BuildRecipe = { format: "sse.build/1", name: "can", parts: [{ key: "h", part: "habitat-4m" }, { key: "w", part: "solar-panel", on: "h", place: "hull", along: 0.5, clock_deg: 90 }] };
  const t = await totals(r);
  // Destiny: 14,515 kg in pi 2.15^2 8.5 m3 is 117.6 kg/m3, times the 4 m can's 100.53 m3; Dawn's wing: 63 kg over
  // 19.09 m2, times the panel's 20 m2.
  assert.ok(Math.abs(t.dry_t - (11.825 + 0.066)) < 0.01, `dry ${t.dry_t} t`);
  assert.deepEqual(t.unmassed, []);
  assert.match(t.mass_said.h!, /^11\.8 t, by its kind: the ISS Destiny laboratory/);
  assert.match(t.mass_said.w!, /^66 kg, by its kind: a Dawn solar wing/);
});

test("a truss weighs a share of its cylinder in the strongest alloy flown by the year, thinner in a stronger one", async () => {
  const r: BuildRecipe = { format: "sse.build/1", name: "spine", parts: [{ key: "s", part: "truss" }] };
  // 1990: 2219-T87, 1% of pi 0.5^2 10 m3 at 2840 kg/m3 is 223 kg.
  const t90 = await totals(r, 1990);
  assert.ok(Math.abs(t90.dry_t * 1e3 - 223.05) < 0.5, `1990 truss ${t90.dry_t * 1e3} kg`);
  assert.match(t90.mass_said.s!, /in aluminium tank alloy/);
  assert.match(t90.mass_said.s!, /flown by 1990/);
  // 2026: 2195-T8 (lower density over yield), the share scaled by 393/560, at 3000 kg/m3: 165 kg.
  const t26 = await totals(r, 2026);
  assert.ok(Math.abs(t26.dry_t * 1e3 - 165.3) < 0.5, `2026 truss ${t26.dry_t * 1e3} kg`);
  assert.match(t26.mass_said.s!, /aluminium-lithium alloy/);
  assert.deepEqual(t26.unmassed, []);
});
