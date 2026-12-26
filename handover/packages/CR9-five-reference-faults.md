# CR9: five faults from the reference check's batch 11

Asked by the coordinator, 25 Dec 2026, from `handover/citations/batches/results-11.md`. That branch's scoring rides on this
pull request.

1. **Jets** (`sse.outflow.jet`). The block had a tenth of the launching flow going into jets, citing Hartigan, Edwards and
   Ghandour 1995 under another paper's DOI. That paper says about 0.01, from accretion rates later found too high
   (Gullbring et al. 1998). The share is now 0.07: Nisini et al. 2018, section 6 and figure 10, the average for both jets
   together over the young stars with a jet seen (0.01 to 0.5 from star to star). It is still one number for every body
   that feeds, and a young star with no fast jet still gets one (fudge F-GP6). The "why" lines read the share from the
   block instead of saying "a tenth".
2. **Band winds**. "The eddy speed, not the jet speed" now rests on Rhines 1975 alone. Gastine et al. 2014 find the same
   form in simulations, but take the speed from the whole flow, on giants mostly the jets' own. No number moves.
3. **Pulse lag** (`sse.star.pulse_curve`). The quarter turn stays; its source is now Szabo, Buchler and Bartee 2007, who
   give Cepheids as brightest close to their fastest swelling. The measured offsets they quote are about 0.28 rad for the
   fundamental mode and 0.24 to 0.71 rad for the first overtone, 0.04 to 0.11 of a turn.
4. **Wind's share of space weathering** (`sse.surface.space_weathering`). Pieters and Noble 2016 give no split and call the
   question open, so the half is logged as our own estimate (fudge register, SW1). No number moves.
   `scripts/build-weathering-blocks.py` is gone: blocks were since added to its file by hand, and running it wiped them.
5. **Magnetometer** (base-parts). 5 pT per root hertz, was 10 from memory: the instrument team's page gives "better than
   5 pT/√Hz at 1 Hz", measured on the ground. The page could be read only through a web search from here, not opened.
   Traveller's own sensor suites keep their game figure of 10 pT.
