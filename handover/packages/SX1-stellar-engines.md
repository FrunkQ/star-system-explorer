# SX1: engines that move a star

A built thing round a star can push it. The star leaves the path it would have had through the galaxy, and its worlds go
with it. Two engines, as SSE3 had: a mirror held up by the star's light (`shkadov-thruster`) and a jet of the star's own
gas (`caplan-thruster`).

## The chain
- An engine is a built thing's form: `construct.design` `{form: {type, settings, runs}}`. `runs` says when it works:
  `from_s`, `to_s`, `when` (the same conditions a flow's "Starts when" uses, asked of the star) and `off`. With no first date
  it starts at the universe's present, never at the star's birth.
- Start point `built.worked` runs `sse.base.mirror-engine` or `sse.base.jet-engine`, flows of cited blocks (family
  `stellar-engine`), all editable. What comes out is a thrust and the gas taken. One more flow, `sse.base.star-push`, turns
  any thrust on a star into a push, so each quantity has one publisher.
- The push goes to the star's path as dated rows (`sse_cosmos::pushed::Push`). Nothing there knows of engines: anything that
  gives a dated push along a direction can use it. The gas goes to the star as dated draws.

## What follows
- **Path.** The star's own closed-form path plus a stepped difference, kept once per set of pushes. Off, the path is the same
  to the last digit. A path with nothing pushing it pays one look at each built thing's design.
- **Star.** A jet leaves a lighter, dimmer, longer-lived star. A dimmed star lifts less gas, so a jet starves: asked for
  5e13 kg/s, the Sun still has half its mass after a billion years.
- **Worlds.** Orbits widen as one over the star's mass, and their light follows.
- **Limits, said on screen.** Worlds follow while the push is under a quarter of the star's pull on them. A steady push can
  also stretch orbits into long ovals over millions of years (Namouni and Guzzo 2007). Neither is stepped: the screen and
  the look-ahead name the worlds and say the orbits shown leave it out.
- **Look ahead** keeps the drawn star once: `star.before_engines` holds the mass before the draw beside the mass after.

## How small it is
A mirror over half the Sun's sky pushes with 6.4e17 N, 3.2e-13 m/s². After a million years the Sun is 10 m/s faster. In a human
life it moves about a thousand kilometres, a twelfth of the Earth's width. After five million years it is an eighth of a parsec off its path. The 1.28e18 N often
quoted is the limit of a mirror closed nearly all the way round.

## Screens
"Move <system>" on the star map and "Engines that move the star" in Look ahead open one panel
(`packages/views/star-engines`). An engine is worked out and drawn while it is typed, and written only on Edit, as one
change with one Undo. The map draws the old path dashed and the new one solid. The panel holds the old path still, so
what is drawn is only what the engine did, and lists the star's nearest neighbours either way.

## Op
`star_engines` (medium, read only). `try_form` reads an engine that is not in the record.

## Found on the way
The galaxy's own line ends on its last whole ten-million-year step, up to one step short of the calendar's present. A
universe date on a star's path must go through `cosmos::galaxy_now_s` (or the `now` `with_stars` gives), never
`now_gyr`: the first cut started every engine 2 million years late.

## One record with MG1
An engine is one of the megastructures' forms (`sse_nav::forms`), read here through the kernel's `form_of` and its `Runs`.
The ships pack gives its name, settings and starting figures, so the shape and the push read the same ones (a test
compares the panel's). It is built and changed through `put-form.ts`. An engine round a companion star is left out: how a
pair pull each other along is not worked out.

## Left
(Closed when joined with MG1: the maker says an engine with no first date runs "from now on"; the mirror hangs on the side
its star is pushed to and the engine behind it, by `Host::galaxy` and `aim_way`, docks with them.)
Fudge rows SX1. The mirror's shade on the worlds it crosses belongs to the megastructures' light work;
`open_side_brightening` is worked here for it.
