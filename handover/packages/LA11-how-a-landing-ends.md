# LA11: how a landing film ends, and a view from high over an airless world

Three faults found by the lessons pack "Getting up and back again", on 2 January 2027.

## A craft that never comes down

A capsule on the Moon with nothing to brake with passes 17 km up at 1.67 km/s and never touches the ground. The sum said
so (`still-descending`), but the film added a last moment at height nought and lowered it gently. `toTouchdown`
(`landing-film.ts`) now ends on the kernel's own last moment. The ground shows no craft, and says it is still up there,
how high and how fast. Its hazard line no longer calls that speed a touchdown.

## A craft that is lost

`landingEnd` (`ui-contract/src/landing.ts`) reads the kernel's outcome and answers one of three: it stands, it is still
up, or it is lost. Only a craft that stands is drawn, can be walked round, marks the ground, or can be sent up again.

Not done: broken pieces and a hole. The size of a hole made by a slow, hollow craft needs its own law; the published
ones for rock come out well over for such small hits.

## The white picture

The light meter takes its looks over flat ground out to 30 km. From 17 km over the Moon, whose ground curves away, a
level view found only black sky, so it opened all the way and the ground and hull burned out. It now looks as far as
one and a half times the horizon and lets the ground fall away by the world's own size. Near the ground nothing changes.

## Words

On a world with no air the entry line now says the speed "over the turning ground", not "through the turning air".

## Checks

`landing.test.ts`, `landing-film.test.ts`, `ground-air.test.ts`, and the Moon and Hellas cases in
`mars-landers.e2e.mjs` (`ONLY=moon,hellas`). Seen in Chart for both, and in True (software) over the Moon from outside,
above, the window and behind.
