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
| CR3 batches, tier order | restarted 24 Dec 2026 (thread "Restart the reference checking task", now the owner): batch 10, 19 of 20 scored (ingersoll2004 is a book chapter, left unchecked): 10 confirmed, 3 say something else, 1 wrong citation, 5 not found (abstract only, or not in Consensus). About 4% of the month's Consensus usage. Batch 11 (25 Dec, 26 scored: the next 20 plus the six rows reported by the acknowledgements page): 18 confirmed, 2 say something else, 6 not found (books, or abstract only). Consensus 18% used before, 21% after; arXiv was not reachable from this run. Batch 12 (26 Dec, 20 scored): 17 confirmed, 1 wrong citation, 2 not found (a book, and one abstract only). Consensus 22% used before, 23% after; arXiv read directly for six papers. List now 345 confirmed, 75 not found, 9 say something else, 7 wrong citation, 2,093 unchecked (43 papers added with it) | handover/citations/batches/results-10.md to results-12.md |
| CR14 the faults from the full check, both lists: some 40 citations put right, the Pu and Wu sentence, the lightning leader speed 1e5 m/s; six rows confirmed without the paper being opened are unchecked again | done; the ultraviolet aurora source waits for a core lane turn | handover/packages/CR14-first-full-check-faults.md |
| CR15 the whole list pushed through (26 and 27 Dec 2026, Alex: "push through all the references") | done: results-20 to results-42, 2,186 papers. List now 1,982 confirmed, 34 wrong citation, 15 say something else, 597 not found, 0 unchecked (papers no longer cited are left out). Of this run's 559 "not found": 329 are the right paper with our figure not seen, 106 are books that need a page, 63 have no matching record, 61 are not papers. 332 of the confirmed rest on the record alone and their notes say so. Rides with the fault fixes | project files sse4/citations/faults-27-dec.md and faults-27-dec-2.md |

## Findings waiting on owners

The full run's findings are in the two project files named in CR14, by area. **"Not found" does not mean "remove it".** A note that
starts "the paper is right" or "book, needs a page check" is a sound citation whose page nobody could open: keep it until it is read.
Only rows with no matching record need another reference. "The subject matches" means the abstract covers the subject, not that every
number was checked.

From batch 10:

- `chakrabarty2003`, remnants: the 2003 paper says below 760 Hz; 730 Hz is the author's 2004 and 2008 update.
- `bedard2022`, white dwarfs: hydrogen float-up and dilution is in papers II and IV of the series, not the cited ApJ 930, 8.

Batch 11's five are fixed (PR 1326, `handover/packages/CR9-five-reference-faults.md`).

From batch 12 (26 Dec 2026):

- `hulst1957`, `sse.light.particle_albedo` and `crates/sse-light/src/haze.rs`, light: the DOI 10.1063/1.3060205 is a
  December 1957 Physics Today piece of the same title listed under V. Twersky, not van de Hulst's book. The formulas are right.
- `mcmahon1973` and `greenhill1881`, `sse.life.stem_width` (`n` = 0.792), life: called "a tapering column", but Greenhill's
  constant for a pole of even width works out at 0.788, so 0.792 is an untapered one. Words only, no number moves.
- `horn1971`, plants' tiers, life: Givnish 2020 (American Naturalist, "The adaptive geometry of trees revisited") finds
  that Horn's own model favours a single layer in all light when growth rate is what counts, and gives other reasons for many layers in
  bright places. The rule can stand; its "why" should say so.
- `kawamura2020`, `sse.glow.line_survival`, glow: the reference says "Kawamura, S."; the author is Y. Kawamura.
- Can be closed: `mamajek2008`, the Hail Mary pack's ages (Tau Ceti 5.8, 40 Eridani A 5.6 Gyr) match its table 13, so "from
  memory" and "unverified" can go. `storey2000`: the decays are 3.01 to 1, so the stand-in shares 0.75 and 0.25 become 0.7506 and
  0.2494 (fudge F64).

The list script itself (`scripts/citations.py`): it skips plain text inside lists, which is how most blocks write their
`references`. 68 papers cited only there are not on the list, `--check` does not see them, and `--update` would mark papers still
cited (`hartigan1995`, `terashima2009`) as no longer cited. Do not run `--update` until it is fixed. The fix is to have
`json_strings` read strings in lists; it adds those 68 papers, and any open pull request that cites a new one must run `--add`.
`dassarma2021`, `selby1993` and `terashima2009` had no places for this reason and were given them by hand (`manual`).

## Reported by the acknowledgements page (PR 1317), checked 25 Dec 2026

Only Hartigan 1995 was a real fault (since fixed). `tout2000` is the last author of Hurley, Pols and Tout 2000, with the right
DOI. `wolff2009`, `gascheau1843`, `oganov2004` and `charlot2000` sit in a source line that names two works, and the DOI
beside them belongs to the other one; the packs' own references are right. `shakura1973` has no DOI on the list.
`mcdonough1995` and its DOI row are one paper with different claims: the paper is confirmed, but the table values
(aluminium 0.865 wt%, U, Th, K) and the 20 TW are still unread, so "not found" there means the figures.
