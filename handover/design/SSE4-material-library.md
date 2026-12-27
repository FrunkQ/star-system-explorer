# One material and texture library (YD9)

Package YD9 of the Shipyard design (`handover/design/SSE4-parts-yard-design.md` section 10, accepted by Alex 8 Dec 2026,
"YEs to all"). One library in the renderer for every built thing: ships, stations, the ship builder, and later
structures, megastructures and skins. Code: `packages/renderer/src/materials/`.

## Words

- **Texture**: only our procedural patterns ("simple, efficient, compact, fast"), including a maker's own, which are bounded
  recipes and never shader code.
- **Decal**: anything uploaded (a picture). Not in this package.
- **Material**: every surface property a modern GPU gives, plus up to four texture layers.

## Records

`sse.texture/1` (`texture-recipe.ts`): at most 16 steps. Pieces: cells, stripes (band or ramp), rings, dots, bricks, hexes,
noise. Joins: mix, mask, multiply, bend, repeat. Every step may take seed, lo/hi and invert; a join reads earlier steps
only. Sizes are metres, from 1 mm to 100 km, so a pattern keeps its real size on any part. `textureStats` gives the
mean and finest feature, which the GPU uses to fold far detail to its mean (no shimmer, no mipmaps needed).

`sse.material/1` (`material.ts`): base (another material, chain up to 6, loops stopped), colour (linear), metallic,
roughness, clearcoat, sheen, shimmer (thin-film, with its thickness), brushed (anisotropy), see_through with tint,
thickness and ior, glow with colour, `glow_is` ("light": only when the part is lit or working; "always") and `rooms_m`
(the glow is lit rooms this wide, high and deep seen through it: `rooms.ts`), and up to
four layers {texture, scale, strength, drives colour/relief/rough/metal/glow/cut, tint, relief_m}.

`coating` is the only field that may feed physics (heat sums read it; the renderer never does). Looks never change a
figure: a material without a coating changes nothing in the kernel.

Shared cases: `tests/formats/sse.texture-1.json`, `tests/formats/sse.material-1.json`.

## Where they live

Pack keys `built_textures` and `built_materials` (pack-contents rows: by_id, physics false, read by screens, group
"looks"). Base set in `packs/base-ships` (16 textures, 24 materials, no coatings). A build may carry its own in
`BuildRecipe.looks`; a later pack's record of the same id wins (one `Library` over many sources).

Skins name a library material per surface; the style's albedo, roughness and metalness override it, and the skin's
panel size, patchiness and wear become a panels layer and a grime layer (`skinMaterial`), or, on a material laid in
plates, the size and variety of its plating.

## Plating (YD12a)

`plating` {panel_m, vary, seam_m, kind plate/blanket/foil} on a material lays it in panels no two quite alike (`plating.ts`): each its
own tone, shine and lean, seams and fixings round it, on some a hatch, a vent or a cap, and paint worn to metal at the edges. It
is worked out per pixel from one hash, on the processor and the GPU alike, and uses no texture. What a pixel cannot show
fades by its own size, so panels still tell at film distance after their seams are gone. The craft's name seeds it.

A livery's `wear` (0 new to 1 battered) and `fittings` set a hull's state (`hullIs`); the Shipyard's Paint tab writes `wear`. A real
craft (flown by 2025) is drawn as new and is given no fittings. WebGL2 leaves out the finest unevenness and the knocks.

`dress.ts` is the one place a build's skin, paint and livery become materials, for the Shipyard and for craft in space.

## GPU

`gpu-material.ts` builds one `MeshPhysicalNodeMaterial` per resolved material (shared and cached), from the same
recipe code the processor runs (the `Ops` backend of `ladder-noise.ts`, extended with div and fwidth). Edges are
antialiased with fwidth; relief is a procedural height with a Mikkelsen bump, so no tangents or texture files.
Phones (WebGL2) take plain transparency for see-through and a slight tint for shimmer. Highlight and heat glow go
through `addGlow` on an own copy of the material. The lighting thread's lamps plug in through `extraLight` (agreed
with "Build one lighting system for all").

Texture coordinates are metres on every mesh: ship and station meshes at panel 1 m, builder parts through `metreUVs`.

## Texturizer

`texturizer.ts`: eight families (plating, hull tiles, grown, woven, crystal, corroded, circuit, cloth) and a few
sliders (size, regularity, contrast, relief, wear, spread, scatter) write a bounded recipe; the settings ride in its
`why` so the maker can reopen it. In the builder's Paint tab: "Make a texture", "Use on <part>".

## Left for other packages

- Decals (uploaded pictures, placements Spot, Mirror, Repeat along, Band, Cover): design 10.4.
- Skins over a skeleton (YD12), the form mesher with screen-size detail (YD10), the shape studio (YD11), dock point
  editing, aero hulls (YD15).
- "Restyle the defaults" needs default forms or looks on the base parts.
- Coating rows for heat sums: ship sums thread.
- The lander still uses its own materials; megastructures and cities are not drawn yet; LT3 wires `extraLight`.
- A Rust reader of `sse.material/1` and `sse.texture/1` (only the TS side reads them now; the cases are shared).
