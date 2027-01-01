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

- Grain: each look marches in few steps; the grain that hides them is steady in motion and turned for each look of the mean at rest. From the ground it takes twice the steps (`SKY_STEPS`). In rain the ground view never comes to rest, so a faint grain stays there.

## Evidence
- Strong storm: 38 times the power, oval 50 to 63 degrees against 62 to 70 in the calm (`storms_and_curtains`).
- `the_high_air_shines_in_its_own_gases`: oxygen lines with oxygen, none without, no high air without air.
- Curtains keep the light; camera and eye colours differ (`aurora.test.ts`); storms by date (`system3d-aurora.test.ts`).
- Looked at in Chromium (WebGL2, software): Earth from orbit calm and in the storm of 4 August 2026, from the ground at 57 N 98 W, and Jupiter. Pictures: project files `sse4/handover-screens/AU3-screens/`.

## Not done
- Not yet looked at on a real graphics card or timed there.
- Curtains sway on the view's clock but do not break up in a substorm.
- Sol's star throws few ejections at Earth (one in the 3.7 years looked through), for only flares of 1e24 J and more are listed. Real minor storms come from weaker ones.

Golden: `contract.jsonl` moves in one answer, `read_field`, whose wind-driven ovals gain `curtains`; no other number in it changes. Reach files added for the three blocks.
