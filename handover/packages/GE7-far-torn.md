# GE7, second part: far galaxies show torn dwarfs and shells

Design: History editing, section 5B. A galaxy whose history has not been worked out now also shows what is left of a companion
it tore apart.

## Kernel (`aftermath.rs`)
- `galaxy_aftermath` gains `torn`: each torn companion whose stars lie at least 0.0063 as thick as the host's middle, as up to
  about 160 soft blobs. Two new labels, `shells` and `torn dwarf`. Left out when there are none, so older answers did not move.
- Read from the heavy members only, like the marks: over 200 galaxies every one that shows (9) came from a member above 0.03
  of its host, and the quick reading found the same companions as the full history, within a fifth in thickness. One right at
  the edge of showing may fall either side of it.
- **Since GH2b** members of 1.5 × 10¹⁰ M☉ or more are followed too, and torn dwarfs are much more common.
- In four test universes 22 of 414 galaxies have one. The op takes about 280 ms a galaxy in WebAssembly on the cloud machine, in the
  background.

## Drawing (`galaxy-types.ts` `tornLight`, `Nearby.svelte`)
- The blobs are tilted and turned with the disc. At their own brightness the stars are lost in the galaxy's light, close up too,
  so they are exposed longer, as the Multi-exposure camera does, and a chip in the panel says so and by how much.
- Ellipticals are asked too now: shells round one are the classic case.

## Left out
- The label on `scene_node`'s summary: nothing reads it, and adding it would move existing answers and raise the generator
  epoch. `galaxy_aftermath` already answers from the whole history once a galaxy is worked out.
- Real faces of the three widest neighbours keep their own single exposure.

## Fudge
GE7-far-torn.

## Tests
`the_far_label_is_the_full_one` now compares the torn companions too; the torn test in `galaxy-types.test.ts`; one golden case.
In True `cluster.e2e.mjs` wants the page's note wherever one is drawn. The sample universe has none in reach, so the note was also
seen by hand with the golden case's stars put on its neighbours. On the neighbourhood map a galaxy is only a few dozen pixels
wide, so the torn stars are a small smudge there.

## Next
Pairs and tails, once GH6 is in.
