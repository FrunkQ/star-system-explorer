| Where | Instead of the physics | Why (as the code or log says) | Real physics to replace it | Status |
|---|---|---|---|---|
| `Season::t_sea_k` as read by `cover.rs` `season_temp` (SE1) | All sea at one latitude has one temperature through the year, open or frozen, near or far from land | The balance has one sea column to a band. Alaska and Hudson Bay breathe the open Atlantic's winter air: Fairbanks is -9 C in January (real -22), Baker Lake -10 (real -31) | The seasonal balance by place: each sea's own heat, depth, ice and the air that reaches it | Open |
