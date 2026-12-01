# TF3: other galaxies' supernovae, kilonovae and gamma-ray bursts

Thread "Flash supernovae on large maps", 29 Nov 2026. Rulings: `handover/decisions/0020-rulings-during-the-build/2026-11-29-transient-flashes.md` (points 2, 6 and 8: Galaxies nearby and the web flash from real events; on those maps home alone is a charted world). Routine kernel addition; the core contract does not move.

## Why

Before this, other galaxies had event totals only, and no events. A catalogued galaxy has only its one-zone history curves (`galaxy.rs`), not rings.

## What changed

- New `crates/sse-cosmos/src/galaxy_events.rs`. A galaxy's rates at a time come from its own history, using the home galaxy's blocks:
  - core collapse: `cc_per_mass` times the star formation rate;
  - type Ia: `ia_per_mass` through the rings' 1/t delay-time weights over every earlier step's stars;
  - kilonovae: `nsm_per_ia` per type Ia;
  - long bursts: `grb_per_msun` per solar mass formed, with the envelope's high-metallicity cut, divided by the beaming fraction (TF1).
- Events are drawn per galaxy, per kind and per 100 Myr root. Each root gets one keyed Poisson count, split by keyed binomial halves of time down to the window, so any window gives the same events.
- Places are in the galaxy's own frame (kpc). A disc galaxy uses an exponential disc of its scale length, with the gas layer for core collapse and bursts and the thin disc for type Ia and kilonovae. An elliptical or a dwarf uses a sphere of that scale.
- Jet axes are isotropic, in the web's frame.
- New pack setting `galaxy_z_sun` 0.0134 (Asplund et al. 2009). It turns a galaxy's gas metal fraction into the ratio the burst cut reads.
- Kernel op `read_cell_events {cell?, from_myr, to_myr, min_mass_msun?, galaxies?, limit?, kinds?}`. For one halo cell's biggest galaxies (default 300 above 1e10 suns), it returns each galaxy's place, morphology, disc scale, expected counts and rates.
  - When the window's expected total is under `limit` (default 20,000), it also returns the events: galaxy, kind, id, date, offset and `shows_as`.
  - A burst shows as a burst only when home lies inside one of its jets. It then names home with the comoving distance today, the arrival by light time, and `harmful: false`.
  - The home galaxy is named (`home: true`) and its events are left to `read_galaxy_events`, so each galaxy has one source of events.
  - Declared under `galaxy.events` in `packs/base-time` (TP4), with a performance chunk beside `read_galaxy_events`.
- Fudge TF-outer-root-rate.

## Figures (seed tf3a, home's own cell, galaxies above 1e11 suns)

- The home galaxy read one-zone: per century, core collapse 2.66, type Ia 0.38, kilonovae 1.9e-3, bursts aimed anywhere 3.8e-4. The rings' disc gives 3.85 core collapse and 0.79 type Ia per century: the one-zone history forms a little fewer stars now, and has a younger mix for the delayed kinds. For reference, Li et al. 2011 give about 2.3 core collapse and 0.5 type Ia per century for the Milky Way. Figures are unverified until the paper search on 1 Dec.
- 1,000 years of the cell: 252 events against 260 expected.
- 200 Myr of bursts: 11,646 drawn, 40 toward home (0.34 per cent; both 5-degree jets cover 0.38 per cent of the sky).

## Cost (native release)

- First read of a cell: about 0.24 s. That includes growing its galaxies, which are kept per world.
- 200 Myr of bursts: about 0.2 s.

## Checks

- `tf3_a_cell_s_galaxies_flash_from_their_own_histories`:
  - home is named and has no events here;
  - the rates fall in the observed range;
  - the count matches the expectation;
  - places are inside the galaxy;
  - two halves of a window read apart give exactly the whole;
  - asking for bursts alone gives the same bursts.
- `tf3_bursts_toward_home_are_the_jets_that_point_at_it`:
  - the share aimed home is about 0.38 per cent;
  - every aimed burst arrives a light time later;
  - unaimed bursts show as core collapse;
  - too-full windows give counts only;
  - bad windows and unknown kinds are refused.
- With the cone test removed, this test goes red at the share assertion.
- Area `transients` gains four cases (re-blessed; the existing lines are unchanged). `tests/golden/time.json`: manifest hash only (base-time lists the new op).

## Next

- The web (foam-map) has no galaxies of its own; its glow by rate can read the cells' expected totals.
- TF4 (the flash layer) is held until variable stars and mass transfer land.
