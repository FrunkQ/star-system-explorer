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
- **Faint arms.** The disc along an arm was thinned by 80 per cent however faint the arm was, so eight of them went at once
  when the kernel called them gone. See the correction below.
- Measured at 600 frames a billion years, `u:h2/cell:-1.1.-1/halo:1` from 13.33 and round 13.45 and 13.59, and
  `u:a1/cell:-1.0.0/halo:0` round 12.34 and 12.63: no frame differs from the last by more than about a fifth over its
  neighbours. Not yet seen on a real GPU.
- Above half a billion years a second the turning is too fast for the screen's frames and will seem to go backwards or stand.
- Fudges: GE3b-discs-turn-as-one, GE3b-stars-stray-from-their-sheet.

### After the first 4K film of it (26 Dec 2026)

The big galaxy looked washed out at both ends of the film of h2 -1.1.-1/1.

- **Its bold arms had been a negative.** Along each crest the disc was thinned by 80 per cent (since UR2b, PR 1254), and the arm
  then laid back only its own share: in a galaxy whose arms are 0.064 strong, about 2 per cent of the old light. So the crests
  were dark lanes at 0.6 of the disc's mean and the disc between them, at 1.6, passed for arms. Every spiral under a contrast
  of about 0.2 was drawn so (measured on a two-armed disc). PR 1349 weakened it without seeing what it was. The disc now gives way by at most half of what
  the arm lays there (`arm_gives`), so a crest is never darker than the disc beside it (tested from 0.03 to 0.6; the old code
  fails).
- **So this galaxy is nearly smooth at 12.8**, as its arms are 6 per cent. For a film of a spiral turning in a collision take
  `u:g3/cell:0.1.-1/halo:0`, 12.8 to 13.8: three arms at 0.38 throughout, a companion passing at 12.97 and 13.59.
- **Newborn stars stay.** A tail took its share of all the light of a ring, blue stars born since included, so the spiral
  went out 13.8 billion years in. It now takes only the disc's old stars (`GalaxyLightCloud.old`).
- **A tail has only the stars there were.** The kernel gives a sheet the stars the disc had as it left, and the disc goes on
  making more (1.7 times as many in this galaxy's middle rings between 13.33 and 13.80). The sheet's share is now of the
  stars at the date drawn (`holds`), so its bands are fainter and no longer hide the disc.
- **Gaps close over one turn** into an even thinning of all the disc's old stars (`thinned`), not of their own ring, which
  left dark rings.
- Filmed again at 12.80 to 12.85, 13.13 to 13.17, 13.33 to 13.36, 13.71 to 13.74 and 13.79, in software: a
  nearly smooth disc at the start, spiral and blue stars at the end, no one-frame steps. Not on a graphics card.
- Between about 13.15 and 13.72 this galaxy has no arms at all, by the kernel's own reading.

### Seen in the 4K films on a graphics card (26 Dec 2026)

No one-frame jumps in either collision. What the films showed, and what it is:

- **Beads on a heavy companion** (g3 0.1.-1/0, 12.80 to 12.93): its grains were 3 per cent of its half-light radius wide and
  held 15 per cent of its light. Now no wider than any other grain (0.05 kpc), with 2 per cent of the light.
- **A dark patch round the centre of h2 -1.1.-1/1 at 12.8** is the kernel's own disc: 40 million suns a square kpc at 0.75 kpc,
  15 million at 4 and 24 million at 9, with a bulge of 0.06 billion that the merger makes 8.3 billion. Whether a disc
  that old should be thinner inside than at 9 kpc is a question for the galaxy's growth laws; not looked into.
- **The corner of its long tail** is where the sheet folds back on itself.
- **Arms did not answer a pass.** g3's companion has 5.7 billion suns of stars to the host's 26 billion and passes at 26 and 11
  kpc. The kernel's arms came from the disc alone. Now they answer: next section.

### A pass raises arms (26 Dec 2026)

Held on a branch (Alex, 26 Dec, 13:47) until the collapse engine manages the maths. Full Rust tests, clippy and golden lines
not run on the final code, and not filmed.

Two blocks, both open to change: `sse.galaxy.pass_impulse` (the push from the companion's mass, distance, speed and way round)
and `sse.galaxy.pass_arms` (the two arms that push leaves, by the turns since). `ArmHistory` keeps one set a closest approach
and gives the three strongest beside the disc's own two, so gas, new stars, supernovae, nebulae and the chart all have them.

- Fitted by Oh, Kim and Lee (2015) to six N-body discs; the block gives back their arm strengths to within a third, and their
  separate measure of the stars' bunching (1.22 + 0.70 log P), which was not used, agrees.
- Nothing is set for a film: lighter, further, faster, tilted or backwards passes each leave less (tested), and one going
  straight against the disc's turning leaves none.
- **How fast it turns** (asked by Alex of the g3 film, 26 Dec). Its stars go round at 128 km/s at 7 kpc: one turn in 340
  million years, 3.4 seconds at 100 million years a second. That is physical. Raised arms are a crowding the stars pass through
  and turn at Ω − κ/2, about a third of it (`behind`); before, every arm went round with the stars. The picture's own turning
  (`galaxy_motion`'s `turns`) goes with the stronger set, so the arms stay sharp from one date's picture to the next.
- Drawing: the chart gives each arm its set's contrast (`arm_strengths`). One set with the strength of both, as first built,
  made the galaxy's own three arms stronger where two more should have come.
- Over 104 galaxies today 89 have arms where 81 did, and 47 of them two arms where 35 did (surveys: 60 to 70 per cent two).
- The older `driven_arms` mark was a plain two-sided wave laid over the disc at a drawn angle. A galaxy with a chart no longer
  shows it as light, as its arms are now real; one too far off for a chart still does.
- `scripts/build-galaxy-light-blocks.py` threw away the two blocks GH2b wrote straight into `galaxy.json`; it now keeps them.

### Each galaxy keeps its own picture as it is torn (27 Dec 2026)

Critics on the first teaser: galaxies were soft blurs until detail came on at the hit, the one falling in was a hard white
tube with beads, its torn sheet had a bright outline, and small companions were plain balls. Alex: "do it right if possible."

- **One drawing for both.** A heavy companion had a drawing of its own (`discLights`). It is now laid by the host's
  (`companionDisc` feeds `galaxyLightCloud` a small galaxy), so it has a core, arms, young stars and dust, from its first
  picture. Its young light follows its own star formation (`companionMix`): no star formation, no knots.
- **A tail is the picture, drawn out.** A pulled disc used to be a lattice of fresh lights in the kernel's cells, which is
  what showed as a tube with beads and an outline. Each light and dark cloud of the galaxy's own picture now keeps its place
  in its cell, and its shape is stretched as the cell is (`sheetOf`, `laid`). Nothing is changed for anything else as a sheet
  begins or ends (tested: lights and dust leave from where the picture has them).
- **The host's dust and young stars go with its tail**, and leave the disc there. The young fade within 100 million years.
- **Dust is as strayed as the stars**, or it drew hard dark lines where the sheet folds.
- Written for any pair. Filmed in the cloud on three: `u:g3/cell:0.1.-1/halo:1` 11.95 to 12.85 (four arms, companion 0.7),
  `u:a1/cell:-1.1.-1/halo:0` 13.15 to 13.75 (two arms) and `u:h3/cell:-1.-1.0/halo:3` 10.0 to 10.75 (five arms, both discs
  pulled). Sheets in `sse4/handover-screens/GE3b-screens/`. Galaxies' pasts moved with PR 1389 and will again, so look a pair
  up afresh before filming: the older addresses above no longer collide as told. They moved again by 29 Dec (main 711b61f0c):
  g3 0.1.-1/1 now merges at 11.86 and a1 -1.1.-1/0 at 12.99.
- Surveyed again on 30 Dec with gas lost pass by pass (main 8257e037d), for pairs of near equal weight with both discs torn:
  `u:sse4/cell:-1.2.2/halo:1` merges at 11.70, `u:beta/cell:-1.2.0/halo:0` at 5.34, `u:g3/cell:-1.1.-1/halo:0` at 5.83.
- A torn outer disc of old stars is smooth and grey: it had few arms and little dust to take with it.
- What reads as a blue and red fade at a merger is the companion's gas, which the kernel hands over all at once when it
  merges. The galaxy growth work owns that.
- Placing a collision's 29,000 lights and 9,000 dark clouds takes about 25 ms in Node on the cloud machine, against 5,000
  and 4 to 9 ms before.

## Left out
- The new stars that gas in the tails makes outside the dwarfs. Its dust is drawn.
- Tidal dwarfs on far galaxies.

## In the Grand Zoom (25 Dec 2026)
- The Grand Zoom drew a galaxy without its tails, so it changed shape between its own level and the zoom. It now reads them
  as the galaxy level does (`packages/shell/src/journey/pulled.ts`, tested), and draws them where they still show today.
- Seen in the cloud at `u:h2/cell:-1.1.-1/halo:1`, whose loop holds from a million light years down. Not yet seen on a real GPU.
- Film scripts for the trailer: `scripts/trailer/out-and-in.mjs` (the web to one galaxy) and `star-ages.mjs` (Look ahead's
  steps, one picture each). `collision.mjs` sets its date before True opens and can step the camera back.

## A date typed with time stopped (30 Dec 2026)
- Where a collision's tails still show today, every date typed at rest drew the companions and tails of today beside the
  main galaxy of that date (seen on Alex's PC at `u:sse4/cell:-1.2.2/halo:1`). The moment at rest was the present, whatever
  the chart's date.
- `restMoment` (`galaxy-motion.ts`) now gives the chart's own date, from before a meeting until its tails are gone, so a
  typed date is the picture that playing to it gives. Otherwise the chart's own light is drawn, as before.
