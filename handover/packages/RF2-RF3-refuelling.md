# RF2 and RF3: where a ship can refuel, and ships that refuel themselves

Thread "Show where resources and fuel are", 1 Jan 2027. Steps 4 and 5 of https://claude.ai/artifact/ANR9Psu8nokkHPhLJDk433; step 1 to 3 are `RF1-resources-on-worlds.md`.

## Asked for

Alex, 1 Jan 2027, 14:27 UTC: "knowing where you canrefeul as your fuel matches their respurce. And being able to replenish supplies on ships on autopilot". 16:54 UTC:
yes to all five steps. 19:15 UTC: one master element list, "just adding data to that"; the kinds and fuels here only point at base-reference's rows.
19:16 UTC: "Will ships just plot their supply runs now and do their job refuelling as needed?" So a ship also tops up at any stop where it can, unasked.

## RF2: where can it refuel

- A ship's fuels are split into what they are made of (base-reference's mixes) and matched to what each world holds, by the ways the ship has gear for:
  skim a giant, crack ice or water, scoop an air, make methane or oxygen from carbon dioxide and water. The ways and their balanced reactions are pack data
  (`nav.voyage.refuel.kinds.*.makes`); what a feed yields is the block `sse.composition.made_from`. Several ways may fill one ship (Titan: methane scooped, oxygen from ice).
- `read_inventory` with `ship` answers for every world `refuel {answer: yes|some|unknown|no, words, most_kg, full_kg, most_by_fuel_kg}`. The trip planner reads the same
  sources (`NavBody.sources`), so its old guess (ten Earth masses to skim, ice past the snow line) is left only for belts and fixtures.
- On a ship's card: "Where can it refuel?", the worlds under how it would do it, those not known, and a press that lights them (`light_refuel`).

## RF3: refuel and resupply on a route

- A stop may say `do: "refuel"` (cannot: the ship stays and says why) or `"refuel_if_can"` (cannot: it goes on without), with `amount_t` for less than full tanks.
  `can_fly` carries it, so the tanks are right for every later leg.
- Filling takes `refuel_days`. At the end of them the log has a refuel stop, the tanks are full, each store aboard made of something the world gives (water, oxygen) is back to the most it
  has held, and the world's `resource.<kind>.extracted` is up by what was used. Hydrogen and oxygen from one water count that water once. A flight called off gives all of it back.
- `fly` starts a ship with what its tanks hold by then, where the record says. Before, every tick of a route began with full tanks.
- Why a ship cannot go on is kept as `orders.stuck` and said on its card.
- A program that only flies standing orders needs no seat and no template: `orders.ship_role` naming it is enough, so any ship a GM has made can have orders.
  `base-ship-roles` is in the app's own stack.
- A round that repeats leaves from where the ship is. Before, its first trip always started at its last stop, so a ship told to go round jumped there first.
- On a ship's card: Standing orders (this was RO3): stops, days, must refuel, top up where it can, go round again, start, stop after this trip.

## Gaps or ice (after the coordinator's note, 20:05 UTC)

Phobos and Deimos were offered as ice. Cause: `water_share` read any small world lighter than rock as part ice. Gaps make a world light too. New block `sse.surface.void_share`: the most of a world that
could be empty gaps, from the weight at its middle. Where rock with that many gaps is light enough by itself, the density says nothing of ice: the surface is bare rock, and its water is "not known", not none.
No world is named. Amalthea, Janus, Mimas, Enceladus, Ceres and Europa read as before (test `a_hollow_heap_of_rock_is_not_read_as_ice`).

## Left, known

- The planner here goes only between worlds round the star. Moons, where most fuel is, came next: `RF4-rounds-to-moons.md`.
- Nothing aboard is used up as days pass (life support days are read, not spent), so stores fall only when something takes from them.
- Food is never made. A store with no unit of mass is left alone.
- What has been taken from a world lowers its amounts on the card, and not yet what a ship is told it can take there; it would matter only on a tiny body.
- Deuterium and helium have no resource kind, so taking them is not counted against a world.
- A jump drive's fuel counts for the answer, and is not put in its tank by a stop.
- Two ships at one world: if the earlier plan is called off after the later one was made, the later total is not recounted.
- A ship does not choose where to go, or make a detour for fuel: that is ship roles that pick (RO4), with the economy in 4.1.
- Deimos's mass in base-sol (2.4e15 kg, NSSDC) is well above the lighter, later figure (density about 1480 kg/m³, Ramsley and Head 2021). Not changed here; the ice reading is right at both.
- `small_shape`, which draws a small body's lump, still reads a light body as rock and ice (fudge row SB-density-makeup): it has no gaps to give it at a given mass and size. It feeds no resource.

Checks: see the pull request. Kernel tests `a_ship_refuels_where_a_world_holds_what_it_burns`, `a_route_refuels_and_resupplies_out_of_the_world_it_stops_at`;
browser test `tests/ui/resources.e2e.mjs`; pictures `sse4/handover-screens/RF3-screens/`.
