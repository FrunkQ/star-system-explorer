# OB4: the camera's meter reads the shade a cloud lays on the ground

The fault: on the PC (main a2416693, 26 Nov 2026 12:00, Earth at 18.23 N, 4.22 W) flat ground at midday was dark and
brown under a card that said "clear sky", with a beige sheet overhead and blue only near the horizon.

Two causes, the first inferred, the second reproduced:

1. The orbit view's cloud was most likely drawn over a site whose own weather is clear, which FE3c mended on main (28 Dec).
   The older main was not rebuilt to prove it: a deck laid over the site by hand gives the PC's look, and today the same place draws a blue sky and desert at sRGB 151, 111, 62.
2. The camera's meter took all ground for sunlit. The deck's pattern puts its highest lump over the site, so wherever
   there is broken cloud the landing starts in its shadow, exposed for a sun that is not on the ground. The light was
   right (about a third of the sunlit light); the exposure was not.

The mend: `ground-weather.ts` `deckMeter` gives the meter the same shade the shader draws (`sunShare`, `skyUnder`), from
the same pattern, drift and cloud table. Nothing is tuned: a clear sky's exposure is unchanged.

With a 40% cover of depth 6 put over the same site (cloud software drawing, 1280 x 720): exposure 2.55 to 7.2, ground
sRGB 65, 44, 12 to 108, 79, 43. Under a clear sky 2.55 before and after.

Tests: `ground-weather.test.ts` OB4 (the shaded ground is drawn at under half of that without the shade).

Seen, not changed: the many-times-scattered light in the air has no light back from the ground (a known gap, HZ1), so a
clear sky over bright desert is drawn darker than it should be; the light under a lump is the whole deck's mean, not that lump's own.

The box over the picture ("outside 1 bar, 288 K") said the whole world's average as if it were the air at the door,
where the card said this place's own 22 °C. It now says the card's own figures (`outsideFigures`), bare ground at its
hour where there is no air; while the place's weather is still being read, or for another date of the star's life, it
says the world's figure "on average over the world".
