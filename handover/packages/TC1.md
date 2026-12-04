# TC1: one colourant table for giants

Alex, 1 Dec 2026: "For the giant's colors, using a table for Saturn and Jupiter for corrections, can we generalize from that result at all? Because we'll be having random atmosphere chemistries. Users should be able to pretty well tweak any of the minor contact gases that provide color" and "we can have more colourful giants where metalicity allows ... but after that - random?". Built 1 Dec 2026 on top of the Jupiter red work (PR 895) and the clouds-from-the-mix work.

## What changed

What colours a giant beyond its gases and clouds is now a **colourant**: a row of the weather pack (`weather_giants.colourants`), drawn by the colour sum from its `material`'s refractive index on the data sheet. No code names one. Each row says what it is made from (`parents`), where (`made_bar`, optional `made_k` and `t_eq_below_k`), and how its amount follows the air's state from a measured reference world:

amount = ref τ × fill(x)/fill(x_ref) × min(cap, (F/F_ref)^light_power) × (g_ref/g)^gravity_power × draw, fill(x) = 1 − exp(−x/half_share),

with x the parent's share at the making level from the deck chemistry (held to its vapour curve above its own deck, less what a pair deck took). Four rows:

- `chromophore` (Jupiter's red): NH3 and CH4, 0.5 bar, Jupiter 0.6 at 1 µm (Sromovsky et al. 2017; PR 895's amount factor fell back to 1.0 once the main cloud was corrected).
- `hydrocarbon_haze` (tholin index): CH4, 1 µbar, below T_eq 950 K (Gao et al. 2020).
- `sulphur_haze` (S8, new sheet row): H2S, 10 mbar, colder than 325 K there, light-independent (Gao et al. 2017); 48 at 550 nm is Gao's nominal column through the Mie block.
- `phosphorus_haze` (diphosphine, new sheet rows `ph3`, `p2h4`): PH3, 0.3 bar, Saturn 10 at 814 nm, gravity power 2. Saturn's colour comes from this row (asked by the coordinator after PR 895 found Saturn too blue), not from a Saturn-only correction. Saturn's record gains PH3 5 ppm (Sromovsky et al. 2021).

A colourant that cannot form says why in plain words (`GiantLayout.colour_why_not`): no parent, the parent taken out lower down (names the deck), the making level too warm or cold, the giant too hot, no light. An air with heavy share under `metal_poor_share` (1.5e-4, a tenth of protosolar) gets a "too little heavy material" note.

**The state decides, not the deck's name**: the old chromophore switched on whenever the top deck was called "ammonia ice". Test `chromophore_follows_the_ammonia_not_the_deck_name`.

## Metallicity, then chance

- Formation already knew the star's [Fe/H] and each giant's solid and gas, but every grown giant got the same protosolar air. Now `giant_air_of` scales the heavy gases by block `sse.atmosphere.giant_enrichment` (Welbanks et al. 2019's trend times Z*/Z_sun times the giant's own heavy share over Thorngren et al. 2016's typical one). `Body` gains `heavy_share` and `star_z`.
- Inside what the air allows, each world draws a factor from the row's `spread` on stream `weather.giants.colourant.<id>.v1` (evenly in the log). A world whose air is on record (`Conditions.air_on_record`) is drawn as measured.

## Editing

- Air box: "Colour from its trace gases" lists what the air makes (optical depth, why) with factor chips (none, ÷4, ÷2, as made, ×2, ×4, ×10), and the why-not notes with "add by hand" (the reference world's amount). Field `atmosphere.colourant.<id>`; one change, one Undo; carried by Copy air and Paste air (`AirClip.colourants`).
- Giant lab: colourants and why-not on each card; new rows "Born round metal-poor and metal-rich stars" (`star_feh` cells) and "The same air, different chances".

## Tests

`crates/sse-weather/src/colourants_tests.rs` (Saturn's haze from phosphine and gravity, seen red with gravity_power 0; deck name; scrubbing by NH4SH; metal-poor, seen red with the threshold at 0; hand factors; draw; Gao's column; air on record), `packages/ui-contract/test/colourants.test.ts`, the Giant lab test's new rows.

## Goldens

`tests/golden/weather-giants.json` and `weather.json` re-blessed: the layout carries `colourants` and `colour_why_not`, and cells carry colourants as aerosols.

## Fudges

`docs/fudges/0400-.../tc1-*.md` (the scaling, the S8 and P2H4 indices, a grown giant's own air) and `pq13-chromophore-amount.md` (split from the P2 file so each file holds one row).

## Next

- Catalogued Jupiter carries no PH3 yet (a value read from Fletcher et al. 2009 would add Jupiter's own thin upper haze; PR 895's Jupiter fit would then need a check).
- Measured k for P2H4 and Fuller et al. 1998's S8 table.
- Hot giants' colourants (silicate and metal clouds) wait on sheet rows.

## Follow-up, 3 Dec 2026

- The hydrocarbon haze's Jupiter reference is now read, not estimated: 0.03 at 550 nm, Zhang et al. 2013's low-latitude stratospheric haze (it was 0.1, which PR 895's Jupiter fit never saw). Jupiter's mean blue/green, Sol from above: 0.805 to 0.840 (observed 0.85, B−V 0.83).
- Saturn's colour (3 Dec, later): at low and middle latitudes Saturn's stratospheric haze is thin, 0.01 to 0.05 at 0.9 µm (Muñoz et al. 2004, Temma et al. 2005, Sanz-Requena et al. 2019), close to what the hydrocarbon row gives; the 0.2 of Sromovsky et al. 2021 is the summer pole. Saturn's tan comes from the blue-absorbing upper tropospheric haze (Pérez-Hoyos et al. 2005), the phosphorus haze row. Its estimated k, 1 µm radius and reference 10 at 814 nm are replaced by one retrieval, Sanz-Requena et al. 2019 table 3 (k from 225 to 937 nm, radius 0.15 µm, τ 28 at 900 nm); the real index stays Wohlfarth's 1.74, as theirs was held at 1.43. Saturn's mean blue/green goes from 0.55 to 0.60 (observed about 0.69), red/green from 0.97 to 1.10.
- Goldens `weather-giants.json`, `weather.json`, `areas/giants.jsonl`, `areas/climate.jsonl` re-blessed for the new amount.
