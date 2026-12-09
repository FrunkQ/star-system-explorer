# YD18: stores, running parts and named lines

Track YD (Shipyard), design `handover/design/SSE4-parts-yard-design.md` section 18.4 fixes 1 to 4 and 19.2 point 5,
accepted by Alex 9 Dec 2026 (13B). Built on YD17a (reactant mixes, PR 1110): a burner's `mix` and `carries`, and
`sse_nav::mix::lines`.

## Format (`sse.part/1`, crates/sse-nav/src/part.rs)

- **Kinds** `drive` and `store`, labels only. A `store` is summed as a tank.
- **`holds`** `{of, kg?, keep?}`: what a store holds (a sheet row or mix id), by mass where the part fixes it (else its
  room at the held thing's density, as a tank always was), and **`keep`** `{power_w, loss_per_day, unpowered_loss_per_day?,
  all_at_once?, why?}`. Boil-off of cold propellant and an antimatter trap are this one record with different numbers.
- **`runs_on`** (at most 8) `{mix, kg_s, draw_w?, heat_w?, when, why?}`, `when` one of always, thrust, ftl, on_call: any
  part may draw on a store as it runs (engines, reactors, life support, an FTL projector).
- **Named lines**: a point's line may be `propellant:<id>`; a bare `propellant` carries whatever its store holds. The
  app's `clips` joins a named line to a bare one or the same name, and the joint carries the name.
- Nine shared cases in `tests/formats/sse.part-1.json`, seen red with `ftl` taken out of `WHEN`.

## Sums (crates/sse-nav/src/build.rs `totals`, read by `ship_sums`)

- A tank or store holds the build's `fuel` choice, else its part's `holds.of`, else the build's first fuel. Its load is
  `holds.kg` or the room at density. `held_kg` totals by id; `keep_w` adds the keeping power.
- `running`: each `runs_on` with what the stores hold of it and its endurance (held over the rate).
- Checklist lines (`gaps`): **`no_store`** names a part and the row it needs (an engine's mix and carried mass line by
  line, or what a part runs on) when no store holds that row or the whole mix; a one-line mix held (a tank of
  `hydrogen`) holds its row (h2). **`keep_power`** when the stores need more power than the build makes.
- Routing along the mounts' named lines waits for the pick and place (YD12): for now any store in the build reaches
  every part. Heat left over is recorded per running part; holding it against the radiators is YD15.
- No existing ship's sums or gaps changed (every example and area golden); only the parts-yard area's kind-list
  refusal line moved (it names `drive` and `store`).

## Test

`ship_sums_tests::stores_keep_their_load_running_parts_last_and_missing_stores_are_named`: a 30 kg antimatter trap
kept by 20 MW and a projector drawing 10 mg/s under FTL (34.7 days), a hydrolox engine naming its missing h2 and o2
stores, the keeping power line, and hydrogen plus o2 tanks feeding the same engine with no line.

## check_part, from the Expanse pack's first set (9 Dec)

- A burner that throws only its mix now gives the balances `fuel_j_per_kg` from the sheet's ideal for that mix
  (`sse_nav::mix::ideal_in`), so the energy books run for a mix no base-tech advance covers (methane and oxygen).
  One that also `carries` reaction mass gets an `unchecked` line: the energy per kilogram thrown depends on a ratio it
  does not state, so it should state `fuel_j_per_kg`.
- A part nothing judges (no mark reads a figure, no balance runs) reads **unjudged**, not real.
- Test `part_check_tests::the_mix_feeds_the_energy_books_and_a_part_nothing_reads_is_unjudged`, seen red with the mix's
  energy taken out. No area golden moved.
