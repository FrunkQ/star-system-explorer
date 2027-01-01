# R4: belts and comet clouds on the one collapse engine, and comets that come by themselves

Thread "Seed comets in new star systems", 1 Jan 2027. Alex: generate comets "from the denser areas of the Oort cloud... perhaps created
from a known event, like a star passing"; belts are "a probability cloud until you click on one, name it, and it becomes real, and then it
becomes a mineable destination like any other asteroid. And we can do the same with comets."

## Done

- **Picking one makes it real.** A body of a belt, disc or far cloud is an address, `<cloud>/obj:<k>`, worked out from the seed
  (`sse-small`, as before). Naming it (`rename`), keeping it (`keep_thing`) or setting anything on it (`set_authored`) keeps it as a Thing on the new level
  row `small-body` (`packs/base-small-bodies/levels.json`): radius, mass, makeup, ices, spin and orbit, a body of its system. Its mass is claimed
  from its cloud in units of 100,000 tonnes; `belt_members` says what is taken and what is left. Undo withdraws it and the mass goes back.
  Nothing is stored before that.
- **Comets come by themselves.** `comets_near` {system, at_s, ahead_s, most}: those inside where their ice wakes or due soon, each an address in its
  cloud, `<cloud>/obj:new@<stretch>.<class>.<n>`, so the same one on every device and in any order of asking. Three supplies, all blocks
  (`scripts/build-comet-blocks.py`) in the flow `sse.base.comet-supply`, which a person can open and change:
  - *new*: the galaxy's pull and passing stars against how near a comet must come before the system's own giants take it;
  - *caught*: the share of those its heaviest planet keeps;
  - *handed*: what its outermost giant shakes out of its scattered disc, less as the disc runs out.
- **Passing stars** are the galaxy's own (`Events::encounters`), 30 million years back to 3 million on. One can be written by hand, or in
  place of one of the galaxy's: an authored Thing `<system>/pass:@<slug>`, level `passing-star`. A close one brings a shower that dies away.
- **On screen**: comets near the star stand in the scene with its bodies, so the chart, the 3D view and True draw them, and `comet_light` lights them.
  A belt's card lists its largest bodies with Name; the far cloud's card also lists its comets and the stars that passed, which can be changed or added.
  Only the game master is told of bodies nobody has named.

## Against the Sun

| A century, within 3.3 AU, over 1 km | Supply | Seen |
|---|---|---|
| New | 46 from a cloud of 100 billion | a few a year over all sizes, about half this over 1 km |
| Short-period, there at once | about 250 | about 300 within 2.5 AU (the number `handed` is set by this) |
| One million years after a star passes at 0.08 light years | 756 new | a shower, 17 times the quiet rate |

Generated systems: Sun-like ones with giants get a few new ones a century within 2 AU; ones with no giant hardly any short-period ones.

## Traps

- Everything goes round all that is inside its orbit (`orbits_at`): a comet of a close pair goes round both stars. Its period must use the same mass
  or it is in the wrong place after one turn.
- A heavy giant close in would hand in millions a century if its disc never ran out. The supply falls as time to the 7/3 once it has (Malyshkin and
  Tremaine 1999: what is left is stuck beside resonances and falls as about time to the 4/3).
- A comet's orbit can be 25,000 AU. Nothing out of a cloud stretches the chart or the 3D frame (`isCloudBody`).
- A comet is dated from its visit to the star nearest in time: a far phase loses too much in the writing.
- Dates are whole seconds (`arrivals.rs`): a date today as a floating number is only good to 64 seconds.
- A giant close to its star catches only comets that cross its own path; asking it to catch those beyond gave orbits with negative eccentricity.
- A comet round one star of a wide double is lit from where that star is, not from the middle of the pair (`comet.rs::places`).
- The rate of each supply is worked out once per 32,000 years and the galaxy's share once per 1,000, or every date asked for costs seconds.
- `tests/golden/time.json`: only the manifest line moves (the fingerprint of the physics pack); re-bless it after every merge of main that brings new blocks.

## Owed

- The dust between worlds from these comets; comets under a kilometre; a comet's orbit changed by the giants after it has come (fudges COMETS-*).
- Ring members and moons' own swarms have `belt_members` but no card.
