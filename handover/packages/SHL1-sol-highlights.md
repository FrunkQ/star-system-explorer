# SHL1: the Solar System highlights pack

Thread "Build a solar system highlights pack", 1 Jan 2027. Alex's asks: a pack of "weird and interesting things we can see and play with. a kind of education orientated pack"; each card answers a question; "we're not cheating here, we're building the physics to visualize what we see".

## What it is
- `store-packs/sol-highlights`, 23 postcards (13 in 0.1.0), written by `scripts/build-sol-highlights.mjs`. It holds no worlds: every card is a place, a date and a camera in the app's own Solar System.
- Every card keeps a picture of its own view. The wall draws a world's first rough face, so it is not used for them.
- `scripts/sol-highlights/places.mjs` only chooses where to stand. On Mercury it agrees with the app's own axes to 0.13°.

## What the physics got right by itself
- Mars's sunset is blue round the Sun and brown elsewhere (dust scattering). Venus's sky is orange, and so is Titan's.
- Mercury's Sun turns back: the point under the Sun reverses on 2 Feb and again on 10 Feb 2027, 1.1° apart, from the spin and the orbit alone.
- The Moon's shadow falls on North Africa on 2 Aug 2027.
- Saturn's rings are bright in May 2017 and nearly dark in May 2025, with the shadows to match.
- Enceladus's jets show from behind and not from in front. Uranus lies on its side with its rings round its equator.

## 0.2.0 (2 Jan 2027)
- Ten new cards, as their physics came in: the biggest raindrops (WX7), the best auroras (AU3), a total eclipse (EC3), Io (VE1, VE3), Europa, Iapetus, Pluto and Triton (IF1 to IF3), Miranda's cliffs (TX2a) and Halley's Comet (SB5). All the old pictures drawn again: the sky's brown glow is gone (Y5s) and Enceladus and Phobos stand where they should (MP1).
- Cameras over a moon are kept as numbers, read from the app's own axes on the card's date (`axesNow` on the 3D chart).
- The eclipse card looks along the Moon's shadow from 20,000 km above Luxor, because the ground view has one lens (60 degrees) and the Sun is a dot in it.
- The aurora card's storm is one the app's own Sun throws, not a recorded one, and its caption says so.
- Halley's card stands 1.3e11 m off. A comet's picture grows once its light arrives, and the camera kept its place in drawn units, so a nearer card was shown from about there and a turned one lost the tails. The comets thread has the mend.

## Still wrong or missing
- Olympus Mons and Valles Marineris show as dark stains from orbit, with little height (seen on the PC, 1 Jan).
- Saturn's hexagon, the Great Red Spot, Jupiter's polar storms. Jupiter's snow and rain cannot be cards: the ground view needs ground.
- Virga over the Taklamakan: almost invisible on a real graphics card, and trees stand on the sand.
- Triton's geysers and dark streaks are not there on the card's date, so its caption does not promise them.

## Sources
- Olympus Mons 21.9 km; Rheasilvia's peak 20 to 25 km, so the card does not call the contest: https://en.wikipedia.org/wiki/List_of_tallest_mountains_in_the_Solar_System
- Valles Marineris: https://www.nasa.gov/image-article/valles-marineris-grand-canyon-of-mars
- Blue sunset: https://www.jpl.nasa.gov/news/nasas-curiosity-rover-views-serene-sundown-on-mars/
- Mercury: https://en.wikipedia.org/wiki/Astronomy_on_Mercury
- Venus, 467 °C and 93 times our pressure: https://science.nasa.gov/venus/venus-facts/
- Titan: https://science.nasa.gov/saturn/moons/titan/facts/
- Eclipse, 6 min 23 s near Luxor: https://en.wikipedia.org/wiki/Solar_eclipse_of_August_2,_2027
- Saturn, solstice: https://www.jpl.nasa.gov/news/cassini-looks-on-as-solstice-arrives-at-saturn/ ; Sun edge-on: https://www.skyatnightmagazine.com/space-science/saturn-ring-plane-crossing
- Enceladus: https://science.nasa.gov/mission/cassini/science/enceladus
- Uranus, 97.77°: https://science.nasa.gov/uranus/facts ; seasons of 21 years: https://earthsky.org/space/what-are-the-seasons-like-on-uranus
- Phobos: https://news.berkeley.edu/?p=54151
- Titan's raindrops, 9.5 mm at most and 1.6 m/s: Lorenz 1993, Planetary and Space Science 41, 647. The app's own storm gives 6 mm at 1.5 m/s, and 13 mm as the largest that holds together.
- Io, Europa, Iapetus, Triton, Verona Rupes, Tombaugh Regio, Halley's Comet, Stickney: their Wikipedia pages, read 2 Jan 2027. Miranda's highest cliff is put at 5 to 20 km, so the card says "probably".

## Checks
- `tests/ui/store-packs.test.ts`, `node scripts/pack.mjs check`, `node scripts/build-sol-highlights.mjs --check`.
- Mercury was seen from the ground on 2, 6 and 10 Feb 2027: the Sun up, lower, then gone, so "run the clock" shows what the card says.
- The pack was added to a campaign and a card pressed on the wall, which opened its place and date.
- The pictures were drawn on a cloud machine with no graphics card, on main joined with PR 1614 (head 07db9ee0). 0.1.0 was opened card by card in True on the PC on 1 Jan; 0.2.0 has not been yet.
