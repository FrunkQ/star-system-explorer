# CR11: a catalogued moon has days and nights

Found while clearing the reference check's list, placed by the coordinator on 26 Dec 2026.

- **The fault.** The climate asked a world's address whether it was a moon: an address ending in `body` was taken for a
  planet. A catalogue's moons end in `body` too (`body:301` is the Moon), so a moon locked to its planet was given one
  endless day facing the star.
- **The rule now** (`sse-surface`, `climate::conditions`): a world has an endless day when it is locked and its own orbit is
  round the star. `star_au` is set only on a world that goes round a planet, so the orbit itself says which it is.
- **The same question in the ice ages** (`sse-kernel`, `orbit_inputs_from`): a catalogued moon was given a planet's slow
  orbit changes, and counted as a neighbour pulling on the planets. It asks the orbit now too.
- **Check:** `a_locked_moon_still_turns_to_its_star`: the Moon at `u:sol/sys:0/body:301` has a day of 708.7 hours, and the
  same world locked close to a small star has no end to its day.
- No saved answer moved: none of them reads the climate of a catalogued, locked moon.
