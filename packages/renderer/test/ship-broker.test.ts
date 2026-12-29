// The ship broker (CM16 part 1): the year's best drive with every figure known, the kernel's rocket law worked backwards
// over the legs (SS1 ship_sums), and a drawn-up ship whose propellant matches the kernel's sums of its own masses. When the sums run away it says so
// and offers ways out; it never refuses.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { placeBuild, type BuildRecipe } from "../src/ship-build.ts";
import { brokerDrives, brokerRecipe, drawUp, driveFor, readFuelRecipes, waysOut, type BrokerDoors, type BrokerJob } from "../src/ship-broker.ts";
import type { MatterReader, PartsPalette } from "../../ui-contract/src/index.ts";
import { shipKernel, type ShipKernel } from "./ship-kernel.ts";

const PARTS = JSON.parse(readFileSync(new URL("../../../packs/base-parts/pack.json", import.meta.url), "utf8")).provides.other;
const PALETTE = PARTS.palette as PartsPalette;
const SHEET = JSON.parse(readFileSync(new URL("../../../packs/base-reference/pack.json", import.meta.url), "utf8")).provides.reference;

const reader: MatterReader = {
  async readMatter({ table, id }) {
    if (!id) return { ok: true, value: { [table!]: (SHEET[table!] as { id: string }[]).map((r) => r.id) } as never };
    const row = (SHEET[table!] as { id: string }[]).find((r) => r.id === id);
    return row ? { ok: true, value: { id, table, row, packs: [], sources: [], used_by: [] } as never } : { ok: false, code: "unknown", message: "no row" };
  },
};
let k: ShipKernel;
before(async () => (k = await shipKernel()));
after(async () => await k.close());

const job = (o: Partial<BrokerJob> = {}): BrokerJob => ({ name: "Tester", what: "supplies", cargo_t: 20, crew: 3, from: "a", to: "b", back: true, loaded: "out", reuse: true, refuel: false, pace: "cheap", year: 1975, ...o });

test("the rocket law backwards over two legs, the cargo dropped at the far end", async () => {
  // 10 t dry, 4 km/s exhaust, 10% reserve: out 3 km/s with 20 t aboard, back 3 km/s empty. At 4 km/s the relativistic
  // law is Tsiolkovsky's to a part in ten million.
  const ship = { name: "legs", accel_g: 0.1, sustained: false, exhaust_km_s: 4, wet_t: 20, dry_t: 10 };
  const legs = [{ dv_m_s: 3000, cargo_t: 20 }, { dv_m_s: 3000, cargo_t: 0 }];
  const g = Math.exp(3000 / (4000 * 0.9));
  const back = 10 * (g - 1);
  const out = (10 + back + 20) * (g - 1);
  const got = (await k.sums({ ship, legs, refuel: false, reserve: 0.1 })).legs!;
  assert.ok(Math.abs(got.tank_t! - (out + back)) < 1e-5 * (out + back), `${got.tank_t} vs ${out + back}`);
  assert.ok(Math.abs(got.per_leg_t[1]! - back) < 1e-5 * back);
  assert.equal(got.block, "sse.ship.mass_ratio");
  // Refuelled at the far end, the tanks hold only the heavier leg.
  const re = (await k.sums({ ship, legs, refuel: true, reserve: 0.1 })).legs!;
  assert.ok(Math.abs(re.tank_t! - 30 * (g - 1)) < 1e-5 * 30 * (g - 1));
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

function doors(dv: number): BrokerDoors {
  return {
    async route(from, to) {
      return { ok: true, course: { from, to, dv_m_s: dv, days: 100, label: "coast" }, reserve: 0.1 };
    },
    sums: (r: BuildRecipe, legs, refuel, reserve, engine_n) => k.sums({ build: r, year: 1975, legs: [...legs], refuel, reserve, engine_n }),
  };
}

test("two engines stand side by side, so the push goes through the middle; one or three keep one on the axis", async () => {
  const drive = brokerDrives(PALETTE, await readFuelRecipes(reader)).find((d) => d.part.id === "engine-rl10a-3")!;
  const engines = (n: number) => {
    const { placed } = placeBuild(brokerRecipe(job(), drive, { tank_m3: 100, engines: n, crew_m3: 50, cargo_m3: 0 }, PALETTE, PALETTE.broker!).recipe, PALETTE);
    return placed.filter((q) => q.part.kind === "engine");
  };
  for (const n of [1, 2, 3, 5]) {
    const all = engines(n);
    assert.equal(all.length, n);
    for (const k of ["y", "z"] as const) assert.ok(Math.abs(all.reduce((a, q) => a + q[k], 0)) < 0.05, `${n} engines push off the middle`);
  }
  // Wide engines on a small ship: the tank is wide enough to hold them both.
  const wide = brokerDrives(PALETTE, await readFuelRecipes(reader)).find((d) => d.part.id === "engine-aj10-190")!;
  const { parts } = brokerRecipe(job(), wide, { tank_m3: 8, engines: 2, crew_m3: 5, cargo_m3: 0 }, PALETTE, PALETTE.broker!).recipe;
  const [tank, engine] = [parts.find((b) => b.key === "tank1")!, parts.find((b) => b.key === "engine1")!];
  assert.ok(tank.radius_m! >= engine.ring_m!, `an engine ${engine.ring_m} m out hangs clear of a tank ${tank.radius_m} m in radius`);
});

test("a drawn-up ship carries the propellant its own ledger's masses need, and engines for the push", async () => {
  const drives = brokerDrives(PALETTE, await readFuelRecipes(reader));
  const r = await drawUp(job(), PALETTE, PALETTE.broker!, drives, doors(3000));
  assert.ok(r.ok, r.ok ? "" : r.why);
  if (!r.ok) return;
  const L = (await k.sums({ build: r.recipe, year: 1975 })).totals!;
  // Settled: the tanks hold what the rocket law asks of the kernel's dry mass, within half a percent.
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
  const r = await drawUp(job(), PALETTE, PALETTE.broker!, drives, doors(40000));
  assert.equal(r.ok, false);
  if (r.ok) return;
  assert.match(r.why, /grow faster than the push/);
  assert.ok(r.outs.some((o) => o.id === "refuel") && r.outs.some((o) => o.id === "later" && o.job.year === 1981));
});

test("a 100,000 t hauler on 1975 engines needs more of them than fit round her stern, and says so", async () => {
  const drives = brokerDrives(PALETTE, await readFuelRecipes(reader));
  const r = await drawUp(job({ cargo_t: 100000, loaded: "back" }), PALETTE, PALETTE.broker!, drives, doors(5500));
  assert.equal(r.ok, false);
  if (r.ok) return;
  assert.match(r.why, /would need \d+ RL10A-3 engines .* only 22 fit round her stern/);
  assert.ok(r.outs.length >= 2);
});
