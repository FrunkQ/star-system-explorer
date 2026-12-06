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
