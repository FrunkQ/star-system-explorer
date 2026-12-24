# CR8: a slow star pair

24 Dec 2026, thread "Fix two physics faults from the reference check". Found by CR7: 30 + 1.5 solar masses 4 au apart
took over four minutes to age.

## Cause

The pair stepper took at most 1/200 of the shorter main-sequence life in a step, and kept doing so after that star had
died. The 30 solar mass star's life is about 6 million years, so its small companion's whole life ran at 0.029 million
years a step: 470,000 steps, more than the 400,000 the line may take, so it could never finish.

## Fix (`pair.rs`)

- Only a living star's main sequence paces the steps. Radii, the orbit, contact and the feed keep their own limits.
- The dead star's pace had been hiding a second fault: a step could jump the moment of contact, so a shared envelope began
  with the giant already past its lobe. The orbit left behind depended on the step length. A star closing on its lobe is now
  stepped to meet it, within `contact_step` (0.1 per cent, a base-time pair setting).

## Measured (release build)

| Pair (solar masses, au) | Before | After |
|---|---|---|
| 30 + 1.5, 4 | over 100 s, stopped by hand | about 1 s |
| 30 + 3, 4 | 49 s | under 1 s |

Steps made finer show the answers now settle. Contact in 2 + 1 at 1 au, in millions of years:

| Steps finer by | 1 | 2 | 4 | 8 | 16 | 32 |
|---|---|---|---|---|---|---|
| New | 2976 | 2948 | 2934 | 2927 | 2924 | 2922 |

Before it was 3146. In the test's pair (metals 0.02 of the mass) quarter steps moved the old date from 2936 to 2785; the
new dates agree within 2 per cent.

What changed: 30 + 1.5 at 4 au now merges inside the giant's envelope at 5.84 million years (steps eight times finer agree).
With the contact jumped it survived as an X-ray binary, so its time above now covers a lone black hole; with the pace
fixed alone and the pair surviving, its whole life took 1.1 seconds.

## Checks

`a_dead_star_does_not_pace_its_living_companion` counts steps, not seconds. `contact_comes_when_finer_steps_say_it_does`
compares with steps a quarter as long. Both seen red with the old stepping.

## Goldens

`time.json`: the pack's manifest only. Areas `pairs` (four lines) and `remnants` (one): contact dates move by up to 0.08
million years, no event comes or goes. No core line. Epoch raised.

`a_white_dwarf_is_fed_through_a_hot_disc` reads its pair at 892.75 million years, not 893.6: the feed starts a little
earlier now that contact is met, and that is when the white dwarf is burning steadily. Its limits are as they were.
