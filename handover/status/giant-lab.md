# Status: the giant lab (SSE3 parity P4, row A7)

Owner thread: "Build the giant gallery sweep rows" (1 Dec 2026). Only the owner thread edits this file. Files:
`crates/sse-kernel/src/lab_giant.rs` (op `lab_giants`), `packages/ui-contract/src/giant-lab.ts` (the rows),
`packages/views/compare/src/GiantLab.svelte` and `lab.svelte.ts` (the sheet on Sizes); GH1: `sse-surface` `giant_field::own_heat_w_m2`, `warmed_k`, `glow_k`.

| Package | State | Log |
|---|---|---|
| GL1: the sweep rows. Giants made from a mix and one dial (temperature at a depth, or age) by the kernel, drawn through the one True door, six rows of 33 on Sizes beside Portraits; press for what formed and why; Copy air on each | merged (PR 880, 1 Dec 2026) | packages/P4-giant-lab.md |
| GL2: colour by the kernel's column. Nothing to build: follows P2 (PR 864), which the lab asks through the same weather op. Re-shoot the rows when it lands | waits on PR 864 | |
| GL3: reached from the Classes page (a link to Sizes with the lab open) | next, small | |
| GH1: giants' own heat in their weather. Sol giants carry their measured heat (Voyager balances); grown giants the cooling law (block `sse.light.giant_cooling`) by age and mass; temperature through time follows it (fudge GH-1) | built, PR open | packages/GH1-giant-own-heat.md |
| GL4: hot Jupiters' rock clouds: iron and silicate vapour rows on the data sheet, then a row | waits on the data sheet | |
