# VS5: joints built for the ride up

Status: built 28 Dec 2026, thread "Plan voyages between placed systems", on top of VS4. Changes DS1's joints.

## The fault
Two causes, both in `breakup.rs`:
1. **An outside push was carried through the engine mount.** A craft with any engine had every push run through that engine's joint, as if the engine gave it. So a craft with a gentle engine "gave way" as soon as anything pushed it harder than its own engine could: Dragon at 0.4 g, a Progress at 0.6, the Hyperion orbiter at 1.46 g at its R-4D-11 mount.
2. **Nothing was built for the ride up.** Joints were sized for the craft's own engines and the pressure inside, though a craft's hardest hour is the launcher's.

## What changed: one rule
- A push says where it comes in (`Push`). Her **own engines** push at their mounts, each side moved by its own; a joint carries the difference. A push from **outside** goes through the whole craft: at each joint the lighter side rides on the heavier. Both use the same block (`sse.ship.joint_load`).
- A joint is as strong as the worst of three asks (`BuiltFor`): her own engines at full and her turning, full and dry; **the ride up, 6 g along her**; and the pressure inside. The same margin of 1.4 and the same strength block as before.
- `craft_limits` gives the pushes from outside she is built for and breaks at; `push_m_s2`, where asked, is an outside push. Whether her own engines are too much for her is the joints' `share`, which is what the Destroy row now reads.
- A hull that gives way under an outside push parts at every joint past its limit, the furthest past first; the pieces are then pushed only by the engines they still have. Before, those engines were run harder than they can go, to match the push.
- Nobody aboard (VS4): her limit is what her joints are built for. Where no joint carries anything (one piece, or engines whose mass is counted in the hull) it is the most of the ride up and her own engines with dry tanks. `limit_says` names which of the three set it.

**The figure**: base-ships `ship_design.breakup.ride_up_g`, 6 g. Falcon User's Guide (SpaceX, 2021), the largest axial load in its envelope (point A). The guide's own site is out of reach from the cloud, so it was read as tabulated in arXiv:2401.12706, Table 1, which cites it. The guide has a second, separate envelope for payloads under 1.8 t (4,000 lb); its figure was not found, and is not guessed.

**For every craft alike.** Nothing records what a craft was launched on, or whether it was built in space, so all are taken to be built to be carried up.

## The craft nobody rode
`scripts/spaceflight/build_craft.py` `say_nobody_aboard` writes `crew: 0` on 288 designs: those the catalogue says flew and McDowell's list never puts anybody aboard. Those people have been aboard, and those with no catalogued flight, are left as they were.

## What moves (508 built ships read, every pack)
`cargo test -p sse-kernel --lib survey_of_built_ships -- --ignored --nocapture`.
- **288 uncrewed craft** leave a crew's 3 g. 70 have no joint that carries anything, or none weaker than the ride up, and read 6 g (two of them somewhat more, set by their engines). The rest are set by the pressure in their parts, half of all 288 above about 140 g. Progress 28 g, Progress M 27, ATV 183, Dragon 106, the Buran orbiter 12.5.
- **No other ship's record changes**, the Beetle's 13,992 g with it (her words do: her forward joints carry the same full or dry, so both figures are 13,992).
- **Every craft's break-up answer.** Read as if uncrewed, 138 of the 508 were good for less than 6 g with dry tanks and none is now. One came down: the hill ship of Another Bug Hunt, 6.9 g to 6.

## Checks
- `breakup_tests.rs`: with no engine and no pressure the joints are good for 6 g exactly; an engine mount carries the whole ship under its own engine and only the engine under an outside push; a far harder push parts every joint. Seen red with each cause put back.
- Kernel list 819 passed; pack tests, `destroy-ship` walk, clippy and audits clean.
- `ship_sums_tests.rs`: a craft in one piece, nobody aboard, reads 6 g.

Goldens: `areas/breaking.jsonl` moves (`craft_limits` pushes, and the pieces of a hull that gives way), with `2026-12-28-joints-are-built-for-the-ride-up.md`. `contract.jsonl` did not move.

## Left
- **Where an outside push takes hold is not known**, so it is taken at the heavier side of each joint, as DS1 already did for a craft with no engine. That is the gentlest reading: held by its light end, a craft would part sooner. The 6 g is met either way, since a joint's strength and its load use the same side; figures above 6 depend on it. A launch mount stated on a build would settle it.
- **High figures are the pressure joint's.** Any part that states no pressure is taken to hold one atmosphere (DS1), so small probes read hundreds of g, and AZ Vega-1, a small box under a balloon, 2.6 million. It means a straight push would not part her, not that she would survive. Bending and shaking are left out and the words say so (F-DS1-joint-shape).
- Hubble has nobody aboard and no catalogue row of its own, so it stays at 3 g. The uncrewed craft of For All Mankind and of Starship to Mars could state it from their own scripts.
- Engines whose mass is counted in the hull (Starship) weigh nothing to a joint, so the Destroy row gives those ships no breaking figure.
