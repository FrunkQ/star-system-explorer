# L4: giants' faces (photoreal ladder rung 8), part 1

Thread "Draw Jupiter's bands and Neptune's blue", 6 Dec 2026. Audit: project file
`sse4/audits/photoreal-ladder-2026-12-06.md` (package L4): Jupiter's bands far too faint and no Great Red Spot on
the lit face; Neptune the same blue as Uranus.

## What the kernel gave (Sol, `weather` `field` with `colour: true`, linear sRGB from above)

- Jupiter, zone against belt: 0.838/0.841/0.786 against 0.774/0.738/0.593, so a belt is 12% darker than a zone in
  green and 25% in blue. The renderer draws what it is given; at exposure 1 both sit near white, which is why round 3
  shows a cream disc with faint bands. The faintness is the kernel's, not the renderer's.
- Uranus 0.275/0.590/0.929 and Neptune 0.33/0.64/0.94: both saturated sky blue, Neptune the paler, over nothing but
  a thin methane deck (Uranus 0.11, Neptune 0.88) and clear deep air.

## Causes found and what this package changed

1. **The equator was a band edge.** `zone_weight` alternates 0.5 + 0.5 sin(pi x) from x = 0, so the equator itself
   sat at w = 0.5 between two narrow zones, though the pack's source says the bands "alternate from an equatorial
   zone". Where the equator superrotates, the band either side is now one equatorial zone, full zone at its middle
   (`zone_weight` takes the settings; nothing changes poleward of the zone's crest). Ice giants (retrograde equator)
   are unchanged.
2. **No haze at the methane condensation level on the ice giants.** Irwin et al. 2022 (JGR Planets 127,
   e2022JE007189) fit both worlds with one model whose Aerosol-2 layer (1.5 bar Uranus, 2.1 bar Neptune) is what
   makes them differ: Neptune's is about half as thick. New `clouds.condensation_haze` in the weather pack and the
   sheet's `ice-giant-haze` mixture (their retrieved index, n 1.4, 0.6 um): the haze is what is drawn at the methane
   deck's level (`Deck.seen`; the deck itself stays for renewal, stirring and the heat limit), with their depth
   (Uranus 3.1, Neptune 1.8 at 0.8 um; 2.49 and 1.45 at 550 nm through the Mie series, held together by a kernel
   test), the same over zones and belts, and between the two worlds follows the heat from inside on a log
   scale. Fudge row `L4-condensation-haze`. The kernel's colour column now reads a deck named for a sheet mixture
   with a retrieved index (haze particles, g 0.7); substance decks are unchanged.

After: Uranus 0.367/0.607/0.854, Neptune 0.378/0.639/0.896: both paler (blue/red 2.3 and 2.4, from 3.4 and 2.9),
Neptune slightly bluer by blue/red, as Irwin et al. 2024 (MNRAS) find in true colour. Jupiter's discs are
unchanged off the equator.

## Honest state: what this does not yet fix, and why

- **Jupiter's bands are still faint.** Two further causes, both in the main cloud (P3), which need one consistent
  fit rather than a tune:
  - The planet-wide main cloud uses Braude et al. 2020's 1.7e-6 g/l, which their text gives for the centre of the
    Great Red Spot. It makes the main cloud optical depth about 75 in zones and 50 in belts, so thick that a belt
    cannot look darker than a zone. Sromovsky et al. 2017 table 4 (already cited for the belt share) has the
    Equatorial Zone at 20.5 and the belts at 11 to 15.
  - The chromophore's zone share (0.1) comes from Sromovsky's table 6 (medium phase), the belt share from table 4
    (low phase), and table 4 calls the chromophore "remarkably uniform". Two fits are mixed.
  - Tried 1: only the main cloud at table 4's zone depth (density 4.66e-7). Belts darken, but zones turn pale cyan
    (0.73/0.80/0.80): with the table-6 chromophore, too little blue is absorbed over a zone to offset the methane
    eating red in the clear gas under a thinner cloud.
  - Tried 2: table 4 whole (arXiv 1706.02779; it has no deep cloud, clear gas below a conservative main layer):
    main cloud 20.5 at 1 um with 0.5 um particles (30 at 550 nm by the Mie series), chromophore 0.24 over belts,
    0.154 over the zone, 0.18 um. The disc comes out olive-grey (red/green 0.97, blue/green 0.88 against the
    observed 0.85) with a belt only 7% darker than a zone. Table 4 was fitted with Carlson et al. 2016's index,
    which absorbs green and blue far more than Braude's; with Braude's index the same amounts colour too little.
    Not shipped. Carlson's index is only a figure in every free copy (Sromovsky's Fig. 6 gives its log-linear
    slope from 0.4 to 0.6 um, no table). Next: a Jupiter column from one fit, index and amounts together: either
    Carlson's index digitised from Sromovsky's Fig. 6 (an estimate with a fudge row), or Braude's own amounts
    (tables 4 and 5) if a copy is found; then re-check the full-disc B-V 0.83.
- **Uranus is drawn a little darker than Neptune**; observed geometric albedos have Uranus the brighter (0.49 against
  0.44). Likely causes, for the next step: the colour column counts methane at its deep share above its own deck
  (it is held to its vapour curve there), and the ice giants have no deep layer (Irwin's Aerosol-1).
- **Neptune's dark spot does not look dark.** The kernel's dark spot clears the top deck to show "the deeper, darker
  air", but under it is clear gas that sends back blue. Irwin et al. 2022 find dark spots are a darkened deep layer
  (Aerosol-1, H2S ice and haze below 5 bar), which SSE4's ice giants do not have: Sol's records carry no H2S or NH3
  (NSSDCA lists only H2, He, CH4). Molter et al. 2021 give Uranus deep H2S 8.7e-4 and NH3 1.7e-4.
- **The Great Red Spot** exists in the kernel (Sol's largest oval, generated at 30 N, 10,200 km) and draws as a pale
  oval in the headless shot. Its colour and size are their own rows (pq13-held-chromophore, pq13-oval-size).
- **Saturn has no bands at all**: its kernel colour is the same at every latitude (0.729/0.663/0.397). Not looked
  into here.

## Checks

- `cargo test -p sse-kernel the_condensation_haze_depths_agree_with_the_sheet` (new).
- Golden: area `giants` (`tests/golden/areas/giants.jsonl`, the giant lab's cold giants now show the haze at their
  methane level), re-blessed on purpose; the core contract is unchanged.
- `saturns_top_deck_is_ammonia_from_its_one_bar_temperature` and `cells_show_belts_zones_and_storms` now find the
  ice giants' drawn top layer as the ice giant haze. Goldens `weather.json` and `weather-giants.json` re-blessed on
  purpose (the equatorial zone and the drawn haze).
- Shots (headless WebGL2, not a real GPU): project files `sse4/handover-screens/L4-screens/`.

# Part 2: one fit for Jupiter's column, the ice giants' gas above the cloud, dark spots

Same thread, 6 Dec 2026 (coordinator: "the one consistent refit of the cloud layers for Jupiter's faint bands and
the other open items").

## Causes found and fixed

1. **Jupiter's main cloud paired a mass with the wrong particles.** Braude et al. 2020's 1.7e-6 g/l (section
   4.2) is the Great Red Spot's, and their table 5 retrieves it with 6.6 um particles. Drawn at 1 um, the same
   mass is six times the optical depth (75 in zones), so a belt could not look darker. The main cloud is now their
   table 5 as published, from the same fit as the chromophore index: optical depth per bar at 890 nm at the
   profile's peak, Equatorial Zone 10.6 (`per_bar`), and the North Equatorial Belt's 6.1 at 1.07 bar (`belt_share`
   0.44). The profile is Gaussian in ln p, `width_ln_p` 0.75 (estimate: half their correlation length; zone 22.7 at
   890 nm against Sromovsky et al. 2017's independent 20.5). The block is `sse.weather.cloud_layer_seen` 2.0.0:
   tau = k P D sqrt(pi) e^(D^2/4), W = 4 rho r tau / (3 Q). The sheet's new `main-cloud` row (n 1.42, 1 um)
   carries it to 550 nm (`per_bar_550`, `extinction_550`), and the kernel test
   `the_main_cloud_depth_agrees_with_the_sheet` holds both.
2. **The chromophore's amounts came from another fit than its index.** Now Braude's table 5 too: a Gaussian in ln
   p of width 0.25 integrates to 0.060 at 890 nm over the belt, 0.027 over the zone and 0.088 over the Great Red
   Spot (2018), all 0.05 um. Fudge rows `pq13-chromophore-amount` and `pq13-held-chromophore` are rewritten.
3. **Every particle scattered with a fixed asymmetry (0.85 cloud, 0.7 haze) and one sphere's Mie ripples.** New
   Rust block `sse.light.mie_size_spread` (Hansen and Travis 1974's gamma distribution) gives extinction,
   scattering and asymmetry averaged over a spread of sizes. For a sheet index, `column::Material` now carries the
   asymmetry per wavelength from that block, using the spread the index was fitted with (`size_variance` on the
   sheet: Braude 0.05, Irwin's Aerosol-2 0.3, Aerosol-1 0.05; default 0.05). Braude's 1 um cloud has g about 0.71,
   not 0.85, so it sends more light back and lets less reach the methane-filtered deep gas. Aerosol-2's depth at
   550 nm moves to 3.20 and 1.86 through the wider spread.
4. **The ice giants' methane was counted at its deep share above its own cloud.** `giants::held_shares` gives
   each gas that makes a deck by itself its share above the deck's base: no more than saturates, x = p_sat(T)/p,
   and never more than at the cold trap below. The colour column (`GasLight.held`) counts the gas above at those
   shares in every gap.
5. **Dark spots cleared the top deck, which shows blue gas.** Irwin et al. 2022 find dark spots are the deep
   layer's particles darkened. Sol's Uranus and Neptune now carry deep H2S and NH3 from the microwave (Molter et al.
   2021: H2S/H2 8.7e-4, NH3/H2 1.7e-4; Tollefson et al. 2019's nominal Neptune, 30 and 1 times protosolar), so an
   H2S ice deck forms from the mix below 5 bar. `condensation_hazes` is now a list: Aerosol-2 at the methane deck,
   and Aerosol-1 at the H2S deck (0.81 at 0.8 um, 0.05 um, the sheet's `ice-giant-deep-haze`, mean of their two
   retrievals). Inside a dark spot a share of Aerosol-1 following the spot's Gaussian is drawn as
   `darkened-deep-haze` (k 0.001, their fit). A giant without that layer still thins its top deck. The extra layer
   takes the haze's heights (`set_heights`).

## Result (kernel seen_rgb, Sol, linear, from above)

- Jupiter: zone 0.770/0.768/0.683 against belt 0.664/0.646/0.488. A belt is now 16% darker than a zone in green
  (was 12%) and 28% darker in blue (was 25%, from brighter zones). Disc blue/green 0.82 against the observed
  0.85, red/green 1.02.
- Uranus 0.444/0.645/0.833, Neptune 0.436/0.669/0.880. Neptune is bluer (blue/green 1.32 against 1.29) and
  Uranus redder (red/green 0.69 against 0.65), as Irwin et al. 2024 find in true colour.
- Neptune's dark spot is 0.429/0.624/0.784 against 0.431/0.668/0.881 at its latitude: 11% darker in blue, 7% in
  green, none in red, as Irwin et al. 2022 find.

## Honest state

- Uranus is still a little darker than Neptune in green (0.645 against 0.669); observed albedos have Uranus the
  brighter. Sol's records give Uranus more methane (NSSDCA 2.3% against 1.5%), which eats more red and green in
  the deep gas.
- **Saturn has no bands, for a found cause.** Its phosphorus haze is 15 to 24 at 900 nm at every latitude, about
  three times that at 550 nm, so it is opaque everywhere and the zone-belt changes underneath cannot show. Pérez-
  Hoyos et al. 2005 see 20 to 40 at the equator falling to about 4 near the pole: the haze needs its latitude trend
  (photochemistry by local sunlight, not the world's mean). Left for its own package.
- The main cloud's profile width is an estimate (fudge row P3-main-cloud).

## Checks

- `cargo test -p sse-atoms mie_size_spread_smooths_the_ripples` (new), `the_rust_blocks_list_matches_the_registry`
  (ND3b list gains the block), base-physics pack re-blessed.
- `cargo test -p sse-kernel the_main_cloud_depth_agrees_with_the_sheet` (new) and
  `the_condensation_haze_depths_agree_with_the_sheet` (now every haze and its darkened row).
- sse-weather `chromophore_is_thicker_over_belts_and_decks_carry_their_size` and
  `the_main_cloud_sits_where_retrievals_see_it_and_reach_is_one_switch` now hold Braude's table 5.

# Part 3: Saturn's haze by season and latitude, Uranus and Neptune in green

## Causes found

1. **Saturn had no bands because its upper haze is opaque everywhere and every cell's haze was the same
   material.** A haze 15 to 60 deep looks only like its particles, so neither its depth changes nor the belts
   beneath could show. Observations say what changes: Karkoschka and Tomasko 2005 (HST 1991 to 2004) find the
   upper tropospheric haze's opacity "changes globally with the seasons" and its particles smallest in winter;
   Pérez-Hoyos et al. 2005 find its blue single-scattering albedo falling as seasonal insolation rises
   (photochemistry); Fletcher et al. (Saturn book, arXiv 1510.05690) report the yellow-brown absent in the winter
   hemisphere and the hemispheric contrast reversing with the seasons; Sromovsky et al. 2021 see the haze over the
   north polar hexagon grow fourfold in three years of spring.
2. **Uranus came out darker than Neptune in green because Sol's methane records were the 1 bar shares**
   (NSSDCA: Uranus 2.3%, Neptune 1.5%), used as the deep air under the methane cloud. The ice giants' hazes in the
   weather pack are Irwin et al. 2022's fit, which was made with deep methane 3 +/- 1% (Uranus) and 7 +/- 1%
   (Neptune), table 2.

## What changed

- **A colourant made by sunlight follows each place's sunlight** (`colourants.rs`: `sun_shape`, `sun_table`,
  `Made::local`). A row with a `reference.lat_deg` (and the reference world's `obliquity_deg`) scales its
  amount by (s / s_ref)^light_power under the same cap, where s is the daily-mean sunlight at the cell's latitude
  as a share of the world mean, averaged over the year before the date with weights e^(−age / life_years); s_ref
  is the year's mean at the reference latitude. No `life_years`: the year's mean. No reference latitude: an even
  layer (the hydrocarbon haze), unchanged. `GiantPrepared.colourant_sun` holds one table per colourant per date
  (2 degree steps, 72 steps over the year).
- **Its particles darken with that sunlight**: `darkening_power` gives the aerosol's `absorption` (new contract
  field, default 1, in steps of 1/32), which multiplies the sheet's imaginary index in the colour column's haze
  material (`giant_colour.rs` `Key::Haze`).
- Rows: the phosphorus haze's reference is now Pérez-Hoyos 2005's equator, 28 at 814 nm, `lat_deg` 0,
  `obliquity_deg` 26.73, `life_years` 2.2 (Sromovsky 2021's fourfold in three years, an estimate),
  `darkening_power` 1. The chromophore's reference is the NEB's 15 N under Jupiter's 3.13 degrees, no life.
- Sol's Uranus and Neptune gain deep CH4 (Irwin 2022: 0.03 and 0.07), hydrogen and helium moved in their own
  ratio so the shares sum to one (`scripts/build-base-sol.py`).

## Result (kernel seen_rgb, Sol, day 0 = northern spring equinox)

- Saturn by latitude: southern side (just past its summer) 0.83/0.75/0.50 near the pole to 0.78/0.68/0.40 at the
  equator, northern winter side paling to 0.81/0.88/0.84 at 72 N and 0.76/0.87/0.93 at 80 N (haze 2.4 and 1.0 at
  900 nm, absorption 0.12 and 0.05): the blue northern winter Cassini saw in 2004 to 2009. Disc b/g 0.64.
- Jupiter: low latitudes as before; the chromophore thins poleward (0.04 to 0.01), so the poles are grey-blue
  (0.76/0.84/0.88). Disc b/g 0.87 against the observed 0.85.
- Uranus 0.424/0.631/0.831, Neptune 0.326/0.584/0.861: Uranus now the brighter in green, Neptune the bluer.

## Honest state

- Neptune's red is low (r/g 0.56 against Uranus's 0.67). Irwin 2022 also fit Neptune's methane above the cloud at
  35% humidity, Uranus's at 100%; `held_shares` holds every condensing gas at saturation. A humidity rule is open.
- Saturn's narrow zone-belt contrast still barely shows: under a thick haze only its particles show, and the
  observed fine latitude structure follows the winds (Karkoschka and Tomasko 2005), which the haze rows do not
  carry yet. The south polar vortex's clearing (Pérez-Hoyos's 4 near 86 S) and the ring shadow are not modelled.
- Sol's day 0 is taken as each world's northern spring equinox by the weather's year phase; the real calendar's
  season per world (Saturn's equinox May 2025) is not tied in. A wider question for the weather track.
- Particle size by season (Karkoschka and Tomasko) is not modelled.

## Checks

- sse-weather `local_sunlight_averages_to_the_world_mean_and_follows_the_season`,
  `a_haze_made_by_sunlight_thins_and_pales_toward_the_winter_pole` (new).
- sse-kernel `ice_giants_green_order_and_saturns_seasonal_haze` (new).
- Goldens: weather.json, weather-giants.json, areas/from-here.jsonl. Core contract.jsonl unchanged.
