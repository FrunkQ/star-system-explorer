| Where | Instead of the physics | Why | Real physics to replace it | Status |
|---|---|---|---|---|
| `pulse.rs` `phase_at` | Phase is the fraction part of date over period plus the stars offset, so it restarts whenever the period changes (each evolution step) | Untestable across such spans (design 15.4) | Carry phase through period drift | shortcut, XO19 |
