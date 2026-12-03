# P4 second half: the giant lab's sweep rows (parity audit row A7)

Thread "Build the giant gallery sweep rows" (Opus, 1 Dec 2026). Scope from `handover/status/sse3-parity-2026-12-01.md`
section 5 (P4) and the next-builder list's package 8 (project files `sse4/designs/SSE4-next-builder-packages-2026-12-01.md`):
"A Reference screen on the Portraits grid: rows that sweep temperature, methane, pressure, chemistry and age, each globe
drawn by the kernel, each one copyable with package 2's Copy air." Placement as Alex answered the audit's question 2
("yes to all", 1 Dec 10:36): a choice on Sizes beside Portraits, no new screen.

SSE3's giant gallery (`src/lib/catalogue/galleryExamples.ts`, `buildGiantLab`) was read as the list of rows only.

## What was built

- **Kernel op `lab_giants`** (`crates/sse-kernel/src/lab_giant.rs`, tests `lab_giant_tests.rs`). A giant made from dials
  on a base giant from the weather's own worlds (Jupiter by default: its radius, gravity, spin, albedo and measured own
  heat), returned as the conditions the `weather` op already takes. So the decks (P1, from the mix), and the colour
  (today the renderer's sum; P2's kernel column once PR 864 lands, which asks the same `weather` op) are the model's own.
  - `t_k` at `at_bar`: carried to 1 bar along the mix's dry adiabat (the weather's own κ, now `pub`); the starlight is
    found by halving on `sse.light.effective_temperature` so it gives that temperature with the base's own heat.
  - `own_heat_w_m2`: its own heat in place of the base's. Every temperature-set cell carries Neptune's measured 0.433
    W/m² (`LAB_OWN_HEAT_W_M2`): found on the first look in the browser, Jupiter's 5.4 W/m² alone holds a giant at 99 K
    with no starlight, so a 76 K cell got no starlight, a skin warmer than its 1 bar level, no methane deck from its mix
    and the weather's fallback table of decks instead. The card now says when decks are the table's.
  - `age_myr`: the base's own heat scaled by the cooling law's ratio (Burrows et al. 2001 eq. 3,
    `sse_formation::body::cooling_luminosity`); the 1 bar temperature moves with the emission temperature, the shape of
    the air held (fudge LAB-1).
  - Each cell comes back with its 1 bar and emission temperatures, its decks (from `giants::layout`) and what was worked
    out in words. A bad cell is refused with a reason; the rest are made. Nothing in the universe moves.
  - New op: no formula block, no core golden line. It reads the giants' settings in force (the stack's
    `weather_giants`, else the shipped ones the weather op reads), so it follows a nudged stack (reach gate).
  - Goldens, on purpose: the `giants` area gains one `lab_giants` case (`tests/golden/areas/giants.jsonl`); the live
    base-time pack's "a star's life" process now names `lab_giants` among its ops (its age dial reads the same cooling
    life line `describe_star` does), which moves only the manifest line of `tests/golden/time.json`. Perf chunk "climate".
- **Rows as data** (`packages/ui-contract/src/giant-lab.ts`, `LAB_ROWS`): one Jovian air cooled (220 to 80 K); where
  methane switches on (2.3% CH₄, 140 to 60 K); ice giants by methane (0.5 to 8% at 76 K); the same air at depth (150 K
  quoted at 0.1 to 20 bar); other chemistries (sulphur, steam, ammonia, acid, nitrogen and methane, sodium and
  potassium at 1100 K); the same giant growing old (10 Myr to 4.6 Gyr). 33 giants. Labels are inputs, so the model may
  disagree with them.
- **"Giant lab" on Sizes** (`packages/views/compare/src/GiantLab.svelte`, `lab.svelte.ts`). One kernel call makes every
  giant; each is drawn through `readTrueFace` with a reader that asks `weather` with the giant's conditions in place of
  a system and body, then stood still by `trueTurn` (one frame, 128 px), kept for the page's life. Drawn only while the
  lab shows. Press a giant: its temperatures, trace gases, decks deepest first, the kernel's words, and **Copy air**,
  which writes the same clip as the Air box (`keepAirClip`, now shared in `air.ts`), so it pastes onto any world.
- Tests: kernel (6): decks grow as one air cools, methane condenses at 60 K and not 140 K, a deeper quote is colder at
  1 bar (absolute: under 75 K for 150 K at 20 bar), a young giant is warmer from its own heat (10 Myr over 500 times
  today's heat; 4.6 Gyr is Jupiter exactly), refusals, the weather reads a lab giant. Node (2): rows are well formed;
  every row is made by the real kernel, read by the weather, writes nothing, and its clip round-trips. Browser
  (`tests/ui/compare.e2e.mjs`): the lab opens with six rows and 30+ giants, a card names the methane deck, Copy air
  keeps the clip, closing brings the lineup back.

## What it looks like (headless Chromium, WebGL2; project files `sse4/handover-screens/GL1-screens/`)

All 33 draw in about a minute. The decks follow the physics: one Jovian air turns from clear blue-white (220, 190 K) to
banded (165 K down); methane's white deck appears between 110 and 90 K at 2.3%; the depth row clears at both ends;
young giants glow red. **The ice giants by methane all come out the same pale blue-grey**: on main a methane ice deck
is drawn white over the blue air, which is exactly P2's fault (PR 864), so this row is the one to re-shoot when it lands.
Sulphur, steam and acid decks draw white for want of colour rows. Not seen on a real GPU.

## Honest state and gaps found

- The giants' colour comes from whatever colour sum is on main. P2 (PR 864) moves it into the kernel; the lab follows
  it with no change because it asks the same weather op.
- Storms and close detail are not read for lab giants (`detail: false`), to keep 33 globes quick; their bands are.
- No iron or silicate vapour rows on the data sheet, so a hot Jupiter's rock clouds cannot form yet; the chemistry row
  holds sodium and potassium only.
- **Found:** grown giants in SSE4 get no own heat in their weather and their 1 bar temperature is the equilibrium one
  (`sse-surface` `t_surface`, `climate::conditions` sets `internal_flux_w_m2` from nothing), so a young grown giant is no
  warmer than an old one. The lab's age row shows what own heat does; carrying it to grown giants is a kernel change for
  the formation or climate owner (fudge LAB-1 names the replacement). Taken up by this thread as GH1 (`packages/GH1-giant-own-heat.md`).
- Reachable from the Classes page: not yet (a link would be one line in `Classes.svelte`; left to that page's owner).
