| # | Where | Instead of the physics | Why | Real physics to replace it | Status |
|---|---|---|---|---|---|
| F-AT4-start-up | A section that starts or stops turning, `ship_states.rs` `sections` | The hull stays as it points; the sums only say how much of the turning is not cancelled, taking each section's weight to be at its floor | A build's moments of inertia are not summed yet | The moment of inertia of the hull and of each section from its parts, and the hull turned back by the same angular momentum | Open |
