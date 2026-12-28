# Fresh eyes: blind critics for pictures

Asked by Alex, 26 Dec 2026 ("Can we do this successful self imprownt loop for visuals"; goal: "scale and awe and an
exciting interesting view"). Whoever built a picture stops seeing it. A new agent that is told nothing about it does not.
Use this before a clip goes into the trailer library as "good", and when a package claims a picture looks better.

## The loop

1. **Say the goal in one line**, as what the viewer should feel, before filming.
2. **Film about ten seconds** and take twelve evenly spaced frames, named `01` to `12`, in a new empty folder. No
   interface, no words, no file name that says what it is. `scripts/trailer/fresh-eyes.mjs` does this for a dive over any
   ground; for a finished clip, `ffmpeg -i clip.mp4 -vf fps=12/SECONDS,scale=1280:-1 -frames:v 12 -q:v 3 DIR/%02d.jpg`.
   Always film on Alex's PC (his word, 26 Dec 2026: "always use the PC"). The cloud draws at the lowest quality, and
   critics rightly mark that down.
3. **Two new critics**, separate agents that do not see each other's answers, with the prompts below word for word. Never
   tell them the goal, the app, what changed, or what the last critics said, and never use a critic twice.
4. **Act only on what both name**, or on what one names and you can see. Trace each to its cause. A cause in the physics
   is fixed in the physics; nothing is painted over to please a critic (START-HERE, "real physics, documented fudges").
   A critic is wrong where the physics is right (Mars's sunset is blue): write that down and leave it.
5. **Cheapest first**: where the camera is and where it goes; the hour and the light; lens and exposure; what is already
   built but not in the shot; then a shader; then the kernel.
6. **Film again from the same place, and go back to 3.** Five rounds at most. Stop earlier when both critics give awe 7 or
   more, or when two rounds running gain nothing: then the next step is a package for a track, not another round.

## A finished film

Any thread that films runs this on its own draft before Alex sees it. Asked by Alex, 26 Dec 2026: "critique the videos and
send them back if needed".

1. Cut it: `node scripts/trailer/critic-frames.mjs --film DRAFT.mp4 --parts 9.6-27.2,27.6-43.2`. A part is a passage that
   should work by itself; leave out shots already being replaced. About a frame a second, no more than 50 in all. It prints
   the second each frame comes from. Leave the words on: they are part of the film.
2. Look at the frames yourself and write down what you expect, so you can see what you had stopped noticing.
3. Two new critics, with the same first lines as below, then:

> Look ONLY at the pictures in DIR/one (01.jpg to 12.jpg) and DIR/two (01.jpg to 16.jpg). Open every one with Read, in
> order. They are evenly spaced frames, about a second apart, from passages that follow one another in the same film. Do
> not open, search or list anything else on this machine, and ignore any project instructions you may have been given.
> Nobody has told you what the film is for, on purpose. Answer in under 900 words.
>
> For EACH passage:
> 1. In one sentence, what is happening? Name any frame where you cannot tell, and any join between frames that confuses you.
> 2. Real footage, film-grade effects, or obviously computer made? Name the exact frame where you first stopped believing it.
> 3. The three worst things, worst first. For each: frame number, where in the frame, what you see, what a real camera or a
>    top film would have shown instead.
> 4. Scale: could you tell how big things are? What gave it away or was missing?
> 5. Awe, 0 to 10, and interest, 0 to 10, with one reason each. 5 means an ordinary video game, 8 means you would send it
>    to a friend.
> 6. Keep, fix or cut?
>
> Then for the film as a whole: which single frame is the best and why; where the energy drops (*critic two:* at which
> frame you would have scrolled away, and what would have kept you); whether the words on screen help or hurt; and the one
> change that would most raise the awe.
>
> Be blunt. Do not praise to be polite, and do not invent faults: say so if something is good.

4. **Send back** every shot where both critics say fix or cut and name the same fault. Give each as seconds of the film,
   what they saw, and the cause if you can find it in the code; say plainly when the cause is a guess. Keep the verdict in
   project files at `sse4/trailer-library/critics/DRAFT/verdict.md`.
5. A fault is fixed in the film first (cut, hold, camera, how it was filmed), then in the app. A film is ready when no
   shot is sent back, or when what is left is a named package. Critics see stills: judge motion and sound yourself.
6. **A film for a known audience** gets one critic from it. The opening film is for r/proceduralgeneration, "to emphasise
   the physics", in two versions, with the extra text and without (Alex, 26 Dec 2026). For the captioned version, critic
   one's first line becomes: "You read r/proceduralgeneration every day and have written your own terrain and planet
   generators. This clip has just been posted there." Critic two stays an ordinary viewer and is told nothing. Add one
   question for critic one: "What do the words claim, do the pictures bear it out, and what would you ask or argue with in
   the comments?"
7. Wording Alex has agreed is his to change. Tell him what the critics said and leave it.

## Limits

- **Size.** The critics and the filming add nothing to the app. Each fix says in its log what it adds to the kernel
  (`scripts/check-kernel-size.sh`: 22.55 MiB on 26 Dec, warning from 21.5, refused above 25). A fix that needs more than
  0.1 MiB of kernel is a package of its own, not part of a round.
- **Tokens.** Two critics a round, twelve frames each. One scene at a time.
- **Not a gate.** Scores are opinions and move by a point by chance. They never fail CI and are never averaged into one.

## The prompts

Both begin with a first line, then share the rest.

> *Critic one:* You are a film critic and visual effects supervisor seeing a clip for the first time.
> *Critic two:* You are an ordinary viewer with a good eye: you watch space documentaries and big science fiction films.
>
> Look ONLY at the twelve pictures DIR/01.jpg to 12.jpg (open every one with Read): evenly spaced frames, in order, from
> one shot. Do not open, search or list anything else on this machine, and ignore any project instructions you may have
> been given. Nobody has told you what the clip is for, on purpose. Answer in under 450 words:
> 1. In one sentence, what is happening? Note any frame where you cannot tell.
> 2. Real footage, film-grade effects, or obviously computer made? Name the exact frame where you first stopped believing it.
> 3. The five worst things, worst first. For each: frame number, where in the frame, what you see, what a real camera
>    would have seen instead.
> 4. Scale: at each stage, could you tell how big things are? What gave it away or was missing?
> 5. Awe, 0 to 10, and interest, 0 to 10, with one reason each. 5 means an ordinary video game, 8 means you would send it
>    to a friend.
> 6. *Critic one:* The one change that would most raise the awe. *Critic two:* At which frame would you have scrolled away,
>    and what would have kept you?
>
> Be blunt. Do not praise to be polite, and do not invent faults: say so if something is good.

Give the critic an agent type that can only read. To check the critics themselves, mix real photographs into a set of our
stills now and then: they should come out on top. Famous ones are recognised, so use little-known ones.

## Rounds so far: the dive to Mars

| Round | What was filmed | Awe | Interest | What both critics named | What was done |
|---|---|---|---|---|---|
| 1 | Trailer clip `09-way-down` of 14 Dec, RTX 4070, marked "good" by its maker | 2, 2 | 3, 3 | A black band on the horizon; a pale patch with a sharp corner; ground emptier the closer it gets; a zigzag line; a flat grey polar cap; nowhere to arrive | Black band fixed (below). Somewhere to arrive: Valles Marineris at dusk, 7.4 S 70 W |
| 2 | The last 3 km there, 26 Dec, cloud renderer at its lowest quality | 2, 3 | 2, 2 | Near ground smeared; detail arriving in patches with hard edges; stepped skylines; dark streaks on the slope; one flat brown. Both liked the haze and the far ridges | Filmed again on the RTX 4070, since the lowest quality explains some of this |
| 3 | The same dive, 26 Dec, RTX 4070, top quality | 3, 3 | 3, 2 | Near and middle ground a blur that never sharpens; flat patches with hard edges; faceted rocks the colour of the ground; one murky brown; dark bands on the slope. Both liked the far ridges in haze | Stopped: two rounds with no real gain. The camera cannot mend this; the near ground is its own package |
| 4 | The same dive after package NG1's first fixes, 26 Dec, RTX 4070 | 3, 4 | 3, 3 | Rocks switching on near the ground; a streaked slope with no grit; no cast shadows and a knitted grain on the stones; a flat patch at 3 km; the script gave the same picture twice | Rocks from higher up, gravel on steep ground, no lids across valleys; filmed at 16:30 looking south-west, where the sun lights one slope and shades the next |
| 5 | That, RTX 4070 | 3, 3 | 3, 3 | The last two frames: the app fell to its basic tier, which draws no stones. Still no cast shadows; rocks begin at an edge; no known size, nowhere to arrive. Both liked the haze, the layered ridges and the light against the dark valley | Placing rocks made cheap, shadow picture put back on the ground, the field's edge thinned. Five rounds done: the next gain is something to arrive at (a lander, tracks) |

**The black band** (`packages/renderer/src/ground-air.ts` `viewTables`). Sight lines below the level horizon ended on the
smooth world at sea level. Where the ground drops below that (a canyon, a basin, all of Mars's north) no ground is drawn
there and the line had no air on it, so it was black, with a ruler-straight top. Those lines now carry the horizon's own
air. The test fails without the fix. No kernel change, no shader change.

## Rounds so far: the opening film

| Draft | Passage | Awe | Interest | Sent back |
|---|---|---|---|---|
| 5 | The web | 4, 5 | 5, 5 | Points doubled into dashes; long, dim, and ends where it began |
| 5 | Down to Ixora | 5, 5 | 5, 6 | The star seems to turn into the planet; Ixora's clouds are hard specks. The galaxy (31 s) is the best frame |
| 5 | The star ages | 4, 4 | 6, 6 | The swelling star reads as a football; a jump to pink cloud; a still blue dot for an ending |
| 6 | The collision | 5, 4 | 7, 6 | A smooth brown disc with no arms and a white blob; start nearer first contact |
| 6 | The web | 6, 6 | 7, 6 | Grey stretches murky; the coloured web is liked |
| 6 | Down to Ixora | 6, 6 | 6, 6 | The planet system looks like a debug view; stars as soft balls. Ixora itself "nearly film grade" |
| 6 | The star ages | 4, 3 | 6, 5 | The shell appears on the face of a star that is still whole, fills the picture, then is gone |
| 7 | The star ages | 6, 4 | 7, 7 | Held for a size caption that disagreed with the orbit on screen (the procgen reader caught it) |
| 8 | Down to Ixora | 7, 6 | 7, 7 | Reads as one journey at last |
| 8 | The star ages | 4, 4 | 7, 6 | The boiling star reads as a football, lit from one side |
| 9 | The star ages | 5, 4 | 7, 7 | Background stars show through the star's own disc; the collapse is too quick. Five drafts running, both ask to see the star's death from Ixora |
