# MG1b: how a star with a structure round it looks from other systems

Thread "Bring SSE3's megastructures into SSE4", 30 Dec 2026. Alex, 29 Dec: "These just chnage the apparent magnidute and type of star - so maybe
needs an optional "appears as" for distant observers until unhiddden by gm". Builds on SV5 (`SV5-told-instead.md`).

**Goes to main only after each audience has its own copy of the campaign (SV8 step 2).** Before that a player's screen works from the game
master's record, and the dimmed star would give a hidden structure away.

## Built

- **What gets out.** A structure all round a star keeps its share of the light and lets out its heat; several stand one outside another. The
  shares and the warmth come from the structure's own flow, so its size, settings and blocks all count. A closed shell is a warm point with the
  star's power still there, never simply gone (`crates/sse-kernel/src/afar.rs`, `Afar` in `crates/sse-cosmos/src/stars.rs`).
- **One place.** It is laid on where a star is picked up for any distant view (`star_engines::lay_on`), and the sky and the local star map read
  it. The star's own card and its worlds are untouched: their light is worked where it falls.
- **`star.seen_from_afar`** (`{luminosity_w?, temperature_k?}`) says a look outright, over what is worked out. As a cover it is "appears as".
- **The card** of a structure round a star, for the game master (`FromAfar.svelte`): how the star really looks, what players see, and on Edit
  "Make it appear as something else". The cover ends by itself when players come to know the structure.

## Checks

`afar_tests.rs` (warmth and magnitudes against sums done outside the code, at two sizes), `star-from-afar.test.ts`, and the last part of
`megastructures.e2e.mjs`. Fudge row MG1-far-light-undimmed closed; MG1-far-warmth-carried and MG1-far-latest opened.
