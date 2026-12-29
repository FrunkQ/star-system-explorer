# UF6: which clock is which (28 Dec 2026)

Alex, 28 Dec 2026: "why do gigayears jump from 4.57 and 5.8? ahhh the age of the system! needs to say 'star age'"; "maybe have that just current human scale time by default"; "dates are arbitrary, the birth of a star is not, and separate. the UI needs to provide that context"; "a further zoom out to universe age too so you see the star age along that line"; "show its own death in that view... + system settling down time".

- **One way of saying each clock**: `packages/chart-grammar/src/clocks.ts`. `ageClock` ("Star age 4.57 Gyr", "since the Sun formed"; "System age" where several stars share it), `dateFrom` (what a calendar's dates count from). A screen that shows a system's age goes through it: the time ruler, the Play desk's clock, the bar's subtitle, a postcard's When, What if, Compare, Inked at, a pasted body; Look ahead says "star age".
- **The date leads the ruler** on every window while the time is within 10,000 years of the calendar's start; the star's age is the line under it. Farther off, the age leads, named.
- **A third scale, the universe**: "Universe ›" (or −, the wheel, Show) past the whole life. The Big Bang to today, or a little past the last star's death; the years lived filled, those left open. It stops at ten times the universe's present age, and a small red star's life runs off its end with the time said. A press before the birth goes to the birth.
- **Settling and death are read, never estimated**: `packages/ui-contract/src/star-span.ts`. Settling is the formation run's `upheaval.settled_myr`; death is the run's `life.t_end`, else `describe_star`'s life line at the star's own mass. Read only when the universe scale is opened.

**Not there**: a system written fact by fact or imported (the Solar System among them) has no formation run, so no settling time is drawn; the birth mark's title says why. A remnant with no formation run shows no death, since its mass is not the one it was born with.

Checks: `clocks.test.ts`, `star-span.test.ts`, `time.e2e.mjs`.
