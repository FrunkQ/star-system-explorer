# One lens system (track LN)

Status: **ACCEPTED by Alex 30 Nov 2026** (question 6 at 01:16 UTC in his own words; the other eight at 01:21 UTC,
"All suggestions look sensible", read by the coordinator as yes to each recommendation). Proposed 29 Nov. Design only, no code. Written by the thread "Unify the lens system" (Fable).
Audit made from `main` at `53923225`.

Alex, 29 Nov 2026, in his words:

- "I feel a photo is just the current view on the main GM screen under real mode. Could it be anything else? and
  that can be seen under any lens - we need to unify our lens system. I think it has splintered"
- "Long exposure is maybe a GM view option too under real. why not?"
- "We have a telescope. And we wanted to do different compound wavelengths and false colour and have that a
  customisable system. Player views may be different based on their sensor tech but that is just a simple filter"
- "Roll in see it in another light as that can be built into the take a photo for their postcard workflow and tests
  whether that works for a user"
- 30 Nov, ruling on question 6: "Take a POSTCARD. Postcards are the only picture (and metadata) carrier. What do we
  need photos too. A postcard is just a sent photo."

## 1. The short answer

He is right: it has splintered. The pieces were each built to a sound design, by different threads, and never joined.

- There are **seven separate choosers** for "how am I seeing this", holding their state in **six different places**,
  with **four different lists** of what can be chosen.
- A picture taken of a view is **not** the current view today. It is a second drawing, made by a different piece of code from
  fewer inputs, so it can differ from what was on screen (and does: band, aurora, the viewer's settings).
- Long exposure **is already** a view option in True, and is the default (his ruling of 24 Nov). But only two views
  obey it. The ground view and the globe each do their own thing.
- The customisable false-colour system he remembers **exists twice**: the Light control's recipes (data, checked,
  pack-ready, with an honesty word) paint only the flat chart's marks; Composite (layers, colours, presets) works only
  in the 3D and True views. Neither can do what the other does.
- The player sensor filter he describes is **already written as one small rule** (`BandLimits.seat` in the view
  controls) and is **connected to nothing**.

The proposal is one lens: one record, one list, one control, one filter for players, one rule for every view, and a
postcard whose front is the view itself drawn again larger from the same record.

## 2. What exists today (the audit)

### 2.1 Seven choosers

| # | What the user sees | What it chooses | Where it is kept | Code |
|---|---|---|---|---|
| 1 | **See as** (header) | A job preset: Basic, Advanced, Building, Running, "As the table sees it". Which chart layers, card fields and tools. Called "lens" throughout the code | per desk (`desk-lens`) | `ui-contract/src/lens.ts`, `LensPanel.svelte` |
| 2 | **Band** (view controls) | Visible, Infrared, Ultraviolet, X-ray, Radio, Mag, Composite | per desk and per level (`desk.<desk>.<level>.view`) | `ui-contract/src/view-controls.ts` |
| 3 | **Light** (chart bar) | One of nine recipes: Eye, Camera, Hubble palette, Bicolour, Near infrared, Thermal infrared, Ultraviolet, X-ray, Radio; or the chart's own symbols | one for the device (`light.gm`); players have another (`light.players`) | `ui-contract/src/light.ts`, `light.recipes.json` |
| 4 | **Composite** (under Band) | Layers of bands, a colour each, presets | inside the view choice | `ui-contract/src/composite.ts` |
| 5 | **Exposure** (view controls, True) | Long exposure or Eye | inside the view choice; **and again** on a bookmark's camera (`pose.exposure`, with an amount `ev` that is always 0 and a `stretch`) | `view-controls.ts`, `pose.ts` |
| 6 | **Sensor** (the Window, our telescope) | Eye, binoculars, telescope: each one band, a faintness limit, a sharpness, a field | a parameter of that one screen | `ui-contract/src/window.ts`, kernel `window_view` |
| 7 | **Recipe** (the globe, Engine depth) | Survey relief, True colour, or one the user edited | this browser (`sse-recipes-mine`) | `views/body/src/Body.svelte`, `renderer/src/recipes.ts` |

Band and Light are held in step by glue in `App.svelte` (`lightForBand`, `recipeBand`), because they are two answers
to one question. Wireframe's looks (WF1) are accepted and not built, and would be an eighth.

### 2.2 Four lists

1. The master sheet's Bands table: 9 light rows and 6 view rows (the best candidate for the one list).
2. `VIEW_BANDS`: six, typed in the code.
3. The nine light recipes, a JSON document in the shell.
4. The sky's own filters: B, V and Ks, asked of the kernel by letter (`SkyBeyond.svelte`, `Surface.svelte`).

### 2.3 What each view really draws

"Says" is what the view declares to the control; "draws" is what the code does.

| View | Says | Draws |
|---|---|---|
| System chart, flat | all bands | every mark painted by the Light recipe. The only place a recipe is used |
| System in 3D and True | all six, Composite, long exposure | Visible, Infrared (one grey per world from its mean temperature) and X-ray. **Ultraviolet and Radio are drawn as Visible**, with a note |
| World globe | Visible and Mag | as said. Infrared and the rest are refused |
| Ground (Land) | Visible | as said. **Ignores the Exposure choice**: it has its own eye adaptation, and always a long exposure for aurorae |
| Sky (Window, telescope) | Visible, Infrared | V or Ks. Its instrument is chosen separately (chooser 6) |
| Galaxy 3D and True | five bands, Composite | as said |
| Black hole | five bands, Composite, long exposure | as said. The most complete |
| Galaxies nearby, cosmic web, size comparison, cutaway, sector, your systems | nothing | Visible only |
| Ship builder, station plans | nothing | Visible. "Sensor views" is a disabled button waiting for sensor parts |
| Hazard map | nothing | its own diagram. It is a screen, not a way of seeing a picture |
| Players' page | its own Light control | the Band rule for a seat's sensors (`BandLimits.seat`) is written and nobody passes it. The role card says "a role's bands come with sensors" |

So the same press of "Infrared" gives a painted mark, a grey ball, a refusal, a different star catalogue filter, or
nothing, by screen. And one of them quietly shows Visible under another band's name, which breaks "never fake a fact".

### 2.4 Pictures taken of a view (today's code calls them photographs)

There are three ways a picture is taken, none of which is "the view".

| Path | How | What it loses |
|---|---|---|
| Globe, "Take photograph" | `renderer/photograph.ts`: a second, off-screen drawing from its own inputs, 1024 square, up to 16 averaged frames, kept as a picture in this browser | the band |
| Postcard front, a world | the same function called from `postcards/still.ts` with fixed settings | the band (by the code, a Mag postcard draws the visible globe; not tried in a browser), **the aurora** (not passed), the viewer's relief and detail settings (fixed at 0.5), a hand-picked recipe |
| Postcard front, a system | `photograph-view.ts`: a hidden second copy of the whole view is mounted off the page and forced to True, free camera, HUD off | whatever style and HUD the view had. Closest to right, and costly |
| Everything else (stars, ground, sky, galaxy, black hole, ships) | not built: "comes with the renderer's next step" | everything |

Settings that exist **only** for taken pictures today:

- how many frames are averaged (1 to 64) and how long to spend refining (6 s for a globe, 30 s for a system);
- size in pixels;
- the exposure amount (`pose.exposure.ev`, never set);
- the stretch (`pose.stretch`: linear or asinh, the press-image curve);
- field of view and the "keep" box (framing).

The postcards design (accepted 25 Nov) already says what the fix is: its section 14 has the renderer thread agreeing
that a still is "the same `gpu.draw` with its `finish` into an offscreen target" (package PC2). PC2 is not built. This
note makes it the only path.

### 2.5 Earlier designs this builds on (nothing here is new in spirit)

- **Nebulae and light design**, section 2 (19 Nov; his words then: false colour needs an "actual" against "astro
  imagery" switch, spectra beyond visible with view options). A band recipe is data. Kinds: Eye, Camera, Narrowband,
  Single band, Composite, Diagnostic. "Exposure and stretch are part of the recipe." "Players see with what they
  have." Every recipe carries an honesty word: actual, actual enhanced, mapped. Built for the flat chart only.
- **Night sky design**, section 5: "Instruments see what they could really see": bands, a faintness limit and a
  sharpness, as data.
- **Exotic objects design** 6A, Composite: "the composite view should be everywhere!" (Alex, 24 Nov).
- **Atomic Rockets plan**, section 17: no typed ranges; what a sensor sees is worked out from what the thing gives off
  and what the instrument can catch.
- **Example packs**, 4C: "False colour" as a palette on a real band, never a fake heat filter.
- **Megastructures design**, section 10.1 and LD1 (PR 796): one light door, per band. And its Wireframe ruling:
  press again to cycle, one device preference, one module every view uses.

## 3. The proposal

### 3.0 Amendment, 1 Dec 2026: the Lens is a True control (Alex)

**Amended again 11 Dec 2026 (camera bar, `SSE4-camera-bar-design.md`):** the Lens is still True's alone, but it is no
longer in True's Show fold: it is the sensor on the camera bar, a stepper along the spectrum whose name opens the sensor
panel (the whole spectrum, one band, the blends). The Show fold is gone; HUD, Field and Sky are the bar's HUD list. The
lens "Eye" reads "Visible" on the bar, and the camera's Human eye mode holds the sensor there.

Alex, 1 Dec 2026, 10:13 to 10:18 UTC: "The visible lenses only make sense on real. The 3D and chart-based things are
just illustrative"; "true is the only one that should even have teh lens option,. But when True is sleected teh lens
option should be there. Takiong a phoro in wireframe will not havethem etc - one unified simple system"; "also all
postcards/photos/bookmarks ARE saved with their universe file"; on raised relief, "the enhanced relief could be a lens
options", "its like long explosure". Ruling row `decisions/0020-rulings-during-the-build/2026-12-01-lens-in-true-only.md`.
Where this section and the rest of the design differ, this section wins.

- **Where the Lens shows.** In True, in every place True can be chosen, the Lens control is there, with Exposure and
  Relief beside it. In Chart, 3D and Wireframe (all its looks: lines, vector, flat, flat lit) it is hidden, not greyed.
  Those views are illustrative: they keep their own look (the chart's own colours, plain 3D, the wireframe looks) and
  the words round them carry the details. The lens chosen in True is kept and comes back when True does.
- **Section 3.6 narrows.** The ladder (marks, whole body, mapped, full) is for True only: every True view draws every
  lens at least as each body one brightness in that band, and says so on the lens line. Rule 6 (Wireframe takes a lens)
  is withdrawn. The flat chart keeps painting its marks by its own colours, not by a lens.
- **Relief, the twin of Exposure.** A lens setting `relief: true | raised` with an amount (how many times slopes are
  steepened for shading only; heights never change); left out means true. True slopes are the default everywhere.
  Raised is said on the lens line with its amount, is presentation only (one fudge row), and travels with the view
  choice, a postcard and a seat's filter. Every True picture of a world reads it when shading (world pictures design,
  package WP4). Built with Exposure in LN3.
- **Mag** (Alex, 1 Dec 2026 13:20, "A"): the magnetic field is a diagram, not a light, so it is a standalone Field
  switch (Off, On) on every view, True included, and not a lens. A Mag lens kept from before reads as the field on.
- **Stops** (the amount of section 3.7) sits beside Exposure in True: two stops either way, said on the lens line.
  **Relief** shows only in a True view that shades worlds by it (`ViewControlsSpec.relief`), so the control never
  promises what the picture does not do; the views turn it on as world pictures package WP4 reaches them.
- **Postcards.** A postcard taken in True carries the lens, exposure and relief with its framing, place and date; one
  taken outside True carries no lens and shows the illustrative view as it stands. Postcards, and so bookmarks, are
  saved inside their universe file.

### 3.1 Words

"Lens" becomes the one word for **how a picture is seen**: which light, mapped to which colours, exposed how. It is
what Alex means by it.

The thing the code calls a lens today (Basic, Running, "As the table sees it") is already called **See as** on screen.
It keeps that name and the code follows ("sight" in code). It answers a different question (what is known and which
tools are out), and stays a separate small menu.

### 3.2 One record

A lens is one small piece of data, the light design's band recipe with exposure folded in as that design always
intended:

```
lens:
  id, name, why, legend
  honesty     actual | actual, enhanced | mapped        (worked out from the rest, never typed by hand)
  layers      one or more of:
                what    a band, a line (H-alpha), a wavelength range, or a field (Mag)
                colour  "natural", or the colour this layer is laid in
  exposure    eye | long, and an amount in stops
  stretch     linear | asinh
```

- One layer of Visible in natural colour, eye exposure: what a person would see. Honesty "actual".
- One layer of anything else: a single band on a ramp. This is "false colour".
- Several layers: a composite. This is "compound wavelengths". The Hubble palette, a press-image composite and
  "Visible with Mag beside it" are all this one case.
- Mag is a layer whose source is a field, not light. Later fields (radiation dose, gravity) join the same way with no
  new mechanism.

Today's nine Light recipes and today's Composite mixes both convert into this record without loss. The two "camera"
and "eye" modes stay as the two ways a Visible layer is turned to colour.

### 3.3 One list

The list of lenses is data: a shipped set in the base presentation pack, the user's own, and any a pack or Orac adds
(the checks in `light.ts` already exist). The bands and lines they may name come from the master sheet's Bands table,
which is already where the Band switch reads its words. `VIEW_BANDS`, the recipes document and the sky's letters all
become readings of that one table.

### 3.4 One control

The Band switch and the Light control become one **Lens** control in the view controls, in the same place on every
view.

- A row of the common ones a click away: Visible, Infrared, Ultraviolet, X-ray, Radio, Mag, Composite.
- **Press the one that is lit again and it steps through the other lenses in that band** (Infrared: Thermal, then
  Near; Visible: Eye, then Camera; Composite: the presets). This is the Wireframe pattern, and the device remembers
  the last one used per band (the code already keeps this, as `lastLight`).
- **Exposure** sits beside it: Eye or Long, with the amount in the menu.
- "Make your own…" in the menu opens the editor: tick layers, pick a colour each, exposure, stretch, name it. This
  is today's Composite panel, grown by one row. Rare, so in the menu.
- Under the picture, always, one line: the lens's name, its honesty word, and how finely this view draws it
  (section 3.6).

### 3.5 One piece of state

The lens in use is part of the view choice (`ViewChoice`), where band, composite and exposure already live. The
separate `light.gm` and `light.players` keys go. A bookmark already stores the view choice, so **a bookmark and a
postcard carry the lens with nothing added**. The camera (`pose`) keeps only where the camera is; its own copy of
exposure and stretch moves into the lens (old postcards still read).

Recommended: the lens **follows you** from system to globe to ground until you change it, as Wireframe's look will,
with the name always shown under the picture so nobody is lost in X-ray. Today the band is forgotten per level and
the Light recipe is device-wide, which is neither one thing nor the other. (Question 5.)

### 3.6 One rule for every view: a ladder, never a refusal

Each view draws each layer at the best of four steps it has, and says which:

| Step | What is drawn | Cost | Who has it |
|---|---|---|---|
| **Marks** | each object one colour, painted on its symbol | none | the flat chart, today |
| **Whole body** | each body one brightness and colour in that band, worked out from its light description and the light reaching it through the light door, laid on its real shape | one number per body | system 3D today for Infrared only. **Becomes the floor for every 3D, True and Wireframe view, written once** |
| **Mapped** | per point, from maps the view already holds: surface temperature, albedo, night lights, aurora, cloud | a colour ramp in the shader; no new textures | galaxy and black hole today. The globe next (thermal Infrared from its temperature map) |
| **Full** | the band's own path through air and dust | per view | later, where it earns it |

Rules:

1. **Always a picture.** No view answers "not drawn here yet" to a lens. The whole-body step is always available.
2. **Never the wrong picture.** A view never shows Visible under another lens's name. The line under the picture
   says the step in plain words: "Infrared: each world one brightness, from its mean temperature."
3. **Dark is an answer.** Most worlds give off no X-rays. The picture is black with the star's corona, and says why.
4. **What the physics gives.** The light arriving comes from the light door (LD1), per band. What a body does with
   it comes from its light description. A view works out neither for itself. Light descriptions are still "stubbed"
   (grey reflectance, a plain thermal glow) until the kernel's light facts land, and the line says so.
5. **Memory.** A lens is a ramp and a few numbers applied in the shader to facts already loaded. One small shared
   ramp texture. No per-lens pictures are kept.
6. Wireframe takes a lens too: the lines or flat faces take the whole-body colour.

Each view's hand-written sentences about bands go; what it can do is read from which steps it implements.

### 3.7 Exposure, honestly and cheaply

The system, ground and black hole views already end in one shared last pass (`renderer/finish.ts`: glare, exposure,
tone map); the globe has its own. Exposure belongs in that pass once, read from the lens, for every True view, with
the globe joining it.

- **Eye.** Adapts to the brightest thing in view, as the ground view's eye already does (`adaptedExposure`, used
  everywhere instead of only on the ground). Beside a sunlit world the stars go, as they really do. Faint light loses
  its colour, because the eye's night vision is colourless: a nebula or aurora seen by eye is grey-green, and the
  rich reds are a camera's. That is one desaturation by brightness in the same pass. Stars stop near magnitude 6.
- **Long.** Gathers more light by a stated factor ("about 1,000 times what the eye takes in"): fainter stars, colour
  in faint gas, aurorae, night sides lit by a moon. Today's Long keeps the sunlit parts from burning out, which makes
  it a composite, and it already says so. Keep that, and keep the label.
- **Amount** (the stops slider in the menu) is the `ev` number that already exists and is never set.
- **Cost:** two numbers into a pass that already runs. Nothing is drawn twice. Fine on a phone.
- **Stays honest:** Long is never called "actual". The line reads "Long exposure: faint light lifted about 1,000
  times. To the eye the night side would be black."
- **Not now:** movement during the exposure (star trails, a moon's smear). While the clock is stopped nothing moves,
  so it only matters for a postcard taken while playing. Banked. (Question 7.)

Long stays the default in True (his ruling of 24 Nov). The control is already there; this makes every True view obey
it, including the ground and the globe.

### 3.8 Take a postcard: the picture is the view

**Ruled by Alex, 30 Nov 2026:** the action is **"Take a postcard"**. A postcard is the only carrier of a picture and
its metadata. There is no separate "photo" or "photograph" in the product, on screen or as a kept thing. A postcard is
a photo that can be sent.

Answer to "could it be anything else?": only in size and patience. So:

> A postcard's front is the current view, drawn again by the same code from the same record (place, date, camera,
> view choice with its lens), at the size asked, refined for longer.

- **One action on every view: "Take a postcard".** It makes a postcard (a bookmark with its camera and date fixed, as
  the postcards design has it) and nothing else. "Save as PNG" is an action on the card.
- Every view gets one optional method, `still(size)`, which runs its own drawing into an off-screen target (PC2 as
  agreed). No second drawing code, no hidden copy of the screen.
- The live view is already most of the way there: a True view left alone for half a second keeps refining itself
  ("sharpen at rest", `renderer/still.ts`, up to 32 averaged frames). A postcard's front is that same refinement at a
  larger size.
- What is on screen is what is taken: lens, exposure, HUD on or off, style. A postcard of a Chart or Wireframe view
  is allowed, since the view can draw it. True with HUD off is simply the default state of True. (Question 4. Since 22 Dec 2026, Alex: every view opens
  with the HUD on so things are labelled, and a postcard has labels where the HUD was chosen; packages/UR3d.md.)
- **Nothing belongs to the postcard alone.** Size and refining time are the only differences, and they are not
  settings of the picture. Exposure amount and stretch become live lens settings. Field of view and framing are
  already the live camera.
- The back reads the lens line from the lens.
- **"See it in another light" is not a separate feature.** On a postcard's front and before taking one, it is the
  same Lens control acting on the same record. One browser test covers the whole journey as a user would do it: open
  a world in True, press Infrared, take a postcard, turn the card over. The front must match the view and the back
  must say Infrared and the step it was drawn at. That test is the proof the system is joined.
- **What goes:** the globe's "Take photograph" button, its store of kept pictures in the browser
  (`renderer/media.ts`: `keepPhoto`, `listPhotos`, `removePhoto`) and the "Keep as postcard" second step beside it.
  Pictures already kept there are offered once as "Save as PNG" before the store is removed, so nothing a user made
  is lost silently. In code, `photograph` and `Photo` are renamed with the work (the function becomes the view's
  `still`), so the word does not creep back.

### 3.9 Players and sensors: one filter

An instrument (eyes, binoculars, a telescope, a ship's infrared array) is data, as the night sky design says: the
bands it catches, how faint, how sharp, how wide.

- **A seat's lenses are the one list, filtered by the bands its instruments catch.** That is the whole mechanism,
  and it is the rule already written (`BandLimits.seat`), now given its input. A lens with a layer the seat cannot
  sense is listed quietly with the reason: "Your sensors do not see X-ray". Visible is never taken away.
- The GM has every lens, and can look through a seat's filter with See as.
- The telescope stops being a private picker in the Window. Its band is the lens. What remains its own are the
  things that truly belong to an instrument and not to a lens: faintness limit, sharpness and field. So the same
  instrument record feeds the sky today and the ship's "Sensor views" when sensor parts land (CM13 part 3).
- Whether a thing is *detected* at all (the Atomic Rockets sensing rules) stays a separate question for the kernel.
  The lens only decides how what is seen is drawn.

### 3.10 What stays separate, on purpose

- **View style** (Chart, 3D, True, Wireframe): what kind of drawing. A lens applies inside each.
- **See as**: whose knowledge and which tools.
- **HUD and overlays**: labels and grids over the picture.
- **Looks for players' screens** (Mono, Tube, Bad signal; example packs 4C): effects on a screen, accepted as their
  own kind. Its "False colour" entry is simply a lens.
- **Hazard map**: a diagram and a screen. A radiation field could later be a lens layer; not proposed now.

## 4. Packages

All presentation code: no kernel change, no golden moves. LN1 to LN4 are systems work in the sense of the systems
audit and should come before more picture content. Builder on Opus; LN5 onward can go to the threads that own each view.

| Package | What | Needs |
|---|---|---|
| **LN1** | The lens record and list (sheet bands; recipes and Composite mixes converted). Lens in the view choice; `light.gm`, `light.players` and the App glue removed. One Lens control replacing Band and Light, with press-again. "lens" in code renamed to See as. A shrink-only ledger of private band lists (system 3D, galaxy 3D, sky, globe, ground) | none |
| **LN2** | The whole-body step, written once on the light door, used by every 3D, True and Wireframe view. The line under the picture. A check that fails when a view names one lens and draws another | LD1 (PR 796) |
| **LN3** | Exposure in `finish` from the lens for every True view: Eye with adaptation and colour loss, Long with its stated factor, the amount. Ground and globe obey it | LN1 |
| **LN4** | Take a postcard: `still()` on the view contract (PC2), globe and system first; `photograph`'s separate inputs, the hidden second view, the globe's "Take photograph" and its kept-picture store retired; one "Take a postcard" on every view; the walk test of 3.8 | LN1, LN3 |
| **LN5** | The globe mapped: thermal Infrared from the temperature map, then Ultraviolet, Radio and X-ray with their honest darkness and aurorae | LN2 |
| **LN6** | Ground and sky take the lens; the telescope's band is the lens; instruments as shared data | LN2, LN3 |
| **LN7** | Seats: a role's instruments filter its lenses on the players' page and the Run desk; ship "Sensor views" read the same list | LN1, sensor parts |
| **LN8** | The lens editor ("Make your own"), lenses in packs, Orac's target for writing one | LN1 |
| **LN9** | The remaining views to the whole-body floor or better: galaxies nearby, cosmic web, size comparison, ships | LN2 |

Wireframe looks (WF1) should be built on the same view-choice pattern at the same time, so there is not an eighth chooser.

## 5. Questions for Alex (all answered 30 Nov 2026: yes to each recommendation; question 6 in his own words)

1. **The word.** "Lens" means how a picture is seen (light, colours, exposure); today's Basic, Running and "As the
   table sees it" keep their on-screen name, See as. Recommend yes.
2. **One control.** Merge Band and Light into one Lens control; pressing the lit one again steps through the lenses
   in that band, as Wireframe will; "Make your own" in its menu. Recommend yes.
3. **Never refuse, never pretend.** Every view draws every lens at least as "each body one brightness in that
   band", and the line under the picture says how finely it was drawn. Recommend yes.
4. **A postcard shows whatever is on screen**, in any style and any lens, HUD as it stands; True with HUD off is just
   the usual case. Recommend yes. (The other choice: a postcard is always True with HUD off, whatever is on screen.)
5. (Replaced 22 Dec 2026, Alex: "each level may have a different lens default - will be good if they are remembered by level": each level opens on its own default and remembers what was last chosen there; packages/UR3b.md.) **The lens follows you** across levels and desks until you change it, one per device, always named under the
   picture. Recommend yes. (The other choice: remembered per desk and level, as Band is now.)
6. **ANSWERED by Alex, 30 Nov 2026:** "Take a POSTCARD. Postcards are the only picture (and metadata) carrier." One
   "Take a postcard" on every view; no separate photograph; Save as PNG on the card. Section 3.8 is written to it.
7. **Long exposure** stays as it is in kind (faint light lifted, bright parts kept, labelled a composite), becomes
   obeyed by every True view, gains an amount; Eye gains adaptation and the loss of colour in faint light. Star
   trails and motion smear are banked. Recommend yes.
8. **Players' sensors are only a filter** on the one list, fed by instrument data shared with the telescope and
   later ship sensor parts. Recommend yes.
9. **Order.** LN1 to LN4 now as one builder thread on Opus, as systems work ahead of new picture content; LN5 to LN9
   handed to the view owners after. Recommend yes, starting once PR 796 (the light door) is merged.
