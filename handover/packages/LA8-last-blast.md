# LA8: a late, hard last burn

Alex, 1 Jan 2027: "An engin can probably go 150% briefly. We need to build onto landing mechanics so this just inherits the last blast? Agree? ...
Part r al....part Hollywood (which is fine for a quick impressive blast)".

Alex, 2 Jan 2027: "the high thrust - what is it called - the falcon 9 dones it". It is a hoverslam, or suicide burn, and the screen calls it that.
Falcon 9 must do it, for one engine at its lowest still pushes more than the empty stage weighs; it does not go past full push, as ours may.

Any craft that sets itself down on rockets can ask for it: it falls for longer, stops in one short burn just over the ground, and settles for the
last second. It replaces `late-blast.ts`, which drew such a burn for the ground's camera alone. Flame, sound, dust, height, g and fuel now all come
from the one flight.

**Who asks.** A craft's `lander` may say `last_blast: true` (the Kittiwake and the Dunlin do), and a tick box on the Land screen turns it on or off
for any craft. A landing that does not ask flies as it did, to the last bit. Players' screens get the same flight.

**How it is flown** (`crates/sse-nav/src/descent.rs`). The burn is planned backwards from the ground by the block `sse.flight.last_blast`: the speed
it settles at, how hard the blast slows it and for how long give the height and speed the blast begins at. Above that it brakes as it always has, but
only down to that speed. It plans on 95% of the push to spare and 80% of the time, so that there is some left to put an error right.

**How hard.** `nav.descent.last_blast` in the base-nav pack: 150% of full for up to 2 s, then 1 s to settle. An engine part may say less or more with
`over_push` and `over_s`. It never pushes harder than what is aboard can bear (`g_limit`). Fudge row LA8-over-push.

**When it does not.** The even way down is always flown first. If the blast would end worse, or the engines cannot hold the craft up, or it is let go
over the ground, it slows evenly and says why ("no hoverslam: ...").

| A 90 t lander, engines at their full push | Blast begins | Most push | Touches at | Fuel against the even way |
|---|---|---|---|---|
| Mars, 2 times its weight | 14 m, 14 m/s | 150% | 2.1 m/s | 0.3% less |
| Earth, 1.8 times | 23 m, 27 m/s | 150% | 2.2 m/s | 7% less |
| A world of 1.8 g under thick air, 1.15 times | 20 m, 22 m/s | 149% | 2.0 m/s | 16% less |

Not done: the tick is not kept on a postcard that flies a landing (it flies as the craft's maker has it); no real engine in the packs states its own
`over_push` yet, so a game master who ticks the box for a historic craft gets the pack's 150%; the blast is not used by a booster's hop home.
