// The ship broker (CM16 part 1): the year's best drive with every figure known, the rocket equation worked backwards over
// the legs, and a drawn-up ship whose propellant matches its own ledger's masses. When the sums run away it says so
// and offers ways out; it never refuses.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildTotals, placeBuild, type BuildRecipe } from "../src/ship-build.ts";
import { brokerDrives, drawUp, driveFor, legsPropellant, readFuelRecipes, waysOut, type BrokerDoors, type BrokerJob } from "../src/ship-broker.ts";
import { readAlloys, readTankWalls, trussMass, type TankWall, type WallReader } from "../src/ship-walls.ts";
import { readPropellants } from "../src/ship.ts";
import type { PartsPalette } from "../../ui-contract/src/index.ts";
import type { DesignRules } from "../src/ship-design.ts";

const PARTS = JSON.parse(readFileSync(new URL("../../../packs/base-parts/pack.json", import.meta.url), "utf8")).provides.other;
const PALETTE = PARTS.palette as PartsPalette;
const RULES = JSON.parse(readFileSync(new URL("../../../packs/base-ships/pack.json", import.meta.url), "utf8")).provides.other.ship_design as DesignRules;
const SHEET = JSON.parse(readFileSync(new URL("../../../packs/base-reference/pack.json", import.meta.url), "utf8")).provides.reference;

const reader: WallReader = {
  async readMatter({ table, id }) {
    if (!id) return { ok: true, value: { [table!]: (SHEET[table!] as { id: string }[]).map((r) => r.id) } as never };
    const row = (SHEET[table!] as { id: string }[]).find((r) => r.id === id);
    return row ? { ok: true, value: { id, table, row, packs: [], sources: [], used_by: [] } as never } : { ok: false, code: "unknown", message: "no row" };
  },
  async derive(ref) {
    const v = (n: string) => (ref.inputs[n] as { value: number }).value;
    return { ok: true, values: { "ship.wall_mass": { value: (v("vessel_shape") * v("tank_pressure") * v("stowed_volume") * v("wall_density")) / v("wall_stress") } } };
  },
};

const job = (o: Partial<BrokerJob> = {}): BrokerJob => ({ name: "Tester", what: "supplies", cargo_t: 20, crew: 3, from: "a", to: "b", back: true, loaded: "out", reuse: true, refuel: false, pace: "cheap", year: 1975, ...o });

test("the rocket equation backwards over two legs, the cargo dropped at the far end", () => {
  // 10 t dry, 4 km/s exhaust, 10% reserve: out 3 km/s with 20 t aboard, back 3 km/s empty.
  const k = Math.exp(3000 / (4000 * 0.9));
  const back = 10 * (k - 1);
  const out = (10 + back + 20) * (k - 1);
  const got = legsPropellant(10, 4000, [{ dv_m_s: 3000, cargo_t: 20 }, { dv_m_s: 3000, cargo_t: 0 }], false, 0.1);
  assert.ok(Math.abs(got.tank_t - (out + back)) < 1e-9, `${got.tank_t} vs ${out + back}`);
  assert.ok(Math.abs(got.per_leg_t[1]! - back) < 1e-9);
  // Refuelled at the far end, the tanks hold only the heavier leg.
  const re = legsPropellant(10, 4000, [{ dv_m_s: 3000, cargo_t: 20 }, { dv_m_s: 3000, cargo_t: 0 }], true, 0.1);
  assert.ok(Math.abs(re.tank_t - 30 * (k - 1)) < 1e-9);
});

test("the drive is the year's best with thrust, exhaust, mass and a storable fuel all known", async () => {
  const fuels = await readFuelRecipes(reader);
  assert.deepEqual(fuels["hydrogen-oxygen"]?.slice().sort(), ["h2", "o2"]);
  const drives = brokerDrives(PALETTE, fuels);
  assert.equal(driveFor(drives, 1960), null, "nothing before the J-2 has every figure");
  assert.equal(driveFor(drives, 1970)?.part.id, "engine-j-2");
  assert.equal(driveFor(drives, 1975)?.part.id, "engine-rl10a-3", "the RL10A-3 (1974) has the faster exhaust");
  assert.equal(driveFor(drives, 1990)?.part.id, "engine-ssme");
  assert.equal(driveFor(drives, 1975)?.fuel, "hydrogen-oxygen");
  const outs = waysOut(job({ pace: "fast" }), drives).map((o) => o.id);
  assert.deepEqual(outs, ["refuel", "later", "cheap", "lighter"]);
});

async function doors(dv: number): Promise<{ doors: BrokerDoors; store: Awaited<ReturnType<typeof readPropellants>> }> {
  const store = await readPropellants(reader as never, ["hydrogen-oxygen"]);
  const have: Record<string, TankWall> = {};
  const truss = trussMass(PALETTE.structure!, await readAlloys(reader, PALETTE.structure!), 1975);
  return {
    store,
    doors: {
      async route(from, to) {
        return { ok: true, course: { from, to, dv_m_s: dv, days: 100, label: "coast" }, reserve: 0.1 };
      },
      async ledger(r: BuildRecipe) {
        const { placed } = placeBuild(r, PALETTE);
        Object.assign(have, await readTankWalls(reader, placed, have));
        const t = buildTotals(r, placed, store, have, PALETTE.mass_by_kind ?? [], truss);
        return { dry_t: t.dry_t, propellant_t: t.propellant_t, unmassed: t.unmassed };
      },
    },
  };
}

test("a drawn-up ship carries the propellant its own ledger's masses need, and engines for the push", async () => {
  const drives = brokerDrives(PALETTE, await readFuelRecipes(reader));
  const { doors: d, store } = await doors(3000);
  const r = await drawUp(job(), PALETTE, RULES, PALETTE.broker!, drives, store, d);
  assert.ok(r.ok, r.ok ? "" : r.why);
  if (!r.ok) return;
  const L = await d.ledger(r.recipe);
  // Settled: the tanks hold what the rocket equation asks of the ledger's dry mass, within half a percent.
  assert.ok(Math.abs(L.propellant_t - r.propellant_t) <= 0.005 * r.propellant_t, `tanks ${L.propellant_t} t vs needed ${r.propellant_t} t`);
  assert.ok(r.propellant_t > 10, `${r.propellant_t} t`);
  assert.equal(L.unmassed.length, 0, `unmassed: ${L.unmassed.join(", ")}`);
  assert.ok(r.recipe.parts.some((b) => b.part === "engine-rl10a-3"));
  assert.ok(r.recipe.parts.some((b) => b.part.startsWith("pod-")), "cargo room drawn");
  // The push at the start is at least the cheap way's tenth of a g.
  const thrust = r.recipe.parts.filter((b) => b.part === "engine-rl10a-3").length * 65600;
  assert.ok(thrust / (r.start_t * 1e3 * 9.80665) >= PALETTE.broker!.start_g.cheap - 1e-9);
});

test("a job past what the year's drive can do says why and offers ways out, never a ship", async () => {
  const drives = brokerDrives(PALETTE, await readFuelRecipes(reader));
  const { doors: d, store } = await doors(40000);
  const r = await drawUp(job(), PALETTE, RULES, PALETTE.broker!, drives, store, d);
  assert.equal(r.ok, false);
  if (r.ok) return;
  assert.match(r.why, /grow faster than the push/);
  assert.ok(r.outs.some((o) => o.id === "refuel") && r.outs.some((o) => o.id === "later" && o.job.year === 1981));
});

test("a 100,000 t hauler on 1975 engines needs more of them than fit round her stern, and says so", async () => {
  const drives = brokerDrives(PALETTE, await readFuelRecipes(reader));
  const { doors: d, store } = await doors(5500);
  const r = await drawUp(job({ cargo_t: 100000, loaded: "back" }), PALETTE, RULES, PALETTE.broker!, drives, store, d);
  assert.equal(r.ok, false);
  if (r.ok) return;
  assert.match(r.why, /would need \d+ RL10A-3 engines .* only 22 fit round her stern/);
  assert.ok(r.outs.length >= 2);
});
