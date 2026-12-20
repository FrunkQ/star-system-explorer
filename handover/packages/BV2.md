# BV2: a grown world's stored facts are the truth

Track BV (`status/body-view.md`). Thread "Build the one body view", 20 Dec 2026.

## The fault

`adopt::worlds_at` built a grown system's worlds from the formation run alone (`sse_surface::bodies_of(run)`), so
`set_authored` on a grown world's `body.mass` or `body.radius` changed the stored fact and nothing worked out from
it: climate, ground, gravity and everything downstream stayed as grown. Recorded as proven in `status/one-engine.md`
(the edits-reach requirement) and as row 10 of the block-editing design.

## What BV2 does

`adopt::facts_win`: after the run hands over its worlds, each world's stored facts are compared with what the run
itself wrote at adoption (`run_facts(run)`, the same expression, so the comparison is exact). A fact that differs was
edited, and the edit wins: `body.mass`, `body.solid_radius` (else `body.radius`), `orbit.semi_major_axis` (the orbit
and the climate's distance from its star), `orbit.eccentricity`. A world nobody edited reads exactly as before, to
the bit, so no stored answer moves.

What only formation knows (makeup shares, when the world formed, magma end, mantle water, giant impacts, settled
spin) still comes from the run. BV3 writes those as facts and builds every world through one builder, after which
`facts_win` goes away with the second builder.

## Checks

- `body_view_tests::a_hand_edit_reaches_a_grown_world`: doubling a grown world's mass doubles its ground gravity
  (to 1e-6). Seen RED with `facts_win` taken out (the same 1.49 m/s² before and after).
- Every kernel test and golden unchanged.
