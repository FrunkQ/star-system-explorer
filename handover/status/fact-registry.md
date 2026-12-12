# Status: Fact name registry

Owner thread: "Build the fact name registry" (7 Dec 2026). Covers: FR. Design:
`handover/design/SSE4-fact-names.md`.

Only the owner thread edits this file. One row per package, updated in the same pull request as
the package. Logs are in `handover/packages/`.

| Package | State | Log |
|---|---|---|
| FR1 one table, renames to SI, write gate | this PR: table `crates/sse-record/fact-table.json`, lint, pack extension (`provides.other.facts`), `unknown_fact`/`bad_value` on authored writes, debug gate on every write, `facts.ts`; every stored name renamed and converted to SI; the mixed-unit faults fixed | packages/FR1-fact-registry.md |
| FR2 a fact's history of meaning | not started: when a settled name changes after launch, `replaced_by` plus a save upgrader | none |

Adding a name: a row in the table (or the pack's `provides.other.facts`), in the same change as
the code that writes it. The debug gate names any write the table lacks.
