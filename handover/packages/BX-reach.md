# BX-reach: binaries you can see (1 Dec 2026)

Thread "Find why no binary systems appear". Alex, 1 Dec 13:31 UTC: "Not seeing any binary systems yet". The coordinator
decided fixes 1 to 4 below as routine (13:55 UTC).

## What was wrong
- The kernel grows companions at the measured rates (Duchene and Kraus 2013; 400 seeds: 275 single, 92 pairs,
  33 triples). Companion separations: median 111 AU, 10% under 1.8 AU, 10% over 12,900 AU.
- `sceneFromResolved` took a grown star's record `parent` (the system address: formation writes every star under the
  system) as its frame, so the companion belonged to no frame and the chart, body list and 3D all left it out (PR 861).
- A catalogued companion (a door's sheet) has no record parent, only `orbit.host`, and the kernel's facts come in
  address order: in Alpha Centauri B (`body:0`) sorted before A (`star:0`) and was taken as the primary.
- Make a system: "Choose the star" pinned `count: 1`; the preview drew only star 0.
- Growing at a galaxy-map star threw the drawn star's companions away and formation drew them again, so a pair on the
  map could grow single and a single star could grow a pair.
- `packs/base-starters` (Alpha Centauri, Kepler-16; BC1) had no door.

## What changed
- `ui-contract/src/make.ts`: a record parent that is the system gives way to the orbit host; the primary is the star
  that goes round nothing; the formation preview draws every star, companions round star 0.
- Make a system: a Stars choice (let the seed choose, one, two, three) for both the seed and the picked star.
- Formation `StarPins.companions` (mass, separation; empty is left out of the manifest, so hashes are unchanged):
  given, they set the count and the masses and separations; eccentricities are still drawn; a triple's outer orbit is
  raised to the stable minimum only if inside it. `from_star` (run_formation and adopt) passes the drawn star's own
  companions unless the request names star pins. The galaxy's companion separation is read as the separation from
  what it goes round (for a triple's outer star the galaxy draws it from the primary: close enough for now).
- Start sheet: "Or a double star, as measured: Alpha Centauri · Kepler-16" under the Solar System door; the sheet is
  entered by Sol's door code (`solBatches` takes a title), opened at the campaign's date.
- Tests: `adopt.test.ts` (a pinned pair's companion in the preview and after adoption), `make.test.ts` (a catalogued
  pair's primary; the kernel-form-6 count now includes its companion), `from_star_tests.rs` (a drawn star keeps its
  companions). Each new UI test was seen red without its fix.
- Screens: project files `sse4/handover-screens/BX-binaries-screens/`.

## Not checked
- True view light from two stars: the cloud's software GPU draws True blank. A look on AC-ProArt is owed.

## Gaps left, with briefs (for the coordinator to queue)
1. **BX6 planets round the companion** (size: large, two or three packages, a core golden change because every
   multiple system's worlds change). Alex's ruling 2 in `status/binaries.md`: one formation run per star, each disc cut
   by the other (Artymowicz and Lubow 1994, already in formation for the primary), plus one round a close pair;
   combine, then trim by the stable edge (Holman and Wiegert 1999, `sse.stability.binary_limit_*` blocks exist).
   Ruling 4: the same edge trims belts, scattered disc and comet cloud; a cloud round the whole pair outside about 3x
   the separation. Adopt must write a companion's worlds with `orbit.host` = that star. Fudge register row and the
   in-app "approximation" label. Today only star 0 forms worlds.
2. **BX8 pictures of a pair** (size: medium to large, renderer, needs GPU shots on AC-ProArt). In True on the sim clock
   from op `pair_flow`: the donor's teardrop when it fills its lobe, the stream from L1, the disc and hot spot, nova
   outbursts from `read_novae`. Do not draw a white dwarf's inner disc as hot flow. Also the plain case: a second star
   as a second light in True and 3D (unchecked, see above).
3. **Real catalogued binaries beyond the two starters** (size: large; RW11 to RW13 in `status/real-catalogues.md`,
   no builder; waits on GZ13b, CC6 and RW8; catalogue files must be fetched on AC-ProArt because the cloud cannot reach
   CDS or the archives). The rest arrive with RW13's doubles source. The smaller step is done (below).

## Follow-up: three more measured doubles (1 Dec 2026)
- `packs/base-starters` 0.2.0 adds Sirius (Bond et al. 2017), Procyon (Bond et al. 2015; A's radius and temperature
  from Kervella et al. 2004 as the reference objects cite them) and 61 Cygni (Kervella et al. 2008), each on the start
  sheet's double-star line. Values were read in the papers' text; their orbit tables did not come through from the
  cloud, so Sirius's eccentricity is marked unverified, the separations of Sirius and Procyon follow from the printed
  period and masses by Kepler's third law, and no orbit angles are entered. 61 Cygni's eccentricity is not printed in
  its source and is left out. Owed: read the three orbit tables at source (on AC-ProArt) and add the angles.
- Checked in headless Chromium: Sirius on the chart (B on its orbit) and in True (B a faint point beside A).
4. **Pair ageing stops at its step limit while feeding** (size: small to medium, one kernel package in `sse-time`
   pair ageing, `age_node`; area golden `pairs` only, if any). Seen by the pulsars thread (1 Dec, seed sse4): a 12 plus
   1.2 solar-mass pair at 3 AU (`u:t/sys:7`) hits the 400,000-step limit during transfer and stops at 11,961 Myr, and
   several other feeding runs do the same. Find why the step shrinks during stable transfer (likely the step is set by
   the donor's thermal or nuclear timescale, or the lobe-fill tolerance, and does not grow back), make the step follow
   the rate's own timescale, and add a test that a long fed pair reaches its horizon. Related observation, not a fault
   until checked against population synthesis: low-mass companions (1 to 3 solar masses) of 12 to 15 solar-mass stars
   nearly always merge at 0.1 to 1 AU or come unbound at the supernova from 3 AU, so a fed neutron star turned up only
   once in 30 kick draws at 2 to 4 AU; compare with the expected low-mass X-ray binary yield (it is small in reality
   too) before changing anything.
