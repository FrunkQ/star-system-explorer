# CM3 part 1: propellant across mounts

Track CM. Design: `handover/design/SSE4-compound-ships-design.md` sections 5.1 to 5.4 and 13 (accepted by Alex 27 Nov 2026). Built 29 Nov 2026 by the thread "Build the snap-together ship builder", after the systems audit (`handover/status/systems-audit-2026-11-29.md`, section 7 item 5) put compound budgets ahead of new content.

## What a construct holds, as built

- `construct.mass_kg` (RS4) is the construct's **whole** mass, propellant included. Every test, the Apollo area case (CSM 28,800 kg) and CM4 already read it so. Design 5.1's table calls it "dry mass"; that row is read here as "the mass, of which the kept level below is propellant".
- How much of it is propellant is the campaign's kept value `fuel.propellant_t` (or `fuel.jump_t`), from the base manifest. A level never set means "full" to the route planner, which knows the ship's wet and dry mass; the kernel does not, so it never guesses one.

## The op

`transfer_propellant {from, to, t, tank?, writer?, reason?, at_s}` (`crates/sse-kernel/src/budgets.rs`, with the universe half in `crates/sse-trigger/src/budget.rs`):

1. The two must be in one compound at that second, and every mount on the way between them must carry a `propellant` line (`budget::line_path`: up from each to where the two chains meet). The answer lists the constructs whose mounts it crossed.
2. Both kept levels must be set, and the source must hold `t` tonnes.
3. The kept levels move on the record (two `record.set` events, writer `gm` by default) and, where both constructs have a `construct.mass_kg`, the same mass moves on the universe chronicle in one `construct.transfer` event. When only one has a mass it is refused, so no kilogram is made or lost; when neither has one only the levels move.
4. A transfer dated before a later write of either mass or either level is refused ("write transfers in date order"), because those later writes are whole values and would silently undo it.

Every refusal names what to do. Release and capture still move nothing (5.3).

## The check (CM4) gains propellant

`conservation_tests.rs`: the fleet now also starts with 400 t of propellant set as kept levels, a third of captures are made without a propellant line, and three in ten steps are transfers (mostly between a construct and its carrier, either way, so most are made; at least 3 per seed asserted). At every event and half a minute after: the kept levels sum to 400 t within a kilogram, and no tank is below zero, besides the fleet's mass to the kilogram as before.

## Seen red

- Line check off: `a_mount_with_no_propellant_line_stops_it` fails.
- Mass not moved: `propellant_crosses_a_propellant_line_and_moves_its_mass` fails.
- Date-order guard off: `it_never_draws_more_than_a_tank_holds_or_a_level_it_cannot_count` fails.
- Only the source's level written: CM4 fails, "at 6480 s the fleet's tanks hold 394.884 t; they started with 400 t".
- Mass leaves and never arrives: CM4 fails, "the fleet holds 2994884 kg; it started with 3000000 kg (5116 kg lost)".

## Not yet (CM3 later, in the status file)

- A merge leaves the merged ship's kept level on the retired hull (CM4 counts retired hulls, and says so). Carrying it over moves the merge's record writes.
- Per-tank levels where a construct has several; tank capacity as a fact, so a fill can be refused when full (today it is not checked); stored energy per store; the power, air and people lines.
- Burns drawing tanks (`{tank, t}` on the flight log's Burn) come with staging, CM5.

## Goldens and gates

- New area `compound-budgets` (`tests/contract/areas/compound-budgets.json`, `tests/golden/areas/compound-budgets.jsonl`): the depot, tanker and ship; a refused transfer before the mount, one across the propellant line, one refused at the nose mount with no lines, one refused for too little, one back, a release and a refused transfer after it. Only this area's golden is new; no other golden moves, the core one included.
- New fixture `tests/fixtures/packs/fuel-tanks.json`: the manifest's two fuel kinds, frozen so the area does not move when the manifest grows.
- The reach gate passes with no new ledger line.
- `transfer_propellant` takes a date, so it is declared in `packs/base-time` (TP4) beside `release_construct`. That moves the manifest hash in `tests/golden/time.json` and nothing else in it; re-blessed on purpose (coordinator, 29 Nov 16:41, routine change).
