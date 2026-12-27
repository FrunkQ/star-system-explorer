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

## Checks

- `packages/renderer/test/part-form.test.ts`: the shared cases; every shipped form well made, in surfaces the library has, within
  9,000 triangles and about its part's length; stretching keeps metres; wing faces; the ground view's meshes; letters.
- Textures a pixel on a craft: 3 of 16 (`tests/ui/texture-room/check.mjs`).
- Two rounds of two fresh critics on a turn round the Apollo ship. Both rounds: "obviously computer made", awe 2 and 3, then 3 and 3,
  interest 4 and 3, then 4 and 4. Both praised the proportions, probe, bell and the crinkled glint. Named by both and fixed: the
  silver paint was flat (it was metal through and through, so the sun hardly lit it); the capsule's shine was a smooth smear; the
  world's edge in it was ragged. The rest was the stand-in world behind, which the app does not use.

## Figures

No mass, thrust or volume changed for a look. Parts whose drawn cabin and stated volume disagree are listed by
`python3 -I scripts/spaceflight/forms.py --volumes`. Two want a look: the lunar module's ascent stage says 31.0 m3 and holds 7.5
(its figure came from a plain drum round it), and the Progress's cargo part says 6.6 and holds 13.9.

## Owed

Frost on cold tanks at the pad (with the launch pad thread), leg splay on the LK, the remaining launchers' stages, probe bodies
beyond Voyager and Hubble.
