# Y5v: a picture from the ground said to be at rest before its sky was in (2 Jan 2027)

For some seconds after a landing Titan was drawn without its haze, green, and the page said it was at rest. The door's
`settled` waits for the asks already in the line, then for the picture, then for the asks again. A world's haze is six asks, one
after another, and the cloud's own layout is asked for only once the weather is in, so "rest" could fall between two of them.

The stage has a place for this, `busy` ("still waits on reads it asked for"), and the ground's view never filled it.
It does now, in True: `Surface.svelte` `skyComing`, the haze, the weather and the cloud's layout. It covers every world.

**Seen.** Earth's desert, 24 N 10 E, at dusk on 15 January 2027: the cloud's layout comes about 170 s in (software drawing, two runs
of each build). Before, "rest" came first, under half a sky of cloud that then went; now only with the open sky.

**Checks.** `tests/ui/haze-at-rest.e2e.mjs`, for the PC's True turn: that desert, Titan, Mars and Venus. The desert fails without the
change; the haze alone did not fail every time, being a matter of luck. Passes here in software.

**Left.** The faint stars and an aurora still come in after "rest". On Titan's night side the picture never reaches "rest" but
stays at "proper", as it keeps drawing while lightning could be seen; the weather card says clear sky and the nearest storm 7,500 km off,
so whether `lightningHere` should be set there is worth a look.
