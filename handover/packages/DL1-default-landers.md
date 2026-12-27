# DL1: detailed craft as the default landers

Alex, 27 Dec 2026, 18:17: "we have super detailed landing craft defined now - perhaps time to get a fresh model in teh
default views".

## What was built

- **Two defaults, by the air.** `suggestLander` (ui-contract `landing.ts`): the Kittiwake where a world has over 0.1 mbar of
  air, the Turnstone where it has less. The order is as before: the party's ship, then a craft in orbit that can land, then these.
- **Turnstone** (`packs/base-parts`, from `scripts/build-base-parts.py` `open_lander_parts`): a cabin for four on an open frame,
  four round tanks, four hydrogen and oxygen engines, 16 t. Our own shape and name. It lands on the Moon with enough left to
  reach orbit again, and on Mercury, where the plain Moon lander crashed. Figures: fudge row DL1-turnstone.
- **The plain landers are off the list.** The kernel keeps their figures as templates (`capsule` and the rest): the base maker,
  site finding, old recordings and tests ask for them by id. The stock shape is still drawn for a ship whose model cannot be built.
- **Old links open.** A link or postcard naming a craft this campaign does not have lands the suggested one. New links carry the
  design's id.
- **Nothing stands in while it loads.** The plan waits for the designs, and the drawing for the craft's own shape.
- **First view off the bow** (40 degrees) for a craft that lies along the ground, not from behind its tail.
- **Its touchdown words** say "on its feet", not "on its tail".
- **Fewer shaders.** A belly lander's frames and glass share one material, and a cover with no faces is not drawn.

## Time to the first picture (software drawing, no graphics card)

Earth: level. Moon: 25 drawing programs before, 28 now, 1% more shader text. Six paired runs of skip to lander drawn averaged
16.1 s before and 17.8 s now, with single runs 15.3 to 20.0 s; the last two pairs were level. Owed: the same on the PC's card.

## Traps

- The walk test takes the Lander list's last option, so the Kittiwake stays last in the pack's designs.
- `DEFAULT_LANDERS` names designs by id: renaming one in the pack breaks the suggestion (belly-lander.test.ts checks both).
- After `build-base-parts.py`, run `node scripts/build-builtin.mjs packages/kernel-client/wasm`, or the kernel does not know the new parts.

## Checks

All Rust tests, clippy, 2,583 node tests, svelte-check, and the browser tests bug-hunt, surface, run-through, landing-table,
ground-built, surface-map and the walks "land-on-a-world" and "jungle-drop" (screen and phone), all with `SSE_TRUE=off`.
`check.sh` stopped at the Rust laws ledger because this branch is behind main (sse-weather laws main has since removed);
against its own base the ledger is unchanged. Run it whole again after joining main. True on the PC's card is owed.

## What still asks for the plain landers by id (to clear up later)

- `capsule`: `packages/ui-contract/src/base-site.ts` and `land-kinds.ts` and `packages/views/constructs/src/BaseMaker.svelte`
  (whether a site can be landed on), `Surface.svelte` `landerKey` (when no design can be read), `crates/sse-nav/src/scenario.rs`.
- Tests: `sse-nav` `descent_tests.rs` and `ride_tests.rs`, `sse-kernel` `tests.rs`, and recorded landings in the goldens.
- The figures themselves: `packs/base-nav/pack.json`. Once those ask for `DEFAULT_LANDERS`, they and the stock shape can go.

## Not done

- `docs/readme/06-ground.jpg` still shows the plain lander on Mars.
- Mars itself was landed on in the kernel only, not looked at.
