# CR7: two faults the reference check found

Thread "Fix two physics faults from the reference check", 24 Dec 2026. Both papers read in full (arXiv).

## 1. How fast metals sink in a white dwarf (B3a)

`time.white_dwarf.retention_hydrogen` and `retention_helium` in base-time were written from memory. They are now
Koester 2009's tables, copied by script from the paper's text, not retyped.

| Surface, temperature | Mixed mass, log share: was, is | Calcium's sinking time, log years: was, is |
|---|---|---|
| hydrogen, 6000 K | -9.0, -7.564 | 3.3, 4.15 |
| hydrogen, 8000 K | -10.5, -8.876 | 2.0, 3.14 |
| hydrogen, 10000 K | -12.5, -10.328 | 0.0, 2.22 |
| hydrogen, 12000 K | -14.0, -14.229 | -1.0, -0.64 |
| helium, 6000 K | -5.2, -4.84 | 6.4, 6.56 |
| helium, 20000 K | -7.5, -8.657 | 4.5, 3.78 |
| helium, 25000 K | -9.5, -11.911 | 3.0, 1.57 |

- Hydrogen has two sets. Up to 13000 K we take tables 2 and 5 (deeper convection), which the paper says "should provide
  more realistic estimates of diffusion timescales"; above, it says the two are identical (tables 1 and 4).
- The tables are for log g = 8 and stop at 6000 and 25000 K. Beyond, the end row is held (fudge F-WD2).
- What shows: the two errors partly cancel in the share of calcium seen (it goes as time over mass). The fed star in
  the golden moves from log Ca/H -7.46 to -7.32 at 17000 K, -8.72 to -8.38 at 11300 K, -10.54 to -11.13 at 6000 K.
  No class changed.
- Left out: hydrogen's 9500 K row. Its -9.803 is a log share, but the typed-copies audit (`audit-matter.py --closed`) reads
  it as Earth's gravity and has no label for a coincidence. Read between 9000 and 10000 K the table gives -9.88 and 2.52,
  against the paper's -9.803 and 2.57. Loosening the audit is Alex's to decide.

## 2. Heavy stars feeding compact ones (BX3)

Claeys et al. 2014, table 2, gives a limit of 1.0 only for main-sequence donors below 0.7 solar masses; above, it
defines none. `q_crit` now takes whether the other star is compact, so both callers share one rule: 1.0 below
`low_mass_main_sequence_msun` (a new base-time setting, 0.7), the ordinary 3 above it.

**What it uncovered.** With heavy donors let through, a 2 + 1 solar mass pair ran its orbit down to nothing. Two
faults in the driven feed (`pair.rs`), hidden while the limit was 1.0:
- A donor well above its partner's mass has a lobe that shrinks faster than it does, so no rate holds it there, and the
  step gave its cap. `giving_now` already had the rule for this (its thermal timescale); the stepper now has it too.
- A donor its step could not bring back to its lobe paced the next step by the capped amount, so the rate was set by
  the step's length. It is now paced by what would bring it back.

**Now.** 2 + 1 solar masses 1 au apart: a common envelope, then contact at 2.3 times the white dwarf's mass, a rush
until the masses even out, then an ordinary cataclysmic variable to the end of the line. Before: a second common envelope.

## Checks

- `calcium_sinks_out_of_g29_38_in_under_a_year`: the paper's own separate model of G 29-38 (table 7, 0.79 years) against
  the tables read between rows. `only_light_donors_have_a_lower_limit_onto_a_compact_star`.
- `a_heavier_star_feeds_its_white_dwarf_steadily`: seen red with the limit alone changed (the star overfills its lobe
  millions of times over and the line stops at 3,223 million years).
- 33 of 34 further pairs tried by hand (2 to 30 solar masses with 0.75 to 3) reach the end of the line with no star over 1.7 times
  its lobe; the last is the slow one below.

## Goldens

Areas `remnants` (two lines). `time.json`: the pack's manifest and the chronicle head only. No core line. Epoch raised.

## Found, not fixed

- A 30 + 1.5 solar mass pair 4 au apart (a black hole and a small star) takes more than four minutes to age. Main does the same. Fixed in `CR8-slow-pairs.md`.

## Added 24 Dec 2026: each metal its own sinking time (CR7b)

- Koester's tables 4 to 6 time carbon, sodium, magnesium, silicon, calcium and iron; the reader used calcium's for all. Each
  now has its own column (`sinking_elements` names them, in order), copied from the paper by script and checked against the
  calcium column already there.
- Oxygen falls in with the rubble but has no column. Its time is read between carbon's and sodium's by atomic weight
  (F-WD2). Any other element added to the rubble is read the same way.
- Check: G 29-38 (table 7) again, now for magnesium (0.97 years) and iron (0.80) as well as calcium.
- Area golden `remnants` moves; no core line. Epoch raised.
