# DS1: the game master destroys a ship

Thread "Let the GM destroy a ship", 27 Dec 2026. Built on AT1 to AT4.

Alex, 27 Dec: "the option to DESTROY a ship"; "if in a hull stress situation a collaspe and explosion otherwise a self destruct - the GM can
countdown - ship explodes in most pjysically real way possible from det charges"; "A GM had to do it"; "if fuel tanks rupture you would surely
get an exothermic BANG!"; "and charged target them"; "self destruct can be instnat too"; "liquids become mist?"; "or freeze".

## Built

- **The sums** (`crates/sse-nav/src/breakup.rs`, blocks `sse.ship.joint_load`, `joint_strength`, `burst_energy`, `blast_speed`, `piece_tumble`,
  `shattered_share`, `debris_count`, `debris_speed`, `tear_time`, `flash_freeze`). Each joint's load against its strength gives the push at which
  the weakest gives way. A break parts joints, bursts the tanks beside them, and throws the pieces, never more than 24; the rest is one cloud.
  Mass is whole and momentum is zero in the frame of the ship's path. The outside pressure is an input, so deep water can use the same sums.
- **What is in the tanks decides.** A fuel and what burns it, both spilled, go off by the sheet's own mix. A fuel alone, or water, does not: it
  boils, cools itself and freezes (`flash_freeze`, over the sheet's new `kept_liquid` rows). Charges are set on the tanks first.
- **The act** (`destroy_craft`, `amend_break`, `craft_limits`; fact `construct.broken`): one dated event, the game master's alone, taken back
  whole. A craft attached to it is let go first; a craft held by another is refused. Real craft (packs that are not fiction) are refused. The second inside the fact is written from the event's own date: a number that goes through JSON is held as a double, which steps 64 s this far from the Big Bang (test `a_break_keeps_its_very_second_however_far_from_the_big_bang`).
- **Who knows.** `ships_at` gives a player the ship as it was until it is `told`. The hull's limit is never in a player's answer.
- **The card** (`packages/views/ship/src/DestroyRow.svelte`): its limit against its engines' push, how, when (now, a count, or a count of its
  own), whether players see it, a confirmation that says who goes with it, Stop, Show the players, Undo. Off on Explore and for every player.
- **The count** (`countdown.svelte.ts`) runs on the campaign's clock. With the clock stopped it runs it, stops on the very second, and plays the
  first moment slowly.
- **Drawn in True** (`space-broken.ts`, `gpu-breakup.ts`): the ship's own parts going their ways, plates tumbling in the light, the flash of what
  burned, and ice as a cloud lit from its star's side. No fireball and no sound. The camera draws back as the cloud grows.

## Goldens and packs

New area `tests/contract/areas/breaking.json`. The core `contract.jsonl` did not move. New reach files, one a block. The time manifest line moved for the ten new blocks (epoch entry `2026-12-28`). The kernel is 21.97 MiB, on PR 1412.

## Not done, and known

- It has to be in orbit or on its way through space; on the ground or in the air is refused.
- On a course round the star nothing is close enough to draw, so the card says it and the picture does not.
- Flights planned for after a break still show on the chart.
- Pieces that would fall into the world are not taken away.
- A craft let go before a break stays free when the break is undone.
- A turning section starts from its unturned place at the break.
- With the clock already running, the first moment is played at the clock's own rate.
- A hull with empty tanks that gives way under a push parts and hardly moves: the push that goes on behind it is left out.
- Ships are not drawn in the players' 3D view yet (its own job).
- Looked at in a software renderer; True on the PC is owed.

Fudges: F-DS1-shares, F-DS1-uneven, F-DS1-joint-shape, F-DS1-heat-capacity, F-DS1-ice, F-DS1-flash, F-DS1-slow.

## The press that stayed shut while time ran (29 Dec 2026)

The card measured the ship's hull again at every step of the campaign's clock, and dropped the answer it was waiting for.
So "Destroy" stayed shut while the clock ran, and after an undone break for as long as the first moments were still
playing: seen in the online browser check on PR 1453, on a slow machine. It is now measured once each time it is opened.
