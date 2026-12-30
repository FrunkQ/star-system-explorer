# FE3h: no weave in far cloud, no square of paler ground

30 Dec 2026, thread "Fix speckled clouds and flat land from space". Two faults the film's midday pictures of Earth showed.
Renderer only: no kernel answer moves.

## The weave

From 11 km up the far cloud looked like cloth. The deck's lumps come from one square picture that repeats every 14 deck
thicknesses (about 20 km), squared to north and east, so dozens of repeats stood in rows. The heads on the tops repeated
three times as often.

The picture is now laid twice, turned by 0.37 and 2.5 radians, the second at 0.78 of the scale, and the two are added.
Their repeats fall in step nowhere. The sum of two even spreads is not even, so it is spread evenly again by its own
distribution (`evenly`), and the share of sky covered is still the kernel's: 0.35 and 0.70 asked for, 0.35 and 0.70 found.
The site is still under cloud first, and the wind carries both alike. The sums on the CPU (`deckAt`) and in the shader
(`woven`) are the same.

Cost: one more read of the same picture wherever cloud or its shade is worked out, and one for the heads.

Left: the finest lumps, seen only from close over the tops, still come from one laying.

## The square

A paler square of ground lay round the site with a straight edge, 3.8 km off at Starbase. Inside it is the baked ground,
which gives back the sun by the ground's own law (dust and rough soil look brighter along the ground than a matt surface
does: up to 1.7 times for dust with the sun 40 degrees up). The coarser sheets beyond were matt. The colours were the same.

The law is now one module (`gpu-reflect.ts`), and every sheet takes the sun by it, with the mean of the baked ground's
own numbers. The widest sheet, laid for a flight down, does too, so the edge does not move out there instead. Until the
ground is baked the sheets are matt, as before.

An approximation: the sheets take the site's mean, though ground 50 km off may be of another kind.

## Seen

In software drawing only: Starbase from 2 km, before and after; the middle Pacific and Belgium from 11 km, before and
after (with the arrival's 3 km limit lifted in both builds for the picture). Not yet on a real graphics card. Pictures:
`sse4/handover-screens/FE3h-screens/`.
