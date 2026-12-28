# HC10: historic craft with real shapes and surfaces

Thread "Make Apollo and historic craft look real", 27 Dec 2026. Alex, that day: "all the apollo ones looks more realistic... make
them look real". Built on YD12a (hulls less perfect); merges after it.

## Done

- `sse.form/1`, first cut (the Yard design 10.2): a part's own shape as data in its `form` slot. Up to eight bodies (hull of
  stations, panel, lattice, ring, dish; mirrored, arrayed) and eight details (band, rib, window, letters, patches). Code:
  `packages/renderer/src/part-form.ts`, `block-letters.ts`; shared cases: `tests/formats/sse.form-1.json`. A part without a form
  draws as before; any pack may use one. A form is looks only: no figure reads it.
- About 110 parts carry one, written by `scripts/spaceflight/forms.py` (Apollo, Saturn), `forms_flown.py` (Shuttle, Vostok, Mercury,
  Gemini, Soyuz, Dragon, Orion, Falcon 9, Voyager, Hubble, the ISS) and `forms_families.py` (Progress, Shenzhou, TKS, Mir and
  Tiangong modules, Skylab, Cygnus, HTV, ATV, Starliner, Agena, every plain solar wing). Never edit the pack by hand.
- References are NASA photographs, public domain, listed as `SOURCES` in those files and named in each form's `why`. Those with
  no photograph checked say "estimated".
- Surfaces are recipes in the one library (`packs/base-ships`): five textures (crumple, stringers, ring-welds, film-strips,
  slack-sheet) and the films, foams, blankets and paints that use them. No picture files.
- Metal reflects its world: a disc as wide and as bright as the world is from there (`surround`, gpu-material.ts), by the pixel's own
  metal and roughness. A far world adds nothing to be seen; with no world near a craft looks as it did.
- The ground view draws the same forms and materials (`BuiltModel.formed`), with the star's glint, the sky and the ground in the metal.
- Shape faults put right: the Saturn V's stage lengths and bell sizes, the Shuttle's fuselage, engines and pods, one Mercury in place
  of three stacked pieces, Voyager and Hubble by hand, Cygnus's round arrays; wings flat across the axis (ATV, Skylab's telescope)
  now lie so in space too, and a pair of wings shows the same face.
- `scripts/trailer/craft.mjs` draws any rocket or station by its id, standing if asked, with a stand-in world behind.

## Not in this cut of 10.2

Twist and repeat units, dock points and fittings as details, three levels of detail (a form is drawn at one: about 4,000 triangles
a part, 7,000 at most, over the design's 4,000), Wireframe drawn from stations, volume and area read from stations, the cutaway of
a formed cabin. Added beside it: a hull's own `outline`, `letters`, `patches`, and `flat` for wings.

## Shaped parts on a hull, and the Saturn V's payload

- A shaped part clipped to a hull now turns with its clock, its own top (+z) facing out (`builder-shapes.ts`). Before, Dragon 2's engine mouths floated beside it.
- For the climb (launch pad thread): `saturn-v-apollo` carries Apollo as `cargo_t` 47.6 (Apollo 11: 28.8 command and service module, 15.1 lander, 1.8 adapter, 2.0 instrument unit; its parts carry no mass), and `lets_go` on the interstage ring (26 s after the second stage lights) and the escape tower (32 s).

## The For All Mankind ships

Alex, 27 Dec: "the ship improver needs to go over the for all mankind pack with similar detail".

- `scripts/for-all-mankind/forms_fam.py` gives 161 of the parts pack's 165 parts a form; `dress()` in its `build_craft.py` copies a
  borrowed part under an id of the pack's own to do it. Not dressed: the bases' rooms (they share the app's room kit), the dome, the
  elevator's anchor and the hand-made rock (it goes when Goldilocks is a generated asteroid). The pack is 785 KB, was 300 KB.
- Checked against main part by part: every one of the show's ships, stations and bases has the masses, thrusts, sizes and places it
  had. The five real rockets it borrows (both Saturn Vs, the Saturn IB, the Shuttle, Energia with Buran) changed with this package's
  sourced sizes.
- Sea Dragon's stages and engines have forms too (`forms_flown.py`), so it is dressed in the spaceflight pack as well.
- Lettering and patches are lifted over any hoop they cross (`hoopsBetween`, `part-form.ts`): the ribs cut names in half.

## Seen beside their world in the app

- **No historic craft was drawn in orbit in True.** The orbit view read the packs' palettes and not the parts packs hold in files of
  their own, so "See it in orbit" on an Apollo did nothing. `everyPart` (`assembly.ts`) is now the one list of parts a view draws from;
  the ground view uses it too. A test checks every craft of the spaceflight pack finds all its parts.
- `scripts/trailer/craft-in-place.mjs` photographs craft in the built app, over the app's own world, air and light. Use it for any
  picture somebody is shown (Alex, 27 Dec: "not noticing an atmo haze on earth": the stand-in of `craft.mjs` has none).
- The app gives up going beside a craft whose model takes over ten seconds to build, and says nothing.

## Faults seen in 4K stills on the PC, mended

- Hoops ran across windows on some thirty parts, and a round skin came through flat glass: a hoop now stops at a window's frame and
  the glass stands off by the skin's bulge (`part-form.ts`, with a test). Lettering lies on the patches under it.
- The lunar module's flag and sign were behind its corner bays, its windows on a fold, its roof shaded by the wrong normals.
- The fan pack's landing legs had two braces ending in the air: `leg` now says how far down the hull reaches.
- `film-silver` was all metal and went black off the glint: 0.78 metal, roughness 0.27. The Shuttle's windscreen surround is painted
  on the skin, not laid over it.
- Left: the amber film speckles where it is seen nearly edge on. Alex's PC has the stills in `HC10-screens\pc\stills-4k` (before these).

## Docking ports

Apollo (block II), the lunar module and its ascent stage, every Soyuz with an orbital module and Progress each carry a docking part of
their own (`docking` in `build_craft.py`: look `port`, a people line), so the attach card finds the door by itself. `berth.ts`
measures a part that has a form as it is drawn: Apollo and the lunar module now meet ring to ring with the probe down the tunnel;
by the plain shapes they stood 0.34 m apart. The parts carry no mass of their own. The lunar module's ring had been drawn 0.55 m off
its thrust line; it is on it now.

## Bare stainless steel

`steel-bare` in `packs/base-ships`: ring welds every 1.8 m, slack sheet between them, for Starship (its thread's packs) and any other
unpainted steel hull. Fully metal it was black wherever it did not catch the Sun; at 0.72 metal it is lit as rolled sheet is and still
mirrors the world. In space only: the landing film's hulls are matt until that thread adds a glint there.

## Checks

- Two fresh critics on twelve of the For All Mankind ships: "obviously computer made", awe 3 and 3, interest 5 and 5. Named by both
  and fixed: Sojourner's sails were blank sheets (seams and tapes), Mars-94's and Kosmos 1's tanks hung on nothing (frames and
  straps), a bare disc for a nose shield, names behind equipment or under a band. Both put the world behind first: it is the
  stand-in the picture tool draws, not the app's.

- `packages/renderer/test/part-form.test.ts`: the shared cases; every shipped form well made, in surfaces the library has, within
  9,000 triangles and about its part's length; stretching keeps metres; wing faces; the ground view's meshes; letters.
- Textures a pixel on a craft: 3 of 16 (`tests/ui/texture-room/check.mjs`).
- Two rounds of two fresh critics on a turn round the Apollo ship. Both rounds: "obviously computer made", awe 2 and 3, then 3 and 3,
  interest 4 and 3, then 4 and 4. Both praised the proportions, probe, bell and the crinkled glint. Named by both and fixed: the
  silver paint was flat (it was metal through and through, so the sun hardly lit it); the capsule's shine was a smooth smear; the
  world's edge in it was ragged. The rest was the stand-in world behind, which the app does not use.

## Cost on the RTX 4070

WebGPU, one craft alone, ms a frame, two rounds each, before the shapes (c1c4ad28) to after (53de6c89). At 1080p, whole or filling the
view, all are 3.1 to 4.0 before and after, and the rounds differ by up to 0.8, so nothing shows. Filling 3840x2160: Saturn V 6.2 to
3.9, Apollo 7.0 to 6.1, lunar module 11.1 to 5.0 (mostly its shaded side), Shuttle 5.2 to 4.6, ISS 5.1 to 5.1, Phoenix 7.3 to 7.0,
LSAM 11.0 to 7.1, Unity 6.0 to 3.8, Sojourner 1 4.5 to 6.9 (its sails now fill most of the picture). The shapes changed, so the two do
not cover the same pixels. Not yet timed with YD12a's hulls merged.

## Figures

No mass, thrust or volume changed for a look. Volumes worked out from a shape follow it: Buran's is 738 m3, was 807, on its
sourced length. Parts whose drawn cabin and stated volume disagree are listed by
`python3 -I scripts/spaceflight/forms.py --volumes`. Two want a look: the lunar module's ascent stage says 31.0 m3 and holds 7.5
(its figure came from a plain drum round it), and the Progress's cargo part says 6.6 and holds 13.9.

## Owed

Frost on cold tanks at the pad (with the launch pad thread), leg splay on the LK, the remaining launchers' stages, probe bodies
beyond Voyager and Hubble. The For All Mankind bases' rooms.

Crew Dragon has no door yet: its nose is drawn shut, and the ring is under it. The Shuttle's docking port stood in its hold, which is
drawn shut too. Almaz, and the other ends and sides of the stations, still go by "Nose" and "Stern".

## After the join (28 Dec 2026)

- A `docking-ring` part on Starliner, Orion, Shenzhou, Skylab, Salyut and Tiangong 1; the ISS's mating adapters and Mir's docking module
  are doors where they stand.
- `sc-engine` parts say `cooled`. Glowing: Apollo's main engine (its extension "was cooled by radiation", Smithsonian A19780061002), the
  lunar module's descent engine (a very thin bare columbium extension, enginehistory.org), the R-4D (radiation-cooled, apolloartifacts.com).
  Dark: the ascent engine (lined to its mouth, NASA NTRS) and SuperDraco (fuel round its chamber, SpaceX). No source was found for the
  two Soyuz engines, Vostok's, the LK's or Draco: they take the app's own rule, that an engine which burns its fuel keeps its bell cool.
- `craft.mjs` drew no turning section (it gave no running time): the Bradford's crew pods were missing from its stills, never from the app.
