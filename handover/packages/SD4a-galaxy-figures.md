# SD4a: galaxy figures anyone can change

25 Dec 2026, thread "Build tidal tails for colliding galaxies". Alex, 24 Dec: "For most of these people will likely just
want to tweak figures. Increase frequencies or impacts etc. Provide the hooks for Orac to do stuff for the user is the
most likely scenario". Orac's side is `FG1-change-a-setting.md`; this gives him the galaxies.

## What was wrong

The kernel read `cosmology` from its own built-in pack whatever was loaded, so no pack and no request could change a
galaxy. The figures for falling galaxies (orbits, tearing, marks, remains) were in no pack at all, only in Rust.

## What was built

- **`cosmology` goes through the settings door** (`Settings for CosmologyPack`, one line in `READS`). The present
  (`present_s`) is the loaded pack's too: it was kept once per thread. The measured parameters are laid in fresh from the
  constants in force, because a dated call can change those under one physics.
- `Kernel::handle` puts the physics in force before it works out the call's date, so the date is read against the same
  present.
- **The satellites' figures are written out in base-cosmology** (`sky.satellites`, `haloes.assembly`), same values. A test
  holds them equal to what the code falls back on. Two are left to the code, because the typed-numbers check takes
  `slice_gyr` for ice and `seen_strength` for a material's strength: a time step and a test's yardstick, neither for a GM.
- **`haloes.major_often`** (gone since GW1: great mergers are in the same list as small ones, so `shmf_n0` sets both), new, 1: how often galaxies of like size collide, times the simulations' rate. There was no
  single number for the thing people will ask for first.
- **Nineteen named figures** in base-cosmology's `figures`, each with a unit and a usual range.

## What the usual ranges stand on

- A galaxy cannot swallow more than its own weight. At the shipped 0.21, what falls in already makes up about 0.56 of a
  Milky Way sized halo (60 halos). Raising `shmf_n0` adds members up to about 0.4; above that the large ones no longer fit
  and a galaxy with a great merger behind it gets fewer. So its range stops at 0.4.
- `major_often` stops at 2. Great mergers are drawn without looking at the weight left, so some histories add up to more
  than the halo: 3 of 400 as shipped, 23 at 2, 81 at 3, 168 at 4. **The 3 in 400 is an old fault, found here and not
  fixed**: it needs the draw to know what is already spent, which moves every galaxy.
- `drag`, `strip_alpha`: the spans of the fits they came from (GH2b). The rest: our choice of what still looks like a
  galaxy.

## Not done

- `aftermath.rs`: `HEAVY_PSI`, `SEEN_STRENGTH`, `SEEN_SHARE` stay constants. They say what counts as seen from afar, not
  how galaxies behave.
- `patch_model` (base-cosmos), light and small bodies still read their built-in packs (rest of SD4).

## Checks

`galaxy_figures_tests.rs`: each named figure at the top of its range moves what a GM sees of one galaxy, and with the pack
gone the first answers return to the bit; collisions stop at 0 and rise at 2; half the infall gives about half the
members; the present moves; a broken block is refused by name; the figure is found in plain words and set as Orac does.
With the old read put back, three of the four fail and name all fifteen cosmology figures as changing nothing.

Goldens: the core golden did not move. `areas/figures.jsonl` moved on purpose: its example of a number that cannot be
changed yet was the cosmology's present, now `patch_model/sun_radius_kpc`.
