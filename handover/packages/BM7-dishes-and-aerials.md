# BM7: dishes, aerials and listening posts

Thread "Build a procedural base maker", 27 Dec 2026. Follows PR 1386 (BM3, BM5, BM6, UR8).

Alex, 27 Dec 12:46: "bases. antenaats , dishes, comms panels . we need them in most bases. science sites more. surveillance/spy sites LOADS".
Coordinator's reading: use the Shipyard's own parts first; who a base talks to, how far off and what it listens for set the number and size.

## Built

- The kernel's `base_sums` takes `links` and answers with one line for each: how many dishes, how wide, what they carry and how far they reach.
  It works them out with two blocks that were there and unused, `sse.ship.dish_gain` and `sse.ship.link_rate`, by finding the narrowest dish that
  will do, so an edited block changes what is built. A dish wider than anyone would build is shared out between several that work as one. "The rest
  of its system" is as far off as the world's own star says, so a post at Jupiter needs far more than one at Venus.
- The jobs are data (`base_design.radio.links`): ships overhead, the rest of the system, sending home what instruments see, faint old probes,
  small radios aboard whatever passes, and ships' own radio anywhere in the system. A purpose lists its own; the rest have the first two.
- A new purpose, "Listening post", on high ground: 16 people on Mars have 22 dishes, 8 masts, 5 flat arrays and 4 radomes. Research has
  more than an outpost, an outpost has 2 dishes, a mast and a flat array.
- Four new parts, since the Shipyard's dish has no stand and looks only straight up: `aerial-dish` (turns on a pedestal), `aerial-mast`, `aerial-panels`,
  `aerial-radome`. In orbit and round an asteroid the Shipyard's own `dish` is used, in pairs down the boom; afloat they stand on top of the envelope.
- `Piece.aimed`: a round body, or a bowl, about any line. With it every dish on any ship's hull is now drawn as a bowl that faces out from the hull; it
  was drawn before as a cone that faced the bow.
- Dishes are sized things (`isSized`): a plan changed by hand keeps them where they stood.
- The Chart style on the ground drew what is built, and the lander, as solid shapes in ink with no names ("Build space centres for every pack" took them for
  missing). They are now paper inside with ink along every edge (`chartMaterials`, `outline` in `ground-built.ts`), and each has its name over it while the
  HUD's Names are on (`built-names.ts`): a base first, then what belongs to it by what it adds to the base's own name, none laid over another.

## Checks

- Kernel: `a_bases_dishes_answer_to_what_they_must_reach`, and `a_listening_post_farther_out_needs_more_dishes` on the real system.
- `base-aerials.test.ts`: counts and widths as asked, everything clear of everything, arrays look one way, booms clear of panels, feet in the skin of a
  balloon, every face wound outward. `base-maker.e2e.mjs` lays a listening post out on Mars.

## Not done

- Air takes nothing from a signal (fudge BM7-aerials). The watts sent are inside the comms room's load, not counted by link.
- Dishes do not turn to follow anything.
- Seen in the cloud's software pictures only; True on the PC is still to come.

## Joined with GD2 (27 Dec 2026)

- `craft-in-orbit.e2e` read 1.25 s after four steps of a quarter. The cause was in picture time, not the test: a frame asked of the screen before `hold()` came after `step(0)` on a slow page, so the next step carried the time before the hold as well. `hold()` now takes such frames over at once (`picture-time.ts`, with a test).
