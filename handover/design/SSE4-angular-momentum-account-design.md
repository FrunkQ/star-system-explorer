# SSE4: one angular momentum account per galaxy (track AM)

Status: **proposal, 25 Dec 2026. Design only, nothing built.** Asked by Alex on 25 Dec ("Yes" to designing it, after asking
whether a collision changes a galaxy's angular momentum). Written by the thread "Design one angular momentum account".
Code read at main `12f1273` (GH6 tidal dwarfs merged). The numbers in section 3 come from a throwaway survey that is not in
the repo; its patch and output are in project files `sse4/designs/angular-momentum-reads/`.

## 1. In short

Today a galaxy has one spin number, drawn at birth, kept for life, and its disc size is that number times the halo's size.
Companions lose angular momentum to drag and to their tails, and nobody receives it.

The proposal is one account per galaxy, kept the way the matter budget is kept: a small set of named entries (orbits, dark
halo, hot gas, disc gas, disc stars, bulge, remains, thrown-out gas), each holding a direction as well as an amount, and every
event moves angular momentum from one entry to another with nothing made or lost. Disc size, the disc's tilt, which way the gas
turns against the stars, and how fast a bulge rotates are then **read off the account**. None of them is a setting any more.

Three things the survey found, which shape the design:

1. **The halo is where it nearly all goes.** A heavy companion's orbit holds about 200 times the host disc's angular momentum
   when it falls in. 99.5% of that has gone to drag and stripping before it reaches the centre. So "what the orbit loses"
   lands in the dark halo, and the galaxy feels it later, through the gas that cools out of that halo.
2. **A merger does not flip a disc directly.** In 429 heavy mergers, what the companion's own stars and gas bring to the
   centre is 2% of the disc's angular momentum (middle value), a tilt of under one degree, and not one flip. The turning over
   that real galaxies show comes by the slower road: the merger turns the halo, the halo's gas cools the new way, and a
   gas-poor galaxy is left with gas turning against its stars.
3. **The 0.6 in the disc size rule is not needed.** If a disc simply keeps the angular momentum its gas arrived with, discs of
   Milky Way size come out at 0.54 of today's formula without the factor (the code has 0.6, observers measure about 0.6), and
   the heaviest galaxies come out at 0.24, which is the known gap between spirals and ellipticals. One cause replaces one
   fudge and explains a second thing for free.

It costs almost nothing in speed. It changes every disc size, so many galaxies will look different, and it moves the core
golden three times.

## 2. What the code does today

| Thing | Today | Where |
|---|---|---|
| Halo spin | one keyed draw, lognormal, middle 0.035, spread 0.5 (Bullock et al. 2001); never changes | `haloes.rs` 418 |
| Disc size | 0.6 x spin / root 2 x the halo's radius at that date (Mo, Mao and White 1998, simplified) | `galaxy.rs` 563, `home.rs` 178 |
| Disc axis | +z of the galaxy's frame, for life. Every orbit's "forward or backward" is measured against it | `infall.rs` 969 |
| A companion's orbit | drawn at infall: any direction as likely, speed 0.9 to 1.4 of the halo's, 0.3 to 1.0 of it inward | `infall.rs` 465 |
| Drag | slows the companion (Chandrasekhar 1943). What it takes is not given to anything | `infall.rs` `follow_with` |
| Tails and streams | each thrown cell and each batch of stars has its own place and speed, so its own angular momentum; the disc it left is not debited | `tails.rs`, `remains.rs` |
| A merger | host disc stars move to the bulge by the mass ratio, less if gas-rich (Hopkins et al. 2009); the companion's stars go to the bulge; a burst. Direction is not used | `feed.rs` 612 |
| Tilt | a mark whose strength is the mass ratio and which fades in 4 Gyr. The direction is recorded but no angle is worked out | `feed.rs` 655 |
| The arriving disc's lean | a second, separate keyed draw, used only by the tails | `tails.rs` 128 |

So the same quantity has three unconnected sources (the spin draw, the orbit draws, the lean draw) and no ledger.

## 3. What a survey of 150 galaxies shows

150 galaxies (halo masses 2e11, 1e12 and 3e12 solar masses, 50 each, the same set the tails survey used), each fed by its
whole tree at Chart level. Nothing was tuned; nothing is in the repo.

| Measured | Result |
|---|---|
| Heavy companions (3% of the host or more) that merged, per galaxy | 2.8 to 2.9; 429 in all |
| Their orbit's angular momentum at infall, over the host disc's at the merger | middle 205 (76 to 517) |
| Share of it gone before reaching the centre | middle 99.5% |
| What the companion's stars and gas bring to the centre, over the disc's | middle 0.018 (0.002 to 0.094); 0.075 in the heaviest hosts |
| Tilt that alone would cause | middle 0.7 degrees; over 10 degrees in 5%; a flip in none of 429 |
| What one heavy companion's orbit hands the halo, over the halo's whole drawn spin | middle 0.33 (0.10 to 1.14); all of a galaxy's heavy companions together, middle 1.6 |
| Halo spin if it were simply the sum of everything that fell in | middle 0.067 to 0.078, spread 0.8 to 1.0. Simulations: 0.035 to 0.045, spread 0.5 to 0.56 |
| Angular momentum of the gas that built the disc, over today's formula without the 0.6 | 0.68 at 2e11, 0.54 at 1e12, 0.24 at 3e12 |
| Galaxies with a heavy merger in the last 5 Gyr | 71 of 150 |

Reading:
- The halo's spin and the orbits are two answers to one question, and they disagree by about two (row 7). That has to be
  understood before anything is built: package AM0.
- The halo's direction is largely set by its heaviest companion (row 6). Bell et al. 2026 find the same in a big simulation:
  80% of Milky Way mass galaxies end up turning with their biggest merger's orbit, with about a 50% change in their
  angular momentum per unit mass.
- Row 8 is the pleasant surprise of section 1, point 3.

## 4. The account

One record per galaxy, written level-free so anything else that turns can use it later:

```
Turning { j: [x, y, z],   // angular momentum, solar masses x kpc x km/s, in the halo's own fixed frame
          k }              // "gross" turning: the sum of the sizes of everything added, never cancelled
```

`j` is what is conserved. `k` is kept only for stars, and it is what lets two discs turning opposite ways sit in one galaxy
without the sums saying "no rotation, so no size": size comes from `k`, direction and net rotation from `j`.

Entries (each a `Turning`, each beside the mass entry of the same name that already exists):

| Entry | Holds |
|---|---|
| `orbit` (one per companion) | its mass x place x speed. Read off its stored path at any date; never stored |
| `halo` | the dark matter |
| `hot` | the hot halo gas |
| `gas` | the cold gas disc |
| `disc` | the disc stars (`j` and `k`) |
| `bulge` | the bulge stars |
| `remains` | stellar halo, streams, shells, tails, tidal dwarfs. Read off their own paths |
| `out` | gas thrown out of the galaxy |

**The rule that makes it an account:** at every stored date the entries add up to what came in (the halo's own growth, each
companion's orbit and own account at infall). A test checks that to rounding, for every galaxy in the survey set.

## 5. The flows

Every row is a dated transfer with two ends. Nearly every number is already worked out by today's code and thrown away.

| # | Event | From, to | How much |
|---|---|---|---|
| 1 | The halo grows | outside to `halo` and `hot` | question 1 |
| 2 | A companion falls in | opens its `orbit` | its drawn place and speed (today's draw); its own galaxy brings its own account |
| 3 | Drag | `orbit` to `halo`, `hot` | the change in the orbit between two stored path points, less what left with lost mass. No new orbit sums |
| 4 | Stripping | `orbit` to `halo` (dark), `remains` (stars), `hot` (gas pushed out) | each batch's own place and speed, already stored |
| 5 | A close pass twists the disc | `orbit` to `disc`, `gas` | closed form, below |
| 6 | Gas cools | `hot` to `gas` | the cooled mass x the hot gas's angular momentum per unit mass, all of it |
| 7 | Stars form | `gas` to `disc` | at the gas's own value and direction |
| 8 | Winds, and their return | `gas` to `out`, and back | at the value it left with |
| 9 | Tails are thrown | `disc`, `gas` to `remains` | each cell's own, already on the sheet |
| 10 | The companion reaches the centre | its stars to `bulge`, its gas to `gas`, its dark matter to `halo` | its last place and speed, plus its own entries |
| 11 | The merger stirs the host | `disc` to `bulge` | the share of disc stars today's rule already moves takes its share with it; in the bulge they add as arrows, so opposed ones cancel |
| 12 | Gas meets gas turning another way | within `gas` | the arrows add; the turning that cancels is gas that can no longer orbit where it was, and that mass falls to the centre |
| 13 | Misaligned gas settles | `gas` to `disc` | the gas disc swings into the stars' plane (the same way round or the opposite, whichever is nearer) over a few turns; the part of its angular momentum across the plane goes to the stars, which tilt a little |

Row 5, the twist of a pass: a thin disc of mass M and scale length R, with a body of mass m at distance r in direction n,
feels a twisting force 9 G m M R^2 (n.z)(n x z) / r^3, summed over the stored path points near the pass. The companion's orbit
loses the same amount. For a companion with 0.3 of the mass inside its distance, passing at ten scale lengths, that is about
five degrees. Inside the disc the formula is softened (a fudge, named in section 11). The closed form was checked
before AM3 was built (29 Dec 2026): it is Wang et al. 2026's pull on a ring (appendix F) summed over an exponential disc, and a star-by-star sum agrees.

Rows 12 and 13 need the gas and the stars kept as separate entries. That is what lets a gas-poor galaxy end up with gas
turning against its stars.

## 6. What is read off the account

| Read | Rule | Replaces |
|---|---|---|
| Disc size | `disc.k` / (2 x disc stars x rotation speed): an exponential disc on a flat rotation curve | spin x 0.6 x halo radius |
| Disc axis through time | the direction of `disc.j` | +z for life |
| Forward or backward pass | the orbit against the disc's axis **at that date** | against +z |
| Tilt and warp angles | the angle the axis actually moved | a strength equal to the mass ratio |
| Gas against stars | the angle between `gas.j` and `disc.j`: aligned, tilted (a dust lane across the galaxy, a polar ring), or counter-rotating | nothing |
| Two star discs turning opposite ways | (`disc.k` - size of `disc.j`) / 2 `disc.k`, called when above a named "seen" share | nothing |
| Bulge: fast or slow rotator | `bulge.j` against its mass, size and star speeds | nothing |
| Halo spin | `halo.j` against the halo's mass, radius and speed | the draw (question 1) |
| The arriving galaxy's lean (tails) | its own account's disc axis | the second draw |

No gates anywhere: every label is read afterwards, as fates and marks are today.

## 7. Fit to the collapse engine and the budgets

- The matter budget of a galaxy lives in `feed.rs` (`Infall` takes baryons back from smooth inflow so the budget closes). The
  account sits beside it in the same loop, entry for entry.
- On the engine's level rows (R6, `halo` and `progenitor`, not started): angular momentum is a second stock on the same rows,
  three signed whole-number ids (`turn.x`, `turn.y`, `turn.z`) beside `matter`, and each row of section 5 is a `flow` with two
  ends. One thing to settle with the engine's builder, not with Alex: a claim on these stocks can be negative.
- The record and its closure test know nothing about galaxies. A star's disc, a pair of stars swapping mass, a planet and its
  moons could take the same record later. No plan to move them now.
- One orbit draw now feeds three things (the companion's path, the halo's spin, the disc's history), and two draws go
  (the spin draw under question 1, the lean draw).

## 8. Figures as named settings

In the cosmology pack under `spin`, read through the settings door, each with a usual range that warns and never refuses,
listed for Orac in the agreed `figures` shape:

| Figure | Start | Usual range | Meaning |
|---|---|---|---|
| `spin.cooling_keeps` | 1.0 | 0.3 to 1 | share of its angular momentum gas keeps as it cools. Replaces `disc_factor` |
| `spin.wind_takes` | 1.0 | 0.5 to 2 | a wind's angular momentum per unit mass over the disc's |
| `spin.settle_turns` | 3 | 1 to 10 | disc turns for misaligned gas to settle |
| `spin.twist_soften_scales` | 2.2 | 1 to 4 | inside this many scale lengths a pass's twist is softened |
| `spin.counter_seen` | 0.1 | 0.02 to 0.3 | share of disc stars turning the other way at which it is called |

History edits, for the user or Orac ("give this merger a backward orbit", "turn this galaxy over", "a different spin", which
the galaxy design already lists): each is one authored entry in the account, acting from its date on.

## 9. What changes in existing galaxies

- **Every disc changes size.** With a steady halo spin: about 14% larger at 2e11, 10% smaller at 1e12, 60% smaller at 3e12
  (from row 8 of section 3). Under question 1's first choice each galaxy's spin also becomes its own history, so the spread
  between galaxies of one mass changes too.
- **What follows from disc size:** which galaxies are barred (the bar test uses it), arm patterns, where the star-forming
  rings sit, the star density round a home system and so its night sky, how big far galaxies look, how easily a satellite
  loses its gas, which passes throw tails. The home galaxy is chosen by wished disc size, so the home may be a different halo.
- **Tilts become real angles**, mostly a few degrees, and the disc's plane can differ from the plane its old streams lie in.
- **New things that can appear:** a disc re-grown along its biggest merger's orbit; gas turning against the stars, or at an
  angle to them, in gas-poor galaxies; slow and fast rotating bulges.
- **What does not change:** the companions' paths, the tails' and dwarfs' own physics, masses, star formation histories.
- Roughly half the heavy galaxies (71 of 150) had a heavy merger in the last 5 Gyr; those are where the look moves most.
- Nobody has saved data, so no migration. The generator epoch moves with the first package that changes values.

## 10. Cost

- **Speed:** a fed galaxy takes about half a second of processor time natively at Chart level (150 took about 80 s of
  processor time in the survey). The account adds a handful of three-number sums per history step, and one read of each
  companion's stored path. My estimate is under 1%; AM1 measures it. No new orbit is followed, no iteration.
- **Space:** nothing saved (it is worked out again from the same keys). Sent to the picture: the disc's axis at a few dates,
  under 1 kB a galaxy. Kernel size: small, to be measured in AM1.
- **Quick estimates of unscanned galaxies** (the web supply design's one table): the template runs already exist; the disc
  size they report comes from the same rule, so an "about" figure costs nothing extra.
- **The cost that matters is not speed:** three core golden moves, and every galaxy picture checked again on the PC.

## 11. Fudges and what is left out

- **One pass (extends F47).** A companion's path, and the heating it takes crossing the disc, are worked out against the disc
  where it was born. The account then re-reads the stored path against the tilted disc for everything else. Wrong for the few
  galaxies whose disc tilts a lot while a companion is still crossing it. Keeps every companion a function of itself alone.
- The twist of a pass is softened inside the disc by a named figure.
- Disc size assumes a flat rotation curve.
- Bursts driven by a forward pass (the disc's own bar wringing gas inward) keep today's mass-ratio rule; only gas cancelled by
  gas (row 12) is new.
- Left out: the black hole's spin and jet axis; a halo that is not round; companions pulling on each other.

## 12. Checks (scoreboards, nothing tuned to them)

- **Closure:** entries add up at every stored date, every galaxy in the survey set. Seen to go red with the drag's credit
  removed before it is trusted.
- Halo spin spread against simulations: middle 0.035 to 0.045, spread 0.5 to 0.56 (Bullock et al. 2001; Vitvitska et al.
  2002); spin jumps at a major merger and falls slowly between (Vitvitska et al. 2002).
- Disc angular momentum per unit mass against stellar mass: slope 0.55, scatter 0.17 dex (Posti et al. 2018); discs keep
  about 0.6 of today's halo value (Mancera Pina et al. 2021); ellipticals 3 to 7 times lower (Romanowsky and Fall 2012).
- Aligned with the biggest merger's orbit: 80% of Milky Way mass galaxies in a simulation (Bell et al. 2026).
- Gas misaligned with stars by over 30 degrees: 11% of all, 45% of early types, 5% of late types (Bryant et al. 2019).
  Counter-rotating gas: 3% (Beom et al. 2024). Counter-rotating star discs: about 1.5% (Bao et al. 2026).
- GH6's own checks still hold (forward passes throw more than backward ones).

## 13. Packages

| Package | What | Golden | Size |
|---|---|---|---|
| AM0 measure | The survey as a kept, ignored test and scoreboard. Find out why the summed orbits give twice the simulated halo spin and twice the spread: the orbit draw is two flat ranges where the cited paper has a peaked spread; mass and angular momentum that end beyond the halo's edge; how big the tree's biggest members are. Settles question 1 | none | 1 day |
| AM1 the ledger, read only | The record, the entries, flows 2 to 4 and 6 to 11 worked out beside today's loop; the closure test; op `galaxy_spin`; a row on the galaxy chart. Nothing reads it, no galaxy changes | none | 2 days |
| AM2 disc size from the account | `disc_kpc` read off the account; `disc_factor` goes; halo entry by question 1; home wish checked; before and after pictures of the showcase on the PC | core, once; generator epoch | 2 to 3 days |
| AM3 the moving axis | Flow 5; axis through time; passes and tails read against it; tilt and warp marks carry angles; the lean draw goes; the picture reads the axis (render thread, small). Built 29 Dec 2026, but for the lean draw, which stays as a companion's own spin | core, once | done |
| AM6 a companion's gas, pass by pass (added) | Built with AM3, 29 Dec 2026: rows 4 and 10 carry a companion's gas at the dates its orbit loses it. Log: `handover/packages/R6-galaxies-on-the-engine.md` | core, once | done |
| AM4 gas and stars apart | Flows 12 and 13; counter-rotating and misaligned gas; bulge rotation; chart words; a mark the picture can draw (dust lane at an angle, polar ring) | core, once | 3 days |
| AM5 hooks | The figures of section 8 in the pack and in Orac's list; history edits; the engine's stock when R6 lands | pack hash | 1 to 2 days |

About two weeks of one builder, Opus. Files: `infall.rs`, `feed.rs`, `galaxy.rs`, `tails.rs`, `haloes.rs`, so it follows the
changeable galaxy figures in the same thread or after it, never beside it.

### 13.1 Great mergers that outrun the mass (added 25 Dec, from the tails thread)

The tails thread found that about 3 in 400 galaxy histories add up to more mass than the galaxy has. Checked in the code:
great mergers are keyed dice in redshift (`haloes.rs` 494, the Fakhouri rate), each drawn without looking at the others, and
the tree then takes them as pins and gives the rest `1 - the pins' shares` (`assembly.rs` 168), which goes below zero when the
pins together exceed the whole.

Where the fix belongs, so galaxies change once:
- **Its proper home is the web supply package (GW1)**, which is already accepted and already deletes these dice: great and
  small mergers both come from the one tree, so they cannot outrun the budget. Nothing extra to design.
- **If AM2 is built before GW1**, AM2 carries a small fix in the same golden move: pins claim from the budget in date order,
  and one that does not fit is cut to what is left. That is a stopgap GW1 then removes.
- **Not in AM0 or AM1.** They change no galaxy. But both must know about it: AM1's closure test will go red on exactly these
  histories (which is the test doing its job), so it lists them as known and owed until the fix lands; and AM0's sum of
  orbits must count the pinned great mergers too. The survey in section 3 used median haloes, which have no pinned great
  mergers, so its heavy companions are all from the tree's own fill. With pins the factor of two in row 7 can only grow.

This adds weight to question 4 (AM2 onward after the web supply work) and changes no question.

## 14. Questions for Alex

1. **Should a halo's spin be the sum of what fell into it, instead of a draw?** Recommended: **yes, try it first.** It is the
   cause, it removes a draw, and it is what turns galaxies toward their biggest merger. But the first sum comes out twice too
   high and twice too spread, so AM0 must explain that honestly. If it cannot, the drawn spread stays as the size (a cited
   fallback with a fudge row) and the tree sets only the direction and the changes.
2. **Every disc changes size, and the heaviest galaxies' discs shrink by about 60%. Go ahead?** Recommended: **yes.** It
   replaces the 0.6 with its cause and matches what is measured. You see before and after pictures of the showcase galaxies
   before AM2 merges.
3. **Keep gas and stars apart, so gas can turn against the stars or lie across them?** Recommended: **yes, as the last
   package.** It is where the direction of a collision becomes something you can see and tell a story about.
4. **Order: AM0 and AM1 straight after the changeable figures (they change no galaxy), and AM2 onward after the web supply
   work, so galaxies change their look once and not twice?** Recommended: **yes.**
5. **A plain "Angular momentum" row on the galaxy chart, and history edits such as "make this merger come in backward"?**
   Recommended: **yes**, in AM1 and AM5.

## 15. Sources

In the code already: Bullock et al. 2001 (halo spin); Mo, Mao and White 1998 (disc size); Jiang et al. 2015 (infall orbits);
Chandrasekhar 1943 (drag); Hopkins et al. 2009 (bulge growth); Toomre and Toomre 1972 (tails).

New here, found on Consensus on 25 Dec 2026, to go through the cited-paper check when the first code lands:
- Vitvitska et al. 2002, ApJ 581, 799, doi:10.1086/344361. Halo spin as a random walk of what falls in.
- Maller, Dekel and Somerville 2002, MNRAS 329, 423, doi:10.1046/j.1365-8711.2002.04983.x. The same, and by tides; both need tuning.
- Benson, Behrens and Lu 2020, MNRAS, doi:10.1093/mnras/staa1777. The random walk with newer orbits; small but real changes to disc sizes.
- Bell et al. 2026, Open Journal of Astrophysics, doi:10.33232/001c.161450. Galaxies re-aligned by their biggest merger.
- Romanowsky and Fall 2012, ApJS 203, 17, doi:10.1088/0067-0049/203/2/17. Spirals and ellipticals on two parallel tracks.
- Posti et al. 2018, A&A, doi:10.1051/0004-6361/201833091. The relation from dwarfs to big spirals.
- Mancera Pina et al. 2021, A&A, doi:10.1051/0004-6361/202039340. Discs keep about 0.6.
- Bryant et al. 2019, MNRAS, doi:10.1093/mnras/sty3122. Gas and star misalignments.
- Beom, Walterbos and Bizyaev 2024, AJ, doi:10.3847/1538-3881/ad6f0b. Counter-rotating gas.
- Bao et al. 2026, ApJ, doi:10.3847/1538-4357/ae4ebb. Counter-rotating star discs.
- Codis et al. 2012, MNRAS, doi:10.1111/j.1365-2966.2012.21636.x. Spin against the web's threads: a later free check once infall directions come from the web.
