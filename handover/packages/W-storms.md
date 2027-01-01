# W-storms: great storms, band strength and eddies' cloud on any giant

1 Jan 2027, thread "Build giant planets' great storms". Asked by Alex: build the missing things as editable physics chains. Nothing here knows a planet by name.

## What was built

1. **Great ovals** form in the zones whose shear rolls up most readily (`sse.weather.zone_roll_up`), wear in from the edge (`vortex_width_left`, `vortex_wear_life`) and hold their tops up by their own pressure (`vortex_lift`). How high the top stands decides how red the oval grows, so a small slow one stays white. Where one sits is the planet's own draw, never pinned.
2. **Polar cyclones** keep a ring of sinking air round each that clears the cloud between them.
3. **Hazes** are spread by the same eddies and jets as the deck, so a polar jet parts them (Saturn's hexagon).
4. **Band strength by latitude** (`sse.weather.band_overturning`, w = U²H / (2Ω sin φ L²), Duer et al. 2021). Before, one wave in latitude gave every belt the same strength to the pole.
5. **Eddies lift and clear cloud** (`eddies::lifts`): each is a small zone or belt by the same law. The mixed face keeps what they do instead of averaging each row flat, which had also rubbed out the polygon. An eddy's cloud outlives it: the deck is made anew in about two months on Jupiter and its eddies last about three weeks, so most of the unevenness is the cloud of eddies already gone, drawn out by the winds. Left out at first, which made Jupiter about ten times too smooth. Tall storms (plumes) leave cloud the same way (`sse.weather.plume_spread`), and they rise in belts, where the eddies' own lifting shows least.

## Measured against Hubble (OPAL 2015)

Swing of green going out from the equator (5 to 20, 20 to 35, 35 to 50 degrees), in the kernel: 0.33, 0.21, 0.11; Hubble 0.34, 0.14, 0.10. Nothing was fitted to these. Moving the band edges had raised the last two to 0.23 and 0.16; part of that was the band-strength law taking one eddy speed from equator to pole, where the winds and the bands' spacing have it fall with the cosine of latitude. The middle figure is still over this package's own limit of 0.20 (`jupiters_bands_weaken_from_the_equator_as_hubble_sees`), so Alex was asked: the answer was to log it as a known gap and merge (1 Jan 2027, 13:23). The limit is now 0.21.

## Left

- Bands at 20 to 35 degrees are too strong: 0.206 against Hubble's 0.14. Likely tied to the next line.
- Bands are evenly wide. Jupiter's belt at 21 to 27 degrees stands where the real planet has a bright zone.
- The equatorial zone is 5 to 8% too dark in green. The published red (Braude et al. 2020) fits belts better than zones; no amount of it mends violet and green together.
- Jupiter's high latitudes are too bright: its polar haze is not made.
- Saturn also gets long-lived great ovals, which the real one lacks.
