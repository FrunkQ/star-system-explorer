# CR10: what the reference check's batch 12 found

Asked by the coordinator, 26 Dec 2026, from `handover/status/citations.md`. The batch's scoring rides on this pull request.

1. **The list script** (`scripts/citations.py`) skipped plain strings inside lists, which is how most blocks write their
   `references`. It reads them now, with a test. 63 papers join the list from it, besides the new ones below. Seven "papers" that were
   publishers, a television channel or a film's title are kept out by its stop words. An open pull request that cites a new
   paper in a list has to run `--add`.
2. **Haze particles** (`sse.light.particle_albedo`, `haze.rs`): van de Hulst's book is cited by its ISBN. The DOI given
   was a Physics Today piece of the same title.
3. **Stem width** (`sse.life.stem_width`): 0.792 is for a pole of even width. Words only.
4. **Leaf layers** (`sse.life.leaf_layers`, base-life): Givnish 2020 joins Horn 1971, saying Horn's own model favours one
   layer on growth per unit spent, and which other gains may still favour many. The rule stands.
5. **Aurora lines** (`sse.glow.line_survival`): the author is Y. Kawamura.
6. **Hail Mary pack**: the two ages are in Mamajek and Hillenbrand 2008, table 13, so their "from memory" and "unverified"
   marks are gone.
7. **[O III] pair** (fudge F64): Storey and Zeippen 2000 give decays of 3.01 to 1, so the shares are 0.7506 and 0.2494.
8. **From batch 10**: the 730 Hz limit is Chakrabarty 2008 (its text read; the 2003 paper said 760). Hydrogen floating up in
   white dwarfs is paper II of Bédard and others' series, not III.
9. **Fudge register**: LA2 had put several rows in each of two files, which the register check refuses; each row has its own file now, unchanged.
10. **Removals** (Alex, 26 Dec: "remove anything not confirmed or irrelevant to the context"). No value changed.
    - Selby 1993 (page not seen) is gone. The 30 degrees rests on Dong et al. 2022; the 60 degrees is in fudge
      VG2-living-cover as having no source.
    - Whiter et al. 2023 no longer stands for the N2+ 391.4 nm lifetime, which it does not give. Bennett and Dalby 1959
      measured 65.8 ns, and the pack uses 66. Whiter stays where its aurora heights are used.
    - van de Hulst's section 11.23 was not seen, so the absorption is given as derived.
    - `surface_needs_log_q` no longer claims to be read from papers. Fudge F-WD1 compares it with three points that were read:
      it is nearly two powers of ten thin near 10000 K. Redrawing it is a later package.
