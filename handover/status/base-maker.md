# The base maker (BM)

Owner thread: "Build a procedural base maker" (opened 25 Dec 2026).

| Package | State | Log |
|---|---|---|
| BM1 ground bases, orbital colonies, the Base yard (keep and reuse), alien looks, a hideout, power by choice, hand assembly, roads, points of interest, the Traveller codes | done; a True look on a real graphics card owed | `packages/BM1-base-maker.md` |
| BM1 stores and tanks, waste recycling, each chunk of rooms at its own height, lamps that keep time | done; second True look owed | `packages/BM1-base-maker.md` |
| BM2 industry, cities, a clear dome on a real crater's rim, a works round a small asteroid | done; a True look owed | `packages/BM2-industry-and-cities.md` |
| BM4 gas stations in orbit, and bases afloat in the air of giants and thick-aired worlds | done; a True look owed | `packages/BM4-gas-stations.md` |
| UR8 stations and ships seen in orbit in True, floating bases seen from the air of any world, named and lit | done; True photographs owed | `packages/UR8-stations-and-ships-in-place.md` |
| BM3 mine pits and spoil tips dug with the dig records (DG1), made ground marked on the map | done; a True look owed | `packages/BM3-mines.md` |
| BM5 a mined-out asteroid: the small bodies' own lump, a stepped pit cut in one end, lifts on trusses down it | done; a True look on the PC owed | `packages/BM5-mined-out-asteroid.md` |
| BM6 walls with joints and grime, truly round tanks, doors, ladders, rails and stairs at a person's size | done; a True look on the PC owed | `packages/BM6-walls-and-human-size.md` |
| BM7 dishes sized by the link sums, masts, flat arrays and radomes on every kind of base; the Listening post purpose | in review; a True look on the PC owed | `packages/BM7-dishes-and-aerials.md` |
| BM8 mines that grow with their base, a trial pit for science, a mine for any base that is asked for one | done (PR 1487); pictured in True on the PC, and the trodden ground that spread over the pit mended | `packages/BM8-mines-that-grow.md` |
| WC1 a base knows the sea, the lake or the river by it (any liquid): a dock, boats that float, a track to them; vehicles for every way of putting a base down, for older bases as they grow, and in the dated packs | built | `packages/WC1-docks-boats-and-pack-colonies.md` |

## Queued

Alex, 26 Dec 2026, 21:28: "anything new queue until this is finished" (the alignment work from the 26 Dec audit).

- Glass roofs with hydroponics and greenery (Alex, 26 Dec, 22:31: "maybe under big glass roofs hudroponics and greenery"). Planted beds seen
  through the greenhouse glass, gardens under clear domes, a glasshouse deck on a base afloat. Today the greenhouse
  (`room-greenhouse`, roof `glass`) is drawn as solid dark panes with nothing inside, and is counted at one for 30 people, not from what they eat.
  Only where there is light enough (Alex, 22:31: "if light sufficint"): glass where the spot's own sunlight (`sunlight_w_m2` of
  `base_sums`) can feed plants, else closed rooms under lamps, whose power the base then has to find. Afloat, the light at the level is
  not in the sums yet (fudge BM4-aloft-dose), though "From here" works it out.
