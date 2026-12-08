# Status: one ground atlas per world (track GA)

Owner thread: "Build one ground atlas per world" (opened 6 Dec 2026 after Alex's "Yes to all", speed audit item 5
"Next", correctness faults 1 and 3). Only the owner thread edits this file.

| Package | State | Log |
|---|---|---|
| GA1 one atlas per world | built: stage `surface.atlas` (replaces `surface.orbit_atlas` and `surface.survey`), the register (`surface.register`) and the plate run (`surface.plates`) as readings of it, one kernel record builder (`adopt::ground_opts`), every feature kept at every level, quick reads the globe's 256-sample tiles | packages/GA1-one-ground-atlas.md |
| GA2 first-visit speed | built: a shade under 0.1 % of the year's light applied as its year's share (Mars ice ages 1.7 s to 0.08 s), exact rounding, cover reads only nearby places, plate corners reused, tile features kept, `survey_surface` `register: false` for the climate and heat panels; no golden moved | packages/GA2-first-visit-speed.md |
| GA3 season-free tiles | built: each tile's season-free ground (heights, slopes, material, cover, age, own albedo, features) kept per tile key, the season laid over it; register after a globe Mars 1.3 s to 0.5 s; no golden moved. A clock step still rebuilds the atlas: its record carries the perihelion's season at the raw date (sent to the kept-results store's grain rows) | packages/GA3-season-free-tiles.md |
