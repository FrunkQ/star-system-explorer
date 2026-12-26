# RB0c: plumbing marks are counted

Thread "Tighten the laws check and brief agents", 26 Dec 2026. Alex's yes: question 4 of the audit
`sse4/audits/what-we-missed-2026-12-26.md` (project files), "yes to all", 26 Dec 21:26 UTC.

A `// plumbing: <why>` mark exempts a function from the Rust laws ledger. Nothing counted the marks, and they grew from 5
to about 130 in ten days. The ones read were honest, but this was the one way new Rust physics could arrive unseen.

- `handover/packages/rust-laws.txt` now ends with one line per file, `path plumbing N`: 133 marks in 39 files. (The audit
  counted 130, one of them in a file the check does not scan; PR 1367 added four while this was in CI.) The 923 laws did
  not change.
- `scripts/audit-rust-laws.py --check` fails when a file holds more marks than its line says. The line is raised by hand,
  with a reason: `path plumbing N grew YYYY-MM-DD: why`. Against the base, a bigger count needs a reason the base does not
  hold already. `--shrink` lowers counts, drops the reason when it does, and refuses to raise one.
- Every mark outside tests is counted, not only the 69 that exempt a function with maths in it today. A mark on a function
  with no maths yet would otherwise let maths be added to it later without a word.
- Known limit, as for the laws: a mark taken away and another added in the same file leave the count as it was.
- No workflow file changed: `check.sh` and CI already run this script and its test. New cases in
  `scripts/test-audit-rust-laws.py` see each refusal go red.

**For a branch open on 26 Dec:** merge main, then run `python3 scripts/audit-rust-laws.py --check`. If it says
`NEW PLUMBING`, write the line it prints into the ledger with your reason. If it says `LEDGER STALE`, run `--shrink`. Do
this before merging even if your checks are already green, because they ran before the count existed. Until main is
merged, the old script stops at main's new lines with "bad ledger line".
