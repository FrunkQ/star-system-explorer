# MG1b: how a star with a structure round it looks from other systems

Thread "Bring SSE3's megastructures into SSE4", 30 Dec 2026. Alex, 29 Dec: "These just chnage the apparent magnidute and type of star - so maybe
needs an optional "appears as" for distant observers until unhiddden by gm". Builds on SV5 (`SV5-told-instead.md`).

Players' own copies of the campaign (SV8) came first: before them a player's screen worked from the game master's record, and the dimmed star
would have given a hidden structure away.

## Built

- **What gets out.** A structure all round a star keeps its share of the light and lets out its heat; several stand one outside another. The
  shares and the warmth come from the structure's own flow, so its size, settings and blocks all count. A closed shell is a warm point with the
  star's power still there, never simply gone (`crates/sse-kernel/src/afar.rs`, `Afar` in `crates/sse-cosmos/src/stars.rs`).
- **One place.** It is laid on where a star is picked up for any distant view (`star_engines::lay_on`), and the sky and the local star map read
  it. The star's own card and its worlds are untouched: their light is worked where it falls.
- **`star.seen_from_afar`** (`{luminosity_w?, temperature_k?}`) says a look outright, over what is worked out. As a cover it is "appears as".
- **The card** of a structure round a star, for the game master (`FromAfar.svelte`): how the star really looks, what players see, and on Edit
  "Make it appear as something else". The cover ends by itself when players come to know the structure.

- **On a player's machine** nothing is filtered: their copy lacks the structure, so their own kernel draws the star undimmed. A cover goes as
  the plain fact it is told as. The star's place among the stars and its pin go with a known system (`copy.rs`, `seats_among_the_stars`).

## Checks

`a_players_sky_does_not_give_a_hidden_shell_away` makes the copy, opens it in a second kernel and reads the star map there: hidden, covered, shown.

`afar_tests.rs` (warmth and magnitudes against sums done outside the code, at two sizes), `star-from-afar.test.ts`, and the last part of
`megastructures.e2e.mjs`. Fudge row MG1-far-light-undimmed closed; MG1-far-warmth-carried and MG1-far-latest opened.

## Honest limit

A cover on `star.seen_from_afar` is a fact with that name on a player's machine. It says how the star looks from afar and nothing of why, but
an ordinary star has no such fact, so a player who reads their browser's data can tell the game master set its look.
