# Status: Citation run-through

Owner thread: "Restart the reference checking task" (from 24 Dec 2026; before that "Verify every cited paper"). Covers: CR, the Consensus check of every paper cited in a "Why" (exists, and
says what SSE4 claims), the master list `handover/citations/master.jsonl` and its check. Procedure:
`handover/citations/README.md`. The per-area register `docs/citations.md` stays each builder's own record.

Only the owner thread edits this file. Index and standing rules: `handover/START-HERE.md`.

| Package | State | Log |
|---|---|---|
| CR1 master list and check: `scripts/citations.py` gathers author-year citations, DOIs and arXiv ids from packs, crates, packages, the worker and design notes; 1,465 papers in four tiers; `scripts/check.sh` warns on a pack or code citation not on the list (`--add` fixes it) | done (this PR); a failing check and its CI job wait on Alex's yes | handover/citations/README.md |
| CR2 the visual polish pass (Alex's Consensus run, PR 464) scored onto the list: 8 confirmed, Rhines 1975 "says something else" (π√(2U/β) is one jet's width; U must be the eddy speed) | done (this PR); raised to the coordinator | project files sse4/citations/results-00-visual-polish.md |
| CR4 batch 1 scored (25 Nov): 21 confirmed, 1 wrong citation, 4 say something else, 4 not reachable in Consensus; 16 corrections passed to owners | done (this PR) | project files sse4/citations/results-01.md, corrections-01.md |
| CR5 make the check fail (check.sh and a CI job) | Alex said yes on 25 Nov for after the 25th; ready as steps in handover/citations/README.md ("Switching the check to fail"), for the new account on 26 Nov or later | handover/citations/README.md |
| CR6 batches 2 to 9 scored (25 Nov): 294 papers scored in all, 219 confirmed, 63 not found, 6 say something else, 6 wrong citation; tiers 1 and 2 done; corrections for owners in project files `sse4/citations/corrections-02-05.md` and `corrections-06-09.md` | done (PR 500); raised to the coordinator | project files sse4/citations/results-02.md to results-09.md |
| CR3 batches, tier order | restarted 24 Dec 2026 (thread "Restart the reference checking task", now the owner): batch 10, 19 of 20 scored (ingersoll2004 is a book chapter, left unchecked): 10 confirmed, 3 say something else, 1 wrong citation, 5 not found (abstract only, or not in Consensus). About 4% of the month's Consensus usage. Batch 11 (25 Dec, 26 scored: the next 20 plus the six rows reported by the acknowledgements page): 18 confirmed, 2 say something else, 6 not found (books, or abstract only). Consensus 18% used before, 21% after; arXiv was not reachable from this run. List now 328 confirmed, 73 not found, 9 say something else, 6 wrong citation, 2,070 unchecked | handover/citations/batches/results-10.md, results-11.md |

## Findings waiting on owners

From batch 10:

- `chakrabarty2003`, remnants: the 2003 paper says below 760 Hz; 730 Hz is the author's 2004 and 2008 update.
- `bedard2022`, white dwarfs: hydrogen float-up and dilution is in papers II and IV of the series, not the cited ApJ 930, 8.

From batch 11 (25 Dec 2026):

- `hartigan1995`, `sse.outflow.jet` (`f` = 0.1) and `sse.outflow.young_jet`, outflows: the paper's abstract puts outflow
  over accretion at probably about 0.01 for most classical T Tauri stars, ten times below the 0.1 credited to it. Find a
  source for a tenth, or change the number. Its DOI is also wrong: 10.1086/176343 is Narayan and Yi 1995; Hartigan's is
  10.1086/176344 (in the reference and the source `doi`; `young_jet` is captured in goldens).
- `gastine2014`, band winds (`circulation.rs`, `giants.rs`, base-weather and base-surface): supports pi sqrt(2U/beta) with
  the factor 2, but its U is the total speed, which on the giants is the jet speed. It is cited for "the eddy speed, not
  the jet speed". Rest that on Rhines 1975 alone and say that Gastine differs.
- `stellingwerf1979`, `sse.star.pulse_curve` (`lag` = 0.25): the abstract is a survey of periods and growth rates and does
  not mention the quarter-cycle lag. Needs a paper on the phase lag.
- `pieters2016`, `sse.surface.space_weathering` (`wind_share` = 0.5): the paper calls the split an open debate, so
  the half is authored, not the paper's.
- `dougherty2004`, base-parts magnetometer: `noise_density` is 10 pT per root hertz; the instrument team gives better
  than 5.

## Reported by the acknowledgements page (PR 1317), checked 25 Dec 2026

Only Hartigan 1995 is a real fault (above). `tout2000` is the last author of Hurley, Pols and Tout 2000, with the right
DOI. `wolff2009`, `gascheau1843`, `oganov2004` and `charlot2000` sit in a source line that names two works, and the DOI
beside them belongs to the other one; the packs' own references are right. `shakura1973` has no DOI on the list.
`mcdonough1995` and its DOI row are one paper with different claims: the paper is confirmed, but the table values
(aluminium 0.865 wt%, U, Th, K) and the 20 TW are still unread, so "not found" there means the figures.
