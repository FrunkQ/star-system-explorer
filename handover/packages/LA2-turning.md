# LA2: a craft that falls on its side turns upright on its engines

Before: the turn took a set 6 s, was over as the engines lit, and cost nothing. Now the engines light first and swing it, as
a real Starship's do.

- **How long** (`landing.rs` `turn_time`, block `sse.flight.turn_over`): from how hard the craft is to turn end over end with
  what is still aboard (`Figures::end_over_end`: each part a solid cylinder, `sse.ship.solid_gyration`, joined by
  `sse.ship.pair_inertia`), how far its engines are from the middle of its mass, and how far they swivel. An engine part may
  say `swivel_deg` (Raptor 15, the vacuum one fixed); one that does not takes base-ships' 7.
- **The flight** (`descent.rs` `fly`): it lights higher by what it falls while turning, pushes along its own length as hard as
  it weighs, from across the wind round to where the guidance would push, and the air has less of it to push on as it goes
  (`sse.flight.turned_so_far`). The propellant is counted.
- **Stated figures**: a design that states its landing figures keeps them, but its turn's length is its parts' where they say.
- **The film**: `flipTurn` starts at ignition and follows the same swing.

Starship V3 from its parts: 4.3 s; the webcasts show about five (watched, unverified). Nothing was tuned to it.

Left out (fudge F-LA1-from-parts): flaps, thrusters, the air's push on the turning hull, liquid moving in the tanks.

The turn is flown with the engines lit first, so a Starship that lands on Mars now burns 3 to 4 t more, about 4%. The Starship to Mars pack (0.1.4)
carries that: 58 t for a ship, 40 for the crew's, 53 for the Mars-only ship and 100 for the fourth Starship. No step needs another tanker.
