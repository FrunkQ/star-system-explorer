// V3 gap item 14, part 1: the ship record's drive figures, every one the kernel's `ship_sums` (SS1). Checks: the
// drive's numbers are the rocket law's (classical at chemical speeds, relativistic for the antimatter probe) and fuels read
// from the master data sheet. (The drawn hull and its Chart paths went 15 Dec 2026: a ship's picture is its 3D model.)

import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { type ShipRecord } from "../src/ship.ts";
import { constant, type ShipNeeds } from "../../ui-contract/src/index.ts";
import { shipKernel, type ShipKernel } from "./ship-kernel.ts";

const pack = JSON.parse(readFileSync(new URL("../../../packs/base-nav/pack.json", import.meta.url), "utf8"));
const SHIPS = pack.provides.other.nav.ships as Record<string, ShipRecord>;

let k: ShipKernel;
before(async () => (k = await shipKernel()));
after(async () => await k.close());
const needs = (s: ShipRecord): Promise<ShipNeeds> => k.needs(s);
const near = (a: number, b: number, rel: number, what: string) => assert.ok(Math.abs(a / b - 1) < rel, `${what}: ${a} against ${b}`);

test("at chemical speeds the drive is Tsiolkovsky's rocket", async () => {
  const s = SHIPS["chemical-transfer"];
  const d = (await needs(s)).drive;
  const ve = s.exhaust_km_s * 1e3;
  const F = s.wet_t * 1e3 * s.accel_g * constant("g0");
  near(d.thrust_n, F, 1e-12, "thrust");
  near(d.mass_flow_kg_s, F / ve, 1e-9, "mass flow");
  near(d.jet_power_w, 0.5 * F * ve, 1e-9, "jet power");
  near(d.delta_v_m_s, ve * Math.log(s.wet_t / s.dry_t), 1e-9, "delta-v");
  near(d.burn_s, ((s.wet_t - s.dry_t) * 1e3) / (F / ve), 1e-9, "burn");
  // A water molecule's worth (18 u) of exhaust carries a few eV: chemistry.
  assert.ok(d.ev_per_u * 18 > 1 && d.ev_per_u * 18 < 10, `${d.ev_per_u * 18} eV`);
});

test("the antimatter probe stays under light speed and its exhaust can make gamma rays", async () => {
  const s = SHIPS["relativistic-probe"];
  const d = (await needs(s)).drive;
  const c = constant("c");
  const beta = (s.exhaust_km_s * 1e3) / c;
  near(d.delta_v_m_s, c * Math.tanh(beta * Math.log(s.wet_t / s.dry_t)), 1e-9, "relativistic delta-v");
  assert.ok(d.delta_v_m_s < c);
  assert.ok(d.delta_v_m_s < s.exhaust_km_s * 1e3 * Math.log(s.wet_t / s.dry_t), "less than the classical answer");
  // The ship's rest mass falls at F / v_e exactly (Ackeret): the exhaust carries away its own rest mass and the energy
  // that moves it, so the exhaust's rest-mass flow is that over gamma, and its momentum flux is the thrust.
  near(d.mass_flow_kg_s * beta * c, d.thrust_n, 1e-9, "the ship's mass flow times exhaust speed is the thrust");
  assert.ok(d.photon_m < 1e-11, `gamma rays: ${d.photon_m} m`);
  const torch = (await needs(SHIPS["fusion-torch"])).drive.photon_m;
  assert.ok(torch >= 1e-11 && torch < 1e-8, `X-rays: ${torch} m`);
});

test("fuels read from the master data sheet: mixtures by mass, densities from the substances", async () => {
  const n = await needs({ name: "mix", accel_g: 0.1, sustained: false, exhaust_km_s: 4.4, wet_t: 70, dry_t: 7, fuels: ["hydrogen-oxygen", "deuterium", "antimatter"] });
  const hox = n.tanks.filter((t) => t.fuel === "hydrogen-oxygen");
  assert.deepEqual(hox.map((t) => Math.round((t.t / 21) * 7)), [1, 6]);
  assert.ok(hox[0]!.volume_m3! > hox[1]!.volume_m3!, "liquid hydrogen is light, liquid oxygen dense");
  const d = n.tanks.find((t) => t.fuel === "deuterium")!;
  assert.ok(d.t / d.volume_m3! > 0.1 && d.t / d.volume_m3! < 0.2, "liquid deuterium between 100 and 200 kg/m3");
  assert.equal(n.tanks.find((t) => t.fuel === "antimatter")!.volume_m3, null, "no sheet row: the hull draws a stand-in");
});
