# LA7: blades that hold a craft up, and rockets that fire in the last metre

**What a part says** (any part of any craft):

| Figure | What it means |
|---|---|
| `blade_m2`, `disc_m2`, `tip_m_s`, `lift_coef`, `fly_w`, `merit`, `sweep_share` | a rotor or a wing that beats, the same figures as a craft flown by hand (GV3). They add up over a craft's rotors |
| `brake_n`, `brake_s`, `brakes_at_m` | solid rockets fired once: all of them together, how long, and how high over the ground |
| `lights_at_m` | its engines or blades take over at least this high, where its makers chose to. Left out: as late as is safe |
| `feet` | how many feet are part of its own body |

What blades hold up is the block they already had, `sse.fly.lift_and_hover`. The descent flies them as an engine that burns nothing
(`Engine.on_air`): it is never lit high up, does nothing where there is no air, and has no flame and leaves no scar.

**Against what really happened.** None of it was told to the sums (test `blades_and_last_rockets_bring_craft_down`).

| | Worked out | Real |
|---|---|---|
| Shenzhou, under its parachute, then as it touches | 7.2, then 2.3 m/s | about 7, then 2 m/s |
| Soyuz, the same | 7.6, then 2.3 m/s | about 7, then 1.5 to 2 m/s (ESA) |
| Dragonfly on Titan (planned for 2034), as it leaves its shell | 2.4 m/s | 2.9 m/s (NASA's plan, 2023) |

Dragonfly lands on Titan on its own blades at 1.6 m/s. On Mars they hold up less than a hundredth of its weight, and on the Moon there is no air.
Ingenuity on its own burns up on its way in: its shell takes little heat.

**Steps.** The flight goes in steps of `step_s`, too long for rockets that burn for a fifth of a second. They are cut a hundredfold within reach of the
height the rockets fire at, and only for a craft that has such rockets, so no other craft's answer moves.

Not done: blades are as good as they are at the ground all the way down (they start at most a kilometre or so up); their battery is not counted;
they take no time to spin up; the two of a pair are drawn turning the same way; they raise no dust. Soyuz's push is worked out from its 9 kg of
charge and Shenzhou's burn time, and most of Dragonfly's figures are from memory or from a search: NASA's report server did not answer, so they say "unverified".

**Strong, long rockets off small worlds.** A Saturn V leaving the Moon or Mercury ended short of orbit at every fuel load. While it drifted up with
its engines stopped, its nose stayed along its steep way, and it lit them again still pointing up. A rocket 110 m long swings about one degree a
second, so it climbed hard for a minute and passed its orbit. Now it turns level while it drifts, as far off the wind as it can bear, and waits to
light until its nose has come round (`ascent.rs`, test `a_saturn_v_leaves_the_moon_and_mercury`). From the Moon it reaches 14 by 16 km for
1,885 m/s, from Mercury 12 by 18 km for 3,326 m/s. Only climbs that stop and drift are touched; Apollo 11's own climb is the same.
