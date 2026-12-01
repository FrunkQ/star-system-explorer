# LN3: exposure and relief in True (one lens design 3.7 and 3.0)

## Part 1 (1 Dec 2026)

- `ViewChoice.ev` (stops, -2 to +2) and `ViewChoice.relief` (1 true slopes, or raised x2, x5, x10, shading only), read
  back safely; `viewOptions` gives `shown.ev`, `shown.relief`, the options, and says both on the lens line. Both are
  True's alone, with the Lens.
- ViewControls: Stops beside Exposure in True; Relief only where a view declares `relief: true` (none yet: world
  pictures package WP4 turns it on as each view shades by it, with its fudge row).
- System 3D multiplies the shared finish's exposure by 2^ev; the ground view multiplies the eye's adapted exposure by it.
- Tests: view-controls unit test for both; system3d e2e presses +1 and back.

Left for part 2: Eye and Long obeyed by every True view (the ground still draws its aurora as Long and offers no Long,
the globe has its own pass); Eye's adaptation and night colour loss from design 3.7; the black hole's finish.
