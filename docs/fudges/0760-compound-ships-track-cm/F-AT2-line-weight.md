| # | Where | Instead of the physics | Why | Real physics to replace it | Status |
|---|---|---|---|---|---|
| F-AT2-line-weight | Two craft on one line, `crates/sse-nav/src/pair.rs` and block `sse.ship.line_pull` | The line has no weight in the sums: not in where the centre of mass is, not in the spin, not in its own pull. Its weight a metre is used only for how much it can hold | Beside ships of hundreds of tonnes a hundred metres of line is a small share; a very long or heavy line is not | A line with its own mass along its length, its pull growing toward the centre of mass | Open |
