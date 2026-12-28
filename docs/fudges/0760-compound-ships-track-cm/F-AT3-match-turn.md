| # | Where | Instead of the physics | Why | Real physics to replace it | Status |
|---|---|---|---|---|---|
| F-AT3-match-turn | A craft matching a turning carrier, `pair.rs` `joined` | It is turning at the carrier's rate when it touches, and the speed it needed to circle the carrier is taken as paid by its thrusters, so the pair does not drift off | The turn itself is kept true: block `sse.ship.join_momentum` adds both spins and both circlings about the shared balance point | Thrusters with their own push and lever for the match, and the leftover drift given to the pair's orbit | Open |
