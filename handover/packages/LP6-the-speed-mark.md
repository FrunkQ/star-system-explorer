# LP6: films say how fast they run

Alex, 31 Dec 2026: "maybe when we do fast froward we should have a x2 etc in the corner", then "add that to all films with
speed up sequences (GM can tunr off)", and "ensure they are tools available for reuse".

## What it is

- **One rule** (`packages/ui-contract/src/speed-mark.ts`): nothing under 1.25 times life; then "×5", on a ladder of round
  figures; past ×1,000 the time gone by in a second ("243 days a second"). `speedShown` holds a figure 0.7 s within a shot,
  so a landing that slows all the way does not flicker, and changes at once on a cut.
- **One mark** (`SpeedMark.svelte` in chart-grammar): give it the speed. `inline` for a line of words, `drawn` on a chart.
- **One switch**: "Films" in the Campaign dialog, command `speed_marks`, saved as `workspace.speed_marks` (only when off),
  sent to every players' screen the way the old screens' look is.
- It is on landings, takeoffs (`filmSpeed` in `Surface.svelte`) and rides (`rideSpeed` in `ride.ts`, in the ride's own line).

## To use it in a new film

Work the speed out from the picture's own clock, never from a list of shots: flight seconds gone by for each second watched.
Keep a `speedShown` state with the picture's time and the shot's name, and give its `rate` to `<SpeedMark>`. Whatever plays
sound for the film reads the same figure. The film scripts in `scripts/trailer/` keep the mark in the picture. For a film
already made, `scripts/trailer/speed-mark.py SPANS.json IN.mp4 OUT.mp4` lays the same mark on.

## Rules that are easy to break

- `playRate` looks a fifth of a second ahead, so the last pictures before a cut have the next shot's speed. A shot at true
  speed that seems to speed up is not believed for 0.3 s.
- A ride eases in and out of its stops. The mark says the run's own steady speed, not the easing's.
- `speedWords` is taken three times over in this code (light, metres a second, a graphics probe): this one is `speedMarkWords`.

## Checks

`speed-mark.test.ts`, `p2p.test.ts`, `takeoff.e2e.mjs` (on both screens, and turned off).

Found on the way: packing a postcard to send (`postcards/pack.ts`) asked the kernel a dozen things, each behind the
page's own reads: 9 to 13 s in software drawing, past 30 s online. It now goes first (`urgently`): 0.8 to 2 s.
Quicker sending also let a card be closed while its route or its picture was still being read: the late answer asked the
closed card for its own facts and threw. Both answers are now dropped once the card is put down (`ride.e2e.mjs`).
