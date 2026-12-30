// Surface stains in True (TRUE4): hues from the data sheet's measured optics, laid on the kernel's bare ground.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { grainAlbedo, indexTableOf, layerReflectance, seenColour, type IndexTable } from "../src/sheet-optics.ts";
import { groundStains, readStains, stainFacts, stainHue, stainNote, stainPrepared, stainTiles, stainTexel } from "../src/stain-look.ts";
import { sampleColour } from "../../ui-contract/src/index.ts";
import type { Prepared } from "../src/surface.ts";
import { composeFaces, withFiner } from "../src/texture-ladder.ts";
import type { SurfaceTile } from "../../ui-contract/src/index.ts";

const sheet = JSON.parse(readFileSync(new URL("../../../packs/base-reference/pack.json", import.meta.url), "utf8"));
const tholinRow = sheet.provides.reference.mixtures.find((m: { id: string }) => m.id === "titan-tholin");
const sulfurRow = sheet.provides.reference.mixtures.find((m: { id: string }) => m.id === "sulfur");
const clear: IndexTable = { lambda_nm: [300, 900], n: [1.31, 1.31], k: [0, 0] };

test("a grain that absorbs nothing scatters everything; absorption darkens it", () => {
  assert.ok(Math.abs(grainAlbedo(1.31, 0, 550, 50) - 1) < 1e-9);
  assert.ok(grainAlbedo(1.6, 0.01, 550, 50) < 0.3);
  assert.equal(layerReflectance(1), 1);
  assert.ok(seenColour(clear).albedo > 0.99, "a layer of clear grains is white");
});

test("tholin from the sheet is red-brown: red over green over blue, and fine grains brighter than coarse", () => {
  const t = indexTableOf(tholinRow)!;
  assert.ok(t, "the sheet's titan-tholin row has optics");
  const fine = seenColour(t, 1);
  assert.ok(fine.rgb[0] > fine.rgb[1] && fine.rgb[1] > fine.rgb[2], `${fine.rgb}`);
  assert.ok(fine.albedo > seenColour(t, 50).albedo);
  // A little tholin among clear ice grains tints them, as on Pluto: reddened but still bright.
  const mix = seenColour([{ table: clear, share: 0.97 }, { table: t, share: 0.03, d_um: 1 }]);
  assert.ok(mix.rgb[0] > mix.rgb[2] && mix.albedo > 0.4, `${mix.rgb} ${mix.albedo}`);
});

test("stains tint bare ground by their share and leave water alone; a row without optics is not drawn", () => {
  const facts = stainFacts({ stains: [{ kind: "tholin", material_id: "titan-tholin", share: 1, why: "…" }, { kind: "sulphur", material_id: "sulfur", share: 0.5, why: "…" }] });
  assert.equal(facts.length, 2);
  const h = stainHue(facts[0]!, tholinRow)!;
  assert.ok(h.hue[0] > h.hue[2]);
  assert.equal(stainHue(facts[1]!, { id: "sulfur" }), null);
  const face = { s: 1, rgb: new Uint8ClampedArray([150, 150, 150]), cover: new Uint8Array([0]) };
  const sea = { s: 1, rgb: new Uint8ClampedArray([40, 80, 160]), cover: new Uint8Array([1]) };
  const p = { faces: [face, sea] } as unknown as Prepared;
  stainPrepared(p, [h]);
  assert.ok(face.rgb[0]! > face.rgb[2]!, `${face.rgb}`);
  assert.deepEqual([...sea.rgb], [40, 80, 160]);
  assert.match(stainNote("Titan", facts, [h]), /tholin 100%, sulphur 50% \(not drawn/);
});

test("the GPU's face pictures are stained like the flat picture, finer tiles too; sea is not", () => {
  const h = stainHue({ kind: "tholin", material_id: "titan-tholin", share: 1, why: "…" }, tholinRow)!;
  const tile = (level: number, cover: number): SurfaceTile => ({ address: "x", key: { face: 0, level, x: 0, y: 0 }, samples: 1, spacing_m: 1000, epoch_myr: 0, elevation_dm: [0], material: [2], cover: [cover], albedo: [0.3], slope_ddeg: [0], surface_age_myr: [0], pending: [], hash: `${level}${cover}` });
  const plain = composeFaces([tile(0, 0)]).faces[0]!.rgba;
  const c = composeFaces([tile(0, 0)], [h]);
  const red = c.faces[0]!.rgba;
  assert.ok(red[0]! - red[2]! > plain[0]! - plain[2]!, `${red} vs ${plain}`);
  const finer = withFiner({ faces: c }, [tile(1, 0)]).faces!;
  assert.deepEqual([...finer.faces[0]!.rgba.slice(0, 3)], [...red.slice(0, 3)]);
  const sea = composeFaces([tile(0, 1)], [h]).faces[0]!.rgba;
  assert.deepEqual([...sea], [...composeFaces([tile(0, 1)]).faces[0]!.rgba]);
});

test("Io's sulphur comes from its measured reflectance (MP36): bright and yellow, laid on brightness and all", () => {
  assert.ok(sulfurRow?.optical?.reflectance, "the sheet's sulfur row is a measured spectrum");
  const h = stainHue({ kind: "sulphur", material_id: "sulfur", share: 1, why: "…" }, sulfurRow)!;
  assert.ok(h, "a reflectance row draws");
  assert.equal(h.from, "reflectance");
  const r = h.reflectance!;
  // Absolute: alpha-S8 reflects about 0.8 of red and green light (USGS GDS94), and far less blue (its edge is 410 to 500 nm).
  assert.ok(r[0] > 0.7 && r[1] > 0.6, `${r}`);
  assert.ok(r[2] < 0.5 * r[1], `${r}`);
  // A fully sulphur-coated dark grey ground takes the sulphur's own colour and brightness, not the grey's.
  const px = new Uint8ClampedArray([60, 60, 60]);
  stainTexel(px, 0, [h]);
  assert.ok(px[0]! > 200 && px[1]! > 190 && px[2]! < 170, `${[...px]}`);
  assert.ok(px[0]! - px[2]! > 60, `yellow, not grey: ${[...px]}`);
  assert.match(stainNote("Io", [{ kind: "sulphur", material_id: "sulfur", share: 1, why: "…" }], [h]), /sulphur 100% \(its measured reflectance\)/);
});

test("Io's plume colours from the sheet (L5): SO2 frost is white, short-chain sulphur is red", () => {
  const rows = sheet.provides.reference.mixtures as { id: string }[];
  const frost = indexTableOf(rows.find((m) => m.id === "so2-frost"))!;
  const red = indexTableOf(rows.find((m) => m.id === "sulfur-short-chain"))!;
  assert.ok(frost && red, "both rows carry a refractive index");
  // SO2 ice is clear in the visible (its edge is at 330 nm): a frost of it is near white.
  const f = seenColour(frost, 100);
  assert.ok(f.albedo > 0.85, `${f.albedo}`);
  assert.ok(Math.max(...f.rgb) - Math.min(...f.rgb) < 0.05, `${f.rgb}`);
  // S3 and S4 absorb from 380 to 590 nm and pass the red: red well over green and blue, not yellow.
  const r = seenColour(red, 10);
  assert.ok(r.rgb[0] > 2 * r.rgb[1] && r.rgb[0] > 2 * r.rgb[2], `${r.rgb}`);
});

test("tiles for the Body globe and the Land screen carry the stain in ground_rgb; covered samples keep theirs", async () => {
  const k = { readMatter: async ({ id }: { id?: string }) => (id === "sulfur" ? { ok: true as const, value: { row: sulfurRow } } : { ok: false as const, message: "no row" }) };
  const stains = await readStains(k, { stains: [{ kind: "sulphur", material_id: "sulfur", share: 0.7, why: "…" }, { kind: "tholin", material_id: "nothing", share: 0.2, why: "…" }] });
  assert.equal(stains.length, 1, "a stain whose row cannot be read is left out");
  const tile: SurfaceTile = { address: "io", key: { face: 0, level: 0, x: 0, y: 0 }, samples: 2, spacing_m: 1000, epoch_myr: 0, elevation_dm: [0, 0, 0, 0], material: [2, 2, 2, 2], cover: [0, 1, 0, 0], albedo: [300, 300, 300, 300], slope_ddeg: [0, 0, 0, 0], surface_age_myr: [0, 0, 0, 0], pending: [], hash: "t" };
  const [st] = stainTiles([tile], stains);
  const bare = sampleColour(st!, 0, 1);
  const plain = sampleColour(tile, 0, 1);
  assert.ok(bare[0] - bare[2] > plain[0] - plain[2] + 20, `${bare} vs ${plain}`);
  assert.deepEqual(sampleColour(st!, 1, 1), sampleColour(tile, 1, 1), "the sea is untouched");
  assert.equal(stainTiles([tile], [])[0], tile, "no stains, the same tiles");
});

test("PQ6: rust from the MMS-2 row at its measured grain size is red; the same k drawn as fine dust is colourless", () => {
  const row = (id: string) => sheet.provides.reference.mixtures.find((m: { id: string }) => m.id === id);
  const mms2 = row("mms-2");
  assert.ok(indexTableOf(mms2)!.grain_um! > 30, "the row carries the grain size its k was retrieved at");
  const h = stainHue({ kind: "ferric-oxide", material_id: "mms-2", share: 1, why: "…" }, mms2)!;
  // Absolute: red at least twice blue in the stain's hue (Mars's bright regions: red over blue reflectance above 2.5,
  // Bell et al. 2000, Table 5).
  assert.ok(h.hue[0] > 2 * h.hue[2] && h.hue[0] > h.hue[1] && h.hue[1] > h.hue[2], `${h.hue}`);
  // The old drawing: the same row at 1.5 µm is near-neutral (blue within 70% of red).
  const fine = seenColour(indexTableOf(mms2)!, 1.5).rgb;
  assert.ok(fine[2] > 0.6 * fine[0], `${fine}`);
  // MGS-1, read before, is grey even at its own grain size (Martikainen et al. 2023, section 2).
  const g = stainHue({ kind: "ferric-oxide", material_id: "mgs-1", share: 1, why: "…" }, row("mgs-1"))!;
  assert.ok(g.hue[2] > 0.75 * g.hue[0], `${g.hue}`);
  // A lunar-grey ground fully rusted keeps its brightness and turns red; one at Earth's strength (under half) is
  // tan-orange, between the two.
  const grey = new Uint8ClampedArray([140, 140, 140]);
  stainTexel(grey, 0, [h]);
  assert.ok(grey[0]! - grey[2]! > 60, `${[...grey]}`);
  const tan = new Uint8ClampedArray([150, 132, 112]);
  stainTexel(tan, 0, [{ ...h, share: 0.45 }]);
  assert.ok(tan[0]! - tan[2]! > 38 && tan[0]! - tan[2]! < grey[0]! - grey[2]!, `${[...tan]}`);
});

test("PQ6b: a powder row's stain is laid on brightness and all, so fully rusted ground is the rusty soil whatever lies under it", () => {
  const mms2 = sheet.provides.reference.mixtures.find((m: { id: string }) => m.id === "mms-2");
  const h = stainHue({ kind: "ferric-oxide", material_id: "mms-2", share: 1, why: "…" }, mms2)!;
  assert.equal(h.from, "powder");
  // Absolute: the powder's own reflectance at 650, 550 and 450 nm. Mars's bright regions are near 0.3 in the red and
  // 0.15 in the green (the guide judges against mars-viking-global); MMS-2 at its grain gives 0.335, 0.155, 0.108.
  const r = h.reflectance!;
  assert.ok(Math.abs(r[0] - 0.335) < 0.01 && Math.abs(r[1] - 0.155) < 0.01 && Math.abs(r[2] - 0.108) < 0.01, `${r}`);
  // Fully rusted, a dark rock and a bright one come out the same: the coat, not the rock, is what is seen.
  const dark = new Uint8ClampedArray([80, 80, 80]);
  const bright = new Uint8ClampedArray([200, 200, 200]);
  stainTexel(dark, 0, [h]);
  stainTexel(bright, 0, [h]);
  assert.deepEqual([...dark], [...bright]);
  // A film's intrinsic index (tholin) stays a hue on the ground's brightness.
  const t = stainHue({ kind: "tholin", material_id: "titan-tholin", share: 1, why: "…" }, tholinRow)!;
  assert.equal(t.from, "refractive index");
  assert.equal(t.reflectance, undefined);
  assert.match(stainNote("Mars", [{ kind: "ferric-oxide", material_id: "mms-2", share: 1, why: "" }], [h]), /measured powder's reflectance/);
});

test("PQ19: the air's rust lies on the dust mantle; rock the wind sweeps bare keeps its own colour", () => {
  const mms2 = sheet.provides.reference.mixtures.find((m: { id: string }) => m.id === "mms-2");
  const h = stainHue({ kind: "ferric-oxide", material_id: "mms-2", share: 1, bare_share: 0, why: "…" }, mms2)!;
  assert.equal(h.bare, 0, "the bare-rock share is carried");
  const grey = () => new Uint8ClampedArray([90, 90, 90]);
  const swept = grey();
  stainTexel(swept, 0, [h], 0);
  assert.deepEqual([...swept], [90, 90, 90], "no mantle: no air's rust");
  const dusty = grey();
  stainTexel(dusty, 0, [h], 1);
  assert.ok(dusty[0]! - dusty[2]! > 40, `fully mantled: rusty, ${[...dusty]}`);
  // A tile's `dust` channel reaches the stain; a tile without one is wholly mantled (the old picture).
  const tile: SurfaceTile = { address: "mars", key: { face: 0, level: 0, x: 0, y: 0 }, samples: 2, spacing_m: 1000, epoch_myr: 0, elevation_dm: [0, 0, 0, 0], material: [0, 0, 0, 0], cover: [0, 0, 0, 0], albedo: [140, 140, 140, 140], slope_ddeg: [0, 0, 0, 0], surface_age_myr: [0, 0, 0, 0], pending: [], hash: "t", dust: [0, 255, 0, 255] };
  const [st] = stainTiles([tile], [h]);
  const a = sampleColour(st!, 0, 1);
  const b = sampleColour(st!, 1, 1);
  assert.ok(b[0] - b[2] > a[0] - a[2] + 30, `mantled ${b} redder than swept ${a}`);
  const { dust: _, ...plain } = tile;
  const [whole] = stainTiles([plain], [h]);
  assert.deepEqual(sampleColour(whole!, 0, 1), b, "no dust channel reads as fully mantled");
  // The note says where the rust lies.
  assert.match(stainNote("Mars", [{ kind: "ferric-oxide", material_id: "mms-2", share: 1, bare_share: 0, why: "…" }], [h]), /ferric oxide 100% where a mantle lies, 0% on bare rock/);
});

test("Io's plume rings (L5): red sulphur and SO2 frost laid where the tiles' plume channels say, over the yellow coat", () => {
  const rows = sheet.provides.reference.mixtures as { id: string }[];
  const coat = stainHue({ kind: "sulphur", material_id: "sulfur", share: 1, why: "…" }, sulfurRow)!;
  const red = stainHue({ kind: "plume-sulphur", material_id: "sulfur-short-chain", share: 0.05, channel: "plume_s", why: "…" }, rows.find((m) => m.id === "sulfur-short-chain"))!;
  const white = stainHue({ kind: "plume-frost", material_id: "so2-frost", share: 0.02, channel: "plume_so2", why: "…" }, rows.find((m) => m.id === "so2-frost"))!;
  assert.equal(red.channel, "plume_s");
  // The rings are the newest layer: laid after the coat whatever their share.
  assert.deepEqual(groundStains([red, coat, white]).map((s) => s.kind).slice(-2).sort(), ["plume-frost", "plume-sulphur"]);
  const tile: SurfaceTile = { address: "io", key: { face: 0, level: 0, x: 0, y: 0 }, samples: 2, spacing_m: 1000, epoch_myr: 0, elevation_dm: [0, 0, 0, 0], material: [2, 2, 2, 2], cover: [0, 0, 0, 0], albedo: [300, 300, 300, 300], slope_ddeg: [0, 0, 0, 0], surface_age_myr: [0, 0, 0, 0], pending: [], hash: "t", plume_s: [0, 255, 0, 0], plume_so2: [0, 0, 255, 0] } as SurfaceTile;
  const [st] = stainTiles([tile], [coat, red, white]);
  const plain = sampleColour(st!, 0, 1);
  const ring = sampleColour(st!, 1, 1);
  const frost = sampleColour(st!, 2, 1);
  // Away from the rings the coat is yellow (blue well under red); in the red ring red stands over green and blue.
  assert.ok(plain[0] - plain[2] > 40, `${plain}`);
  assert.ok(ring[0] - ring[1] > plain[0] - plain[1] + 20 && ring[0] > ring[2] + 40, `${ring} vs ${plain}`);
  // In the frost ring the ground goes neutral: blue comes up to near red.
  assert.ok(frost[0] - frost[2] < 0.5 * (plain[0] - plain[2]), `${frost} vs ${plain}`);
  // Without the channels the rings are not laid at all.
  const bare = { ...tile, plume_s: undefined, plume_so2: undefined } as SurfaceTile;
  assert.deepEqual(sampleColour(stainTiles([bare], [coat, red, white])[0]!, 1, 1), plain);
  assert.match(stainNote("Io", [{ kind: "plume-sulphur", material_id: "sulfur-short-chain", share: 0.05, channel: "plume_s", why: "…" }], [red]), /plume sulphur 5% in rings round its vents/);
});
