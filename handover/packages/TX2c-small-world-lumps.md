# TX2c: how lumpy a small world is

1 January 2027. Same thread as TX2a and TX2b. Mimas was drawn from about 60 km down to 60 km up before any crater; the real one is nearly a ball.

## The cause

Below the size where a world counts as round, the sketch gave every world lumps of 12% of its radius. Just above that size it gave none. A pebble and Mimas got the same.

## What it does now

`sse.surface.lumps_held` (new), one block for every solid world, from its radius, mass and share of ice:

1. Strength Y holds up a height h/R = m = Y/(2P), where P is the pressure at the middle (Johnson and McGetchin 1973). This is the small bodies' own law (`room_for_lumps`), with their strengths, off the data sheet.
2. If P is more than Y (m under a half), the middle gives way. Only an outer shell mR deep is stiff. Like a dome it carries the lumps by pushing along itself (Turcotte and others 1981), which gives h/R = 2m². That equals m exactly at a half, so there is no step, and no number had to be chosen for where the change comes.
3. Lumps are never taller than broken bodies start with (typical 12% of the radius, the old number, now only a ceiling).

Lumps are added only where they stand higher than the relief a world's own kind of ground makes, since measured ground already holds what is left of them. So our Moon, Mars, Mercury, Earth and the large moons do not move. A liquid stays level.

Settings on the block: `lumpiest` (0.12) and `tallest` (2.5, how many times the typical lump the tallest is). Strengths are on the data sheet.

## Against what was measured

Nothing was fitted.

| | Typical lump | Tallest | Measured |
|---|---|---|---|
| Mimas | 1.6 km | 4.1 km | typical 0.66 km about its best egg shape, which is itself 3.4 km off a fluid's (Nimmo and others 2011; Dermott and Thomas 1988) |
| Enceladus | 0.9 km | 2.4 km | typical 0.45 km about its best egg shape (Nimmo and others 2011) |
| Miranda | 1.0 km | 2.4 km | about 10 km at most, with coronae and cliffs (Thomas 1988) |
| Hyperion | 16 km | 40 km | 360 by 266 by 205 km: ends 45 km out, sides 32 in |
| Vesta | 6.7 km | 17 km | 19 up, 22 down, with its great south basin (Jaumann and others 2012) |
| Proteus | 1.4 km | 3.4 km | axes 218, 208, 201 km, and irregular: **too smooth here** |
| Phoebe | 13 km | 32 km | axes 109, 109, 102 km: **at least twice too rough here** |

In the app, the catalogued Mimas with its craters now runs from -15 to +10 km (every 6 degrees). It ran from -64 to +67.

A first version faded the lumps with the small bodies' gradual half-way rule. It left Mimas at 3.6 km, three times too lumpy, and was dropped for the shell.

## What is still wrong, and written in the fudge register

- Proteus: its ice is at 30 to 40 K and stronger than the sheet's (1.62 MPa against 1). The strength of ice should follow its temperature.
- Phoebe was hot and round when young, then froze. Its past heat is not weighed here.
- A body far below the round size is drawn in True as its own lump (`small_shape`). Its ground is worked out apart from that, so the two are not joined up yet.

## Checks

`lumps_are_as_tall_as_spacecraft_measured`, `lumps_fade_with_no_step`, `the_ground_wears_the_lumps` (surface); `mimas_is_an_egg_and_no_sponge` (kernel, the catalogued Mimas).

Stored answers that moved: Vesta's, in `surface.json` and `surface-atlas.json`. No other world in them did. The core contract did not move.
