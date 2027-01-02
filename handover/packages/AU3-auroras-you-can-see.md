# AU3: auroras you can see

Alex, 1 Jan 2027: "You can have where the best auroras ... I'd be able to go there with postcards that really highlight each", and "Ensure we build physics chains that are editable for when these features appear, have their characteristics". Thread "Show auroras in True".

## Why none could be seen
- The light was spread evenly over the whole oval, so nothing in it was brighter than a faint veil.
- A camera's picture took the eye's colour for faint light, which is grey.
- No world ever had a storm: the oval was always the calm wind's.
- Generated worlds had ovals but no lines, for no one gave them high air.
- At long shutters the picture was kept in half floats, whose smallest step is then a visible one: curtains broke into three flat greens.

## The chain (base-physics `glow.json`, all editable)
1. `sse.glow.split_oxygen`: how much of the low air's oxygen is single atoms up high, where the glow is.
2. `sse.glow.curtains`: how much of the falling power comes in curtains, how many, how wide and how strong against the glow between, from the drive.
3. `sse.glow.storm_wind`: an ejection's own mass, speed and width, spread to the world's distance, as the wind that strikes: its density, speed and how long it blows. The existing bubble, power and oval blocks then run on that wind, so a storm's oval is brighter and nearer the equator because of them.

Nothing goes by name. A world with a field, air and a star's wind has them in its own gases' lines; pure helium air has none, for the table of lines holds none for helium.

## Where it runs
- Kernel: `sse_field` `storm_of`, `curtains_of`, `glow::high_gases`; `read_field` takes `storms` and answers `storm` and `curtains`; `fields.rs` `upper_air` builds a world's high air from its own gases and air column. Widely built structs gained fields: `sse_field::Body.calm_wind`, `SolField.body`, `Oval.curtains`, `ReadField.storms`.
- Storms by date: `live-star.ts` `stormsRound`, the star's own flares with an ejection that meets the world. The aurora is read again when its days run out. `readPlaceAndStar` had counted its days from the universe's start; mended.
- Drawing: one march through the layer for orbit and ground (`gpu-aurora-march.ts`), its shape in `aurora-curtains.ts` with a processor twin the meter and the tests read. Light is conserved: curtains take from the even glow.
- Camera: a camera records the true brightness and colour; only Human eye greys it. Nothing is brightened. `finish.ts` keeps a picture lifted past `HALF_LIFTS` in whole floats where the device can.

- Grain: each look marches in few steps; the grain that hides them is steady in motion and turned for each look of the mean at rest. From the ground it takes twice the steps (`SKY_STEPS`).

## Evidence
- Strong storm: 38 times the power, oval 50 to 63 degrees against 62 to 70 in the calm (`storms_and_curtains`).
- `the_high_air_shines_in_its_own_gases`: oxygen lines with oxygen, none without, no high air without air.
- Curtains keep the light; camera and eye colours differ (`aurora.test.ts`); storms by date (`system3d-aurora.test.ts`).
- Looked at in Chromium (WebGL2, software): Earth from orbit calm and in the storm of 4 August 2026, from the ground at 57 N 98 W, and Jupiter. Pictures: project files `sse4/handover-screens/AU3-screens/`.

## Not done
- Curtains sway on the view's clock but do not break up in a substorm.
- Sol's star throws few ejections at Earth (one in the 3.7 years looked through), for only flares of 1e24 J and more are listed. Real minor storms come from weaker ones.

Golden: `contract.jsonl` moves in one answer, `read_field`, whose wind-driven ovals gain `curtains`; no other number in it changes. Reach files added for the three blocks.

## On the RTX 4070 (1 Jan 2027)
Main at 977744ed in Chrome on WebGPU. Curtains and rays show from the ground and from orbit, with no shader errors. From the ground a frame took about 15 ms facing the aurora and 16 ms facing away; from orbit the card took about 7 ms over it and 6.5 ms over the day side. Different scenery each time, so the aurora's own cost is only known to be small.

Two faults showed, both mended after:
- A fine diagonal hatch in the brightest glow from the ground. A look cuts across the finest rays, and with the storm's real layers 48 steps left the sum moving by up to a fifth with where the steps fell. 96 leave a thousandth, and on the card the glow is then as smooth as empty sky. Orbit keeps 24: 48 gave only slightly smoother ribbons at four times magnification, for twice the steps. A first mend, averaging each ray over its step, did not cure it on the card and was taken out.
- Cost, with 48 steps from orbit and 96 from the ground: 3.4 ms a frame from orbit (1600x1000), and roughly 3 to 6 ms from the ground at 2560x1440. An earlier 0.2 ms was wrong, the card not being the limit then. So the march now works out a curtain's stretches and rays only inside a curtain, looks for curtains only where one can hang (`REACH`), and takes no steps on a side with no length. At equal steps the picture from orbit is the same to 1 in 255. On the card it now adds 1.3 ms from orbit, and at least 7.4 ms from the ground at 2560x1440 on Light (about 12 before). Placing the steps lower, toward the green layer, was measured and does not let the ground take fewer.
- A faint ripple stays along the ribbons from orbit at four times magnification. More steps change it only slightly; its cause is not known.
- Even beads along some curtains from orbit, the same with five times the steps, so a fault of the shape: one ray wave stood out alone. Four waves that wander more take the place of three (fudge F-AU6).

The steps have a test (`aurora.test.ts`, seen red at 48: 17.8 %). The beads have none: that is a judgement of a picture.
