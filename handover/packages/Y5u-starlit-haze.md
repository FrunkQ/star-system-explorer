# Y5u: a black sky over lit ground at night (2 Jan 2027)

Seen on Titan at 72 N, 110 W on 15 January 2027: the sky black, the ground brown and lit. It is night there, the Sun 21
degrees down, and the picture stays so once settled. Two causes, both in every world with air.

**Starlight never lit the air.** The night sky's light fell on the ground as if there were no air, and the air gave none of it
back. `renderer/src/night-air.ts` adds up what the air's own tables do with sunlight over 48 directions of an even sky:
what reaches the ground, and how bright the air looks at four heights up the sky. No new physics and nothing per world.
The ground takes that share (`Surface.svelte` `nightLight`), the sky and the air before far ground glow
(`gpu-surface.ts` `skyAlong`, `airTo`), and the meter counts it (`adaptedExposureView` `airGlow`). On Titan a tenth of the
stars' red reaches the ground, a fortieth of their green. The moons' light was already dimmed by the air.

**Twilight was read off a straight line.** The table of the sky's light on the ground falls by powers of ten from one step
to the next once the Sun is down, and was read in between by a straight line: 67,000 times too much on Titan here, twice too
much on Earth with the Sun 6 degrees down. It holds logarithms now, half its columns for a Sun below the horizon and the
day's closest together at sunrise; still one read in the shader. Measured in green between its steps against the sum straight
from the sky: within half a per cent by day, 10% to 6 degrees down, and on Earth up to 1.4 times at 9 to 12 degrees, where the light
falls in a cliff; on Titan up to 2.3 times at 12 to 17 degrees, and more further down, where it is well below starlight.

**Seen** (software drawing, `sse4/handover-screens/Y5u-screens/`): Titan's night orange as its day is, Mars's a dim
brown, a clear desert night on Earth a faint blue; dusk's ground a little darker; day on Titan and Mars as it was.

**Checks.** `night-air.test.ts`: what lands on the ground is what the sky sends, in thick and clear air; no air changes
nothing; the meter; twilight against the sum straight from the sky. The twilight and meter tests seen to fail without their fix.

**Left.** A look in WebGPU on the PC. Moonlight and planetshine still don't light the air. Found, not mended, and on main before this:
for some seconds after a landing Titan is drawn without its haze, green, while the weather is still being read, and the
page already says it is at rest; a postcard taken then is wrong.
