# CR13: which gas shows on a white dwarf, read from published models

Placed by the coordinator on 26 Dec 2026, from what CR10 found: `surface_needs_log_q` had no source of its own.

The table now says how much hydrogen, in all, a white dwarf needs for hydrogen to show on top. It is one table for three things:

| Temperature | What happens | Read in |
|---|---|---|
| above 30000 K | traces of hydrogen float up. 1e-7 of the star comes to the top at 68000 to 82400 K, 3e-9 at 47200 to 60100 K, 1e-10 at 31400 to 41300 K, and less never does. The middle of the strong and weak wind is taken | Bédard, Bergeron and Brassard 2023, sections 3.1 and 4.1 |
| near 20600 K | a star with 3e-9 or less shows only a layer thinner than 1e-14 of the Sun, which helium's convection dilutes | the same, and Rolland, Bergeron and Fontaine 2018, table 3 |
| 8400 to 5000 K | a thicker layer is mixed in as the convection zones meet. Hydrogen's own reaches 1e-6 at its deepest, so more than that never mixes | Rolland and others 2018, table 3 and section 4.3 |

- Table 3 gives two strengths of convection (0.6 and 2.0). The table is read between them at 1.0, the strength Bédard and others use.
- Paper II's run, 1e-10 mixed in at 10060 K, is not used: the 2023 paper says its own results replace it. Table 3 read the same way gives about
  10100 K for that layer.
- **What it changes.** A star left with less than 1e-10 shows helium all its life. Before, a layer of 1e-16 was enough to turn a hot
  star to hydrogen. Between 1e-10 and 3e-9 it is helium, then hydrogen from about 50000 K, then helium again from 20600 K.
- `thinnest_log_q` (1e-17) no longer cites a paper for its value. It is in fudge F-WD1.
- **Check:** `hydrogen_shows_where_the_published_runs_show_it`.
