# BV1: the one body record and the one host rule

Track BV (`status/body-view.md`). Thread "Build the one body view", 19 Dec 2026.

## What was there

Every reader of a system rebuilt its own picture of the body rows:

- what a body goes round, seven times by three rules: `orbit.host` alone (`adopt::bodies_from_facts`, `shade_of`,
  `withdraw::is_withdrawn` with the address above as a fallback); `orbit.host`, then `parent`, then the address above
  (`orbits::read_orbits`, `stability::bodies`); `orbit.host` then `parent` with no fallback (`names::kind_read_off`);
- what is a star, four times by three rules (temperature only; kind or temperature; kind, temperature or V3 role);
- the walk from a moon to its star written out by hand for one level only, so a moon of a moon took its host moon's
  orbit as its distance from the star (a moonlet of the Moon stood 0.0026 AU from the Sun in the climate);
- the same `num` helper in thirteen files.

## What BV1 does

- `crates/sse-core/src/body.rs`: `Facts`, `Row`, `num`, `text`; `host_of` (the one rule: `orbit.host`, else
  `parent`, else the address above; a row naming itself names nothing); `is_star` (kind, temperature or V3 role);
  `BodyView` (address, row, host, star, orbit in SI, engulfed; mass and radius read from the row, never copied);
  `Bodies::of(facts, system)` with `get`, `host`, `hosts`, `star_of`, `year_of`, `depth` at any depth, a ring of
  hosts ending after 64 steps.
- Moved onto it: `adopt::bodies_from_facts` (host, star, the star a body is lit by and the body whose orbit makes
  its year, at any depth), `adopt::shade_of` (its own moons and rings), `orbits::read_orbits` (host; still says
  "orbit.host other than itself" for a row naming itself), `stability::bodies`, `names::kind_read_off`,
  `withdraw::is_withdrawn`. Their private host rules, star rules and `num` copies are gone.

## Behaviour that changed on purpose

- A moon of a moon is lit at its planet's distance from the star (test `body_view_tests.rs`, fails on main:
  0.0026 AU against 1.0).
- A star known only by `body.kind` or a V3 role hint is a star to the climate's world list and the naming read-off
  (before, temperature only).
- The naming read-off still calls a body a moon only when its host names a host of its own (a heavy body naming
  none may be a star known only by its mass); the kernel area golden caught the looser first try.
- A body whose host comes from `parent` or its address (no `orbit.host`) is in the climate's world list; one whose
  host would be the system itself is not.

## Checks

- `body_view_tests.rs` (absolute: the moonlet's distance equals the Earth's to 1e-9 AU), seen RED with the
  `year_of` walk taken out (0.0026 AU against 1.0).
- `sse_core::body` unit tests: walks at depth 0 to 2, the host rule, a ring of hosts ends.
- Every kernel test and golden unchanged (591 pass); clippy clean; old-shapes, side-door, light-door ledgers pass.

## Not done here (next stages)

The per-crate body structs (ledger `bodies`, 23) move one crate at a time from BV3; deleting the
`FateStar`/`StarNow` and `PathsAsk`/`FeedAsk` twins was looked at and left for BV4 and BV5, because each needs its
crate on the view first (the TypeScript export of `FateStar` lives only in the kernel crate).
