# BV5b: a small body is a body

Track BV (`status/body-view.md`). Thread "Make small bodies and giants one body record", 20 Dec 2026.

## What was there

The architecture review (row 4) found two ways a belt member was not a body like any other:

- **Its temperature had no albedo.** `sse_small::member::resolve` asked the world door
  (`sse_physics::warmth::bare_at_k`) for a black ball (albedo 0) and reported that as the member's
  `temperature_k`, however bright the member turned out to be.
- **The kernel never placed it on its orbit.** The answer carried the drawn mean anomaly; True's
  `small-sample.ts` solved Kepler's equation itself (`placeOnOrbit`) and then asked the kernel a second
  time for an icy member's activity at the distance it had worked out.

## What BV5b does

- **Its own albedo.** The first pass stays a black ball, the warmest it could be, because what its surface
  keeps decides its type and so its albedo (ice is never kept on a guess that it is brighter than it turns
  out). Once its albedo is known, its `temperature_k` is the world door's with its own Bond albedo
  (geometric albedo times the pack's phase integral, as its ices' balance already reads it).
- **The kernel places it.** `sse_small::Orbit::place` runs the block in force,
  `sse.orbit.kepler_position`, on the drawn mean anomaly; every member carries `place`
  (`r_au`, `true_anomaly_deg`, `longitude_deg`). An icy member's activity is worked out there when the ask
  gives no `r_au` (it was perihelion). True reads `place`, asks once per member, and `placeOnOrbit` is gone.

## Behaviour that changed on purpose

- A belt member's reported temperature is a few percent lower: T = T_black (1 - A)^1/4 with its own Bond
  albedo. Its type is unchanged (the type is read on the black-ball pass).
- A `small_body` answer with no `r_au` gives an icy member's activity where it is on its orbit, not at
  perihelion. True asks one question per member instead of two.

## Goldens

`tests/golden/areas/small-bodies.jsonl` moves (temperatures, `place`, an icy member's activity at its
place). `tests/golden/contract.jsonl` carries no small body.

## Checks

- `a_member_is_placed_on_its_orbit` (sse-small): perihelion a(1 - e), aphelion a(1 + e), a quarter period
  on at E = 1.76696 rad, true anomaly 112.339 degrees, r = 2.59745 AU (absolute numbers), anomalies wrap.
- `a_members_temperature_reads_its_own_albedo` (sse-small): forty main-belt members each at the world
  door's temperature with their own Bond albedo, T = T_black (1 - A)^1/4. Seen red with the albedo taken
  back out.
- `tests/ui/system3d-small.test.ts`: one ask per member, none with a screen-made `r_au`.

## Left

- A member's place is where its drawn mean anomaly puts it: it carries no epoch, so it does not yet move
  with the campaign clock.
- Its `facts` still use the resource books' names (`mass_kg`, `radius_m`), not the body row's SI fact names.
