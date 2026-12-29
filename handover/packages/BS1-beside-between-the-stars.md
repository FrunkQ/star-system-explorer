# BS1: standing beside craft between the stars

Thread "Finish the Hail Mary fan pack", 28 Dec 2026. Built on "Show ships in players' 3D view" (`ships_at`, `Told`), VS1, VS2 and AT1.

For Alex's closing shot (27 Dec, 13:21): "the shot os the beetles leaving the speeding hail mary with their engines firing will be a cool shot before a turn and burn to leave the scene and closeout". Until now craft let go of each other between the stars all stood at one point, and nothing there could be looked at. The rule is general: any craft can stand near another and keep its true distance, in a system or out of one.

## Built

- **Metres are kept, never taken from parsecs.** A place between the stars is held in parsecs, good to some metres at best, so the difference of two of them says nothing about craft side by side. What a craft stood off its carrier when it was let go, and how fast it was pushed, are on its drift piece (`off`: whose, `r_m`, `v_m_s`). Left out when there is none, so old logs read the same.
- **`sse_nav::company`** follows both from there: they drift apart by their own slow clocks, and each is moved by its own engines (`star_pushes`: every steady push of a leg). Past 10,000 km, or once either went anywhere else, they are not beside each other.
- **`ships_at`** gives a craft between the stars `near` (`with` the craft the rest were let go from), what holds it, its heading and its burn, as in a system. A player who does not know the carrier is told of the craft by itself.
- **The view.** "See it out there" on the card of a craft between the stars stands the camera beside it in True. There is no world, so nothing is at the middle. It is lit by all the stars together, or by its own or a neighbour's lamps, which are some thousand times brighter, and the camera is set for the craft it stands beside. In infrared a burning engine is white hot. The sky is drawn as a long exposure, on the star map's axes.
- **On a postcard** craft between the stars go together, each with its drift and its burns. The addresses of the system they left stay at home.

## Found on the way, and mended

- A sky asked for at once waited behind the same sky asked for "when it is quiet", which may be a long time. It now goes ahead, and a slower read that lands later never takes stars away (`sky-store.ts`).
- "See it out there" gave up without a word when the ship's build took over nine seconds to come. It waits a minute, and follows the ship if the date it was asked at puts it beside something else.

## Left honest

- F-BS1-sky-from-here, F-BS1-lamps-all-ways, F-BS1-push-in-one-frame.
- A craft let go from one that had no heading is told as at its middle until it drifts off, as in a system.
- If the carrier leaves the space between the stars, those it let go are each told by themselves.
- Infrared has no stars behind, there as anywhere.

## Checks

`company.rs` (metres kept a parsec out, one burning and the other not, one put elsewhere), `stand_tests.rs`, `ships_told_tests.rs`, `card-ships.test.ts`, `space-built.test.ts`, `sky-dome.test.ts`, and `between-stars.e2e.mjs` in True (on the PC's list). Pictures: `sse4/handover-screens/BS1-screens/`.
