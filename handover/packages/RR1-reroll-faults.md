# RR1 re-roll faults: pair pacing and the type Ia channels (8 Dec 2026)

Thread "Fix faults the re-roll exposed", branch `claude/project-thread-4rhxgj`. The other faults this thread fixed (F3, F5, F6/F7, F17, remnant contact) are told in their commit messages; this log keeps what a later reader needs about the pair stepper.

## Transfer pacing (637493ff)

A donor's next step was paced by the transfer rate after the per-step cap, so the rate froze at its first step's value and donors swelled to 8.5 times their Roche lobe. The step is now paced by the uncapped rate (`rate_pace`); `rate_now` stays the reported rate. Test `a_donor_gives_as_fast_as_it_overfills` (red without the fix, fill 8.46).

## What it did to type Ia (Alex 8 Dec, "Yes to all recs": keep the fix, rewrite the claim)

The old `a_fed_white_dwarf_flares_grows_and_explodes` passed only because of the frozen rate. Paced truly, the 5 + 2.2 pair's white dwarf gives novae, a short steady window and then wind burning that throws most of the gas away, until the donor is stripped: it never reaches 1.38 solar masses. A 60-pair scan at thermal rates found no single-degenerate type Ia. The test is now `a_fed_white_dwarf_flares_burns_then_blows_a_wind` (red with the old pacing).

Type Ia from two white dwarfs merging is tested by `two_white_dwarfs_merge_or_explode_by_their_total`. Close double white dwarfs from this model top out near 1.3 solar masses (scan of 4.5 to 7.5 + q 0.5 to 0.95 at 0.25 to 0.6 au; eccentric pairs avoid the shared envelope and stay 20 to 30 au apart), so the test moves the type Ia mass to just under the pair's total rather than finding a pair that reaches 1.38.

## Model gaps (honest, not tuned)

- Single-degenerate channel: needs a heavier starting white dwarf or a longer steady phase (Hachisu, Kato and Nomoto 1999 wind regulation; Nomoto et al. 2007 steady band). Study: the share of time spent in the steady band at thermal rates, wind stripping of the donor, white dwarf start masses.
- Double-degenerate reach: no evolved close pair makes white dwarfs totalling 1.38. Real super-Chandrasekhar double white dwarfs are a few per cent of close pairs, and sub-Chandrasekhar double detonations (Shen et al. 2018) are not modelled.
- Neither touches the galaxy's type Ia counts, which come from the delay-time distribution in sse-cosmos.
