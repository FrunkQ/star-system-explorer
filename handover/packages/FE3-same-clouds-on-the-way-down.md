# FE3: the clouds seen from orbit are the clouds flown through

26 Dec 2026. Alex: "as you approach would you actually see those clouds in close up and pass through or is that another
unconnected level. eg: on Samsa VI would we see cloud cover for the storm?" They were unconnected in two ways.

## Causes

- **The day.** The view from orbit asked the kernel's weather for days from the universe's origin; the landing asked for
  days from the campaign's start. So the storm seen from orbit was not the weather landed in. The planet page also
  asked for day 0 until a campaign date was set, while the chart asked for the date shown.
- **The pattern.** The landing drew one deck with a repeating pattern of its own, with its weather cell's cover, so a
  gap aimed for was not there.

## What changed

- `sky-clock.ts` `weatherDay`: the one sum for the weather's day. The landing (its card, storm finder, haze, sea and
  sound), the planet page and the True faces all use it.
- `ground-cloud-patch.ts`: the orbit view's own pattern (same decks, seed, thresholds) laid out round the site as a
  256 x 256 table out to 2,000 km, fine at the site and coarse at its edge. The deck in `gpu-weather.ts` reads its
  share of cloud and depth there; lumps too small for the orbit pattern (under some 12 km on an Earth) stay the deck's.
- `ground-weather.ts`: the ground's light and the camera's meter go by the cloud over the site, not its cell's share.
  A clear site sees the cloud beyond it. Rain at a wet site has a cloud over it (fudge FE3-shower; see FE3b).

## Checks

- `ground-cloud-patch.test.ts`: the table against the orbit pattern at 60 places worked out separately; the cover and
  depth kept; rain follows its cloud; a gap is a gap.
- Seen on the software renderer only: Ixora coming down through broken cloud, and Samsa VI on the day its storm comes
  (cloud top, inside, rain below). Not yet on the PC's card. Pictures: project files `sse4/handover-screens/FE3-screens/`.

## Left

- A player's screen has no table and keeps the old repeating pattern with the cell's cover.
- The deck still has no shape of its own in depth: no towers or walls to fly between. That is the next step, on Alex's word.
- The table is laid for the day the landing is chosen; cloud does not move on during a descent beyond the wind's drift.

## FE3b: a trace of rain is not a grey day (27 Dec 2026)

Seen on Alex's PC: Arizona with half a millimetre of rain a day was drawn under a full grey sky in steady rain. FE3 put a
shower's cloud over any site whose cell had rain that day, however little: the amount never reached the picture.

- The shower cloud (fudge FE3-shower) now asks how much, not whether: it stands over a site only where at least half the
  cell is under the cloud it rains from, and with that cloud's own share and depth (`ground-weather.ts` `showerOver`).
- Rain falls at a site when at least half the sky over it is cloud, at the kernel's rate. In a dry place's gap it is dry,
  lit and quiet. The sound of rain and the status line now go by the rain drawn; the weather card still gives the day.
- Taking the shower cloud away altogether was tried first: the jungle walk's wettest woods on Ixora (16.6 mm a day, 88%
  storm cloud) stand in a gap of the orbit pattern and went dry.
- Read on Earth from the real kernel, three dates: Arizona on 0.59 mm a day has 29% cover in its cell and open sky over
  the site; the Amazon (7.7 and 9.3), the Congo (12.4) and London (3.3 to 8.9) are fully overcast at the site and raining.
- Left: looks other than True, and players' screens, have no table. They keep the old deck, whose highest lump is over
  the site, so they rain whenever the kernel has any.
