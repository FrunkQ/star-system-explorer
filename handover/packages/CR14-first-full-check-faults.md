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
(Gustin et al. 2012 for Ingersoll et al. 1998) and Wyatt 2007's title in `sse-small`. That thread also corrected the
Tully-Fisher slope in `structure.rs`, which is Lelli et al. 2019's (3.85 ± 0.09), not Lelli et al. 2016's (3.71 ± 0.08).

## The second list (the rest of the check, 1,372 more papers)

Project file `sse4/citations/faults-27-dec-2.md`. No number moves. Each replacement was read, at least in abstract, except the IAU report,
whose Io figures were read in NASA's planetary constants file (NAIF), which takes them from it.

- **Title, year or name put right**: Smak 1970, Lainey, Duriez and Vienne 2006 (not 2007), Fink (not Finke) in Aston 1951,
  Adams 2003 in base-tech.
- **The paper that really holds the number**: the slip correction's 1.257, 0.4 and 1.1 are Davies 1945's (Allen and Raabe 1985
  have 1.142, 0.558 and 0.999); the 10 Gt C a year that sinks out of the sea's surface is Nowicki, DeVries and Siegel
  2022's (Henson et al. 2011 say about 5); Io's 1829.4 by 1819.4 by 1815.7 km is the IAU report's (Archinal et al. 2011;
  Thomas et al. 1998 have 1829.7, 1819.2, 1815.8). "Yakushev 1998, 2000 S/m at 75 GPa" was not found anywhere, so the note now
  gives what Yakushev et al. 2000 measured.
- **Words made to match the paper**: Wolf and Toon 2015, Rubie et al. 2015, Berdyugina 2005, Gehrels et al. 2003 and, in a
  design note, Thorne 1974.
- **False alarms**: Richardson and Wilson 2002 (a name broken over a line), University Physics volume 3, Juric 2008 (two
  papers under one key, each place right).
- **The list itself**: eight rows had taken the DOI of the paper cited beside them. Six of those had been called confirmed
  though the paper itself was never opened (Goncharov 1999, Kargel 1991, Kane 1999, Mauk 1996, Morris 1976, Trotta 1996);
  they are unchecked again.
- **Two numbers whose paper said something else, but which another paper holds**, so neither moves: the solar wind's push at
  Earth's distance, 1.6 nPa (Schwenn 2006 has 2.1 to 2.3; McComas et al. 2013 give long averages from 1.4 to 2.4), and the
  sterilising distance, 10 pc (Gehrels et al. 2003 have about 8; it is Ellis and Schramm 1995's critical distance, and Thomas and
  Yelland 2023 argue for 20). The older 8 pc in base-cosmos is still a second value for the same thing (fudge register).

**Faults left from November.** Fifteen rows still said "wrong citation" or "says something else". Fourteen had been put right in the
code since, so their rows now say so (van de Hulst's book, not read itself, counts as not found); the ore share's fudge row still gave Kesler and Wilkinson's copper as "above 3.3 km" and
now says it is for all depths. Greeley 1971 and Loeb and Rasio 1994 are no longer cited. Gustin, Wyatt and the
Tully-Fisher slope went in with the galaxy thread's core turn (PR 1389). Rhines 1975 keeps its old mark, which a page test uses as its
example; the code's own words are right.

Rider: `scripts/feedback/tars.mjs` now prints GitHub's own reason when sign-in fails.
