# CM14e: more part masses

Builder thread, 29 Nov 2026. Follows CM16 part 1 (PR 767).

## What it does
- Three more engines carry a dry mass, each from its own page (the comparison table has no row for them): RL10A-3 131 kg (the RL10A-3C row, Wikipedia RL10); LR87-AJ-11 379 kg per chamber, half the 758 kg two-chamber LR87-11 (Wikipedia Aerojet LR87; GCAT counts each chamber as an engine, two on the Titan II first stage); LR91-AJ-11 596 kg (Purdue, 1,314 lb). Register: F-CM14c-engine-mass.
- A landing leg weighs one Apollo 11 lunar module leg, 55.2 kg (a quarter of 486.5 lb, NASA TN D-6850 Table III). Register: F-CM14e-leg-mass. The loop: the strut sized from the landed weight.
- Dishes gain an `area_m2` (the disc of the aperture) and a kind row from Voyager's high-gain antenna, 50.9 kg of structure with its 3.66 m reflector (JPL DESCANSO Voyager article, Table 3-3), 4.84 kg per square metre. Register: F-CM14c-kind-mass.
- The broker's year's best drive from 1974 is now the RL10A-3, whose exhaust is faster than the J-2's; its 65.6 kN means more engines round the stern (22 fit on the 1975 hauler test where 12 J-2s did).

## Still without a mass
Heat and shadow shields (the ablator thickness wants the entry heating; the shadow shield wants the drive's dose), bays, the A-4, AJ10-137, LEROS 1b, Merlin 1D Vacuum, NSTAR, R-4D-11 and the solid motors (SRM, UA1205, Star 37E; a solid motor's mass is its stage's), and the tech drives (sized from their output through the base-tech advance). Searched and not found in a citable form: the Orion and MSL heat shield masses, Falcon 9 leg masses, the Shuttle mid-fuselage.

## Checks
Renderer ship tests 34 pass; the leg and dish test reads absolute masses (55 kg, 51 kg, 131 kg) and failed before the pack was rebuilt.
