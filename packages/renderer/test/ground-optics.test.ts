import { test } from "node:test";
import assert from "node:assert/strict";
import { airDust, LAND_AS_IT_LIES, WET_DARKENING, cleanSnowAlbedo, forgetGroundOptics, groundReflectance, groundRowsOf, groundUnderSnow, landTone, readGroundOptics, reflectanceAt, rowBands, withGround, GROUND_ROWS } from "../src/ground-optics.ts";
import { dustyFrostAt, frostAt, sampleColour, SURFACE_MATERIALS, type SurfaceTile } from "../../ui-contract/src/index.ts";
import { readFileSync } from "node:fs";
import { Session } from "../../ui-contract/src/session.ts";
import { gmSeat } from "../../ui-contract/src/seat.ts";
import { nodeKernel } from "../../ui-contract/test/node-kernel.ts";

// The sheet's rows as MP35 writes them (Apollo 12030 fresh, 10084 mature; LSCC, Taylor et al. 2001).
const LAM = [400, 450, 500, 550, 600, 650, 700];
const ROWS: Record<string, number[]> = {
  "lunar-soil-immature-mare": [0.10514, 0.11845, 0.12714, 0.13629, 0.14455, 0.15286, 0.16113],
  "lunar-soil-mature-mare": [0.043507, 0.048341, 0.052659, 0.057191, 0.061273, 0.065615, 0.069243],
};
const sheet = {
  async readMatter(ask: { table?: string; id?: string }) {
    const r = ROWS[ask.id ?? ""];
    if (!r) return { ok: false as const, message: "no row" };
    return { ok: true as const, value: { row: { id: ask.id, optical: { reflectance: { lambda_nm: LAM, r } } } } };
  },
};

test("a table is read linearly between its points and held at its ends", () => {
  const t = { lambda_nm: [400, 500], r: [0.1, 0.2] };
  assert.equal(reflectanceAt(t, 300), 0.1);
  assert.ok(Math.abs(reflectanceAt(t, 450) - 0.15) < 1e-12);
  assert.equal(reflectanceAt(t, 900), 0.2);
});

test("weathering darkens and reddens: fresh soil at 0, the mature row at 1, between them in log space", async () => {
  forgetGroundOptics();
  const o = await readGroundOptics(sheet);
  assert.ok(GROUND_ROWS.basalt, "basalt names its rows");
  const fresh = groundReflectance(o, "basalt", 0)!;
  const old = groundReflectance(o, "basalt", 1)!;
  assert.ok(Math.abs(fresh[1] - 0.13629) < 1e-9 && Math.abs(old[1] - 0.057191) < 1e-9);
  // Darker in every band, and the blue (450 nm) falls furthest.
  for (let i = 0; i < 3; i++) assert.ok(old[i]! < fresh[i]!);
  assert.ok(old[2]! / fresh[2]! < old[0]! / fresh[0]!);
  const half = groundReflectance(o, "basalt", 0.5)!;
  assert.ok(Math.abs(half[1] - Math.sqrt(fresh[1] * old[1])) < 1e-12);
  // A material the sheet gives nothing for keeps the palette.
  assert.equal(groundReflectance(o, "granite", 1), null);
});

test("bare ground takes its hue from the sheet and its brightness from the kernel's albedo; the sea keeps its own", async () => {
  forgetGroundOptics();
  const o = await readGroundOptics(sheet);
  const basalt = SURFACE_MATERIALS.indexOf("basalt");
  const granite = SURFACE_MATERIALS.indexOf("granite");
  const tile = (albedo: number, maturity?: number[], material = basalt): SurfaceTile => ({ address: "x", key: { face: 0, level: 0, x: 0, y: 0 }, samples: 2, spacing_m: 1, epoch_myr: 0, elevation_dm: [0, 0, 0, 0], material: [material, material, material, material], cover: [0, 0, 1, 0], albedo: [albedo, albedo, albedo, albedo], slope_ddeg: [], surface_age_myr: [], pending: [], hash: "h", ...(maturity ? { maturity } : {}) });
  const lin = (c: readonly number[]) => c.map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : Math.pow((v / 255 + 0.055) / 1.055, 2.4)));
  // Whole tiles of one maturity, so the softening over neighbours (natural outlines) leaves each colour as it is.
  const [airy, airless, young, bright, rock] = withGround([tile(57), tile(57, [255, 255, 255, 255]), tile(57, [0, 0, 0, 0]), tile(600, [255, 255, 255, 255]), tile(200, undefined, granite)], o);
  // No weathering age from the kernel yet: drawn fully mature (fudge register), never the typed palette.
  assert.deepEqual(sampleColour(airy!, 0), sampleColour(airless!, 0), "no maturity: drawn mature");
  // PQ3, absolute: the 550 nm band is the kernel's albedo, whatever the row's own brightness.
  for (const [t, a] of [[airless, 0.057], [young, 0.057], [bright, 0.6], [rock, 0.2]] as const) {
    const g = lin(sampleColour(t!, 0))[1]!;
    assert.ok(Math.abs(g - a) < 0.01, `green ${g.toFixed(3)} for albedo ${a}`);
  }
  // The hue is the rows': mature soil redder than fresh (weathering), both a touch warm.
  const m = lin(sampleColour(airless!, 0));
  const f = lin(sampleColour(young!, 0));
  assert.ok(m[2]! / m[0]! < f[2]! / f[0]!, `mature ${m} redder than fresh ${f}`);
  assert.ok(m[0]! >= m[2]!, `mature ${m} warm`);
  // A material the sheet has no row for keeps the palette's hue at the kernel's brightness.
  const p = lin(sampleColour(rock!, 0));
  assert.ok(p[0]! > p[2]!, `granite ${p} keeps its warm palette hue`);
  // A sea sample is not ground.
  assert.deepEqual(sampleColour(airless!, 2), sampleColour(tile(57), 2));
});

test("the rows ground-rows.json names are on the kernel's data sheet, read through readMatter", async () => {
  const k = nodeKernel();
  try {
    const pack = (p: string) => JSON.parse(readFileSync(new URL(`../../../${p}`, import.meta.url), "utf8"));
    const s = await Session.open(k.client, gmSeat(), { id: "kestrel", seed: "k" }, [pack("packs/base-physics/pack.json"), pack("packs/base-reference/pack.json")]);
    forgetGroundOptics();
    const o = await readGroundOptics(s);
    for (const [material, ids] of Object.entries(GROUND_ROWS)) for (const which of ["fresh", "mature"] as const) if (ids[which]) assert.ok(o[material]?.[which], `${material} ${which} (${ids[which]}) read from the sheet`);
    // Apollo 11 soil 10084 at 550 nm (LSCC).
    assert.ok(Math.abs(o.basalt!.mature![1] - 0.057191) < 1e-6);
  } finally {
    forgetGroundOptics();
    await k.close();
  }
});

test("a row with only a refractive index is drawn as a thick layer of its grains: clean water ice is near white", () => {
  // Water ice's k is near 1e-9 in the visible (Warren and Brandt 2008): the layer sends back nearly all the light.
  const ice = rowBands({ optical: { refractive_index_solid: { lambda_nm: [400, 700], n: [1.32, 1.31], k: [1e-9, 1e-8] } } })!;
  for (const v of ice) assert.ok(v > 0.8 && v <= 1, `ice ${ice}`);
  // A strongly absorbing grain is dark.
  const dark = rowBands({ optical: { refractive_index: { lambda_nm: [400, 700], n: [1.7, 1.7], k: [0.01, 0.01] } } })!;
  for (const v of dark) assert.ok(v < 0.2, `dark ${dark}`);
  assert.equal(rowBands({ optical: {} }), null);
});

test("PQ6b: the airless naming here is the pack's; a world's record names its own rows, kept by its address", async () => {
  const pack = JSON.parse(readFileSync(new URL("../../../packs/base-surface/pack.json", import.meta.url), "utf8"));
  const ground = pack.provides.other.surface.ground;
  assert.deepEqual(GROUND_ROWS, ground.airless, "ground-rows.json is a copy of base-surface ground.airless");
  forgetGroundOptics();
  const mars = { address: "u:x/sys:sol/mars", ground: { airless: false, rows: ground.under_air } };
  assert.equal(groundRowsOf(mars).basalt!.fresh, "basalt-fresh");
  // Finer tiles come without the record: the world's rows are remembered by its address.
  assert.equal(groundRowsOf(undefined, mars.address).regolith!.fresh, "basalt-fresh");
  assert.equal(groundRowsOf(undefined, "u:x/sys:sol/moon"), GROUND_ROWS);
  // Rock under air reads its one fresh row whatever the tile's maturity.
  const o = await readGroundOptics(
    {
      async readMatter(ask: { id?: string }) {
        return ask.id === "basalt-fresh" ? { ok: true as const, value: { row: { optical: { reflectance: { lambda_nm: [450, 550, 650], r: [0.077, 0.092, 0.107] } } } } } : { ok: false as const, message: "no row" };
      },
    },
    groundRowsOf(mars),
  );
  assert.deepEqual(groundReflectance(o, "basalt", 1), [0.107, 0.092, 0.077]);
  forgetGroundOptics();
});

// FE2 (two critics, 26 Dec 2026: Ixora's bare land "one flat pink patch"): land on its regime's one albedo is drawn
// about it by the kernel's own wetness and loose cover, on any world with a sea under air and on no other.
test("FE2: a living world's bare land darkens where wet and swept to rock, lightens under dry sand, about the kernel's mean", async () => {
  const pack = JSON.parse(readFileSync(new URL("../../../packs/base-surface/pack.json", import.meta.url), "utf8"));
  const find = (v: unknown): unknown => {
    if (!v || typeof v !== "object") return undefined;
    if ("wet_darkening" in v) return (v as { wet_darkening: unknown }).wet_darkening;
    for (const x of Object.values(v)) {
      const f = find(x);
      if (f !== undefined) return f;
    }
    return undefined;
  };
  assert.equal(WET_DARKENING, find(pack), "a copy of base-surface's wet_darkening");
  assert.ok(Math.abs(landTone(LAND_AS_IT_LIES.wet, LAND_AS_IT_LIES.mantle) - 1) < 1e-12, "1 at the mean");
  // Absolute, against MODIS over the Sahara and Arabia (darkest rock to brightest sand a factor of about 2.5).
  const span = landTone(0, 1) / landTone(0, 0);
  assert.ok(span > 1.6 && span < 2.6, `dry sand over dry rock ${span}`);

  forgetGroundOptics();
  const granite = SURFACE_MATERIALS.indexOf("granite");
  const ground = pack.provides.other.surface.ground;
  const all = (v: number) => [v, v, v, v];
  const tile = (address: string, wet: number, dust: number): SurfaceTile => ({ address, key: { face: 0, level: 0, x: 0, y: 0 }, samples: 2, spacing_m: 1, epoch_myr: 0, elevation_dm: all(0), material: all(granite), cover: all(0), albedo: all(280), slope_ddeg: [], surface_age_myr: [], pending: [], hash: "h", wetness: all(wet), dust: all(dust) });
  groundRowsOf({ address: "u:x/sys:a/1", sea: { level_m: 0 }, ground: { airless: false, rows: ground.under_air } });
  groundRowsOf({ address: "u:x/sys:a/2", ground: { airless: false, rows: ground.under_air } });
  const o = await readGroundOptics(sheet);
  const green = (address: string, wet: number, dust: number) => withGround([tile(address, wet, dust)], o)[0]!.ground_rgb![1]!;
  // A tile's own address, as the surface read gives it: its world's.
  const at = "u:x/sys:a/1/shell:surface/tile:0.0.0.0";
  assert.ok(green(at, 0, 255) - green(at, 0, 0) > 30, `dry sand ${green(at, 0, 255)} against rock ${green(at, 0, 0)}`);
  assert.ok(green(at, 0, 128) - green(at, 255, 128) > 30, `dry ${green(at, 0, 128)} against wet ${green(at, 255, 128)}`);
  assert.equal(green("u:x/sys:a/2/shell:surface/tile:0.0.0.0", 0, 255), green("u:x/sys:a/2", 0, 0), "a dry world's stays as it was");
  // The same address finds its world's rows, so finer tiles are not drawn with the airless soils.
  assert.equal(groundRowsOf(undefined, at).regolith!.fresh, ground.under_air.regolith.fresh);
  forgetGroundOptics();
});

test("PQ15d: under snow the kernel's albedo mixes ground and snow by area; the ground is drawn at its own", async () => {
  // The kernel's place albedo is (1 - f) ground + f snow, the snow never darker than its ground; its clean snow is read off the fully hidden samples.
  const mixed = (ground: number, f: number, snow: number) => (1 - f) * ground + f * Math.max(ground, snow);
  for (const [g, f] of [[0.3, 0.1], [0.3, 0.5], [0.3, 0.9], [0.057, 0.42]] as const) {
    const back = groundUnderSnow(mixed(g, f, 0.6), f, 0.6);
    assert.ok(Math.abs(back - g) < 1e-9, `ground ${g} under ${f} of snow read back as ${back}`);
  }
  assert.equal(groundUnderSnow(0.7, 0.5, 0.6), 0.7, "ground brighter than the snow: the place is the ground's");
  assert.equal(groundUnderSnow(0.45, 0.5, undefined), 0.45, "no clean snow to read: the place's own");
  assert.equal(groundUnderSnow(0.3, 0, 0.6), 0.3, "no snow: as before");
  const basalt = SURFACE_MATERIALS.indexOf("basalt");
  const snowTile = (albedo: number[], snow: number[], cover: number[]): SurfaceTile => ({ address: "x", key: { face: 0, level: 0, x: 0, y: 0 }, samples: 2, spacing_m: 1, epoch_myr: 0, elevation_dm: [0, 0, 0, 0], material: [basalt, basalt, basalt, basalt], cover, albedo, slope_ddeg: [], surface_age_myr: [], pending: [], hash: "h", snow });
  // Whole tiles of one kind each (softening over neighbours leaves them as they are): the snow hiding all (its 600),
  // bare ground, and the ground part hidden either side of half (the cover turns to ice at half).
  const f1 = 100 / 255;
  const f2 = 160 / 255;
  const all = (v: number) => [v, v, v, v];
  const clean = snowTile(all(600), all(255), all(4));
  const bare = snowTile(all(300), all(0), all(0));
  const thin = snowTile(all(Math.round(1000 * mixed(0.3, f1, 0.6))), all(100), all(0));
  const thick = snowTile(all(Math.round(1000 * mixed(0.3, f2, 0.6))), all(160), all(4));
  assert.equal(cleanSnowAlbedo([clean, bare, thin, thick]), 0.6);
  forgetGroundOptics();
  const o = await readGroundOptics(sheet);
  const [, b, t1, t2] = withGround([clean, bare, thin, thick], o);
  // The ground under the snow is laid at the bare ground's brightness, either side of half alike (it was laid at the
  // mixed albedo, brighter, and dropped under the ice side).
  const green = (t: SurfaceTile | undefined) => t!.ground_rgb![1]!;
  assert.ok(Math.abs(green(t1) - green(b)) <= 1 && Math.abs(green(t2) - green(b)) <= 1, `ground under snow ${green(t1)}, ${green(t2)} against bare ${green(b)}`);
});

test("IC4: frost from a dusty air is drawn at the kernel's albedo with that dust's warmth, clean frost without it", () => {
  const lin = (c: number) => (c / 255 <= 0.04045 ? c / 255 / 12.92 : Math.pow((c / 255 + 0.055) / 1.055, 2.4));
  const dust = [0.3, 0.15, 0.07];
  const red = dustyFrostAt(0.45, dust);
  const clean = frostAt(0.45);
  // As bright as the kernel says, in the green band where it is told; warmer than clean frost of the same albedo.
  assert.ok(Math.abs(lin(red[1]) - 0.45) < 0.005, `${red}`);
  assert.ok(red[0] / red[2] > 1.1 * (clean[0] / clean[2]), `${red} against ${clean}`);
  // Dust as bright as the frost cannot be what darkened it: clean ice's hue.
  assert.deepEqual(dustyFrostAt(0.45, [0.5, 0.5, 0.5]), clean);
  // Only the stain the air lays on the dust mantle counts, and only where it is measured.
  const stain = { kind: "x", material_id: "x", share: 0.5, hue: [1, 1, 1] as [number, number, number], from: "powder" as const };
  assert.equal(airDust([stain]), undefined);
  assert.deepEqual(airDust([stain, { ...stain, bare: 0.1, reflectance: [0.3, 0.15, 0.07] }]), dust);
});

test("IC4: ice that lasts the year is drawn at its own albedo, as the frost beside it is", () => {
  const n = 1;
  const tile = {
    address: "x", elevation_dm: [0], material: new Uint8Array(n), cover: new Uint8Array(n).fill(4), snow: new Uint8Array(n),
    albedo: new Int32Array(n).fill(430), frost_rgb: frostAt(0.45),
  } as unknown as SurfaceTile;
  const lasting = sampleColour(tile, 0);
  assert.deepEqual([...lasting], frostAt(0.43).map((x) => Math.round(x)));
});
