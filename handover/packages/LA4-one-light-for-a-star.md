# LA4: a star's light on the chart and in Look ahead is one light (26 Dec 2026)

Reported by the jungle drop thread: Look ahead reads a star's mass and age, not its typed light, so a hand-typed star could
disagree with itself in silence (Varrow, mended in PR 1343).

**The cause for charts built from their own facts (Kestrel).** The kernel takes a measured metal share, the Sun's 0.0142, and
puts it on the scale of its stellar fits itself. `specFromScene` handed it 0.02, already on that scale, so it was scaled
twice: every star aged as if it held 1.4 times its metals, and the Sun came out 12% too faint (0.842 for 0.952). The chart's own
star flow meanwhile was always given the Sun's metals, whatever [Fe/H] the star's facts held. Both now start from the sheet's
`Z_sun` times ten to the star's [Fe/H] (`dex` on a derivation's fixed value). Ten stars of 0.3 to 8 solar masses, 20 Myr to 9 Gyr
and [Fe/H] -0.3 to +0.2 agree within 1%. Systems the universe holds were already right.

**A light that was typed or measured** may still differ from what its mass and age give, and it is not changed: Look ahead says
so when they are more than 5% apart (`lightDisagrees`, `data-light-disagrees`), with both numbers and what it does to the worlds.

**Moves.** Kestrel is 0.337 times the Sun's light on the chart (0.306 before) and its ageing dates move with its metals.
The kernel and its goldens do not change.
