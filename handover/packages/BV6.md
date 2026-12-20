# BV6: giants by computed envelope depth, not a fork

Track BV (`status/body-view.md`). Thread "Make small bodies and giants one body record", 20 Dec 2026.

## What was there

- **One rule, two readings.** `sse_surface::deep_envelope(share, mass_earth, density)` was called by
  adoption with the density of the *solid* radius (`body.solid_radius` where on record) and by the tide
  lock with the density of `body.radius`, so the same row could be a giant to one and not the other
  whenever its envelope share was missing.
- **Weather chose by the label.** The banded-giant weather pipeline (bands, jets, giants' storms) ran when
  the circulation's regime label read "banded-giant" (`rules.rs`, `synoptic.rs`, `formations.rs`, the
  kernel's `weather` op). That label is the first matching rule of an editable pack table, which says of
  itself "the physics never reads it".
- Label halves beside the computed flag: `ice_ground`, `weathering` and the resolved system's ground rows
  asked `deep_envelope || kind == "cloud-deck"`; NAV's entry check used the surface label for "giant".

## What BV6 does

- **The rule lives on the body view**, `sse_core::body::deep_envelope(row)` and `BodyView::deep_envelope()`:
  the envelope share when stated, else over 10 Earth masses with a *bulk* density (`body.radius`) under
  2,500 kg/m3. Adoption and the tide lock both read it; the surface crate's copy is deleted.
- **Weather chooses by depth.** `sse_weather::giants::is_giant(c)` is `!c.solid_surface` (which climate
  builds from the body's `deep_envelope`); `Prepared::no_ground` carries it to every fork. The label is
  still worked out and shown; nothing chooses by it.
- The label halves go where the computed flag is in scope (`ice_ground`, `weathering`, the ground rows,
  NAV's entry air).

## Behaviour that changed on purpose

None on the shipped packs: every shipped giant is both deep and labelled banded-giant. A pack that drops or
reorders the "banded-giant" rule no longer turns a giant's weather into a rocky world's.

## Goldens

None move.

## Checks

- `envelope_depth_is_read_off_the_row` (sse-core): Jupiter by its bulk density, a dense 12 Earth-mass world
  not, the share deciding both ways, and a giant with a core radius on record still a giant.
- `a_giant_is_chosen_by_its_depth_not_its_label` (sse-weather): Jupiter under a pack with no banded-giant
  rule has the same weather as under the base pack, with its cyclone rings. Seen red with the label check put
  back (no storms at all).

## Left

- The surface's own regime kind ("cloud-deck") is still forked on in `cover`, `named`, `survey`, `frames`
  and `climate::land_extra`, where only the envelope is in scope. It is the first rule of the surface pack
  (reading `deep_envelope`), so it agrees on the shipped pack.
- Weather still reads the "airless" label (Knudsen number over 1) to skip weather in an exosphere.
