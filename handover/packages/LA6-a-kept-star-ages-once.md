# LA6: a star kept from Look ahead is aged once (27 Dec 2026)

Reported by the Another Bug Hunt pack's thread: keep a look ahead to 10 billion years, wait about 5 seconds, and the Sun is a
white dwarf. It was aged twice, in two places.

1. **The birth and the clock both moved.** "Keep and move now" sent an age and no `accept`, which the kernel reads as
   `system_age` (this system is older today: its birth moves back). The screen then moved the campaign's clock to the same age,
   and told the kernel 0.75 s later, so the Sun was 4.57 + 5.43 + 5.43 = 15.43 billion years old. `commitLookAhead` now
   sends `accept: "campaign_now"`: births stay, the date moves, and everything in the campaign grows older with it. The
   kernel's now and the screen's clock are the same second, so telling it again writes nothing. The operation says it touches
   the clock and flights, which a date moved by `set_campaign_now` already did.
2. **Kept values were carried on once more.** The ageing model writes the star's light, radius and temperature for their own
   date. Reading a system at another date than it was measured carries the star's measured values along its life line, and it
   did that to the kept ones too: 1.76 Suns, right for that age, read as 3.27, and the Earth at 332 K (284 K now). A value
   the model wrote is now carried from its own date (`star_dates`, `star_as_measured`, `carry_star` in `adopt.rs`). A
   system with no kept look ahead reads as before. No golden moved.

**The check that missed it.** `adopt.e2e.mjs` read the Sun as soon as it was brighter than before, which passed only in the moment
before the kernel was told the date. It could also read the wrong number: "...the Sun's luminosity. How heavy about 1 Sun
mass". It now waits until the page is settled and the campaign's state has stood still for two seconds, and asks for the star
that was looked ahead to, within 2%. Red with the old call (1.76 looked ahead to, a white dwarf kept).

**Campaigns already kept this way.** The first fault is in what they hold: a birth moved back (`system.age_shift`, with its
reconstructed origin) and a date moved on by the same span. They read too old and nothing here mends them; a save cannot tell
that pair from a GM who meant both. The second is a fault of reading, so those values read right again.

Left open: `system_age` with the composition following the new birthplace changes the star's metals, so its worlds are read
under a slightly different life line than the look ahead's. No screen asks for it now. A value typed by hand for a later date
is still carried from the measured date.

Tests: `a_kept_star_is_aged_once` (both ways to keep, star and world; seen red for the world's half), `adopt.test.ts`,
`adopt.e2e.mjs`.
