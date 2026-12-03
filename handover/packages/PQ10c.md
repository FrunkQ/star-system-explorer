# PQ10c: radiation paints the faces of locked moons (first part)

Track PQ. Design `handover/design/SSE4-dirty-ice-and-coloured-frosts-design.md` sections 4.3 and 4.5 rule 1. Builder
thread "Build dirty ice and coloured frosts", 3 Dec 2026, in one PR with PQ10a. Reads the plasma ledger (PL2, PR 930).

## What changed

- `sse-kernel/src/radiation.rs` reads each moon's particles from the field stage's `moon_ground` (PL2): belt
  electrons and hot ions arriving, as globe, trailing-hemisphere and leading-hemisphere means after a moon's own
  shield, and cold disc ions landing on the trailing face. Hot ions stop within microns, so all their energy stays
  in the top 0.5 kg/m²; of the electrons' energy the layer keeps the share the belt's own spectrum puts through that
  column (`sse_field::energy_bands`). PQ10a's own electron-only sum (`sse_atoms::belts::layer_power`) is removed.
- `sse.surface.apex_share` (new block): energy at a point of a locked moon, A + B cos θ from the trailing apex with
  A = (T + L)/2 and B = T − L (so the two hemisphere means come back), and the sulphur share of the cold ions landing
  as max(cos θ, 0). A moon that turns gets the globe mean everywhere.
- `TopLayer::with_plasma` and `TopLayer::at_place(t, cos θ)`: each sample of open airless ice on a locked moon reads
  its own energy, so the red-then-dark chain runs harder on the trailing face. Survey options gain `plasma` (part of
  the Orbit atlas cache key). The surface record's `radiation` gains the trailing and leading power and the cold
  ions; `top_layer` gains `trailing` and `leading` faces for a locked moon.
- The frame: a locked moon has +x toward its planet and +z its pole (the frame the pictures draw it in, P10b), so on
  a prograde orbit the trailing apex is +y.

## What it does not do yet

- **Io's sulphur is worked out but not drawn.** Drawn as grains of yellow alpha sulphur (the sheet's only sulphur
  row) it turned Ganymede and Callisto yellow, 0.31 at 450 nm. Implanted sulphur sits in the ice as sulphur chains
  and hydrated sulphuric acid, and sputtering strips the layer fastest where the plasma strikes; neither is on the
  sheet or modelled. Fudge row `pq10c-sulphur-not-drawn`. A pack that names a `sulphur` material draws it (test
  `the_plasma_paints_the_trailing_face`).
- Salt on Europa's young ground, the bleach, Lyman-alpha, ultraviolet and cosmic rays: not built.
- So Europa's faces differ only by the red residue from its snow's organics: small, and of the right sign.

## Gates

- `top_layer_tests`: the trailing face takes more energy and sulphur and is darker and redder; with even energy and
  no sulphur the faces are alike; a moon that turns is the same everywhere; ice with no carbon stays neutral at any
  dose; the base pack draws no sulphur and still reddens the trailing face more.
- `sol_tests::top_layer_colours_icy_ground`: Europa's trailing face is darker and redder than its leading face, and
  a table of both faces is printed.

## Fudge rows

`pq10c-sulphur-not-drawn`, `pq10c-apex-profile`, `pq10c-ion-mix`, `pq10c-locked-frame`; `pq10a-belts-electrons`
rewritten for the plasma ledger.
