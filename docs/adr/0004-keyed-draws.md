# ADR 0004: keyed draw algorithm

Status: accepted (K2); algorithm replaced by `sse.draw.v2` on 6 Dec 2026 (speed audit item 3).

H5.3 asks for a counter-based generator, "Philox or a SHA-256-derived stream; pick one, pin it, version it".

## Now: `sse.draw.v2`

One rule: **SHA-256 names a thing, an integer mix fills its field.** Defined in `crates/sse-core/src/draw.rs`.

- The key of one (seed, address, stream) is a domain-separated SHA-256 over the seed, the address text below the universe root (`keyed_text`: `u:kestrel/sys:3` is keyed as `sys:3`, so the seed is a universe's identity and its id a label; launch review 3.2, 7 Dec 2026) and the stream name, each length-prefixed; its first two 8-byte words are `k0` and `k1`. A `Draws` works it out once.
- Each counter is `mix64(mix64(i ^ k1) ^ k0)`, with `mix64` SplitMix64's finaliser (Steele, Lea and Flood 2014). Both steps are bijections, so one stream never repeats a number within 2^64 counters.
- The only other family is the 32-bit lane (`sse_core::draw::lane32`, FNV-1a 32 of the address below the root folded with the universe seed's first two words by `place_seed`, then through Wellons's lowbias32), for anything a GPU shader must repeat bit for bit. The collapse engine's level rows name these two as `keyed64` and `place32`. No third family: a crate needing several whole numbers in one counter uses `counter3`.
- Identity and content hashes (state hash, kept-result keys, pack hashes, rule keys) stay SHA-256: they must stay collision-safe and are made once per thing, not once per number.

Why it changed: the 6 Dec speed audit measured SHA-256 at 24 s of a 197 s tour of every screen (12% of all kernel time), about 350 ns a number against a few ns for the mix. The SHA key keeps the old guarantee that two different (address, stream) pairs can never share a field by construction; the mix gives the speed. Statistical gates in the draw tests (bit spread, chi-square, neighbour correlation, avalanche) are run against five deliberately bad mixes in the same suite and seen to fail them.

`v1` was removed, not kept beside `v2`: SSE4 keeps no backward compatibility for its own universes (Alex, 2 Dec 2026), so every drawn number and golden moved once, on purpose, in the same change.

## Rules carried by the code

A universe seed is 32 bytes (`Seed::from_text` hashes whatever the GM types); stream names must end in `.v<N>`; draws are indexed, never stateful; bounded integers use Lemire's method with retries keyed on the same index; normals use Box-Muller on pinned maths. A caller drawing more than one number from one (seed, address, stream) holds a `Draws`; the free `draw` costs a SHA-256 each call.

## Was: `sse.draw.sha256.v1` (K2 to 6 Dec 2026)

The first 8 bytes of a domain-separated SHA-256 over the seed, the address text, the stream name and the counter, each length-prefixed: one SHA-256 per number. Chosen because it was already a dependency, had no constants to get wrong and was trivially identical on every target; the ADR said a faster `.v2` would come in if profiling showed draws dominating, which it did.

Which universe a seed makes is named by the generator epoch (`sse_core::GENERATOR_EPOCH`, `docs/determinism.md`): any change to this algorithm moves goldens and so raises it. That replaces the old promise that a new draw version would be selected per universe.
