# UR3h: the bar where the kernel puts it

GA1 lets a galaxy have no arms, and the drawing took its bar from the first arm's start, so about a fifth of barred galaxies
would have lost theirs. `galaxyLightCloud` now reads `bar_half_kpc` and `bar_angle_deg`. Test: a barred disc with no arms
stays drawn out along its bar (seen red with the old line back).

Drawn and looked at: ten galaxies from four seeds (`galaxy-types-2.png` in project files `sse4/handover-screens/galaxy-types/`).
Arms of two, three, four and seven, and none, all draw as sent.

**Bars still hardly show.** The kernel makes every bar half a disc scale length long (half-length), so the bulge covers it. That
length is the fudge GA1-bar-length, for the kernel's owner. A thin dusty disc still crosses ellipticals and
lenticulars: the rings keep gas the galaxy says is gone (fudge GA1-ring-gas).
