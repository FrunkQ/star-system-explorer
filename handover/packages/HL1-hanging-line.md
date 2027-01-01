# HL1: a line let down into a world's air

Thread "Build Hail Mary's Taumoeba sampling chain", 31 Dec 2026. Follows BM4 (craft afloat) and the ship states of YD19.

Alex, 31 Dec: "Still planning on doing the Project Hail Mary Talmiba gathering chain."; "A bit of a battering like the movie.";
"By this point, Rocky is living with Ryan and nowhere near rockys ship left in stellar orbit after their meeting."

The battering is read as: she shakes from real causes, never by a camera trick. The gusts, the wake and the line's tug are
worked out, and the picture, the readings and the hull's sounds all follow from the same run.

## Built

- Two blocks: `sse.flight.line_in_air` (the push of moving air on a length of line, across it and along it) and
  `sse.flight.line_swing`.
- `crates/sse-nav/src/hang.rs`: how a line hangs behind a ship held up on her engines at a lean (`steady`), then how gusts,
  her wake and the line shake her and it, moment by moment (`shaken`).
- The op `hang_line`: any craft, any world with air, any line. The flight log's `aloft` keeps what she is `held` by.
- A form on the card of any craft whose state lets a kilometre or more down (`HoldRow.svelte`), and a view from three
  places: beside her, on her hull, at the line's end (`held-view.ts`, `HeldPanel.svelte`). A postcard keeps the place, the
  hour and the second (`aloft` on the card).
- A coloured layer that states its level hangs at it when seen from inside the air.
- Craft, and sets of craft, can be put in orbit round a star as they can round a world, gone to there, and sent on a card.
- Hail Mary pack 0.2.7: the state "Sampler let down on its chain", its card, and the seven cards of the two ships moved from
  Adrian to orbit round Tau Ceti.

## Figures, as the form starts

Held at 0.0078 bar with the sampler at 0.03 bar, 4.7 km below her; 399 m/s at a lean of 30 degrees; 200 kN on the chain, 0.16%
of what parts it; 1.37 g felt, jolts up to 0.17 g; the hull at 46% of its limit, give or take 2.3%; gusts of 11 m/s.

## Second round, 31 Dec (after Alex saw the clip)

Alex: "shake is about right"; "Mayeb have teh chain move more? Would it as it gets dragged around. The bucketr at the end does
some strange turns. You would get a bit of chaotic behavious in a 10km line"; "maybe have a high speed travel down teh line -
through cloud layers".

- It does move, and more the farther down: about 15 m a quarter of the way, 30 m half way, 75 m near the end, 175 m at the
  end, whose speed is about 85 m/s (root mean squares, gusts of 10.5 m/s). At 80, 160 and 320 lengths the end moves 150, 176
  and 179 m. The air's push is a drag on how fast the line crosses it, so a wave is carried down at the wind's speed; where
  that is faster than the line's own waves they grow. The views had hidden it: one rides beside her, one with the end.
- The sampler's turns were partly the drawing: it took the direction of the line's last length, told twice a second and eased
  to a stop at each. It is now a ball made fast at its rim, turned by the line's pull (`end_way`), and shapes are told four
  times a second with the speed kept through each. While the line is slack it tumbles freely; that is the sum's.
- A length of line feels the mean of the gusts along it, so swirls shorter than a length cancel.
- "Ride down the line" (`rideDown`, `rideEye`): from beside her to beside the end in 16 s along the line as it lies at each
  moment, its air painted a quarter as fine. Wisps in the layers (`wisps.ts`, `HL1-wisps`) go by at her speed. Under reduced motion it goes straight to the end.
- A chart of the whole line from the side to one scale, with the layers it hangs through, live.
- Left out: her own small throws are not passed down the line, and the wind is the same at every height.

## Third round, 31 Dec: towing in empty space

Alex: "this can be reused with any tethered item? In ddep space (dont stopor it overtakes) or dragged through an atmosphere";
"could be fun for towing aniother ship - very high mass"; "we want general reuasble systems - even better if a few can be used
in examples".

- `tow_line` (kernel) and `tow.rs`: the same line, springs and damping with nothing holding either end. What is told: the
  snatch when the slack runs out, the steady pull (the load's share of her push), what each feels against what it is built
  for, whether the line parts, and after the engines stop, whether and when the load runs into her. `brakes_n` holds it back.
- "Tow something" on the card of any craft in space (`TowRow.svelte`): another craft here or a stated mass. A trial; nothing
  in the campaign changes. Its picture is both craft and the line from the side, to one scale.
- A 100 t tug at 1 MN, 1,000 t behind, 1 km of line with 100 m slack: the snatch is 22 MN at 12 to 192 pieces.
- Left to itself the line is made thick enough (`towThickEnough`): the snatch is held to half of what parts it.
- `shearwater` (base-parts): the drop ship with an air probe on five kilometres of line. The same `hang_line` holds it at Titan
  (5 m/s, 0.13 g, calm) and Jupiter (93 m/s, 2.7 g, gusts of 1.3 m/s, just past her engines at a lean of 15 degrees with a
  10 mm line). Any part of any craft can be let down so, by a state in the Shipyard.
- The air is stirred by the world's own heat too, where it cools going up as fast as rising air does. What
  sunlight adds below the clouds of a giant is left out, so its gusts are a floor.
- Stand-ins: `HL1-tow`.

## Traps

- Filming the page with a browser clock that is installed but not paused adds real time to every picture: the first clip Alex
  saw ran at least three times too fast. Use `clock.pauseAt` before `clock.runFor`.
- Follow the line as too few lengths and its free end grows a swing of its own in still air: at 40 and 80 it does, at 160 and
  320 it does not (`pieces`). A test holds it still.
- With gusts the last few hundred metres really do whip: waves run down the line and grow as the pull in it falls away. Runs
  at 40, 80, 160 and 320 lengths agree on the last half kilometre and up. A heavier thing on the end calms it.
- A stretch is damped by the line's stuff, not by a share for each joint, or the answer depends on how many joints there are.
- An angle on an orbit round a star is kept to a millionth of a millionth of a degree; a millionth is kilometres there.
- A craft clear of every world is told as with "star", or with the system when it was put there by hand.
- The colour of Adrian's air is patchy and drawn afresh in each universe, so the sampling card opened in another campaign may
  stand over ochre air where its stamp shows red.
- A card's rows belong to one craft: `BodyCard` held the last craft's facts under the next one's name until its own came, so a
  panel opened in that moment folded shut (the online towing test, 1 Jan 2027). It now shows none until they are its own.
- "Try it" and "Hold it" ask the kernel `urgently`: in the ordinary line they waited behind the page's own reads, which was nearly
  all of a wait of up to half a minute on a busy machine. The sums themselves are about a third of a second. What a press
  needs it must ask for itself: it can come before what the form beside it was still reading (the list of lines).

## Owed

- A look in True on the PC, and the hull's sounds heard in a browser: the count was checked, not the ear.
- What her engines do to the air (`HL1-drive-on-the-air`), and the living part (ND9).
