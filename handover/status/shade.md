# Status: Shadows on climate (track SH)

Owner thread: "Cool worlds that sit in shadow" (opened 28 Nov 2026). Scope: `handover/design/SSE4-shadows-on-climate.md`.

Only the owner thread edits this file. Logs are in `handover/packages/`. Index and standing rules: `handover/START-HERE.md`.

## The method (one way, no second)
`crates/sse-climate/src/shade.rs`: every climate path reads its sunlight through `shade::band_sunlight`; the bodies and rings in the way sit on `Conditions::shade`, filled by the kernel (`adopt::shade_of`). Blocks `sse.shade.disc_overlap` and `sse.shade.ring_slant` (`packs/base-physics/formulas/shade.json`, written by `scripts/build-shade-blocks.py`). Quadrature steps in the climate pack (`shade`). Fudge rows SH-* in `docs/fudges/0760-shade-track-sh/`.

| Package | State | Log |
|---|---|---|
| SH1 shadows of planets, moons and rings on the climate | done (this PR) | packages/SH1.md |
| SH1b a moon's orbit plane from the Laplace plane | done as MP1 (thread "Put every moon in its right place") | packages/MP1-moons.md |
| SH2 ringshine | queued | |
| SH3 planetshine onto moons | queued | |
| SH4 rings from formation reach the shade | queued | |
| SH5 megastructure occulters | waits on megastructures as objects | |
| SH6 the screen says what shades a world | queued | |
