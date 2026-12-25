# What starts a physics chain (track CT)

Owner thread: "Build chain start points and triggers" (Opus, from 23 Dec 2026). Design
`handover/design/SSE4-chain-triggers-design.md`, accepted by Alex 23 Dec 2026 ("Yes to all now").

| Package | What | State |
|---|---|---|
| CT1 | One list of start points; every shipped flow says where it starts and on what condition, as pack data; "Starts when", "Last ran" and "Run now for this world" in the flow editor | built (`packages/CT1-CT2-chain-starts.md`) |
| CT2 | A chain of the campaign's own, made from a flow or a block and attached to a start point; "From your physics" on cards; the same for Orac | built (same log) |
| CT3 | Threshold starts at `world.resolved` that may set a value the kernel works out; class, tags and true-or-false facts ("is tidally locked") in a condition (design 6, 6.5, 6.6) | built (`packages/CT3-CT4-thresholds-and-redo.md`) |
| CT3b | A GM changes what starts a shipped chain (design 6A) | built (same log) |
| CT4 | Redo this world | built (same log) |
| CT5 | One answer for "is it tidally locked", read by the climate, the ground and the fact: Mercury is free | built (`packages/CT5-one-locking-answer.md`) |
| CT4b | The four flows the kernel ran as code of its own (magnetism, moon tides, heat in young rock, tank walls), run as flows | built (`packages/CT4b-chains-the-kernel-runs.md`) |
