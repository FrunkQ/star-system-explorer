// V3 gap item 14, part 1: hulls and plumes from the ship record, every figure the kernel's `ship_sums` (SS1). Checks:
// the drive's numbers are the rocket law's (classical at chemical speeds, relativistic for the antimatter probe), every
// tank holds exactly its propellant at the stored density from the master data sheet, the shield's mass is its areal
// density over the crew module's skin, the outline builds a three.js lathe the hull's length, and the Chart paths fit
// their frame.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { LatheGeometry, Vector2 } from "three";
import { bandOf, hullFromShip, hullProfile, hullShell, narrateShip, shipPaths, type ShipRecord } from "../src/ship.ts";
import { constant, type ShipNeeds } from "../../ui-contract/src/index.ts";
import { shipKernel, type ShipKernel } from "./ship-kernel.ts";

const pack = JSON.parse(readFileSync(new URL("../../../packs/base-nav/pack.json", import.meta.url), "utf8"));
const SHIPS = pack.provides.other.nav.ships as Record<string, ShipRecord>;

let k: ShipKernel;
before(async () => (k = await shipKernel()));
after(async () => await k.close());
const needs = (s: ShipRecord): Promise<ShipNeeds> => k.needs(s);
/** Needs with the shield worked over the drawn hull's crew module, as a picture asks. */
const drawn = async (s: ShipRecord) => {
  const n = await needs(s);
  return (s.shield_g_cm2 ?? 0) > 0 ? k.needs(s, { shell_m2: hullShell(n) }) : n;
};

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
  assert.equal(bandOf(d.photon_m), "gamma rays");
  assert.equal(bandOf((await needs(SHIPS["fusion-torch"])).drive.photon_m), "X-rays");
});

test("each tank holds its propellant at the stored density, and the shield is its areal density over the skin", async () => {
  for (const [id, s] of Object.entries(SHIPS)) {
    const h = hullFromShip(s, await drawn(s));
    const tanks = h.parts.filter((p) => p.kind === "tank");
    const prop = tanks.filter((p) => !p.name.startsWith("jump")).reduce((a, p) => a + (p.mass_t ?? 0), 0);
    near(prop, s.wet_t - s.dry_t, 1e-12, `${id} propellant`);
    for (const p of tanks.filter((q) => !q.stand_in)) near(Math.PI * p.radius_m ** 2 * (p.to_m - p.from_m), p.volume_m3!, 1e-9, `${id} ${p.name}`);
    // Parts follow one another along the axis with no gaps.
    for (let i = 1; i < h.parts.length; i++) assert.equal(h.parts[i].from_m, h.parts[i - 1].to_m);
    assert.equal(h.length_m, h.parts[h.parts.length - 1].to_m);
  }
  const chem = hullFromShip(SHIPS["chemical-transfer"], await drawn(SHIPS["chemical-transfer"])).parts.filter((p) => p.kind === "tank");
  assert.deepEqual(chem.map((p) => p.name), ["liquid hydrogen", "liquid oxygen"]);
  assert.ok(chem[0].volume_m3! > chem[1].volume_m3!, "a sixth of the mass as hydrogen still needs the bigger tank");
  const torch = hullFromShip(SHIPS["fusion-torch"], await drawn(SHIPS["fusion-torch"]));
  const r = torch.radius_m;
  near(torch.shield_t, (40 * 10 * (2 * Math.PI * r * r + 2 * Math.PI * r * r)) / 1e3, 1e-9, "shield mass");
  assert.ok(hullFromShip(SHIPS["jump-courier"], await drawn(SHIPS["jump-courier"])).parts.some((p) => p.name.startsWith("jump fuel")));
  // With the record's fuel shares, deuterium and helium-3 split by their reaction mass ratio.
  const sharedShip = { ...SHIPS["fusion-torch"], fuel_shares: { deuterium: 2.014, "helium-3": 3.016 } };
  const shared = hullFromShip(sharedShip, await drawn(sharedShip)).parts;
  near(shared.find((p) => p.name === "liquid heavy hydrogen")!.mass_t!, 1000 * (2.014 / 5.03), 1e-12, "deuterium share");
  const probe = hullFromShip(SHIPS["relativistic-probe"], await drawn(SHIPS["relativistic-probe"]));
  assert.ok(probe.parts.some((p) => p.stand_in && p.name === "antimatter"));
  assert.match(probe.notes.join(" "), /antimatter is stored is not on the master data sheet/);
});

test("the outline builds a three.js lathe as long and as wide as the hull", async () => {
  const h = hullFromShip(SHIPS["nuclear-thermal"], await drawn(SHIPS["nuclear-thermal"]));
  const g = new LatheGeometry(hullProfile(h).map(([along, rr]) => new Vector2(rr, along)), 32);
  g.computeBoundingBox();
  const b = g.boundingBox!;
  near(b.max.y - b.min.y, h.length_m, 1e-6, "length");
  near(b.max.x, h.radius_m, 1e-3, "radius");
});

test("Chart paths fit their frame and the words give the drive's facts", async () => {
  for (const s of Object.values(SHIPS)) {
    const n = await drawn(s);
    const h = hullFromShip(s, n);
    const p = shipPaths(h, n.drive, [320, 160]);
    for (const path of [p.hull, p.plume, p.dividers])
      for (const m of path.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)) {
        const [x, y] = [Number(m[1]), Number(m[2])];
        assert.ok(x >= 0 && x <= 320 && y >= 0 && y <= 160, `${s.name}: ${x} ${y}`);
      }
  }
  const tn = await drawn(SHIPS["fusion-torch"]);
  const t = narrateShip(hullFromShip(SHIPS["fusion-torch"], tn), tn.drive);
  assert.match(t, /^Fusion torch: \d+ m long/);
  assert.match(t, /Thrust [\d.]+ MN; the jet carries [\d.]+ TW/);
  assert.match(t, /X-rays/);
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
