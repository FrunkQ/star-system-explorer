// The material and texture library (YD9, the Yard design 10.3 and 10.4). Checks: the shared format cases for
// materials and textures (tests/formats/), every shipped material and texture reads and names only what exists, every
// style's skin surface names a library material, textures are worked out in real metres (a layer's scale moves the
// repeat, a stretched builder part keeps its plates' size), values stay 0 to 1 and are the same every time, the
// texturizer writes valid bounded recipes and reads its settings back, paint keeps or replaces a surface as it says,
// and every shipped material builds a GPU material on both WebGPU and the phones' WebGL2.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { checkMaterial, resolveMaterial, type Material } from "../src/materials/material.ts";
import { checkTexture, MAX_STEPS, NUM_T, textureStats, textureValue, type TextureRecipe } from "../src/materials/texture-recipe.ts";
import { Library, paintedMaterial, readLooks, skinMaterial, swatch } from "../src/materials/library.ts";
import { FAMILIES, settingsOf, surprise, texturize, texturizedLayers, type TexturizerSettings } from "../src/materials/texturizer.ts";
import { materialMaker } from "../src/materials/gpu-material.ts";
import { placeBuild, type BuildRecipe } from "../src/ship-build.ts";
import { partShapes } from "../src/builder-shapes.ts";
import type { PartsPalette } from "../../ui-contract/src/index.ts";

const json = (p: string) => JSON.parse(readFileSync(new URL(p, import.meta.url), "utf8"));
const SHIPS = json("../../../packs/base-ships/pack.json").provides.other;
const PALETTE = json("../../../packs/base-parts/pack.json").provides.other.palette as PartsPalette;
const LIB = new Library(readLooks(SHIPS));

type Cases = { base: Record<string, unknown>; cases: { name: string; set: Record<string, unknown>; ok?: boolean; error?: string }[] };
function runCases(file: string, check: (r: unknown) => string[]) {
  const c = json(file) as Cases;
  for (const k of c.cases) {
    const r: Record<string, unknown> = structuredClone(c.base);
    for (const [f, v] of Object.entries(k.set)) v === null ? delete r[f] : (r[f] = v);
    const why = check(r);
    if (k.ok) assert.deepEqual(why, [], `${file}: ${k.name}`);
    else assert.ok(why.some((w) => w.includes(k.error!)), `${file}: ${k.name}: wanted "${k.error}", got ${JSON.stringify(why)}`);
  }
}

test("the shared format cases for materials and textures", () => {
  runCases("../../../tests/formats/sse.material-1.json", checkMaterial);
  runCases("../../../tests/formats/sse.texture-1.json", checkTexture);
});

test("every shipped material and texture reads, and names only what the library holds", () => {
  assert.deepEqual(LIB.refused, []);
  assert.ok(LIB.textures.length >= 15, "the shipped textures of design 10.4");
  assert.ok(LIB.materials.length >= 20);
  for (const m of LIB.materials) assert.deepEqual(LIB.checkRefs(m), [], m.id);
  // Ids in a base pack are bare (pack contract section 2).
  for (const x of [...LIB.materials, ...LIB.textures]) assert.ok(!x.id.includes("."), `${x.id} is bare`);
  // Nothing shipped claims a coating row: the rows are not on the data sheet yet, and a look never fakes a fact.
  for (const m of LIB.materials) assert.equal(m.coating, undefined, `${m.id} names no coating yet`);
});

test("every style's skin surface names a library material", () => {
  const skins = [...Object.values(SHIPS.ship_styles as Record<string, { skin: { surfaces: Record<string, { material?: string }> } }>).map((s) => s.skin), SHIPS.station_skin];
  for (const skin of skins) for (const [name, look] of Object.entries(skin.surfaces as Record<string, { material?: string }>)) assert.ok(look.material && LIB.material(look.material), `${name}: ${look.material}`);
});

test("a texture's value is 0 to 1, the same every time, and moves with the point", () => {
  for (const t of LIB.textures) {
    const seen = new Set<number>();
    for (let i = 0; i < 400; i++) {
      const x = (i * 0.731) % 7.3;
      const y = (i * 0.377) % 5.1;
      const v = textureValue(NUM_T, t, x, y);
      assert.ok(v >= -1e-9 && v <= 1 + 1e-9, `${t.id} at ${x},${y}: ${v}`);
      assert.equal(textureValue(NUM_T, t, x, y), v);
      seen.add(Math.round(v * 100));
    }
    assert.ok(seen.size > 2, `${t.id} is a pattern, not a flat value`);
    const st = textureStats(t);
    assert.ok(st.mean > 0 && st.mean < 1 && st.finest_m > 0 && st.finest_m <= st.largest_m, `${t.id} stats ${JSON.stringify(st)}`);
  }
});

test("textures are worked out in real metres: panels repeat every metre, and a layer's scale moves the repeat", () => {
  const panels = LIB.texture("panels")!;
  // Points on the same spot of different plates have the same edge value (shade aside: compare the seams' place).
  const edge: TextureRecipe = { id: "e", steps: [{ ...panels.steps[0]!, out: "edge" } as TextureRecipe["steps"][number]] };
  for (const x of [0.13, 0.5, 0.77]) {
    assert.ok(Math.abs(textureValue(NUM_T, edge, x, 0.4) - textureValue(NUM_T, edge, x + 3, 0.4 + 2)) < 1e-9);
    // At scale 2 the same pattern is twice as big.
    assert.ok(Math.abs(textureValue(NUM_T, edge, x / 2, 0.2) - textureValue(NUM_T, edge, x, 0.4)) < 1e-9);
  }
  // The seam is at whole metres.
  assert.ok(textureValue(NUM_T, edge, 1.0, 0.5) < 0.2 && textureValue(NUM_T, edge, 1.5, 0.5) > 0.9);
});

test("a builder part carries texture coordinates in metres, so a stretched part keeps its plates' size", () => {
  const span = (part: string, length_m?: number) => {
    const r: BuildRecipe = { format: "sse.build/1", name: "one", parts: [{ key: "a", part, ...(length_m ? { length_m } : {}) }] };
    const { placed } = placeBuild(r, PALETTE);
    const g = partShapes(placed[0]!, 24)[0]!.geometry;
    const uv = g.getAttribute("uv");
    const pos = g.getAttribute("position");
    const nor = g.getAttribute("normal");
    // Along a round part's straight side, u is the distance along it in metres (from wherever its own plating starts).
    let dlo = Infinity;
    let dhi = -Infinity;
    let lo = Infinity;
    let hi = -Infinity;
    for (let i = 0; i < uv.count; i++) {
      if (Math.abs(nor.getX(i)) >= 0.01) continue;
      dlo = Math.min(dlo, uv.getX(i) - pos.getX(i));
      dhi = Math.max(dhi, uv.getX(i) - pos.getX(i));
      lo = Math.min(lo, uv.getX(i));
      hi = Math.max(hi, uv.getX(i));
    }
    return { along: hi - lo, worst: dhi - dlo };
  };
  const tank = PALETTE.parts.find((p) => p.kind === "tank" && p.scale.stretch)!;
  const a = span(tank.id);
  const b = span(tank.id, tank.shape.length_m * 2);
  assert.ok(a.worst < 1e-4 && b.worst < 1e-4, `u strays from metres by ${Math.max(a.worst, b.worst)}`);
  // Stretched to twice the length, the side spans about twice the metres (the ends keep their size).
  assert.ok(b.along > a.along + 0.8 * tank.shape.length_m, `along ${a.along} then ${b.along}`);
});

test("a skin surface is its library material with the style's colour, panels at its size and shaded by its patchiness", () => {
  const skin = SHIPS.ship_styles.spine.skin;
  const m = skinMaterial(LIB, "skin.hull", skin.surfaces.hull, skin);
  const r = LIB.resolve(m);
  assert.deepEqual(r.colour, skin.surfaces.hull.albedo);
  assert.equal(r.sheen, LIB.resolve(skin.surfaces.hull.material).sheen, "keeps the blanket's sheen");
  assert.equal(r.plating!.kind, "blanket");
  assert.ok(r.plating!.panel_m > skin.panel_m / 2 && r.plating!.panel_m < skin.panel_m, "plates cut round the skin's size");
  assert.equal(r.layers.length, 0, "no grime: a hull is less than perfect, not dirty");
  // A colour paint covers cloth, so it is painted plate at the surface's own panel size; a library finish replaces the surface.
  const red = LIB.resolve(paintedMaterial(LIB, m, "#C8402A"));
  assert.equal(red.plating!.kind, "plate");
  assert.equal(red.plating!.panel_m, r.plating!.panel_m);
  assert.equal(red.sheen, 0);
  // Paint on painted metal keeps its finish.
  const plate = { id: "x", base: "armour-plate" };
  assert.equal(LIB.resolve(paintedMaterial(LIB, plate, "#C8402A")).roughness, LIB.resolve(plate).roughness);
  assert.ok(red.colour[0] > red.colour[1] * 3);
  assert.equal(LIB.resolve(paintedMaterial(LIB, m, "foil-gold")).id, "foil-gold");
  assert.equal(paintedMaterial(LIB, m, "no-such-finish"), m);
});

test("a material starts from its base and changes only what it says, however deep", () => {
  const find = (id: string) => ({ a: { id: "a", roughness: 0.9, colour: [0.1, 0.2, 0.3] }, b: { id: "b", base: "a", metallic: 1 } } as Record<string, Material>)[id];
  const r = resolveMaterial({ id: "c", base: "b", roughness: 0.2 }, find);
  assert.deepEqual([r.colour, r.metallic, r.roughness], [[0.1, 0.2, 0.3], 1, 0.2]);
  // A loop in bases ends.
  const loop = (id: string) => ({ x: { id: "x", base: "y" }, y: { id: "y", base: "x" } } as Record<string, Material>)[id];
  assert.equal(resolveMaterial({ id: "z", base: "x" }, loop).id, "z");
});

test("the texturizer writes valid bounded recipes, the same for the same settings, and reads its settings back", () => {
  for (const family of FAMILIES)
    for (const regularity of [0, 1])
      for (const size_m of [0.01, 1, 500]) {
        const s: TexturizerSettings = { family, size_m, regularity, contrast: 0.6, relief: 0.4, wear: 0.3, spread: 0.7, seed: 288 };
        const t = texturize(s, "own-texture-1");
        assert.deepEqual(checkTexture(t), [], `${family} ${regularity} ${size_m}`);
        assert.ok(t.steps.length <= MAX_STEPS);
        assert.deepEqual(texturize(s, "own-texture-1"), t);
        assert.deepEqual(settingsOf(t), s);
        for (const l of texturizedLayers(s, t.id)) assert.deepEqual(checkMaterial({ id: "m", layers: [l] }), [], `${family} layer`);
        // It is a pattern: some spread of values over a few repeats.
        const vals = Array.from({ length: 200 }, (_, i) => textureValue(NUM_T, t, ((i * 0.618) % 4) * size_m, ((i * 0.414) % 3) * size_m));
        assert.ok(Math.max(...vals) - Math.min(...vals) > 0.15, `${family} at ${size_m} m shows a pattern`);
      }
  assert.deepEqual(surprise(42), surprise(42));
  assert.notDeepEqual(surprise(42), surprise(43));
  assert.deepEqual(checkTexture(texturize(surprise(7), "s")), []);
});

test("a swatch draws a material flat, sRGB bytes, tinted where its texture says", () => {
  const px = 16;
  const a = swatch(LIB, "hazard-stripes", px, 2);
  assert.equal(a.length, px * px * 4);
  let dark = 0;
  let yellow = 0;
  for (let i = 0; i < px * px; i++) a[4 * i]! < 40 ? dark++ : a[4 * i]! > 150 && a[4 * i + 2]! < 80 && yellow++;
  assert.ok(dark > px && yellow > px, `two colours: ${dark} dark, ${yellow} yellow`);
});

test("every shipped material builds a GPU material, on WebGPU and on phones' WebGL2", () => {
  for (const backend of ["webgpu", "webgl2"] as const) {
    const mk = materialMaker(LIB, { backend });
    for (const m of LIB.materials) {
      const lm = mk.make(m.id);
      assert.ok(lm.material.colorNode && lm.material.emissiveNode, `${backend} ${m.id}`);
      // Same look, same material (a ship is a handful of draw calls).
      assert.equal(mk.make(m.id), lm);
    }
    const glass = mk.make("glass-clear").material;
    if (backend === "webgl2") assert.ok(glass.transparent && glass.opacity < 1 && glass.transmission === 0, "phones: plain transparency");
    else assert.ok(glass.transmission > 0 && !glass.transparent, "WebGPU: real see-through");
    const pearl = mk.make("pearl").material;
    assert.equal(pearl.iridescence > 0, backend === "webgpu", "shimmer on WebGPU, a tint on phones");
    assert.equal(mk.make("grille").material.alphaTest, 0.5, "the mesh is cut out");
    // An own material is never shared.
    const own = mk.make("paint-white", { own: true });
    assert.notEqual(own, mk.make("paint-white"));
    mk.release(own);
    mk.dispose();
  }
});

test("a material held in a screen's reactive state (a proxy) resolves like a plain one", () => {
  // The builder keeps a build's own looks in Svelte state; structuredClone refuses those proxies (found 8 Dec in the browser).
  const wrap = <T extends object>(o: T): T => new Proxy(o, {});
  const own: Material = wrap({ id: "own", colour: wrap([0.5, 0.4, 0.3]) as [number, number, number], layers: [wrap({ texture: "panels", drives: wrap(["colour", "relief"]) as never })] });
  const r = resolveMaterial(own, () => undefined);
  assert.deepEqual(r.colour, [0.5, 0.4, 0.3]);
  assert.deepEqual(r.layers[0]!.drives, ["colour", "relief"]);
});
