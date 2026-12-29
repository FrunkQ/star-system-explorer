# HC12: nothing on a craft hangs loose, and nothing covers a window (29 Dec 2026)

Thread "Make Apollo and historic craft look real". 4K stills on the RTX 4070 showed a piece of skin over the lunar module's side
window, and leg struts on the For All Mankind moon lander (LSAM) that stopped short of its hull. Both were kinds of fault, not single
ones, so every craft was measured for them.

## Causes and fixes

- **A window under the skin.** A flat side of a hull between two sections of other proportions is slightly twisted. Drawn as two
  triangles, its middle bulged 2 cm in front of the glass. `part-form.ts` (`twisted`) now draws such a side in strips when something
  stands on it. Hoops round a many-sided hull bend at its corners; before, they cut through the skin between them. Small single
  rings and dishes have enough sides to look round.
- **Pieces hanging in space.** A part's radius is what it takes up, and its drawn hull is often narrower. Whatever was laid out to the
  radius stopped short. Handrails have posts (`handrail` in `form_kit.py`), solar wings start inside the hull, and `leg` in
  `forms_fam.py` is told how wide the hull is drawn where its struts end.
- **Lunar module:** the legs reach their pads, four stray rods are gone, the aerials stand on the roof and the ascent engine has a mount.
- **LSAM:** a tunnel from the airlock to the cabin, arms for the cargo frames, thrusters that open outwards, each window on one flat side.
- **Apollo's four-dish aerial** was drawn back to front, its arm pointing into space. It hangs from the stern now, dishes looking aft.
- Also Vostok's gas bottles, Hubble's door (hinged on the tube), Orion's engine, the lunar rover's fenders and the landing shuttle's windows.
- **Black dashes on foil in shade.** Metal mirrors the world beside it, and that reflection stopped within a few degrees of the
  world's edge, so each crease was either lit or black. `mirrored` in `materials/gpu-material.ts` now fades by the roughness
  itself (GGX's leanings summed across a straight edge), twice as wide in angle since a bounce turns twice as far as the surface.

Looks only: no mass, thrust, volume or size changed. Packs: spaceflight-parts 0.1.5, for-all-mankind-parts 0.1.3.

## Checks

`packages/renderer/test/craft-joined.test.ts`, both seen to fail on the models as they were:

- every named craft, drawn whole, is one piece (cells of 3 cm or 1/200 of its reach). Six known exceptions are listed in the test.
- from outside each window on a many-sided hull, the glass is met before the hull.

The plain stand-ins for small satellites (`craft-d...`) and the bases are not in the first check.

Pictures from the app, over the Earth: project files `sse4/handover-screens/HC12-screens/`. `craft-in-place.mjs` can now put a
lander into orbit. A craft round a moon can be shown too since AT5.

## What the PC's second stills showed (29 Dec)

The window, struts and thrusters were right. Four faults were left, all mended:

- **The Earth's air over parts of a craft**, blue and see-through past a hard line. A craft is drawn a few near planes away, not
  where it is: 44 km out for one 110 km up, and the air's shell starts 25 km below. `nearUnderAir` (`space-built.ts`) brings the
  near plane in so a craft always ends short of the air; it is asked wherever craft are drawn with a world.
- **Foil in shade was still dashed.** Film is crumpled at every size, so a crease now spreads its reflection by its own lean.
  The copper tanks' blocks in half shade were the same fault.
- **Rods through the lander engine's bell** (`small_bell`) started inside its skin. For-all-mankind-parts 0.1.4.

After the merge `scripts/check.sh` stopped at `build-base-parts.py`: the clip-on braced leg borrowed `leg` from `forms_fam.py`,
which now asks how wide the hull is. The clip-on leg fits any hull, so it has its own few lines there again; the pack comes out
the same, byte for byte. The online checks don't run that script, so run `check.sh` after changing a shape helper too.

## Owed

- The same stills on the PC once more, with the sun on the lunar module's front windows and flag.
- The hatch ring's inner edge shows small facets close up.
- The LK's landing frame and BOR-4's fin, which have no shape of their own yet.
