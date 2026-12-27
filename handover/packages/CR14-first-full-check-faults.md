# CR14: the first faults from the full reference check

Asked by the coordinator, 27 Dec 2026 (Alex, 26 Dec: "see if we ca push through all the references... so nail them"). The
check had read 814 papers with a DOI or arXiv number; the list was project file `sse4/citations/faults-27-dec.md`. The check's
own scoring (results 20 to 28) rides on this pull request.

1. **Wrong DOI, page, volume or title, right paper** (no number moves): Dey 2021, Wagner 2019, Mustill and Wyatt 2012,
   Spencer 1987, Brubaker 1993, Link 1969, Andreotti 2021 (PNAS, not Nature Physics), Zeng and Jacobsen 2017,
   Segatz 1988, Baumann and Solanki 2005, Bertucci 2008, Schmitt 1994, Sifner and Klomfar 1994, Wu and Chen 1998, Santarius
   and Logan 1998, Norris 1998, Warren 1988, Angstrom 1925, Ehlers 2014, Orville 1968; in design notes Zanella 2022,
   Dombard 2012, Howard 2017, Nagamine and Loeb 2003. Brandt and Chapman's comet book loses a DOI that was a philosophy
   book's, in the renderer and on the data sheet.
2. **Pu and Wu 2015** (`sse.stability.hill_spacing`): the "why" said Kepler's planets sit at about 10 mutual Hill radii. The
   paper says about 12, and about 10 is the least that lasts a billion years on circular, level orbits. The value stays 10.
3. **Lightning through a cloud** (`CREEP_M_S`, ui-contract `flash.ts`): 1e5 m/s, was 2e5. Van der Velde and Montanyà 2013 give
   1e5 for negative leaders, 2e4 for positive ones and up to 8e5 beside positive strikes to the ground. The long part of a flash and
   its thunder unroll over twice the time, so a one-stroke flash longer than about 50 km (100 km before) has faded before
   its far end lights.
4. **Sanz-Requena 2019** was a false alarm: the caption of its table 3 puts region 1 at 60 N, as our line says.

Kept out, because their words print in the core golden, for the galaxy thread's core turn: the ultraviolet aurora's source
(Gustin et al. 2012 for Ingersoll et al. 1998) and Wyatt 2007's title in `sse-small`. Also left to that thread: the
Tully-Fisher slope in `structure.rs`, which is Lelli et al. 2019's (3.85 ± 0.09), not Lelli et al. 2016's (3.71 ± 0.08).
