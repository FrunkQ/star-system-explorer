# Galaxy histories (track GH): the design's references

GH0, citation half. Every DOI in `handover/design/SSE4-galaxy-histories-design.md` was checked on Crossref
on 22 Nov 2026, apart from the ones DM1 put on the data sheet, which are in
[matter-reference.md section A5](matter-reference.md#a5-the-cosmos-group-dm1). The design was written from
memory, so this checks that each DOI is the paper named, by the authors and in the year given.

**"verified (metadata)"** means the DOI, the first author, the year and the journal match. The numbers and
relations the design takes from a paper are checked against the paper itself when the GH package that relies
on them is built. That package's row then goes into the area file it belongs to, with the full status words of
[the register](../citations.md).

## Summary

- 113 references checked: 111 match, 1 was wrong and is corrected, and 1 could not be fetched.
- **Corrected (metadata):** Bekki and Chiba 2006 had the DOI of a medical paper (Shulman et al. 2006, Clin.
  Infect. Dis.). The paper the design means is ApJ 637, L97, doi:10.1086/500304, on dark subhaloes passing
  through extended HI discs and leaving holes and new stars. That is the claim the design makes for it, and the
  design now has the right DOI.
- **Unverified:** Nagamine and Loeb 2003 (New Astronomy). Crossref refused the fetch twice, perhaps because of
  the brackets in the DOI. It is left as written.
- **Year differences:** nine papers came out online the year before their print issue: Horta 2021, Mancera Piña
  2022, Di Cintio 2014, Benítez-Llambay 2017, Harmsen 2017, van den Bosch 2018, Cautun 2019, D'Souza and Bell
  2018 and Parkinson, Cole and Helly 2008. The design gives the print year,
  which is the usual form, so nothing changes.
- Williams, Turyshev and Boggs 2004 (the lunar laser ranging limit on G's drift) is cited by DM6, not by the
  design. It is listed here because the time-law rule rests on it.

## Rows

| As written | DOI | Status | Checked |
|---|---|---|---|
| Nagamine and Loeb 2003 | doi:10.1016/S1384-1076(02)00234-8 | verified (record) | New Astronomy 8, 439; record found 27 Dec 2026, the DOI here before had none (CR14) |
| Tulin and Yu 2018 | doi:10.1016/j.physrep.2017.11.004 | verified (metadata) | Crossref: Tulin 2018 PhysRep 730 1 |
| Ibata, Gilmore and Irwin 1994 | doi:10.1038/370194a0 | verified (metadata) | Crossref: Ibata 1994 Nature 370 194 |
| Bond, Kofman and Pogosyan 1996 | doi:10.1038/380603a0 | verified (metadata) | Crossref: Bond 1996 Nature 380 603 |
| Helmi et al. 1999 | doi:10.1038/46980 | verified (metadata) | Crossref: Helmi 1999 Nature 402 53 |
| van Dokkum et al. 2018 | doi:10.1038/nature25767 | verified (metadata) | Crossref: van Dokkum 2018 Nature 555 629 |
| Ruiz-Lara et al. 2020 | doi:10.1038/s41550-020-1097-0 | verified (metadata) | Crossref: Ruiz-Lara 2020 NatAst 4 965 |
| Moreno et al. 2022 | doi:10.1038/s41550-021-01598-4 | verified (metadata) | Crossref: Moreno 2022 NatAst 6 496 |
| Han et al. 2023 | doi:10.1038/s41550-023-02076-9 | verified (metadata) | Crossref: Han 2023 NatAst 7 1481 |
| Sawala et al. 2025 | doi:10.1038/s41550-025-02563-1 | verified (metadata) | Crossref: Sawala 2025 NatAst 9 1206 |
| Antoja et al. 2018 | doi:10.1038/s41586-018-0510-7 | verified (metadata) | Crossref: Antoja 2018 Nature 561 360 |
| Helmi et al. 2018 | doi:10.1038/s41586-018-0625-x | verified (metadata) | Crossref: Helmi 2018 Nature 563 85 |
| Macquart et al. 2020 | doi:10.1038/s41586-020-2300-2 | verified (metadata) | Crossref: Macquart 2020 Nature 581 391 |
| Conroy et al. 2021 | doi:10.1038/s41586-021-03385-7 | verified (metadata) | Crossref: Conroy 2021 Nature 592 534 |
| Xiang and Rix 2022, Nature | doi:10.1038/s41586-022-04496-5 | verified (metadata) | Crossref: Xiang 2022 Nature 603 599 |
| van Dokkum et al. 2022 | doi:10.1038/s41586-022-04665-6 | verified (metadata) | Crossref: van Dokkum Nature 605 435 |
| Baumgardt and Makino 2003 | doi:10.1046/j.1365-8711.2003.06286.x | verified (metadata) | Crossref: Baumgardt 2003 MNRAS 340 227 |
| Morales et al. 2018 | doi:10.1051/0004-6361/201732271 | verified (metadata) | Crossref: Morales A&A 614 A143 |
| Spitoni et al. 2019 | doi:10.1051/0004-6361/201834188 | verified (metadata) | Crossref: Spitoni 2019 A&A 623 A60 |
| Massari, Koppelman and Helmi 2019 | doi:10.1051/0004-6361/201936135 | verified (metadata) | Crossref: Massari 2019 A&A 630 L4 |
| Vanzella et al. 2023 | doi:10.1051/0004-6361/202346981 | verified (metadata) | Crossref: Vanzella 2023 A&A 678 A173 |
| Lamers et al. 2005 | doi:10.1051/0004-6361:20042241 | verified (metadata) | Crossref: Lamers 2005 A&A 441 117 |
| Bournaud and Duc 2006 | doi:10.1051/0004-6361:20065248 | read in part (Consensus) | A&A 456 481; 96 collisions: 1.3 lasting dwarfs a forward disc, none backward, a quarter of 593 clumps last (`tail_dwarfs_tests.rs`, GH6) |
| Duc, Bournaud and Masset 2004 | doi:10.1051/0004-6361:20041410 | read in part (Consensus) | A&A; gas piles up near a tail's tip, then collapses (`tail_dwarfs.rs`, GH6) |
| Kovakkuni et al. 2023 | doi:10.1093/mnras/stad2790 | read in part (Consensus) | MNRAS; tidal dwarfs' gas would last 2, 4 and 7 Gyr at their rate of star formation (`galaxy_tails`, GH6) |
| Harris 1996, 2010 edition | doi:10.1086/118116 | verified (metadata) | Crossref: Harris 1996 AJ 112 1487 |
| Chandrasekhar 1943 | doi:10.1086/144517 | verified (metadata) | Crossref: Chandrasekhar 1943 ApJ 97 255 |
| Gunn and Gott 1972 | doi:10.1086/151605 | verified (metadata) | Crossref: Gunn 1972 ApJ 176 1 |
| Toomre and Toomre 1972 | doi:10.1086/151823 | unverified by Crossref | ApJ 178 623, tails and bridges as test orbits (`tails.rs`, GH6) |
| D'Onghia et al. 2010 | doi:10.1088/0004-637X/725/1/353 | read in full | ApJ 725 353; tail lengths 50 to 100 kpc after Hibbard and Mihos 1995 |
| Lynds and Toomre 1976 | doi:10.1086/154730 | verified (metadata) | Crossref: Lynds 1976 ApJ 209 382 |
| Blumenthal et al. 1986 | doi:10.1086/163867 | verified (metadata) | Crossref: Blumenthal 1986 ApJ 301 27 |
| Toth and Ostriker 1992 | doi:10.1086/171185 | verified (metadata) | Crossref: Toth 1992 ApJ 389 5 |
| Riess et al. 1998 | doi:10.1086/300499 | verified (metadata) | Crossref: Riess 1998 AJ 116 1009 |
| Navarro, Frenk and White 1997 | doi:10.1086/304888 | verified (metadata) | Crossref: Navarro 1997 ApJ 490 493 |
| Johnston 1998 | doi:10.1086/305273 | verified (metadata) | Crossref: Johnston 1998 ApJ 495 297 |
| Perlmutter et al. 1999 | doi:10.1086/307221 | verified (metadata) | Crossref: Perlmutter 1999 ApJ 517 565 |
| Busha et al. 2003 | doi:10.1086/378043 | verified (metadata) | Crossref: Busha 2003 ApJ 596 713 |
| Fukugita and Peebles 2004 | doi:10.1086/425155 | verified (metadata) | Crossref: Fukugita 2004 ApJ 616 643 |
| Bullock and Johnston 2005 | doi:10.1086/497422 | verified (metadata) | Crossref: Bullock 2005 ApJ 635 931 |
| Bekki and Chiba 2006 | doi:10.1086/499812 | corrected (metadata) | the DOI is Shulman et al. 2006, Clin. Infect. Dis.; the paper is ApJ 637, L97, doi:10.1086/500304 |
| Besla et al. 2007 | doi:10.1086/521385 | verified (metadata) | Crossref: Besla 2007 ApJ 668 949 |
| Peñarrubia et al. 2008 | doi:10.1086/523686 | verified (metadata) | Crossref: Penarrubia 2008 ApJ 673 226 |
| Martínez-Delgado et al. 2010 | doi:10.1088/0004-6256/140/4/962 | verified (metadata) | Crossref: Martinez-Delgado 2010 AJ 140 962 |
| McConnachie 2012 | doi:10.1088/0004-6256/144/1/4 | verified (metadata) | Crossref: McConnachie 2012 AJ 144 4 |
| Hopkins et al. 2009 | doi:10.1088/0004-637X/691/2/1168 | verified (metadata) | Crossref: Hopkins 2009 ApJ 691 1168 |
| Bovill and Ricotti 2009 | doi:10.1088/0004-637X/693/2/1859 | verified (metadata) | Crossref: Bovill 2009 ApJ 693 1859 |
| van der Marel et al. 2012 | doi:10.1088/0004-637X/753/1/9 | verified (metadata) | Crossref: van der Marel 2012 ApJ 753 9 |
| Kirby et al. 2013 | doi:10.1088/0004-637X/779/2/102 | verified (metadata) | Crossref: Kirby 2013 ApJ 779 102 |
| Brown et al. 2014 | doi:10.1088/0004-637X/796/2/91 | verified (metadata) | Crossref: Brown 2014 ApJ 796 91 |
| Xu et al. 2015 | doi:10.1088/0004-637X/801/2/105 | verified (metadata) | Crossref: Xu 2015 ApJ 801 105 |
| Wetzel, Tollerud and Weisz 2015 | doi:10.1088/2041-8205/808/1/L27 | verified (metadata) | Crossref: Wetzel 2015 ApJ 808 L27 |
| Lacey and Cole 1993 | doi:10.1093/mnras/262.3.627 | verified (metadata) | Crossref: Lacey 1993 MNRAS 262 627 |
| Liu and Bromm 2020 | doi:10.1093/mnras/staa2143 | verified (metadata) | Crossref: Liu 2020 MNRAS 497 2839 |
| Kruijssen et al. 2020 | doi:10.1093/mnras/staa2452 | verified (metadata) | Crossref: Kruijssen MNRAS 498 2472 |
| Horta et al. 2021 | doi:10.1093/mnras/staa2987 | verified (metadata) | matches; Horta, MNRAS 500, 1385, online 2020-11-20, print issue Jan 2021 (design's 2021 is the print year) |
| Jiang et al. 2021 | doi:10.1093/mnras/staa4034 | verified (metadata) | Crossref: Jiang MNRAS 502 621 |
| Belokurov et al. 2020 | doi:10.1093/mnras/staa876 | verified (metadata) | Crossref: Belokurov 2020 MNRAS 494 3880 |
| Jackson et al. 2021 | doi:10.1093/mnras/stab093 | verified (metadata) | Crossref: Jackson 2021 MNRAS 502 1785 |
| Errani and Navarro 2021 | doi:10.1093/mnras/stab1215 | verified (metadata) | Crossref: Errani 2021 MNRAS 505 18 |
| Mancera Piña et al. 2022 | doi:10.1093/mnras/stab3491 | verified (metadata) | matches; Mancera Pina MNRAS 512 3230 (online 2021, print 2022) |
| Green, van den Bosch and Jiang 2021 | doi:10.1093/mnras/stab696 | verified (metadata) | Crossref: Green 2021 MNRAS 503 4075 |
| Belokurov and Kravtsov 2022 | doi:10.1093/mnras/stac1267 | verified (metadata) | Crossref: Belokurov 2022 MNRAS 514 689 |
| Donlon et al. 2024 | doi:10.1093/mnras/stae1264 | verified (metadata) | Crossref: Donlon 2024 MNRAS 531 1422 |
| Oprea et al. 2026, MNRAS | doi:10.1093/mnras/stag319 | verified (metadata) | Crossref: Oprea 2026 MNRAS 547 stag319 |
| Sestito et al. 2026, MNRAS 548, stag563 | doi:10.1093/mnras/stag563 | verified (metadata) | Crossref: Sestito 2026 MNRAS 548 stag563 |
| Di Cintio et al. 2014 | doi:10.1093/mnras/stt1891 | verified (metadata) | matches; Di Cintio MNRAS 437 415 (2013/2014) |
| Dutton and Macciò 2014 | doi:10.1093/mnras/stu742 | verified (metadata) | Crossref: Dutton 2014 MNRAS 441 3359 |
| Cautun et al. 2014 | doi:10.1093/mnras/stu768 | verified (metadata) | Crossref: Cautun 2014 MNRAS 441 2923 |
| Kruijssen 2015 | doi:10.1093/mnras/stv2026 | verified (metadata) | Crossref: Kruijssen 2015 MNRAS 454 1658 |
| Hendel and Johnston 2015 | doi:10.1093/mnras/stv2035 | verified (metadata) | Crossref: Hendel 2015 MNRAS 454 2472 |
| Fillingham et al. 2015 | doi:10.1093/mnras/stv2058 | verified (metadata) | Crossref: Fillingham 2015 MNRAS 454 2039 |
| Ludlow et al. 2016 | doi:10.1093/mnras/stw1046 | verified (metadata) | Crossref: Ludlow 2016 MNRAS 460 1214 |
| Erkal et al. 2016 | doi:10.1093/mnras/stw1957 | verified (metadata) | Crossref: Erkal 2016 MNRAS 463 102 |
| Benítez-Llambay et al. 2017 | doi:10.1093/mnras/stw2982 | verified (metadata) | matches; Benitez-Llambay MNRAS 465 3913 (2016/2017) |
| Harmsen et al. 2017 | doi:10.1093/mnras/stw2992 | verified (metadata) | Crossref: Harmsen 2017 MNRAS 466 1491 |
| Garrison-Kimmel et al. 2017 | doi:10.1093/mnras/stx1710 | verified (metadata) | Crossref: Garrison-Kimmel 2017 MNRAS 471 1709 |
| van den Bosch et al. 2018 | doi:10.1093/mnras/stx2956 | verified (metadata) | Crossref: van den Bosch 2018 MNRAS 474 3043 |
| D'Souza and Bell 2018 | doi:10.1093/mnras/stx3081 | verified (metadata) | Crossref: D'Souza MNRAS 474 5300 (online 2017, print 2018) |
| Reina-Campos and Kruijssen 2017 | doi:10.1093/mnras/stx790 | verified (metadata) | Crossref: Reina-Campos 2017 MNRAS 469 1282 |
| Laporte et al. 2018 | doi:10.1093/mnras/sty1574 | verified (metadata) | Crossref: Laporte 2018 MNRAS 481 286 |
| Cautun et al. 2019 | doi:10.1093/mnras/sty3084 | verified (metadata) | Crossref: Cautun 2019 MNRAS 483 2185 |
| Belokurov et al. 2018 | doi:10.1093/mnras/sty982 | verified (metadata) | Crossref: Belokurov MNRAS 478 611 |
| Erkal et al. 2019 | doi:10.1093/mnras/stz1371 | verified (metadata) | Crossref: Erkal MNRAS 487 2685 |
| Myeong et al. 2019 | doi:10.1093/mnras/stz1770 | verified (metadata) | Crossref: Myeong MNRAS 488 1235 |
| Ogiya 2018 | doi:10.1093/mnrasl/sly138 | verified (metadata) | Crossref: Ogiya MNRASL 480 L106 |
| Silk 2019 | doi:10.1093/mnrasl/slz090 | verified (metadata) | Crossref: Silk MNRASL 488 L24 |
| Hamaus, Sutter and Wandelt 2014 | doi:10.1103/PhysRevLett.112.251302 | verified (metadata) | Crossref: Hamaus PRL 112 251302 |
| Williams, Turyshev and Boggs 2004 | doi:10.1103/PhysRevLett.93.261101 | verified (metadata) | Crossref: Williams PRL 93 261101 |
| Sheth and van de Weygaert 2004 | doi:10.1111/j.1365-2966.2004.07661.x | verified (metadata) | Crossref: Sheth MNRAS 350 517 |
| Parkinson, Cole and Helly 2008 | doi:10.1111/j.1365-2966.2007.12517.x | verified (metadata) | matches; Parkinson MNRAS 383 557 (online 2007-12-10; the design's 2008 is the print year) |
| Forbes and Bridges 2010 | doi:10.1111/j.1365-2966.2010.16373.x | verified (metadata) | Crossref: Forbes MNRAS 2010 (Crossref has no volume or page) |
| Cooper et al. 2010 | doi:10.1111/j.1365-2966.2010.16740.x | verified (metadata) | Crossref: Cooper MNRAS 406 744 |
| Peñarrubia et al. 2010 | doi:10.1111/j.1365-2966.2010.16762.x | verified (metadata) | Crossref: Penarrubia MNRAS 406 (Crossref has no page) |
| Pontzen and Governato 2012 | doi:10.1111/j.1365-2966.2012.20571.x | verified (metadata) | Crossref: Pontzen MNRAS 421 3464 |
| Fumagalli, O'Meara and Prochaska 2011 | doi:10.1126/science.1213581 | verified (metadata) | Crossref: Fumagalli Science 334 1245 |
| Pawlowski 2018 | doi:10.1142/S0217732318300045 | verified (metadata) | Crossref: Pawlowski MPLA 33 1830004 |
| Reviews: Helmi 2020 | doi:10.1146/annurev-astro-032620-021917 | verified (metadata) | Crossref: Helmi ARAA 58 205 |
| Bullock and Boylan-Kolchin 2017 | doi:10.1146/annurev-astro-091916-055313 | verified (metadata) | Crossref: Bullock ARAA 55 343 |
| Simon 2019 | doi:10.1146/annurev-astro-091918-104453 | verified (metadata) | Crossref: Simon ARAA 57 375 |
| Deason, Mao and Wechsler 2016 | doi:10.3847/0004-637X/821/1/5 | verified (metadata) | Crossref: Deason ApJ 821 5 |
| Burkert and Forbes 2020 | doi:10.3847/1538-3881/ab5b0e | verified (metadata) | Crossref: Burkert AJ 159 56 |
| Harris, Blakeslee and Harris 2017 | doi:10.3847/1538-4357/836/1/67 | verified (metadata) | Crossref: Harris ApJ 836 67 |
| Kallivayalil et al. 2018 | doi:10.3847/1538-4357/aadfee | verified (metadata) | Crossref: Kallivayalil ApJ 867 19 |
| Eilers et al. 2019 | doi:10.3847/1538-4357/aaf648 | verified (metadata) | Crossref: Eilers ApJ 871 120 |
| Drlica-Wagner et al. 2020 | doi:10.3847/1538-4357/ab7eb9 | verified (metadata) | Crossref: Drlica-Wagner ApJ 893 47 |
| Nadler et al. 2020 | doi:10.3847/1538-4357/ab846a | verified (metadata) | Crossref: Nadler ApJ 893 48 |
| Shin et al. 2020 | doi:10.3847/1538-4357/aba434 | verified (metadata) | Crossref: Shin ApJ 899 25 |
| Naidu et al. 2020 | doi:10.3847/1538-4357/abaef4 | verified (metadata) | Crossref: Naidu ApJ 901 48 |
| Montes et al. 2020 | doi:10.3847/1538-4357/abc340 | verified (metadata) | Crossref: Montes ApJ 904 114 |
| Malhan et al. 2022 | doi:10.3847/1538-4357/ac4d2a | verified (metadata) | Crossref: Malhan ApJ 926 107 |
| Smith et al. 2024 | doi:10.3847/1538-4357/ad0d9f | verified (metadata) | Crossref: Smith ApJ 961 92 |
| Lelli, McGaugh and Schombert 2016 | doi:10.3847/2041-8205/816/1/L14 | verified (metadata) | Crossref: Lelli ApJL 816 L14 |
| Deason et al. 2018 | doi:10.3847/2041-8213/aad0ee | verified (metadata) | Crossref: Deason ApJL 862 L1 |
| van Dokkum et al. 2019 | doi:10.3847/2041-8213/ab0d92 | verified (metadata) | Crossref: van Dokkum ApJL 874 L5 |
| Lee et al. 2021 | doi:10.3847/2041-8213/ac16e0 | verified (metadata) | Crossref: Lee ApJL 917 L15 |
| Belokurov, The Conversation, 10 Jun 2026 | doi:10.64628/AB.vujjdh5vc | verified (metadata) | Crossref: Belokurov The Conversation 2026-06-10 |
| Evans and Kochanek 1989 | doi:10.1086/185567 | unverified | added by GH4b (24 Dec 2026), from the literature; not yet read at source |
| Helmi and White 1999 | doi:10.1046/j.1365-8711.1999.02616.x | unverified | added by GH4b; not yet read at source |
| Hernquist and Quinn 1988 | doi:10.1086/166592 | unverified | added by GH4b; not yet read at source |
| Johnston, Sackett and Bullock 2001 | doi:10.1086/321644 | verified (Consensus) | GH4b: bracket 0.05, radial over angular period 0.6 to 0.7, distinct up to s = 0.31 after four radial periods |
| Mancillas et al. 2019 | doi:10.1051/0004-6361/201936320 | unverified | added by GH4b; not yet read at source |
| Donlon et al. 2020 | doi:10.3847/1538-4357/abb5f6 | unverified | added by GH4b; not yet read at source |
| Iye, Tadaki and Fukumoto 2019 | arXiv:1910.10926 | verified (abstract) | Read at source 24 Nov 2026 (design 9.4): all 146 spirals with confirmed spin and tilt trail; NGC 4622 and NGC 722 "somewhat questionable". Quoted by the galaxy chart beside a leading arm (GH8). |
| King 1962 | doi:10.1086/108756 | unverified | added by GH2b (24 Dec 2026): the tidal radius with the satellite's own turning; not yet read at source |
| Boylan-Kolchin, Ma and Quataert 2008 | doi:10.1111/j.1365-2966.2007.12530.x | verified (Consensus abstract) | GH2b (24 Dec 2026): how long heavy haloes take to sink, eqs. 5 and 6 |
| Fellhauer and Lin 2007 | doi:10.1111/j.1365-2966.2006.11308.x | verified (Consensus) | GH2b: about half of what comes loose still counts in the drag |
| Errani et al. 2022 | doi:10.1093/mnras/stac476 | unverified | GH2b: stars and the cut halo they sit in; not yet read at source |
| van den Bosch 2017 | doi:10.1093/mnras/stx520 | verified (Consensus) | GH2b: mass kept since redshift 0.32 and 1 in the Bolshoi simulation |
| Monzon et al. 2026 | doi:10.33232/001c.160221 | verified (Consensus) | GH2b: the host's dynamical time as SatGen uses it |
| Riley et al. 2026 | doi:10.48550/arXiv.2610.37328 | verified (Consensus) | GH2b: how many living satellites have lost stars |
