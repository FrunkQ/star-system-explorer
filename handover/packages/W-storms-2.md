# W-storms-2: lasting spots, wakes and outbreaks on any giant

1 Jan 2027, thread "Build giant planets' great storms", after W-storms. Asked by Alex: "I guess what we need are bigger storms", and that it stays quick, with no live fluid simulation. The biggest storm was already the right size; what was missing was the crowd of small ones and the churned belts.

## What was built

1. **Lasting spots** (`sse.weather.spots_alive`, `spot_width`): the number over a size falls as the fourth power of the size (Burgess and Scott 2017), from merging. They join the eddies' own list, so no new shader and no new pass. Jupiter about 200 over 1,000 km (seen: over 200), Saturn 14 to 18, ice giants none.
2. **Outbreaks** (`sse.weather.outbreak_interval`): one in each time the inside heat takes to recharge the air above the deepest cloud. It replaces a switch at 150 K and one chance an orbit, which said Jupiter never has any. The equator's stream and each hemisphere beyond it recharge on their own. Jupiter every 4.5 years in one place, Saturn every 42 on the whole planet.
3. **Wakes** (`sse.weather.wake_share`, `wake_length`): a belt's air slides past a great oval and is set off as it goes by, so most of that belt's tall storms trail the oval downwind.
4. **Saturn's deep water**, 1.1 percent (Li and Ingersoll 2015), in the Sol pack: it had none on record, so its outbreaks had no deep cloud to recharge.
5. **An eddy's cloud is capped once made, not before** (`eddies::lifts`): a fast rise was cut to a band's before its slow build-up. Unevenness round a row, as a share of half the belt-to-zone difference, at 3 and 10 degrees north: 0.12 to 0.28 and 0.16 to 0.19.
6. **Barges in the belts** (`eddies::spots_between`): the same lasting-spot law, in the low-pressure bands, turning the belt's way and ending with the belt's next outbreak. A diagnosis first: between 10 and 30 degrees the winds draw a loose patch of cloud, one deformation radius wide, thinner than the smallest eddy in 0.6 to 10 days, against a deck that lasts 66; only a vortex turning with its belt holds. Jupiter's main northern belt gets 3 or 4, the longest about 8,000 to 10,000 km; Rogers 2017 counts 6 to 14 barges and white ovals there together.
7. **Cloud thins past a belt's average** (`giant_cell`): the belt's cloud is an average round the planet, but the lifts were cut off at it, so sinking air in a belt did nothing. They now run on until no cloud is left, and as far past a zone's. Colour follows on the sinking side only.
8. **The widest spots are carried whole** (`stirring.spots_whole`, 16; `stirred::Carrier`): they ride with the great ovals, not the eddies, in every version of the last stirring (kernel, processor, GPU), from the one carry table. Among the eddies a place inside one was read along its row, so eight days of shear drew it into a streak. A spot that would meet a great oval within the span stays an eddy, and every spot now lies whole inside its band. Without those two, 2.5 percent of Jupiter's cloud crossed an eastward jet (limit 1) and Saturn's oval broke up; now 0.00 percent.
9. **No beads** (`stirred-folds.ts` `oldTaps`, used by the folds, the traced still and both GPU programs): old cloud, most of the picture, was read once a pixel, so a fold thinner than a pixel showed as a string of beads round a great oval. It is now read at 16 places over the pixel, each between its own read place and its neighbours' on that side (a slope straight across the pixel misses a fold that turns back at it), once when the picture is made. Some beads are left at 1,024 wide and hardly any at 2,048. The GPU's pictures match the processor's within a level (WebGL2, software).

Detail along the main belts, 1882-01-15, 1,024 wide: 0.018 before, 0.024 now, and 0.033 after the last stirring (processor). Hubble: 0.075. Finer than 10 degrees: 0.010 against 0.027 (0.013 with the beads). The pictures posted before 14:25 on 1 January left the last stirring out.

Tried on paper and not built: the unevenness stirring keeps up across a gradient, K (dP/dy)^2 t, gives 0.011 to 0.03 of the brightness. Jupiter's belts show 0.075, half of it in stretches over 10 degrees long.

Cost: spots 0.3 ms, wakes and plumes under 3 ms, once a picture, natively; nothing a frame. On an RTX 4070 (1 January, one run each, WebGPU available) the app was at rest in 12.6 s against 11.7 before for Jupiter in 1882, 11.5 against 8.3 in 1892, and 9.2 against 4.3 for Saturn; longest frame gap 442 ms against 281. Saturn's is its cloud: with its deep water it lasts 715 days, so the carry table holds 16,400 eddies, not 4,400. No errors, peak memory the same within 0.1 GB. Pictures: dark ovals in the belts, and the swirls' lines mostly joined; some beading is left at first rest.

## Checks

- `outbreaks_wait_for_the_heat_from_inside`, `a_great_oval_gathers_its_belts_storms_in_its_wake` (without the wake: 70 behind, 76 ahead, red).

- `belts_hold_long_barges_with_thinner_cloud_inside`.
- `ws4_a_storms_outline_keeps_its_shape_for_a_renewal` read wrongly over long times, and is mended with its limits unchanged. Saturn's deep water makes its top cloud last 715 days, not 57. Every point stayed within 0.3 percent of its radius, but the points bunch as they circle, and the mean over them read that as 1.80 to 3.19 against 2.22. It now fits the nearest ellipse. With the storm's shield taken out it still fails (a point's radius moves by 0.58).

## Left

- Belts are still about twice too smooth (0.033 along the main belts after the last stirring, Hubble 0.075). The old cloud, 87 percent of Jupiter's, is drawn with no pattern finer than its eddies' lifts; Jupiter's cloud is measured to have one down to the smallest scale seen (Barrado-Izagirre et al. 2009: slopes of 1.3 then 2.5).
- Jupiter now has about 420 spots and barges over 1,000 km.
- Saturn's outbreaks come about half as often as seen.
- Deep gases count in a giant's upper air (Saturn about 8 percent too heavy, the ice giants likewise).
- Spots live years; most of Jupiter's ordinary ones last weeks.

## Saturn south of 69 degrees S (GS1a): looked into, not a fault

The graphics card's carrying and the processor's part by up to 25,000 km at 78 to 81 degrees S. At 192 places from 60 to 89 degrees S (WebGL2, this branch's Saturn table) their winds agree to 0.015 m/s and one step back to 50 m; poleward of 69 degrees, to 0.005 m/s and 20 m. The flow near 78 degrees S is chaotic: on the processor alone, a start moved by 1 km moves the read by 2,600 km (youngest read) to 21,600 km (oldest), middle values round that row. So neither answer is the right one, and no place is off by more than half the footprint the still reads there. At 76 degrees S, where the same start moves the oldest read 380 km, the two agree to 24 km. No change made.

## Stored answers moved (2 Jan 2027, both storms packages together)

Giants only, no rocky world; the generator epoch rises (`crates/sse-core/epochs/2027-01-02-giants-have-great-storms.md`).

- `weather.json` (Jupiter's field) and `weather-giants.json` (all four: field and layout; Jupiter and Saturn also systems, eddies and flow): band strengths by latitude, the wide equatorial stream, and the new ovals, spots, barges, wakes and outbreaks.
- `surface-regimes.json`: Jupiter's surface and tiles are painted from the same bands.
- Engine: one line of `contract.jsonl` (Jupiter's weather systems), and Jupiter's lines in the areas climate, from-here, place-weather and sound. They read the same clouds.
- `reach/G/`: twelve new files, one for each new block. No old one moved.
- Renderer fixtures `carry.json` and `mixing.json`: the tables the drawing is held to, made again from the same kernel.
