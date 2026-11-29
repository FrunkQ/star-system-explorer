# CM5 part 1: burns draw the tanks they name

Track CM. Design: `handover/design/SSE4-compound-ships-design.md` sections 5.2 (a burn records which tanks it drew), 5.4 (the check) and 13. Built 29 Nov 2026 by the thread "Build the 3D ship builder from the mock-up", after CM3 part 1 (PR 790). The seam with the ship flight thread (PR 768) was agreed 29 Nov: the tanks list is optional on the flight log, so old logs, the pack's logs and the area goldens read as before.

## What changed

- The flight log's `Burn` (`crates/sse-nav/src/flightlog.rs`) gains `tanks: [{tank, t}]`, left out when empty. A tank is the log's own construct or one mounted with it (an address, or a bare key for a sibling, as split and join take).
- `log_flight` with a Burn that names tanks (`crates/sse-kernel/src/budgets.rs`, `check_burn` and `take_burn`) checks before anything is written:
  - each tank other than the log's own construct is reached across mounts that all carry a `propellant` line at the burn's second (the CM3 path rule);
  - each tank has a kept `fuel.propellant_t` of at least what is drawn from it, two draws on one tank counted together;
  - no draw is more than its construct's whole mass;
  - no later write of a level or a mass would undo it (date order);
  - the draws add to the burn's `propellant_t`, when it gives one.
- Then the entry is written, each tank's level falls on the record, and its `construct.mass_kg` falls by the same mass in one `construct.burn` event on the universe chronicle (`sse_trigger::budget::spend_mass`): the propellant leaves as exhaust. The response gains `drawn` (the record changes) and `burn_event`, both left out for a burn with no tanks.
- A burn that names no tanks is logged exactly as before and draws nothing.

## The check (CM4)

Burns now come from a second number stream, so the other rules' history is the same as before: a quarter of steps log a burn on one ship, from its own tanks and, when it is mounted, its carrier's (each kind made at least 3 times a seed). At every event and half a minute after, the fleet's mass plus every burn's propellant so far equals the start to the kilogram, and the kept levels plus the burned propellant equal the start to the kilogram, with no tank below zero (design 5.4, in full).

## Seen red

- Line check off for burns: `a_burn_cannot_draw_past_a_mount_with_no_line_or_more_than_it_says` fails.
- Mass not lowered: `a_burn_draws_the_tanks_it_names_and_its_mass_leaves_as_exhaust` fails, and CM4 fails with "burned 223 kg (223 kg made)".
- Level not lowered: CM4 fails with "with 0.223 t burned they should hold 399.777 t".

## Not yet

- The staging sum (design 6.5), so a stack's delta-v drops each stage as it empties: CM5 part 2. It is the rocket equation over a sequence. Today `dv_m_s` is Rust in `sse-nav` (`ShipNav::dv_m_s`); as an Equation block in base-physics it would move the core golden, so that choice goes to the coordinator first.
- `fuel.jump_t` draws (a burn spends reaction mass only).

## Goldens and gates

- Area `compound-budgets` gains two lines: a burn drawing the depot across the line and the tanker's own tanks, and a burn refused at the nose mount with no lines. No other golden moves, the core one included; no pack changes, so the time golden's manifest stays as it is.
- No new op: `log_flight` is already declared for TP4 and in the perf chunks.
