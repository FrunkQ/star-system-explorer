# TV23: the director, a landing filmed by rules

Alex, 2 January 2027: "ahhh we could run the shot engine from the physocs engine - each "event - max q max temp are physics flows that could trigger a shot angle - doable? the they CAN invent and tweak their own"; and of the Falcon's landing at sea: "can the angles on this shot be steered by the same cimera director carerma built on physocs flows as for aniother Bug Hunt. And use for tower catehes too".

## Design
Three parts, each doing one thing.

1. **The rules are a flow** (`packs/base-film`, written by `scripts/build-base-film.py`; flow `sse.base-film.landing`). It starts at a new start point, `craft.filmed`. Sixteen readings of one moment of a way down go in: heating, height, falling speed, felt g, its shares of this flight's own hottest and hardest push, height over the cloud's top and bottom and the aurora, thrust and how long it has burned, time to touchdown, distance in its own sizes, how far legs are out or arms shut, and whether anyone is aboard. Out come how strongly each of seventeen moments is happening (the first glow, the hottest moment, into the cloud, the engines light, and so on) and how much each camera has to show, 0 to 1. Each camera's rule is the greatest of the moments wired into it, each times how much it counts there. Anyone may turn a number, wire a moment to another camera, or add a flow of their own at the same start: where two rules speak of one camera, the greater wins.
2. **How long a camera bears the screen** is the pack's too (`provides.other.film`, `sse.film/1`): the least, when it tires, the most, and where it may stand.
3. **The director** (`packages/renderer/src/film-director.ts`) weighs the whole film at once, every half second of watching, and takes the cut that shows the most. So it looks ahead: it leaves a good picture early where a better one is coming. What no rule can say of one moment alone is kept here: a cut costs a second of the best picture, going straight back to the last camera costs 2.5 more, a picture tires, and no camera follows itself.

**What stays as it was**: the legs of the film and their steady speeds (`filmClock` of the hand-cut film), the cameras, and the picture. Presentation only, like a craft's face: nothing in the physics reads it and nothing is recorded.

**Takes**: 1 is the rules as they stand, and what a landing opens with. 0 is the film cut by hand. The films made for the show-off reel ask for take 0 (`scripts/trailer/`). Each one after sees things a little differently (up to 40 percent per camera and leg), the same every time. With no rules in force, takes are dealt as in TV22.

**"Why this shot?"** on the film's bar opens the rule behind the camera on the screen, with that moment's readings in it. Its title says what the shot was chosen for.

**Players' screens** hold no packs, so they are sent the cuts (`film.cut`, `launch.fly.cut`).

## One director for every landing
- **To a pad, on a runway, into a tower's arms (the ship)**: the same flow and cameras, whichever hand-cut list gives the legs.
- **A booster flying back to its tower**: three cameras of its own (`film: "home"` in the pack: a long lens, across the pad, beside the arms) and the one beside it. Take on the launch's bar cuts its way home from when its engines have sent it back until the arms have it; the climb before and the hanging there after stay as cut by hand.
- **Onto a deck at sea**: nothing of its own is needed. `filmedHere` with `empty: true` (nobody aboard: no window, no screen) and `reach` given how far the legs are out.

## Seen in tests
| Way down | By hand | By the rules, take 1 |
|---|---|---|
| The jungle's drop ship, 84 s | outside, window, screen, outside, window, chase, screen, outside, window, screen, ground | outside, window, screen, outside, window, chase, outside, window, screen, ground |
| The booster's last way home | beside it, long lens, pad, arms | the same four, the cuts at other moments |

## Left
- The ship's catch goes to the ground camera at about 800 m, where thin cloud can still hide it for a second or two: cloud over less than half the sky is not told to the rules, as it is not to the hand-cut film.

## Traps
- A flow's formulas take whole numbers from 0 to 32 and their ratios as literals, `max` of two values, and compare like with like.
- The greatest heat and push are the film's own, from its first moment: the whole flight's put the jungle film past its hottest at the start.
- A pack's worked cases run when it loads: changing a number that breaks one gets the pack refused. The flow editor's draft drops the cases that no longer hold.
- A list of packs that an app test checks is one longer (`tests/ui/setup.e2e.mjs`).

Fudges: `docs/fudges/0860-the-director-tv23.md`.
