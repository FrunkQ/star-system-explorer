# GE3b and GE7, with GH6: tails and bridges drawn

Render engine thread, 24 Dec 2026. The kernel side is `GH6-tidal-tails.md`.

## Close up, in True
- `galaxy-motion.ts`: a pulled disc is drawn as lights between the corners of the kernel's sheet (`galaxy_tails`). A light keeps its
  place among its four corners, so played it moves as they do and is never dealt again.
- An arriving galaxy is drawn whole from its sheet, and its body, its strands and the host give up what the kernel's `shares`
  say. Of the host only what was thrown out is drawn, and the host's own picture dims by as much. So the light adds up at
  every moment (tested).
- A sheet comes in and goes over 8 per cent of its time; the kernel starts and ends it at once.
- They share the streams' exposure in Multi-exposure.
- Played with time as the dwarfs are. Where tails show today, the picture at rest has them too.

## Far galaxies
`tornLight` takes `galaxy_aftermath`'s `tails` beside `torn`, in the same form.

## Dwarfs that form in the tails (25 Dec 2026)
- `galaxy_tails` tells each: `movingGalaxy` draws it on its own path, in the dwarfs' cloud and so at the dwarfs' exposure.
- Its old stars come off the sheet's cells the kernel says it takes, by as much as it shows; when its tail has gone back to
  the host, off the host. Its gas makes new stars, blue for their first 100 million years, at the host's own light for each
  solar mass a year.
- A whole one is in the resting picture too, with its tail long gone (`tailsShow`).
- Fudge: GE3b-tidal-dwarfs.
- Good example, today: `u:h2/cell:-1.0.-1/halo:1`, four of them along one tail 100 kpc long, born 320 to 410 million years ago.
- Fixed with it: the kernel follows a tail that is still there up to now, and the picture took that for its end and had faded
  it to nothing by today. So the picture at rest never had a tail, against what is said above; now it has.

## How the galaxies look as they meet (25 Dec 2026)
- **The host's old picture fades into its new one.** At a first pass its arms went in one frame. `dissolve.ts` holds the two
  newest pictures for 0.6 seconds, their shares adding up to one.
- **A heavy companion is a disc**, with a bulge and two arms, not a round ball: any with a sheet of its own or over a billion
  solar masses of stars. It turns as its sheet does, and hands over to the sheet from its rim inwards. It shares the host's
  exposure, being as bright. The picture at rest has them too (`companions`), chosen there by its light, since that is all it
  is told: one near a billion solar masses can be round at rest and a disc when played.
- **Companions have the colour of the date shown**, going smoothly between the dates the galaxy's light was read at (`relight`),
  200 million years late, so the next date has always been read.
- **Two faults behind their flicker.** The motion counts a companion's stars as made and its torn ones as still shining,
  1.7 times apart, and one light was used for both. And the kernel lit each time bin of a companion's births as if all made at
  its middle, a flare each time a middle went by; they are now spread through the bin (`taken_births`). The scene golden moves.
- **A companion that merges sinks in** over 60 million years (`settlingAt`), where its body went in one frame. For that long
  its light counts twice, there and in the galaxy's own picture.
- Dust that came with the merger all at once, and pictures that came and went for one frame, were steps of the old way of
  taking over a new disc: measured frame by frame at 600 frames a billion years, none is left round either merger.
- **The exposure makes room for a companion brighter than the galaxy.** The meter reads the galaxy; the companion of the h2
  example stood 11 times over white. One over half white now takes the exposure half way back, in stops (`besideHeavy`), from
  far enough off to see both, eased as time plays. Left out: the camera's words still tell the meter's own reading.
- Fudges: GE3b-companion-discs, GE3b-stars-still-shining, GE3b-beside-a-companion, GE3b-time-plays.
- Test: `scripts/trailer/collision.mjs` on `u:h2/cell:-1.1.-1/halo:1`, 12.6 to 13.2 billion years, and
  `u:a1/cell:-1.0.0/halo:0` round 12.3.

## The host turns, and its tails leave from where they were (26 Dec 2026)
Alex, of the trailer's opening collision: the first galaxy stood still, then "looks like it resolves and gets picked up", and
the last picture looked "painted on".
- **Why it stood still.** Its arms were read again every 20 million years, in which they go 0.87 of the way to the next arm,
  so each new picture looked like the last. `galaxy_motion` now gives `turns`, the pattern's own angle and speed by date
  (`Growth::turns`, the same turning the chart's arms have, tested). Galaxy3D lays every date's disc in one frame that turns
  with it and draws it turned (`LightCloud.turn`), clouds, dust and the ones close to the eye too.
- **Why the hand-over showed.** The whole host dimmed as its thrown stars came in, so a dark hole opened where they had not
  come from. Its picture now gives up the light and dust of the very cells that leave (`takes`, `takenFrom`), and they carry
  that ring's own light and colour. The gaps give way to an even thinning over one turn of the disc.
- **A pulled disc starts smooth.** Its lights lie in a lattice from cell to cell and its grain comes as it is drawn out
  (`TAILS.grain_at`). Its edge is eased into the cells that stay (`leaving`), or it shows as a flight of steps.
- **A loop's rim is soft.** In the Grand Zoom's last picture the loop ended in a hard straight edge: the kernel's sheet has no
  random speeds, so its rim is a clean fold. Its stars now stray by up to twice the disc's depth (`TAILS.strays`).
- **Faint arms fade.** The disc between the arms was thinned by 80 per cent however faint they were, so eight arms went at
  once when the kernel called them gone. Under a contrast of 0.15 they now fade with it.
- Measured at 600 frames a billion years, `u:h2/cell:-1.1.-1/halo:1` from 13.33 and round 13.45 and 13.59, and
  `u:a1/cell:-1.0.0/halo:0` round 12.34 and 12.63: no frame differs from the last by more than about a fifth over its
  neighbours. Not yet seen on a real GPU.
- Above half a billion years a second the turning is too fast for the screen's frames and will seem to go backwards or stand.
- Fudges: GE3b-discs-turn-as-one, GE3b-stars-stray-from-their-sheet.

## Left out
- Gas in the tails, and the new stars it makes there outside the dwarfs: they are as old stars.
- Tidal dwarfs on far galaxies.

## In the Grand Zoom (25 Dec 2026)
- The Grand Zoom drew a galaxy without its tails, so it changed shape between its own level and the zoom. It now reads them
  as the galaxy level does (`packages/shell/src/journey/pulled.ts`, tested), and draws them where they still show today.
- Seen in the cloud at `u:h2/cell:-1.1.-1/halo:1`, whose loop holds from a million light years down. Not yet seen on a real GPU.
- Film scripts for the trailer: `scripts/trailer/out-and-in.mjs` (the web to one galaxy) and `star-ages.mjs` (Look ahead's
  steps, one picture each). `collision.mjs` sets its date before True opens and can step the camera back.
