# FE3h: no weave in far cloud, no square of paler ground

30 Dec 2026, thread "Fix speckled clouds and flat land from space". Two faults the film's midday pictures of Earth showed.
Renderer only: no kernel answer moves.

## The weave

From 11 km up the far cloud looked like cloth. The deck's lumps come from one square picture that repeats every 14 deck
thicknesses (about 20 km), squared to north and east, so dozens of repeats stood in rows. The heads on the tops repeated
three times as often.

First try: the picture laid twice at two turns and scales, and added. In software drawing the rows went; on a real card
at 57 km up they were still there, finer (a repeat every 17 pixels instead of 39). Two layings a repeat apart are still
about half alike, and the heads on the tops had finer lumps laid once.

Now each corner of a triangle grid, one repeat to a side, lays the picture its own way: slid and turned by the corner's
number (`laidAt`). Between three corners the readings are mixed as heights off a bell curve and spread evenly again (Heitz
and Neyret 2018). Checked over 40,000 places: the share of sky is kept (0.10, 0.35, 0.70 and 0.90 asked for, each found
within 0.015), and a place one repeat on is no more like the first than any other (under 0.1, where edge to edge is 1).
Nothing comes round again for 61 repeats, over 1,000 km. The site is still under cloud first. The sums on the CPU
(`deckAt`) and in the shader (`scattered`) are the same. The deck, the heads on its tops, their larger lumps and the
broad swell all read it this way.

Cost: three reads of the same small picture in place of one, wherever cloud or its shade is worked out.

Left: the very finest lumps (about 48 to a deck's repeat), seen only from close over the tops, still repeat.

## The square

A paler square of ground lay round the site with a straight edge, 3.8 km off at Starbase. Inside it is the baked ground,
which gives back the sun by the ground's own law (dust and rough soil look brighter along the ground than a matt surface
does: up to 1.7 times for dust with the sun 40 degrees up). The coarser sheets beyond were matt. The colours were the same.

The law is now one module (`gpu-reflect.ts`), and every sheet takes the sun by it, with the mean of the baked ground's
own numbers. The widest sheet, laid for a flight down, does too, so the edge does not move out there instead. Until the
ground is baked the sheets are matt, as before.

An approximation: the sheets take the site's mean, though ground 50 km off may be of another kind.

## Seen

In software drawing: Starbase from 2 km, before and after; the middle Pacific and Belgium from 11 km, before and
after (with the arrival's 3 km limit lifted in both builds for the picture). Pictures:
`sse4/handover-screens/FE3h-screens/`.

On the RTX 4070 (30 Dec, 1f3186f3b against 53a970c84): the repeat (36 to 39 pixels apart) is gone, at 1920 x 1200 and at
4K, and so is the paler square (a step of 11 to 15 levels before, under 1 after). The clouds cost 0.6 to 0.9 ms more a
frame at 1920 x 1200, but 8 ms more at 4K (10.9 to 19.0 from above), too much.

## Cheaper, and no square-edged holes

The same look also showed small square-edged holes from straight above. The pattern was read off 256 levels and then sent
down the bell curve, whose far tail lies 1.5 of its spreads below the next level, so the few texels at the very bottom
stood as one flat pit with a texel's edges. Taking the end level for half a level more left faint smudges in the same
places. Now the picture carries the heights themselves (its green), each from its texel's own place in the order.

That also saves six powers a read. The rest of the cost: the reads were by slopes, which a card does several times slower
than at a level; each corner's slide was worked out afresh and is now one texel of the same picture (blue and alpha); and
the tops, three of a look's four laid patterns, are worked out only for an eye over the deck's foot that can make them
out. In software drawing the picture is the same to a third of a level in 255.

Seen on the RTX 4070 (31 Dec, 46f26ace9): the square edges are gone, the weave stays gone. The graphics card's time at 4K is
14.8 ms from above (10.9 before any of this, 18.7 with the first mend) and 13.5 in two film views (10.6 and 9.9 before), so
whole frames stay under the 16.7 ms of 60 a second. At 1920 x 1200 there is next to no extra.

The lamps' own faces wrote the weather's sums out twice; they are now built inside a function of their own, as the ground is.

Left: through one hole by the ship's nose a straight upright edge shows, about 35 pixels tall. The cloud's pattern has no
step there (`deckAt` read across every line of its grid: no step larger than elsewhere), so it is likely the ground's own.
