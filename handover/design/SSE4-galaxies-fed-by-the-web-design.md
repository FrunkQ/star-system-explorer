# Galaxies fed by the cosmic web: supply, mergers and the quick estimate (track GW)

Status: **accepted by Alex, 9 Dec 2026** (section 14); written 8 Dec 2026, thread "Design galaxies fed by the cosmic web" (Fable, design only). Nothing was built or run. Entered the repo with GW0, 26 Dec 2026.

Read from: main at `a51584b6`; the rings branch `claude/project-thread-5pob8l` at `93d30b83` (the consumer); the collapse engine branch `claude/project-thread-2vo3xt` (PR 1009, R0). Files read in full or in their key functions: `sse-cosmos` `web.rs`, `haloes.rs`, `assembly.rs`, `infall.rs`, `feed.rs`, `galaxy.rs`, `ledger.rs`, `home.rs`; the one-engine interface and level rows; the kept-results store; the one-collapse audit; the galaxy histories design sections 7, 9 and 10.

Alex's asks (8 Dec):

- "the mergers and extra gas would entirely be found by the galactic vector and if it is passing through galactic filament (matter) or void (none). So we have some extra data we can mine from our own simulation"
- "each galaxy can steal mass from the filament/other galaxies :)"
- "if we can do galaxies better, with more interesting histories with the information we have without slowing things down a LOT. remember the detail is only resolved when you need to know the info. 'Estimates' can be made quickly (a provisional analysis) before a proper scan. And galaxies are 'hard to scan', so approximations are likely okay"
- "The Milky Way is a larger galaxy than most, probably through accretion and mergers... are we not taking the MW life into account?"

## 1. Short answers

1. **Yes, the web already holds what we need, and we are throwing most of it away.** Every halo sits at a known point of the web. At that point the web gives, for free and in closed form, the pull and stretch of everything around it (three numbers), the direction and speed it drifts, and which catalogued neighbours it is closing on. Today a halo's growth curve is the average curve plus a dice roll, and its merger dates are dice at the average rate. Both dice go.
2. **One correction to the picture.** A galaxy does not cross filaments like a ship crossing currents. It rides along with the matter round it. What changes over its life is what that matter is doing: still falling in on it, or being stretched past it along a filament toward a bigger knot. Published simulations are clear on the result, and it is not "filament fed, void starved":
   - **Voids**: few neighbours, almost no mergers, but a thin steady trickle of loose gas that never stops. Void galaxies are small, young and still forming stars.
   - **Thick filaments**: a small galaxy inside a filament wider than itself is **starved of loose gas** (the matter streams past it to the knot), but it meets other galaxies far more often. Old, stalled, collision-marked.
   - **Knots, and big galaxies at the meeting point of thin filaments**: fed from every side and merging often. This is where the giants are built.
   So "void means none" holds for mergers. For loose gas it is the thick filament, not the void, that shuts the tap. Sources in section 10.
3. **Stealing is how the books close.** Each 8 Mpc web cell already has a fixed amount of matter, and the haloes drawn in it already claim their share from the top down. This design carries that budget through time: at every date, cell matter = matter in each halo + loose matter. A halo grows only by taking loose matter from the cell or by taking another halo. What one takes the other loses, as a dated transfer that names both ends.
4. **Two levels of working, and only one needs real time.** Every galaxy gets a **quick estimate** from its mass and its web numbers (microseconds, a table read). The visited galaxy and its near neighbours get the **full working** (the rings package), in the background, once, then kept. The estimate and the full working share the same identity (mass, place, feeding history, merger dates and partners), so a scan sharpens numbers but never rewrites the story.
5. **The Milky Way.** With this in place a Milky Way stops being luck. A halo fed early and then left alone makes more stars than the typical halo of its mass (section 10, Matthee 2017). The home search can ask for exactly that, using the quick estimate.
6. **Cost.** It should make things faster, not slower: the 1,500 galaxy runs behind the first sky read become table reads, and the merger-rate integral (8.6 s of the 6 Dec speed tour) is deleted. The new cost is about a third of a millisecond per halo for its web numbers. These are estimates; package GW0 measures them before anything is wired.
7. **Build**: four packages, about 5 to 7 days for one Opus builder, two core golden moves, queued behind the rings PR.

## 2. What is there today (checked in the code)

Tied to the web already:

- A cell's matter is the web's density there times its volume (`haloes.rs` `cell_from`). Halo counts per mass bin are raised or lowered by the cell's overdensity and drawn from the biggest bin down under that budget.
- Each halo sits on the highest of six candidate points of the web. Its place at any date is one Zel'dovich step from there, and that step's velocity is its drift (`Haloes::place`, GZ15). This is "the galactic vector".
- The cell's matter ledger closes (`ledger.rs`).

Not tied:

| What | Today | File |
|---|---|---|
| Growth curve | The average curve for its mass (Correa 2015), shifted by a tuned 0.3 times the cell's overdensity and a random 0.3 scatter | `haloes.rs` `correa`, `formation_environment`, `formation_scatter` |
| Major mergers | Dice at the average rate for its mass (Fakhouri 2010), blind to the web and to real neighbours | `haloes.rs` `mergers` |
| Smaller arrivals | A second, separate statistical list (Giocoli 2008); the dice mergers are pinned into it | `assembly.rs` |
| Real neighbours | Only the nearest bigger one, as a fall from rest. A catalogued halo that today lies inside our own is hidden by a fixed radius (fudge F37) and our satellites are drawn again from statistics, so those are counted twice | `haloes.rs` `link_neighbours`, `sky.rs` `home_exclusion_mpc` |
| After a merger | Nothing changes hands. At a future date the eaten neighbour is still listed and the eater is no bigger | none |
| Baryons from mergers | In a galaxy without a tree feed, stand-in mergers bring stars from nowhere and an "owed" book pays them back out of later supply | `galaxy.rs` `owed`, `exsitu_fraction` |
| Unvisited galaxies | Three different shortcuts: the ledger's table by mass, the web light's medians by half dex, and a full run per galaxy for the sky (about half of the 5.5 s first sky read) | `ledger.rs` `Reservoirs`, kernel `cosmos.rs`, `galaxies.rs` |

## 3. The design in one page

A halo's whole supply is one small record, worked out from the web, with no dice for anything the web can answer:

```
Supply {
  mass_line     t -> M(t), never falling, a step at each merger      (replaces alpha, beta)
  web           the three tide numbers at its place, its drift, and the dates its
                surroundings became a sheet, a filament, a knot     (closed form)
  stall_gyr     when the web round it stops feeding it loose matter, or never
  arrivals      every halo it takes, largest first: who, when, how big, on what orbit
                (one tree; real catalogued neighbours claim first)
  lumpy_share   how much of what it takes comes as other haloes against loose matter
}
```

The rings package reads it each step as two things: **loose matter** (dark matter with pristine gas at the cosmic share, plus the web class at that date) and **arrivals** (each a galaxy with its own stars, gas, metals and black hole). Nothing else feeds a galaxy.

Four rules make it:

**Rule 1. Loose supply follows the web's tide (section 4.1).** The halo grows along the published average curve for its mass until its **stall date**: the date the stretch of the web round it wins over its own pull on the next shell of matter out. After that its loose supply is zero. A halo in a quiet place never stalls and is still growing today and into the future, until dark energy freezes all growth.

**Rule 2. One tree for everything it swallows (section 4.2).** Major and minor arrivals come from one list (the existing assembly tree). Its richness follows the cell: lumpy surroundings give more and bigger arrivals and less loose matter, by the published fit. Arrival dates follow the halo's own mass line, so a halo that stalled early also stopped collecting satellites early.

**Rule 3. Real neighbours claim first (section 4.3).** A catalogued halo that lies inside a bigger one today is that one's satellite and takes its place in the tree as a pin. A catalogued pair that is bound and closing has a dated future merger. On that date the smaller one's life ends, the bigger one's mass line steps up, and every list at later dates shows one galaxy, not two.

**Rule 4. The books close at every level (section 5).** Cell to haloes, halo to arrivals plus loose matter, galaxy to its reservoirs. Whole units, one harness.

## 4. The mechanism

### 4.1 Loose supply: the stall clock

**Changed by GW0 (26 Dec 2026):** the rule is `D_stall = δc / (λ1 - λ3)`, with the tide smoothed at the halo's own mass, from
Borzyszkowski et al. 2017 eq. 4 read at source. It replaces the `Δt3` form below. Measured in
`../packages/R6-galaxies-on-the-engine.md`.

What the web gives at a halo's starting point `q`, smoothed at the octave just above the halo's own size (so the halo's own lump is not counted): the tidal tensor's three eigenvalues, largest first, already computed by `Web::tidal_eigenvalues` for the web views. In Zel'dovich's picture the matter there collapses along the first axis when growth `D` reaches `1/λ1` (a sheet), along the second at `1/λ2` (a filament), along the third at `1/λ3` (a knot). A negative eigenvalue means that axis stretches for ever. Three numbers therefore give three dates and a class at any date, with no stepping. These dated events go on the galaxy's history ("its surroundings closed into a filament 9.1 billion years ago").

The stall. A shell of matter round a proto-halo joins it only if the halo's own pull along the stretching axis beats the web's stretch there. Take the stretching part of the tide, `t3` = the smallest eigenvalue less a third of the trace (always zero or negative), and its excess over what is typical for that scale, `Δt3` (the typical value comes from the same 20,000 tidal draws `Web::new` already makes). Then:

- `D_stall = δc / (3 |Δt3|)` when the stretch is stronger than typical; never, when it is not.
- Before `D_stall` the mass line is the average history of a halo that reaches its catalogued mass **at the stall date** (the same Correa form, read for an earlier finishing date). After it, flat.
- A halo that reaches a knot (`λ3 > 0`, third collapse) is fed again from all sides from that date. This is the cluster-in-the-making case.

This is the linear-tide criterion of Borzyszkowski et al. 2017, who showed in zoom simulations that it sorts accreting haloes from stalled ones. It has the right signs with no tuned number: small haloes in strongly stretched places form early and stop (old galaxies in thick filaments); haloes in voids see little stretch and keep growing (young); cluster-mass haloes see almost no effect because the field is smooth at their scale (Fakhouri and Ma 2010 find exactly that).

What it deletes: `formation_environment` (a tuned 0.3) and the random half of `formation_scatter`. What stays as an honest, smaller keyed scatter: the part of a halo's history set by lumps smaller than the web's finest octave (0.5 Mpc), which the web cannot know. GW0 measures how much of the published spread in formation times the tide explains and sets the residual to make up the published total, cited, in the fudge register.

Checks GW0 must pass before this is wired (section 9): the population's median formation time still matches Correa; small haloes are older in dense, stretched places and younger in voids (Hahn et al. 2007); no trend at cluster mass. **If the tide's signal comes out the wrong sign or far too weak, the fallback** is to keep today's curve family and replace only the dice: the halo's rank in tide strength picks its place in the published spread. That keeps every population statistic exactly and still ties each history to its own place, but gives no hard stall date.

### 4.2 One tree, as lumpy as its surroundings

- **Delete the Fakhouri dice** (`fmbk_rate`, `major_rate`, the 60-slice Poisson walk and its bisection). The assembly tree's own mass function (Giocoli 2008) already reaches up to equal-mass arrivals; drawing majors separately and pinning them in was a patch over two sources.
- **Environment enters once, by a published fit**: the expected count in every bin is multiplied by Fakhouri and Ma 2009's factor (their eq. 11) for the overdensity of the surroundings at about 10 Mpc, which is our cell's own `delta_l`. Mergers come out about 2.5 times more common in the densest cells than in voids, as measured.
- **Conservation does the rest.** Arrivals plus loose matter must sum to the halo's mass. More mass arriving as haloes leaves less to arrive loose, which is the opposite trend Fakhouri and Ma 2010 measured for loose matter. We do not model that second trend; it falls out of the budget.
- **Dates**: as now, each member falls in when the host held a keyed share of its mass, but read off the new mass line. So arrival dates inherit the web: nothing arrives after the stall except what was already bound and sinking.
- **Major mergers are tree members like any other.** Each brings its own galaxy (section 6), so the stand-in rule "an incoming galaxy brings ratio squared of the host's stars" and the "owed" book are deleted.
- **"Ink a merger"** (the GM's edit) becomes an authored pin in the tree, with a real orbit, as the histories design 9.2 already wanted.

Past mergers are with galaxies that no longer exist, so they cannot come from today's catalogue; they are drawn, keyed, from the host's own budget. That is the honest limit of "real neighbours" for the past. Each is still a real addressable halo with its own history up to its end.

### 4.3 Real neighbours: satellites, pairs and the future

All from the catalogue's places and drifts (`Haloes::place`), no dice:

- **Satellites today.** Any catalogued halo whose place today is inside a bigger one's virial radius is its satellite. It enters the host's tree as a pin (claims first, the statistical fill gives way from the tail), with its infall date from its approach. This removes fudge F37's fixed exclusion radius and the double count.
- **Bound pairs.** For each halo, every bigger catalogued halo within `neighbour_mpc` (not only the nearest): separation and relative velocity from the two places, so "bound" is judged on real motion, not a fall from rest. A bound, closing pair gets a first-approach date from the two-body orbit and a merger date after the sinking time of Boylan-Kolchin, Ma and Quataert 2008 (their fitting formula, cited and editable).
- **The merger happens.** It is a dated flow with two ends. Before it: two haloes. After it: the smaller one's life line has ended (`life.ends_s`), the bigger one's mass line has stepped, and the arrival goes through the same four processes and the same galaxy response as any tree member (`infall.rs`, `feed.rs`). The cluster map, the sky and the web cube at a later campaign date list one galaxy. This is the Milky Way and Andromeda case and it now costs nothing extra.
- **Stealing short of merging.** A neighbour passing inside the bigger halo's virial radius is on the same orbit code, so tidal stripping moves its outer dark matter, and ram pressure its gas, into the host (already built in GH2 for tree members; the rings branch already sends stripped gas to the host's hot halo). No new process is needed, only the real body in place of a drawn one.
- **Where it is going.** The drift vector and the third eigenvalue say which knot the galaxy is flowing toward and when it gets there, for a line in its future history. No cost.

Shortcut, for the register: pair orbits use Zel'dovich drifts and a two-body sketch, not an n-body run of the group. The home group (our galaxy, its big neighbour, their satellites) can later be handed to the fresh n-body code if Alex wants the Local Group done properly; not in this design.

## 5. One collapse logic: the budget and the level rows

This is step R6 of the one-engine plan, done with its record and its harness. Nothing parallel is invented. Two rows join `packs/base-cosmos/levels.json` (plug-in names are the existing functions):

| | `halo` | `progenitor` |
|---|---|---|
| parent | `web-cell` | `halo` |
| key | keyed64, the existing halo streams | keyed64, the existing tree stream |
| stock | `budgets`, id `matter`, whole units of 10⁴ solar masses. The cell's matter is fixed for all time (a cell is a volume of starting positions, so no matter crosses its faces) | `budgets`, id `matter`: the host's mass less its loose share |
| count, share | `cosmos.haloes.sheth_tormen` (top down under the budget, as now) | `cosmos.assembly.shmf` times the environment factor |
| place | `cosmos.haloes.peak` | `cosmos.infall.orbit` |
| life | `cosmos.haloes.supply`: born when its mass line first passes the first-star mass; ends at its merger date if a bigger neighbour takes it | born as a halo; ends at infall or disruption |
| flows | `merge` to `halo` (matter); `strip` to `halo` (matter); `loose` from `web-cell` (matter) | `arrive` to `halo` |
| pins | a GM-made or imported galaxy | catalogued satellites; inked mergers |
| keep on | name, visit, scan, edit; a look never keeps | scan, name, edit |
| facts | `halo.*` (mass, place, tide numbers, stall) and `galaxy.*` (the summary) | `halo.*`, `galaxy.*` |
| below | `progenitor`, `galaxy-ring` (the `star` row's parent) | itself (a big arrival brings its own) |

The three harness tests per row, each seen to fail first:

- **Closure**: at any date, every halo's mass plus the cell's loose matter equals the cell's matter to the unit; every halo's arrivals plus loose intake equals its mass to the unit. One absolute assertion each, not a ratio.
- **Order of looking**: a halo's supply is the same whether it was read alone, in its cell, as someone's neighbour or as someone's future arrival.
- **Two ends**: every merge and strip flow out of one halo is the same flow into another.

Baryons ride on the same books: loose matter carries gas at the cosmic share; an arrival carries what its own galaxy held. The galaxy's inner reservoirs (hot halo, rings, stars, thrown out, black hole) are the rings package's and close against the baryons delivered, which removes the last place where stars came from nowhere.

Shortcut, for the register: a halo draws loose matter only from its own cell, even when it sits near a cell face.

## 6. What the rings package receives

Agreed with the thread "Make rings the galaxy's only star formation" on 8 Dec (its answer is folded in here):

1. `supply.mass_line` replaces `Halo.alpha`, `Halo.beta` and `mass_at(z)`. A table read per step is fine for the cooling radius and virial sums. The new disc instability needs the halo's concentration every ring step, which asks "when did the halo hold this share of its mass", so the line also gives a **cheap inverse** (it never falls, so a binary search). Spin stays per halo.
2. Loose supply and merger mass stay **separate**: loose matter fills the hot halo; arrivals come through the feed with their own stars, gas, metals and black hole.
3. Per step of loose supply: `loose_msun` (dark and gas together, gas at the cosmic share); a **cold-stream share** from the web class and surrounding density at that date (Dekel and Birnboim 2006: streams along filaments pierce the hot halo above the shock mass at high redshift), which the rings package routes straight to the disc; and the **metallicity of the loose gas** (pristine, or pre-enriched by what the cell's galaxies have thrown out by then, summed from their estimate lines; this part lands with GW2).
4. `arrivals`: the existing `feed::Arrival` list, now for every worked galaxy, majors included. Mergers still drive bulge, burst and black hole feeding there. `Feeding::pay` and the non-fed branch of the loop (stand-in mergers, `exsitu_fraction`, `exsitu_ratio`, `owed`) go once the estimate table serves the callers that still run unfed galaxies (web light, ledger, progenitors: fudge F47).
5. An arrival's galaxy is the **full working** when it is a major arrival (above `major_ratio`) and the **quick estimate's history line** when it is not. The rule is by ratio, never by what happened to be looked at, so it is the same in any order.

## 7. The quick estimate and the full working

### 7.1 Two levels, one identity

| | Quick estimate ("provisional analysis") | Full working ("proper scan") |
|---|---|---|
| Used for | every galaxy nobody has opened: web cube light, sky, Galaxies nearby, the cell ledger, minor arrivals, the home search | home; any galaxy opened in the chart, visited, scanned, named, edited or made home; its bound neighbours above a tenth of its mass; major arrivals |
| Identity (mass, place, tide, stall date, arrivals with dates and partners) | worked out, exact | the same values |
| Baryons (stars, gas, star formation, metals, black hole, disc size, shape) | read from one table of template histories | the rings package on this halo's own supply |
| Shown as | "about", with the table's measured spread | plain figures |
| Cost per galaxy | microseconds after the halo's web numbers (about 0.3 ms, once) | one run of the rings package is now 0.1 to 0.3 s natively (the rings thread's figure, 8 Dec; perhaps twice that in the browser), plus one per major arrival: about a second or two, in the background |
| Kept | nothing to keep | once per session; saved only as a small Thing when kept |

Because the identity is shared, a scan never changes when the last big merger was, who it was with, or whether the galaxy is stalled. It can move the baryon figures within the stated spread. That is the honest meaning of "hard to scan".

### 7.2 One estimator in place of three

A new kept stage, `cosmos.galaxy.estimate`: the rings package run once on template haloes on a grid of **mass (half-dex steps) by stall date (four steps from early to never)**, about 50 templates, each stored as a short history line of the galaxy's summary state (gas, stars, bulge, star formation, gas metals, black hole, quenched, disc size, thrown-out gas), so it can be read at any date (a galaxy at its infall, the web at redshift 2). Major mergers are applied on top in closed form from the halo's own tree (bulge share, burst, black hole growth by the same response rules the full working uses).

**This table is now a necessity, not a nicety.** With rings and cooling in the loop one galaxy run costs 0.1 to 0.3 s natively, about fifty times the old figure. The first sky read's 1,500 runs, the web light and a 55-member tree cannot be paid per galaxy any more. The whole table is about 50 runs: 5 to 15 s natively, perhaps 30 s in the browser, once per physics. So:

- It replaces `ledger::Reservoirs`, the web light's per-half-dex medians and the sky's per-galaxy runs. One table, three callers.
- **For the shipped physics the table is built at build time and loaded as a small versioned pack file** ("pack things up for the kernel to load"), named by the physics hash it was built under, so a fresh visit pays nothing. A CI test rebuilds one row and compares, so the file cannot go stale silently.
- With edited physics, rows are built on first need in the background and kept; until a row lands, its galaxies show the shipped row marked "about, before your change".
- Its spread is measured, not asserted: GW2's test runs the full working on a sample and records the difference, and that number is the "about" shown.

### 7.3 When the full working runs

Never on a click. A click reads the estimate. Opening a galaxy's chart, visiting, scanning, or setting home starts the full working in the background queue's low lane (KR2e); the screen shows the estimate at once and swaps when it lands, as the chart already does. The home galaxy is worked when the universe opens, as now.

### 7.4 The home galaxy can be a Milky Way

`HomeWish` gains `stars_min` and `stars_max`, judged by the estimate, and `quiet_gyr` is read from the one tree. The default wish becomes: halo 0.5 to 2 × 10¹², stars 5 to 7 × 10¹⁰, no arrival above 1:4 in the last 8 Gyr, a bound partner within 1 Mpc at most three times its mass. The search over 125 cells stays cheap because it reads estimates. The Sun tests are then judged on a home that is Milky Way-like by cause (fed early, quiet since), which is what the rings thread asked for.

## 8. Kept results and saved size

| Result | Stage | Good for | Size |
|---|---|---|---|
| A halo's web numbers | `cosmos.halo.web` | all dates (it is a property of the starting field) | 10 numbers |
| A halo's supply (mass line, arrivals) | `cosmos.halo.supply` | all dates, past and future: a kept line, not a grain | about 1 kB at Chart depth |
| Estimate table rows | `cosmos.galaxy.estimate` | all dates, per physics in force | about 60 rows of 30 points |
| A galaxy's full working | `cosmos.galaxy.worked` (the rings package's own) | a history line to the campaign's date; a later date extends it. Read by interpolation, so its timeframe relevance is its 50 Myr point spacing | about 30 kB at Chart (GH0's figure) |

All of this is working-out: session only, dropped under memory pressure, never saved. What is saved is identity, through the one engine:

- A galaxy nobody kept: **zero bytes**. It is rebuilt from its address.
- A kept galaxy (named, visited, scanned, edited): one `thing.keep` event with its level, key version, claim and about a dozen summary facts. About 0.4 kB.
- Mergers, stalls and web events are never stored: they are rebuilt. Only an authored one (an inked merger, a pinned galaxy) is a deed.

## 9. Cost, and what could go wrong

Estimates from the figures on record (a keyed draw 0.35 µs; the 6 Dec speed tour; a galaxy run 2 to 3 ms before rings and 0.1 to 0.3 s with rings and cooling, the rings thread's figure of 8 Dec). GW0 replaces every one with a measurement.

| Piece | Cost | Against today |
|---|---|---|
| Web numbers for one halo (tide at up to five octaves; the 19 sample points share lattice values) | about 0.3 ms | new; placing a halo already costs about 2 ms |
| Mass line and stall | closed form | replaces Correa plus two draws: the same |
| One tree to Chart depth | as measured in GH0: free | deletes the merger-rate quadrature (8.6 s of the tour) |
| Pairs in a cell | a few dozen haloes, all pairs within 3 Mpc | replaces nearest-bigger only: microseconds |
| First sky read (about 1,500 galaxies) | table reads | was about half of its 5.5 s at 2 to 3 ms a galaxy; at today's 0.1 to 0.3 s a galaxy it would be minutes, so this is what keeps the sky usable |
| Estimate table | shipped as a pack file for the base physics; about 50 runs (5 to 15 s natively) in the background after a physics edit | new |
| Full working, home at universe open | one run plus one per major arrival: about 1 to 2 s natively | minor arrivals use estimate lines; a run per tree member (55 at Chart) would be over 10 s |

Risks, said once:

1. **The stall clock may not survive measurement** (sign, size, or the population's median drifting old). GW0 is there to find out for a day's work, and the fallback in 4.1 keeps the rest of the design whole.
2. **Everything downstream of home moves once.** Halo histories change, so the home search may pick a different halo and every star in the sky re-rolls. This is a full re-roll like 7 Dec's, done on purpose, with the reasons in the package log.
3. **The estimate could disagree visibly with the full working** for odd galaxies (a just-merged giant). The spread is shown, and the worst cases found in GW2's sample are listed in its log rather than hidden.
4. **The rings package is still moving** (cooling and black hole feeding are being calibrated now). The supply interface in section 6 is small on purpose; if their loop changes shape the interface should not.

## 10. Research, graded

| Claim | Source | Used for | Grade |
|---|---|---|---|
| Mergers are about 2.5 times more frequent in the densest regions than in voids; a fit in mass and local density to z = 2 | Fakhouri and Ma 2009, MNRAS 394, 1825, doi:10.1111/j.1365-2966.2009.14480.x (abstract read; eq. 11 to be read at source by the builder) | 4.2 environment factor | solid |
| Growth by mergers rises with density, growth by loose matter falls; over 80% of the surrounding mass is in haloes in the densest regions, about 20% in voids; cluster-mass formation time shows no environment trend | Fakhouri and Ma 2010, MNRAS 401, 2245, doi:10.1111/j.1365-2966.2009.15844.x (abstract read) | 1, 4.1, 4.2 | solid |
| Stalled haloes sit inside filaments thicker than themselves; accreting ones at nodes of thin filaments; a criterion from the linear tidal field's ellipticity with spherical collapse predicts both | Borzyszkowski, Porciani, Romano-Díaz and Garaldi 2017, MNRAS 469, 594, doi:10.1093/mnras/stx873 (abstract read; the criterion's exact form to be read at source) | 4.1 stall clock | solid result; our closed form of it is ours and must be checked in GW0 |
| Below the collapsing mass scale, haloes are older in clusters and younger in voids | Hahn, Carollo, Porciani and Dekel 2007, MNRAS 381, 41, doi:10.1111/j.1365-2966.2007.12249.x | GW0 check | solid |
| Tidal anisotropy at a few halo radii carries the assembly bias signal | Paranjape, Hahn and Sheth 2018, MNRAS 476, 3631, doi:10.1093/mnras/sty496 | which scale to read the tide at | solid |
| At fixed halo mass below about 10¹², earlier-forming haloes hold more stars | Matthee et al. 2017, MNRAS 465, 2381, doi:10.1093/mnras/stw2884; Artale et al. 2018, doi:10.1093/mnras/sty2110 | 1 (Milky Way), 7.4 | solid in simulations |
| Sinking time of a satellite from the virial radius, fitted to N-body | Boylan-Kolchin, Ma and Quataert 2008, MNRAS 383, 93, doi:10.1111/j.1365-2966.2007.12530.x | 4.3 merger dates | solid; a fit, register row |
| Collapse along three axes at 1/λ; density from the eigenvalues | Zel'dovich 1970 (already the web's basis, `zeldovich_volume`) | 4.1 dates | textbook |

Not checked by me: Correa's history for a halo identified at an earlier date (I believe their paper gives it; if not, the extended Press-Schechter variable `δc/D` gives the same thing and van den Bosch 2002 is the reference). The builder confirms at source in GW1.

## 11. Packages (track GW, one Opus builder, in order)

Owner files: `crates/sse-cosmos/src/{haloes,assembly,ledger,web_light}.rs`, a new `supply.rs` and `estimate.rs`, the two level rows, kernel `cosmos.rs` and `galaxies.rs` call sites. The rings thread holds `galaxy.rs`, `rings.rs`, `cooling.rs` (new), `feed.rs`, `nucleus.rs`, `envelope.rs`, `stars.rs`, `event_tree.rs`, `galaxy_events.rs`, `home.rs`, `structure.rs` and the galaxy, envelope and stars blocks of the base cosmology pack until its PR merges (PR in about a day, then 2 to 4 days in the core lane behind the field draw). GW0 touches none of them and can start now. GW1 starts from main after that merge.

| Package | What | Golden impact | Size |
|---|---|---|---|
| **GW0 Measure the web's signal** | A pure door `supply::web_numbers(halo)` and a test-only report over the 125 cells round home: tide numbers and stall dates by mass and web class; median and spread of formation time against Correa and the published spread; the Hahn 2007 trend; how many catalogued haloes sit inside a bigger one today; the cell's lumpy share against its overdensity; timings natively and in wasm. Decides stall clock or fallback, and the residual scatter. | none (nothing reads the door yet) | 1 day |
| **GW1 Supply from the web** | `Supply` replaces `alpha`/`beta`; the stall clock; delete `formation_environment`, the Fakhouri dice and `Merger` draw; one tree with the environment factor; catalogued satellites as pins (F37's exclusion radius goes); every galaxy tree-fed, stand-ins and `owed` deleted; level rows `halo` and `progenitor` with the three harness tests; dated web events on the history; fudge rows for the linear tide, own-cell pool and the residual scatter | **core** (`contract.jsonl`), plus `haloes.json`, `galaxy.json`, `galaxy-events.json`, `cosmos.json`, `envelope.json`, `stars.json`, areas `grand-zoom`, `place-chain`, `from-here`, `stars`. Generator epoch raised by one new epoch file. A full re-roll: sign-offs as on 7 Dec | 2 to 3 days |
| **GW2 One quick estimate** | Stage `cosmos.galaxy.estimate` and its shipped pack file; ledger, web light, sky and progenitors read it (F47 closes, the last stand-ins go); answers carry `how: estimate or worked` and the spread; minor arrivals use estimate lines; the loose gas's metallicity from the cell; `HomeWish` by stars; the sample test that measures estimate against full working | **core** once more (sky, web cube and ledger numbers move; home may move), same areas. Epoch raised | 1 to 2 days |
| **GW3 Neighbours through time** | All bound pairs on real drifts; merger dates; the catalogue at a date (ended haloes gone, eaters stepped) in `halo_cell`, sky and web light; flows with two ends; `keep_thing` on a galaxy; "ink a merger" as an authored pin | present-day answers should not move; cases at future dates and the areas above do. If GW2 and GW3 are ready together they share one golden move | 1 to 2 days |

Total about 5 to 7 days, two core golden moves (GW1, then GW2 with GW3), both queued in the core lane behind the rings PR, which is itself a re-roll. Screens need no change to keep working; what they could show afterwards (the "about" mark, "fed until", "stalled since", "will merge with") is a small follow-up for the galaxy chart's owner.

Not in this track: the group's own n-body; gas physics of cold streams (the rings package decides from the inputs in section 6); rebuilding the halo catalogue itself from the web's peaks (section 13, question 3).

## 12. Open with other threads

- **"Make rings the galaxy's only star formation"**: answered 8 Dec 13:05 UTC; section 6, the costs and the file list above are its answer. Still to settle when GW1 starts: the exact form of the cold-stream share.
- **"Build the one collapse engine"**: the two rows in section 5 are its R6. To confirm: a `budgets` stock whose parent total is fixed while children's claims grow along a life line, and flows between siblings.

## 13. Questions for Alex

1. **Build the web's real answer, not the literal one?** Voids give a thin steady trickle and no mergers (small, young galaxies); thick filaments starve small galaxies of loose gas but bring collisions; knots and thin-filament junctions feed the giants. Recommend **yes**: it is what the published simulations show, it gives three distinct kinds of life story, and it comes straight out of numbers the web already has.
2. **Unscanned galaxies show "about" figures that a proper scan can sharpen, while their story (mass, feeding, mergers, partners) is fixed from the start?** Recommend **yes**. It is your provisional analysis, with the promise that a scan never rewrites history.
3. **Past mergers stay drawn from the host's own budget, and only today's satellites and future mergers use catalogued neighbours?** Recommend **yes**. The alternative is to rebuild the whole halo catalogue from the web's own peaks so every past merger partner is a real lump of the field. That is the purest form of your idea, but it is two to three weeks, moves every halo and has to re-earn the measured mass function. Worth revisiting after the polish round, not now.

## 14. Alex's answer, 9 Dec 2026 12:49 UTC

"Yes to all otherwsie" (cmsg_01GfHXPYo5jriztTyorb19BHG6zRL1F9yAkwbihS4m6waF, in the project chat, answering a list in which this design's section 13 was group C; his two exceptions were about other groups). So questions 1 to 3 are all yes, as recommended:

1. Build the web's real answer: voids trickle, thick filaments starve small galaxies, knots feed the giants.
2. Unscanned galaxies show "about" figures that a proper scan sharpens; the story is fixed from the start.
3. Past mergers are drawn from the host's own budget for now; only today's satellites and future mergers use catalogued neighbours. Rebuilding the halo catalogue from the web's peaks is left for after the polish round.

Builder: the thread "Make rings the galaxy's only star formation", in the order GW0, GW1, GW2, GW3 (section 11).



**Follow-on after GW1 (Alex yes, 22 December 2026):** the dark-poor galaxies package, piece D of `SSE4-dark-matter-lens-design.md`: soft centres in satellite stripping, then galaxies from merger tails.
