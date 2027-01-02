// Ground materials (GU4): the structure kit is made, not downloaded, and carries no colour; every picture's heights
// are ranked so an overlay covers exactly the kernel's share, hollows first; the recipe follows the kernel's numbers,
// never the kind of world; the reflectance model is Lambert where it should be, with no dark limb on dust and a surge
// toward zero phase.
import { test } from "node:test";
import assert from "node:assert/strict";
import { HORIZON_SIZE, KIT_SIZE, kitHorizon, cliffOf, reflectanceSpan, reflectanceTable, KitMaker, STRUCTURE, STRUCTURES, byteWidth, kitHas, kitPicture, overlayCover, packRecipe, recipeOf, repeatWidth, structureHeight, structurePicture, sunRatio, hapkeRoughness, widthByte, type RecipeIn } from "../src/ground-materials.ts";
import { GroundClipmap, type ClipmapSetup } from "../src/ground-clipmap.ts";
import { seedOf } from "../src/place-noise.ts";
import { faceOf, type SurfaceTile } from "../../ui-contract/src/index.ts";
import { siteFrame } from "../src/surface-patch.ts";

test("the kit is nineteen generated pictures (sixteen grounds, three rock faces), the same every time, each with its heights ranked evenly", () => {
  assert.equal(STRUCTURES.length, 19);
  const a = structurePicture(STRUCTURE["angular rubble"]!);
  const b = structurePicture(STRUCTURE["angular rubble"]!);
  assert.deepEqual(a, b);
  for (let k = 0; k < STRUCTURES.length; k++) {
    const p = kitPicture(k);
    assert.equal(p.length, KIT_SIZE * KIT_SIZE * 4);
    // Ranks: each sixteenth of 0..255 holds a sixteenth of the texels.
    const bins = new Array(16).fill(0);
    for (let q = 0; q < p.length; q += 4) bins[p[q]! >> 4]++;
    for (const c of bins) assert.ok(Math.abs(c / (KIT_SIZE * KIT_SIZE) - 1 / 16) < 0.002, `${STRUCTURES[k]!.name}: ${bins}`);
    // It has a shape (not flat), and slopes either way.
    let lo = 255;
    let hi = 0;
    for (let q = 1; q < p.length; q += 4) ((lo = Math.min(lo, p[q]!)), (hi = Math.max(hi, p[q]!)));
    assert.ok(hi - lo > 4, `${STRUCTURES[k]!.name} has slopes ${lo}..${hi}`);
  }
});

test("an overlay covers exactly the kernel's share of a picture, lowest first", () => {
  for (const kind of [STRUCTURE["gravel lag"]!, STRUCTURE["firn and snow"]!, STRUCTURE["pitted regolith"]!])
    for (const share of [0.1, 0.25, 0.5, 0.9]) {
      const got = overlayCover(kind, share);
      assert.ok(Math.abs(got - share) < 0.006, `${STRUCTURES[kind]!.name} at ${share}: ${got}`);
    }
  // Lowest first: the covered texels are the low ones (their mean rank under the share's half).
  const p = kitPicture(STRUCTURE["gravel lag"]!);
  let sum = 0;
  let cnt = 0;
  for (let q = 0; q < p.length; q += 4) if (p[q]! / 256 < 0.3) ((sum += p[q]!), cnt++);
  assert.ok(sum / cnt / 256 < 0.16);
});

test("the kit is made a few rows at a time within a budget, the pictures wanted first", () => {
  const m = new KitMaker();
  const kind = STRUCTURE["living mat"]!;
  const was = kitHas(kind);
  m.want([kind]);
  let steps = 0;
  while (m.busy && steps < 1000) (m.step(1), steps++);
  assert.ok(kitHas(kind));
  if (!was) assert.ok(steps > 1, "one picture spans several steps");
});

const base: RecipeIn = { material: 0, era: 12, snow: 0, dust: 0, air: true };

test("the recipe follows the kernel's numbers, never the kind of world", () => {
  const S = STRUCTURE;
  assert.equal(recipeOf({ ...base, material: 5, crack: 2 }).a, S["blocky lava"]);
  assert.equal(recipeOf({ ...base, material: 5 }).a, S["ropy lava"]);
  assert.equal(recipeOf({ ...base, era: 2 }).a, S["ropy lava"], "young basalt is lava ground");
  assert.equal(recipeOf({ ...base, crack: 4, crack_m: 2 }).a, S["jointed bedrock"]);
  assert.equal(recipeOf({ ...base, rock_share: 0.4 }).a, S["angular rubble"]);
  assert.equal(recipeOf({ ...base, material: 2, air: false }).a, S["pitted regolith"]);
  assert.equal(recipeOf({ ...base, material: 4, bedform: 1, bedform_m: 0.1 }).a, S["rippled sand"]);
  assert.equal(recipeOf({ ...base, material: 4, crack: 3 }).a, S["cracked mud"]);
  assert.equal(recipeOf({ ...base, material: 4, grain_m: 20e-6 }).a, S["dust"]);
  assert.equal(recipeOf({ ...base, material: 4, grain_m: 5e-3 }).a, S["gravel lag"]);
  assert.equal(recipeOf({ ...base, material: 3 }).a, S["hard ice"]);
  assert.equal(recipeOf({ ...base, material: 3, bedform: 3 }).a, S["firn and snow"]);
  // The overlay: snow where it lies, else dust where an air laid it; none on an airless world.
  const snowy = recipeOf({ ...base, snow: 0.3, dust: 0.8 });
  assert.equal(snowy.over, S["firn and snow"]);
  assert.equal(snowy.share, 0.3);
  assert.equal(recipeOf({ ...base, dust: 0.6 }).share, 0.6);
  assert.equal(recipeOf({ ...base, dust: 0.6, air: false }).share, 0);
  // Scale from the process: ripples five wavelengths a repeat; gravel fourteen grains; joints three spacings.
  assert.ok(Math.abs(repeatWidth(S["rippled sand"]!, { ...base, bedform: 1, bedform_m: 0.12 }) - 0.6) < 1e-12);
  assert.ok(Math.abs(repeatWidth(S["gravel lag"]!, { ...base, grain_m: 0.01 }) - 0.14) < 1e-12);
  assert.ok(Math.abs(repeatWidth(S["jointed bedrock"]!, { ...base, crack_m: 2 }) - 6) < 1e-12);
  // Widths survive the byte within a sixteenth of a doubling.
  for (const w of [0.05, 0.6, 6, 30]) assert.ok(Math.abs(Math.log2(byteWidth(widthByte(w)) / w)) <= 1 / 32 + 1e-12);
  const o0 = new Uint8Array(4);
  const o1 = new Uint8Array(4);
  packRecipe(recipeOf({ ...base, material: 4, bedform: 1, bedform_m: 0.1, bedform_dir_rad: Math.PI, dust: 0.5 }), o0, o1, 0);
  assert.deepEqual([o0[0], o0[3], o1[3]], [S["rippled sand"], 128, 128]);
});

test("the reflectance model: matt ground is Lambert, dust has no dark limb, and brightens toward zero phase", () => {
  const ice = STRUCTURE["hard ice"]!;
  const dust = STRUCTURE["pitted regolith"]!;
  // At the reference geometry (sun 45 degrees from the zenith, seen from above) every structure is the kernel's albedo.
  for (let k = 0; k < STRUCTURES.length; k++) assert.ok(Math.abs(sunRatio(k, Math.SQRT1_2, 1, Math.SQRT1_2) - 1) < 1e-12, STRUCTURES[k]!.name);
  // Lommel-Seeliger's radiance goes as μ0 / (μ0 + μ): seen from above, a sun at μ0 0.2 would give a third of an
  // overhead sun's light on smooth dust (Lambert a fifth). Roughness finer than drawn (Hapke 1984) shadows and turns
  // facets from a low sun, so rough lunar dust there is darker than the smooth law: the washed-out low sun GU1 found.
  const rad = (mu0: number) => mu0 * sunRatio(dust, mu0, 1, Math.cos(Math.acos(mu0)));
  const surgeAt = (mu0: number) => 1 + STRUCTURES[dust]!.surge / (1 + Math.tan(Math.acos(mu0) / 2) / STRUCTURES[dust]!.surge_width);
  const lowSun = rad(0.2) / surgeAt(0.2) / (rad(1) / surgeAt(1));
  assert.ok(lowSun < (0.2 / 1.2 / 0.5) * 0.9 && lowSun > 0.2 * 0.5, `rough dust under a low sun: ${lowSun}`);
  // Seen at the limb (μ → 0), dusty ground is brighter than face on (no dark limb; the facets' roughness tempers
  // Lommel-Seeliger's doubling); icy ground nearly the same.
  assert.ok(sunRatio(dust, 0.5, 0.01, Math.cos(1)) / sunRatio(dust, 0.5, 0.5, Math.cos(1)) > 1.25);
  assert.ok(sunRatio(ice, 0.5, 0.01, Math.cos(1)) / sunRatio(ice, 0.5, 0.5, Math.cos(1)) < 1.3, "ice: the facets seen at the limb face the sun behind the eye a little more");
  // The surge: toward zero phase lunar dust brightens by over half; ice by a little.
  assert.ok(sunRatio(dust, 1, 1, 1) / sunRatio(dust, 1, 1, Math.cos(Math.PI / 4)) > 1.5);
  assert.ok(sunRatio(ice, 1, 1, 1) / sunRatio(ice, 1, 1, Math.cos(Math.PI / 4)) < 1.3);
});

test("each kernel sample's recipe is laid on level 0, and no recipe uses a colour", () => {
  const R = 3_389_500;
  const S = 64;
  const LEVEL = 10;
  const SPACING = ((Math.PI / 2) * R) / (2 ** LEVEL * S);
  const site = { lat: 10.3, lon: 20.7 };
  const { face, u, v } = faceOf(siteFrame(site.lat, site.lon).up);
  const N0 = 2 ** LEVEL * S;
  const cx = ((u + 1) / 2) * N0;
  const cy = ((v + 1) / 2) * N0;
  const tiles: SurfaceTile[] = [];
  for (let ty = Math.floor((cy - 40) / S); ty <= Math.floor((cy + 40) / S); ty++)
    for (let tx = Math.floor((cx - 40) / S); tx <= Math.floor((cx + 40) / S); tx++) {
      const N = S * S;
      tiles.push({ address: "b", key: { face, level: LEVEL, x: tx, y: ty }, samples: S, spacing_m: SPACING, epoch_myr: 0, elevation_dm: new Array(N).fill(0), material: new Array(N).fill(4), cover: new Array(N).fill(0), albedo: new Array(N).fill(250), slope_ddeg: new Array(N).fill(0), surface_age_myr: new Array(N).fill(3000), pending: [], hash: "", dust: new Array(N).fill(102) });
    }
  const setup: ClipmapSetup = { seed: seedOf("x"), tiles, level: LEVEL, samples: S, spacing_m: SPACING, radius_m: R, site, n: 31, levels: 3, beyond: () => ({ z: 0, cover: 0, material: 0, albedo: 0.15 }), detail: {}, air: true };
  const c = new GroundClipmap(setup);
  c.update(0, 0);
  const q = 15 * 31 + 15;
  assert.equal(c.recipe0[q * 4], STRUCTURE["layered sediment"]);
  assert.equal(c.recipe0[q * 4 + 3], 102, "the kernel's dust share, as 255ths");
  assert.ok(c.structuresUsed.has(STRUCTURE["dust"]!));
});

test("Hapke's roughness: none changes nothing; it only darkens, most under a low sun and toward the sun", () => {
  for (const [mu0, mu, cp] of [[0.9, 0.7, 1], [0.2, 1, 0.3], [0.5, 0.1, -1]] as const) {
    const r = hapkeRoughness(mu0, mu, cp, 0);
    assert.deepEqual([r.mu0e, r.mue, r.s], [mu0, mu, 1]);
  }
  const t20 = Math.tan((20 * Math.PI) / 180);
  for (let i = 0; i < 80; i += 10)
    for (let e = 0; e < 80; e += 15)
      for (const cp of [1, 0, -1]) {
        const r = hapkeRoughness(Math.cos((i * Math.PI) / 180), Math.cos((e * Math.PI) / 180), cp, t20);
        assert.ok(r.s > 0 && r.s <= 1, `S in (0, 1] at i ${i}, e ${e}`);
      }
  // A low sun loses more to the shadows than a high one, seen from above.
  const high = hapkeRoughness(Math.cos(0.3), 1, 1, t20);
  const low = hapkeRoughness(Math.cos(1.4), 1, 1, t20);
  assert.ok(low.s * low.mu0e / Math.cos(1.4) < high.s * high.mu0e / Math.cos(0.3), "a low sun lights rough ground less, share for share");
  // Rougher ground, darker under the same low sun.
  const t35 = Math.tan((35 * Math.PI) / 180);
  assert.ok(hapkeRoughness(Math.cos(1.3), 0.8, -1, t35).s < hapkeRoughness(Math.cos(1.3), 0.8, -1, t20).s);
});

test("steep ground shows a rock face of its own kind, and every face is in the kit", () => {
  assert.equal(STRUCTURES[cliffOf(STRUCTURE["layered sediment"]!)]!.name, "bedded cliff");
  assert.equal(STRUCTURES[cliffOf(STRUCTURE["blocky lava"]!)]!.name, "columnar joints");
  assert.equal(STRUCTURES[cliffOf(STRUCTURE["jointed bedrock"]!)]!.name, "fractured face");
  assert.equal(STRUCTURES[cliffOf(STRUCTURE["hard ice"]!)]!.name, "hard ice");
  for (let i = 0; i < STRUCTURES.length; i++) assert.ok(cliffOf(i) >= 0 && cliffOf(i) < STRUCTURES.length);
  // The table carries the face and its width in each kind's third texel.
  const t = reflectanceTable();
  const k = STRUCTURE["layered sediment"]!;
  assert.equal(t[k * 12 + 8], STRUCTURE["bedded cliff"]);
  assert.equal(t[k * 12 + 9], 6);
});

test("sand caught on the ground shows as rippled sand at its share; none, and the recipe is as before", () => {
  const base: RecipeIn = { material: 0, era: 8, snow: 0, dust: 0, air: false, rock_share: 0.1 };
  const without = recipeOf(base);
  assert.notEqual(without.b, STRUCTURE["rippled sand"]);
  const withSand = recipeOf({ ...base, sand: 0.4 });
  assert.equal(withSand.b, STRUCTURE["rippled sand"]);
  assert.ok(Math.abs(withSand.wb - 0.4) < 1e-9);
  assert.deepEqual(recipeOf({ ...base, sand: 0 }), without);
});

test("each picture keeps its texels' horizons in eight directions: low on smooth dust, high on blocky lava", () => {
  const mean = (k: number) => {
    kitPicture(k);
    const h = kitHorizon(k)!;
    assert.equal(h.length, HORIZON_SIZE * HORIZON_SIZE * 8);
    let s = 0;
    for (const v of h) s += v;
    return ((s / h.length) / 255) * 90;
  };
  const dust = mean(STRUCTURE["dust"]!);
  const lava = mean(STRUCTURE["blocky lava"]!);
  assert.ok(dust < 15, `dust ${dust}`);
  assert.ok(lava > dust + 10, `lava ${lava} vs dust ${dust}`);
});

test("the airless regolith's pits are as shallow as small craters are, so a low sun leaves few of them black", () => {
  const kind = STRUCTURE["pitted regolith"]!;
  let lo = Infinity;
  let hi = -Infinity;
  for (let j = 0; j < 128; j++)
    for (let i = 0; i < 128; i++) {
      const h = structureHeight(kind, i / 128, j / 128);
      (lo = Math.min(lo, h)), (hi = Math.max(hi, h));
    }
  assert.ok(Math.abs(STRUCTURES[kind]!.relief - (hi - lo)) < 0.004, `its relief is its heights' true range, ${(hi - lo).toFixed(4)}`);
  kitPicture(kind);
  const horizon = kitHorizon(kind)!;
  const dark = (sun_deg: number) => horizon.reduce((n, h) => n + ((h / 255) * 90 > sun_deg ? 1 : 0), 0) / horizon.length;
  assert.ok(dark(29) < 0.02, `under a sun 29 degrees up ${(100 * dark(29)).toFixed(1)}% lies in shadow (it was 10%)`);
  assert.ok(dark(5) > 0.2, "and a grazing sun still picks its pits out");
});

test("the span of the reflectance's numbers holds every structure's, and nothing the sum divides by reaches nought", () => {
  const { least, most } = reflectanceSpan();
  const t = reflectanceTable();
  for (let i = 0; i < t.length; i += 12) for (let c = 0; c < 8; c++) assert.ok(t[i + c]! >= least[c]! && t[i + c]! <= most[c]!, `row ${i / 12}, number ${c}`);
  for (const c of [1, 4, 6]) assert.ok(least[c]! > 0.01, `number ${c}: ${least[c]}`);
});
