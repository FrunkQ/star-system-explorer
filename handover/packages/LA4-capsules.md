# LA4: a capsule comes home on its own shield and parachutes

Before: every real capsule answered "not known yet", since no pack said what it came home on.

- **What a part says** (`scripts/spaceflight/build_craft.py` `CAPSULES`, each with its source): `comes_home_kg`, how many
  parachutes, how wide and how high they open (`drogues_n`, `drogue_d_m`, `drogues_open_m`, and the same for `mains`),
  `home_lift_to_drag`, `base_heat_w_m2`. A shield that names no heat takes what an ablative one usually takes. Any part of
  any craft may say them.
- **Only that part comes down** (`figures.rs` `Home`, `Figures::alone`): in air, the rest is left behind to burn, and the
  answer says so: "Its Soyuz descent module can land on Earth. The rest is left behind to burn." A whole Saturn V answers the
  same of its command module. `can_land.only` names the part, and the film draws that part alone (`onlyPart`).
- **In stages** (`descent.rs` `Lander.drogue`): the small ones open first and are let go as the mains open.
  `Parachute.opens_below_m` is the height.
- **The answer** where it fails: "the air is too thin for its parachutes: it would hit the ground at 395 m/s" (Mars).

Speeds at the ground, which the sums were not told (test `the_real_capsules_come_home_on_their_parachutes`):

| | Worked out, m/s | Real, m/s |
|---|---|---|
| Mercury | 8.8 | about 9.1 (from memory) |
| Gemini | 8.6 | about 9.1 (from memory) |
| Apollo | 8.5 | 9.8 (22 mph) |
| Soyuz | 7.5 | 7.2 (ESA), before its braking rockets |
| Shenzhou | 7.2 | 7 (CGTN), before its braking rockets |
| Crew Dragon | 6.5 | 7.6 (25 ft/s, SpaceX, Crew-2) |
| Orion | 8.2 | 7.6 (17 mph, NASA's parachute sheet) |

Owed: Starliner (no landing weight found), Dragon 1, Vostok and TKS still answer "not known yet"; the figures marked
"unverified" want NASA's reports, whose server was down. Fudge F-LA4-chutes.
