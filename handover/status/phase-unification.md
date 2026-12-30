# Status: Phase unification

Owner thread: "Check water-ammonia seas work" (10 Dec 2026). Covers PU: one substance door on the sheet that every
reader of a phase temperature goes through, so water, methane or nitrogen run the same physics over their own rows.

Only the owner thread edits this file. Index and standing rules: `handover/START-HERE.md`.

| Package | State | Log |
|---|---|---|
| PU1 the substance door and seas of mixed liquids (water-ammonia, salt water; every V3 liquid imported) | this PR | packages/PU1-sea-mixtures.md |
| PU2 ice shells and interiors read the door; high-pressure ice floor from the table | next | |
| PU2b seas that are gone say why; lost and frozen seas are not open water; ethane and propane seas; a day set by hand is kept | PR 1518 | packages/PU2b-seas-that-are-gone.md |
| PU3 weather and life read the door (snow line, supercooled cloud, degree-days, growth base, rivers) | | |
| PU4 the Substances and Mixtures reference pages (shareable screen) | | |
| PU5 data waves: full phase tables for ammonia, methane, nitrogen, CO2; HCN, sulphur, sodium, potassium | | |
| PU6 frozen budgets and ice load (Alex 11 Dec, after the full phase data): any substance's frozen mass is drawn from the world's own budget of it, so its sea falls as caps grow and rises on melt, and the ice's weight presses the crust down (about 0.28 m per m of water ice at full balance); one mechanism for water, nitrogen, methane, CO2 and the rest; replaces `plates::sea_level`'s fixed budget; needs ice thickness tracked on generated worlds. No Earth defaults: values from the given world | | |
| PU7 sulphur dioxide melts, boils and freezes: its seas can be liquid, and Io's air can frost its poles | this PR | packages/PU7-sulphur-dioxide.md |
