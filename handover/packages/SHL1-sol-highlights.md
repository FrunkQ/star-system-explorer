# SHL1: the Solar System highlights pack

Thread "Build a solar system highlights pack", 1 Jan 2027. Alex's asks: a pack of "weird and interesting things we can see and play with. a kind of education orientated pack"; each card answers a question; "we're not cheating here, we're building the physics to visualize what we see".

## What it is
- `store-packs/sol-highlights`, 13 postcards, written by `scripts/build-sol-highlights.mjs`. It holds no worlds: every card is a place, a date and a camera in the app's own Solar System.
- Cards seen from space are drawn for their picture by the postcard wall. Ground cards keep a picture of the ground view, since the wall does not draw that view again.
- `scripts/sol-highlights/places.mjs` only chooses where to stand. On Mercury it agrees with the app's own axes to 0.13°.

## What the physics got right by itself
- Mars's sunset is blue round the Sun and brown elsewhere (dust scattering). Venus's sky is orange, and so is Titan's.
- Mercury's Sun turns back: the point under the Sun reverses on 2 Feb and again on 10 Feb 2027, 1.1° apart, from the spin and the orbit alone.
- The Moon's shadow falls on North Africa on 2 Aug 2027.
- Saturn's rings are bright in May 2017 and nearly dark in May 2025, with the shadows to match.
- Enceladus's jets show from behind and not from in front. Uranus lies on its side with its rings round its equator.

## What is wrong or missing, each with its own thread
- Auroras from orbit (30 s shutter) and in colour from the ground. Saturn's hexagon, the Great Red Spot, Jupiter's polar storms.
- Europa's cracks, Pluto's heart, Triton's pale ice, Iapetus's two halves.
- Moons, planets and eclipses in the ground sky. Real dates for moons, and Uranus's moons about its equator (a moon's shadow falls on Uranus in 2027 that should not).
- Io's eruptions, Miranda's cliffs, Halley's comet, Titan's rain, Jupiter's snow, virga.
Cameras and pictures for these: project files `sse4/wip/sol-highlights/`.
When moons get real dates, redraw the cards of Enceladus and Phobos.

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

## Checks
- `tests/ui/store-packs.test.ts`, `node scripts/pack.mjs check`, `node scripts/build-sol-highlights.mjs --check`.
- Mercury was seen from the ground on 2, 6 and 10 Feb 2027: the Sun up, lower, then gone, so "run the clock" shows what the card says.
- The pack was added to a campaign and a card pressed on the wall, which opened its place and date.
- The pictures were drawn on a cloud machine with no graphics card. Opening each card in True on a real one is queued for the PC.
