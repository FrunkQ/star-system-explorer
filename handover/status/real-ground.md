# Real ground for Solar System worlds (track L7)

Owner: thread "Use real ground for Solar System worlds" (6 Dec 2026). Alex 6 Dec 15:39: "Agree all your recs. Save
space too remember. Pack things up for the kernel to load"; 15:42: Earth as a test, a view towards Everest should
look "familiar" rather than identical. Log: `packages/L7-real-ground.md`.

| Package | State | Log |
|---|---|---|
| L7a globe heights and IAU names | built 6 Dec: Mars, Moon, Mercury, Venus, Earth at L0 and L1 (8.2 MB of files loaded on demand, never in the kernel wasm); IAU adopted names on Mars, Moon, Mercury, Venus; fill finer than the map fitted to real ground (fudge L7-fill) | packages/L7-real-ground.md |
| L7a2 floor roughness, real maria, sea words | built 10 Dec (after PR 1023, merged 9 Dec): on real worlds the ground character at the floor is never smoother than the map's own fill (Everest 0.5 m to 10.7 m at 76 m) and the baked ground's first bump may reach a quarter of the spacing (fudge GU2 first bump cap); the Moon's maria and Mercury's smooth plains are basalt from IAU plains units where the map is smooth (fudge L7-plains); Land speaks of waves and tide only where its patch holds a sea | packages/L7-real-ground.md |
| L7a3 Earth's ice sheets | built 15 Dec (coordinator 10 Dec, from the ocean currents test: Earth's map is bedrock, so Greenland and much of Antarctica read as sea): measured ice thickness (NOAA ETOPO 2022 surface minus bed, packed on Alex's PC) beside the bedrock; ground is bedrock plus grounded ice under ice cover, the bedrock stays readable (`bed_height`); floating shelves from Natural Earth's outlines leave the sea open. 80 to 90 S goes from 54% to 88% land | packages/L7-real-ground.md |
| L7b detail tiles | first patch built 13 Dec (Alex 13 Dec 17:35, "Yes, a small Everest patch"): Earth round Everest to level 7 (305 m) from SRTM via AWS Terrain Tiles, 6 sparse levels, 0.6 MB loaded with Earth's globe, read inside 35 km and blended into the globe out to 60 km (`detail_area`; `scripts/build-real-detail.py`). The per-area R2 bucket (Alex 6 Dec) is still the plan for wider detail; not started. Measured sizes: Mars to 650 m ~320 MB, Moon to 167 m ~1.3 GB, Mercury to 468 m ~240 MB | packages/L7-real-ground.md |
| L7d the Moon and Mercury at their real heights | done 28 Dec by "Make Apollo and historic craft look real": both had been doubled (half-metre source maps read as metres); a test holds every globe to its published range. Fill and craters on both wanted fitting again: see L7f | packages/L7-real-ground.md |
| L7e the six Apollo sites | done 28 Dec by the same thread: 83 m patches, 3.4 MB, read on a visit; no generated feature on top of a patch | packages/L7-real-ground.md |
| L7f craters of the ground's own age, worn by the impacts that fell | built 28 Dec by "Fix speckled clouds and flat land from space", not pushed: the wear law reaches every generated world too. Left: maria too smooth below 5 km | packages/L7-real-ground.md |
| L7c more worlds | not started: Ceres, Vesta, Pluto, Charon, Phobos DEMs and Titan's names are on the USGS bucket; Io, Europa, Ganymede, Callisto names | |
