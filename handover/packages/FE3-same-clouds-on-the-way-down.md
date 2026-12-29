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

## FE3c: one cloud base, and one answer for the card and the sky (27 Dec 2026)

Found by "Build space centres for every pack": over the Cape on 15 July 1969 the card said clear sky and the landing drew
a closed grey deck from the ground up. Three causes.

- **No base.** The weather field gave each cloud the bottom of its slice of air (0 m for the lowest). The card already
  worked out where rising air drops the world's own vapour. That sum is now `RuleBlock::cloud_base_m`, used by the field,
  the patch and the card alike: about 430 m as Earth's mean, 472 m at the Cape. Any world, any condensable.
- **No map.** The field was read with no land or sea, so the subtropical sea's low cloud lay over land too. `field`,
  `patch`, `place`, `report` and `column` now read the world's own land (`sse_surface::kept::BroadMap`): the measured map,
  or the heights the climate's own land and coasts already come from. A card's site keeps its own height and shore.
- **Too coarse at a coast.** The orbit picture's texels are 2.8 degrees wide, so the Cape still stood under the sea's
  cloud. The table round a site now takes the site's own cover and depth there (fudge FE3c-site-cloud).

**W7c changed.** W7c put the marine deck only over upwelling water. With the map in, that left Earth's seas too clear, so
the deck now lies over all the sea under the sinking air: the rule worlds without a map have always had, kept off the
land. Upwelling still cools the water. No number is new or changed. The strength, place and width of the deck are the
pack's and the world's own Hadley edge, sea, rain and condensable; the 0.35 and the 8 and 7 degrees are the old stand-ins.

| Earth, mean of 12 dates | Land | Sea | World |
|---|---|---|---|
| MODIS (King et al. 2013, doi:10.1109/TGRS.2012.2227333) | 55% | 72% | 67% |
| Before | 57% | 62% | 60% |
| Map, W7c's deck as it was | 55% | 58% | 57% |
| Map, deck over all the subtropical sea (built) | 55% | 64% | 61% |

The W7c test asked for no deck in mid-ocean. It now asks for one deck over all three seas and 0.25 less cloud on the land
between, and that the cold water is off the right coast on both spins. New: `a_picture_and_a_card_give_one_cloud_from_one_base`.

- A slope's cloud is called nimbostratus only where the slope makes most of it: a plain's near-level ground renamed it.
- Cost: a full read of Earth's cloud takes about 0.25 s more (2.7 to 2.9 s first, 1.9 to 2.2 s after).
- **Open fault:** cloud off Peru (28%) and Namibia (16%) is far too thin for coasts known for their decks. It was so before
  (26% and 14%). Not tuned here.
  `west_coast_deck_scoreboard` (sse-weather, ignored, never a gate) prints the old W7c comparison: the west coast leads by
  0.00 where W7c asked for 0.15. Alex chose this on 28 Dec 2026: relax the test, keep the gap on show.

## FE3d: a sea freezes from its poles, not all at once (29 Dec 2026)

Found by "Make the feature show-off film": Ixora with 0.93 on the ground-temperature law had clouds, and with 0.92 none,
and other coasts. No read failed.

- **Cause.** `climate::conditions` called a sea liquid only where the world's mean was above its freezing point (271 K for
  Earth's sea). At 268.5 K the whole sea went: no evaporation, rain, cloud or currents, though the equator was at 278 K.
  The drawn ground froze by place and still showed 59% sea.
- **Mend.** Below that line the sea is asked of the world frozen over: with ice from pole to pole and no sea to give vapour,
  does its own yearly balance hold any band above the sea's freezing point (`ebm::frozen_sea_melts`)? If it does, the sea
  stays and the climate freezes the rest band by band. If not, the world is ice, as before. Any world, any liquid; no new
  number.
- **Why asked of the ice.** Judged with its sea open, the sea's own vapour and dark water warm the equator by about 9 K,
  and a frozen Earth at a mean of 250 K was handed a warm band. A world frozen all over must stay so (coordinator).
- A world between the two answers could be either, as Earth's own past was. The kernel keeps no memory of which way it
  came, so it takes the ice there: Ixora at 0.90 below is ice, though an open sea could have held on.
- **The other coasts** were another side of the same world: the globe opens facing its largest storm, and there was none.
  0.06% of the ground changed between land and sea, because without rain nothing wore it.

| Factor on Ixora's ground temperature | Mean | Warmest band | Rain before | Rain now |
|---|---|---|---|---|
| 0.93 | 273 K | 290 K | 0.40 m a year | 0.40 |
| 0.92 | 269 K | 287 K | 0 | 0.31 |
| 0.91 | 264 K | 284 K | 0 | 0.23 |
| 0.90 | 260 K | 269 K (frozen) | 0 | 0 |

- Gates: `a_cooling_world_keeps_its_sea_until_it_freezes_over` (Earth at 273, 268 and 215 K) and
  `a_world_frozen_all_over_stays_frozen` (one line between sea and ice from 210 to 280 K, set by the ice's own balance;
  Earth under ice at 250 K has no sea at 1, 4.5, 4.6 and 5.5 billion years; fails when judged with the sea open). No golden
  moves.
- Left: a sea that has just frozen over still goes at once, and with it the little vapour its ice would give off.

## FE3f: a trace of rain is a dry day (29 Dec 2026)

From the PC look at Arizona: "Rain, 7.2 × 10⁻⁸ m a day, clear sky".

- `place::Now.falling` is `none` where the day's fall is a trace (`formations::TRACE_MM_DAY`, 0.2 mm of liquid: the gauge step
  under which weather services write "trace", WMO-No. 8 chapter 6; 0.1 mm on finer gauges). The weather report already
  used 0.2. It is a depth in a gauge, so it holds for any liquid. `falling_mm_day` still says how much. The weather
  panel, the ground view's outside line, the text looks and the drawn drops all follow that one word.
- What dries up on its way down (`virga`, on giants) keeps its name.
- Two saved answers in `areas/place-weather.jsonl` move on purpose: 0.09 mm of snow, and Titan's drizzle of 0 mm.
- Gate: `a_trace_of_rain_is_a_dry_day` (Earth and Titan, 200 places and days each).
