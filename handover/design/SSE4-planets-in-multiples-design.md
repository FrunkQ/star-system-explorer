# Planets in systems of several stars (BX6)

Short design, 4 Dec 2026, thread "Grow planets round companion stars". It carries out Alex's rulings 2 and 4 of
26 Nov 2026 (`handover/status/binaries.md`): formation runs once round each star (each disc cut by the other) and once
round a close pair; the planets are combined, not averaged; the stable-orbit edge (Holman and Wiegert 1999) keeps the
survivors and trims belts, scattered disc and comet cloud; a cloud round the whole system lies outside about three
separations. Ruling 3 (any number of stars as nested pairs) sets the shape: one recursive mechanism, no special case
for the companion.

## Before
Only star 0 formed worlds. A companion cut the primary's disc at a third of closest approach; a pair under 2 AU (a
fixed line) had one disc round both. No world was trimmed by a companion's pull.

## The mechanism (`crates/sse-formation/src/multiple.rs`)
1. **One young disc per system.** Its share of the stars' mass and its radius are drawn once (`disc::disc_draws`), as
   for a lone star. Gas is shared down the tree, never made twice.
2. **Down the tree of pairs** (`hierarchy::from_chain`; a node is a star or a pair of nodes):
   - at a pair, the gas outside its cavity (2.5 separations, Artymowicz and Lubow 1994) stays as a disc round both;
     the similarity profile puts exp(-r / rc) of it outside r. The fixed 2 AU line is gone: a 0.2 AU pair keeps
     nearly all its gas round both, a 300 AU pair almost none. Under a thousandth of the gas, no disc round the pair;
   - the rest is shared between the two sides by mass;
   - at a star, what reaches it is its own disc, cut by every pair above it: a third of closest approach for equal
     stars (Artymowicz and Lubow), scaled across mass ratios by the Roche lobe (Eggleton 1983), so the lighter star's
     disc is the smaller. Its radius shrinks to a third of the cut, as before.
3. **Lasting orbits** for each disc from every pair above it and its own pair: widest round one star (Holman and
   Wiegert eq. 3), nearest round both (eq. 4), from the `sse.stability.binary_limit_*` blocks the stability card uses,
   so an edit to those blocks reaches formation too.
4. **The same stages for every disc** (`pipeline::run`): growth, the violent phase and the leftovers. When the
   violent phase settles, worlds outside the lasting range are thrown out as rogues (ledgers closed: mass, energy and
   angular momentum go to the rogues), and belts there are scattered out. Clouds are cut to the range; the comet
   cloud is the main disc's, from three widest separations out; the other discs' comet clouds are dropped.
5. **Where worlds live.** The main disc (most gas) keeps the system's namespace, so a lone star and the primary of a
   wide pair keep their addresses. Another star's worlds are `<star>/body:<i>`; another disc round a pair is
   `<system>/pair:<k>/body:<i>`. A world's star is its disc's host (`SystemRun::host_index`); a disc round a pair
   writes its worlds round the pair's heaviest star, as V3 import does.

## Downstream
- Adoption writes a companion's worlds with `parent` and `orbit.host` = that star.
- Early life, climate and surfaces use each world's own star's life line and light, with the other stars' light
  added (`sse-surface` `bodies_of`; the facts path in `adopt.rs` walks up to the world's star).
- Clouds round a companion carry `host` in `resolved_system`; the chart hangs them on that star. The formation
  preview draws each world round its own star.

## Left for BX6b
- Ageing runs round the primary only, so a companion's worlds stay at their formed orbits (fudge register row).
- Small bodies (`sse-kernel` `small.rs`, dust) read the main disc's leftovers only.
- "Watch it form" (the replay) and the formation screen's tracks follow the main disc only; Make a system says how
  many worlds the companions grew.
- Quadruples and more: the mechanism takes any tree, but the star stage draws at most three stars in a chain.
  Real surveys put about 3 percent of systems at four or more (Tokovinin 2014); a 2+2 draw is a small follow-on in
  `stars.rs`.
- The discs never feel each other (no streams across the cavity, no preferential feeding of the lighter star).
