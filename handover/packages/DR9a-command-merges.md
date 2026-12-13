# DR9a: merge look-alike commands, one family at a time

Alex, 7 Dec 2026 ("yes to your recs", drive-API section 8): the look-alike families in
`sse4/audits/drive-api-reads/kernel-ops.md` section 3 become one command each, one family per PR,
through the core golden queue when a family moves a core golden line. The word is "command" in
everything people read. Each family below says why it was merged and what moved.

## Family 14, holder reads: `who_holds` + `holdings_in` become `holdings`

Why: both read the same thing (a layer's holdings at a place, at a date, for an audience) with the
same setup (layer rules, live holdings, view, territory world), and one answer was a list of the
other. Two commands meant two handlers copying 25 lines and two answer shapes for one fact.

Now: `holdings {place, layer, inside?, point?, at_s?, audience?, according_to?, history?}` answers
`holdings_listed {layer, holdings, changes?}`.
- Without `inside`: `holdings` holds the one answer for `place` (or for `point` drawn on it), or is
  empty for bare paper (was `who_held {answer | null}`).
- With `inside`: the answers for `place` and every place held, claimed or influenced inside it (was
  `holdings_in {bounds}`).
- `point` with `inside` is refused (`bad_point`): a point asks about one place.
- `history` now works for one place too (the changes inside it).

The other pairs in family 14 stay apart: their answers are different shapes (the audit's rule:
merge only where the answers are the same shape).

Moved: no core golden line. `tests/golden/areas/kernel.jsonl` lines 15 and 16 (the two asks in
`tests/contract/areas/kernel.json`) and `tests/golden/areas/time.jsonl` lines 2 and 4 (the
base-time pack's list of commands it serves) and lines 1 and 3 (that pack's stack hash, which
follows from the list) were re-blessed; each checked to differ by only the list or the hash.
`tests/golden/time.json`'s `manifest` (the same pack's hash) was re-blessed too; nothing else in it
moved. The reach ledger line
`quiet holdings_in` became `quiet holdings`; `quiet who_holds` went. The rules atom
`world.who_holds` is a rules-language name, not a command, and stays.

UI: `session.holdingsIn({bounds, ...})` keeps its name and asks `holdings` with `inside`.
