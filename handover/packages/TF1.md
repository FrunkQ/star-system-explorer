# TF1: burst jets and the cone rule

Thread "Flash supernovae on large maps", 29 Nov 2026. Rulings: decisions row 2026-11-29-transient-flashes, points 6 and 10.

## What changed

- `EventParams::grb_jet_half_angle_deg` (5 degrees; pack `base-cosmology` events, serde default for older packs) and `grb_beaming_fraction()` = 1 - cos(half angle), about 1 in 263: the share of directions the two opposite jets cover.
- `GalaxyEvent::jet_axis`: bursts carry a unit axis drawn from their own key (draw slots 5 and 6 of the burst stream; slots 0 to 4 unchanged), isotropic. Star spins in a galaxy point every way, so the axis does not follow the disc's spin (Alex suggested galactic spin; told 29 Nov 12:21).
- `GalaxyEvent::aimed_at(params, point)`: inside either jet.
- `expected_column` draws every burst: the envelope's `grb_per_gyr` is the lethal rate (bursts whose jets reach a site), so the count is that over the beaming fraction. The envelope and the green band are unchanged.
- `exposure` keeps a burst only when its jet points at the site; the hit's words say so.

## Checks

- `g6_event_rates_follow_the_rings`: the columns' rate times the beaming fraction matches the envelope (0.428 against 0.421 per Gyr at the Sun now); the columns hold more than 100 times the lethal rate.
- `g6_burst_jets_point_every_way_and_pick_their_hits` (new): 8,543 axes are unit and isotropic (no lean to z); the cone edges at the half-angle, both ways, none without jets; 24 sites over 4 Gyr get 51 hits against 60.7 expected (absolute, 4 sigma). Run with the cone test removed: 15,510 hits, red.
- Golden `tests/golden/galaxy-events.json` re-blessed on purpose: the ink-a-merger site's burst hits 3 to 2 (before and after), digests and chronicle head follow. Rates unchanged; which bursts hit changes.

## Left

- One angle for every burst: fudge TF-jet-angle. Figures unverified until the paper search reopens on 1 Dec 2026 (Frail et al. 2001).
- Kilonovae (short bursts) carry no jets yet.
- A collapsar's own supernova is not also listed as a core-collapse event (the burst stream is separate; its count is about a thousandth of the core-collapse rate).
