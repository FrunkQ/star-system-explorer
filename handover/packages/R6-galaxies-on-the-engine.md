# R6: galaxies on the collapse engine

Thread "Take the collapse engine up to galaxies", from 26 Dec 2026. Designs: `design/SSE4-galaxies-fed-by-the-web-design.md`
(GW) and `design/SSE4-angular-momentum-account-design.md` (AM). Order: engine books; GW0 to GW3 with a fixed Milky Way; AM1
to AM4; the Milky Way's history; then stars and worlds.

## The books (no golden moved)
`sse_resolve::books`, interface section 3A. A flow now names both ends and everything it carries. Closure is counted in
signed whole units. Nothing live reads them yet.

## GW0: the web as a feeding clock (no golden moved)
`cargo test -p sse-cosmos gw0_report -- --ignored --nocapture`, 125 cells, 5,571 haloes, one universe.

**The rule changed from the design's.** The design guessed `D_stall = δc / (3 |Δt3|)`. Borzyszkowski et al. 2017, read at
source, give the condition itself: a halo grows only while δ > λ1 - λ3 at its own mass. A halo collapsing at growth D has
δ = δc / D, so **`D_stall = δc / (λ1 - λ3)`**. No typical tide is needed and the tide is read at the halo's own mass.
Setting δ to δc / D is our step, not theirs.

| Check | Found | Published |
|---|---|---|
| The web's tide against a Gaussian field's | trace 1.04 to 1.06 of σ; λ1 - λ3 rms 1.13 to 1.16 σ | 1; 1.127 |
| Median stall, 3e11 to 3e12 M☉, share of today's age | 0.45 to 0.46 | 0.54 (their Fig. 2, collapse time) |
| Still fed today, same masses | 10.6% | about 9% |
| Rank correlation of formation with overdensity, 3e11 to 3e12 | +0.13 | not compared with a published figure |
| The same in today's code | +0.64 | |

**Formation dates needed two corrections.** Median half-mass redshift, 3e11 to 3e12, against Correa's 1.25:
- the average line stopped at the stall: 1.99.
- plus the settled halo's creep, its quoted mass rising as the critical density falls (Diemer et al. 2013): 1.60.
- plus closure: the published average includes settled haloes, so a fed one must grow faster than it: **1.46** (16 to 84%:
  0.87 to 1.87). Today's code gives 1.49 (1.04 to 2.10).

So the clock does as well as the tuned dice there. **Caveat: small haloes come out too old**: 2.16 at 1e10 to 3e10, where
Correa has 1.55 and today's code 1.79. There were only 25 haloes above 3e12 and 5 above 1e13, too few to judge.

Web numbers cost 0.32 ms a halo in a test build. 103 of 5,571 catalogued haloes lie inside a bigger one today.
**Decision: the stall clock, not the fallback.** Not measured here: the lumpy share against overdensity, and wasm timing.

## AM0: why the summed spin came out twice too high (no golden moved)
`cargo test -p sse-cosmos am0_report -- --ignored --nocapture`, 400 trees at each of three masses. Median λ' at 1e12 M☉;
simulations give 0.035 to 0.045.

| Orbits | About the host's middle | About the pair's middle |
|---|---|---|
| Today's flat ranges | 0.068 | 0.051 |
| Jiang et al. 2015's fitted spreads | 0.055 | **0.041** |

Two faults, about equal. Our orbits are drawn from flat ranges where the cited paper's are mostly radial, more so for heavy
companions. And the sum left out that the host recoils: turning is about the pair's shared middle, so an equal pair brings
half. Both are corrections to the source, not tuning. At 2e11 and 3e12 the corrected medians are 0.038 and 0.042.

**Still open: the spread.** 0.81 to 0.83 in ln λ' against about 0.5, with 10 to 12% of haloes above 0.1. The three biggest
arrivals carry 0.95 of the summed square, so it is ruled by a few events. The question for Alex (spin from what fell in, or
drawn) should be put with that said. 6 of 1,200 histories hold more than the galaxy's mass; GW1 removes the cause.

## Found on the way, owed
- `Cosmology::growth` (Carroll, Press and Turner's fit) runs backwards after scale factor 2: 1.21 there, 0.53 at 10,
  0.01 at 100, where the exact answer levels off at 1.40. So at far future dates the web and the galaxies' places slide
  back. Fix with GW1: it moves values, so it needs the core lane.
- The infall orbits' flat ranges: Jiang's spreads go in with AM2, or sooner if GW1 redraws the arrivals.
