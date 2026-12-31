# Mothership: ships (unofficial fan pack)

*We are not compatible with Mothership. We make Mothership compatible with physics.* (Alex's line, 25 Dec 2026.)

Free fan content (Alex, 25 Dec 2026; ruling row `handover/decisions/0020-rulings-during-the-build/2026-12-25-mothership-ships-fan-pack.md`). **Not** built into SSE4, not featured, never sold, and not affiliated with or endorsed by Tuesday Knight Games. Alex decides when it is published, and takes it down if anyone objects.

- `pack.json` is written by `python3 -I scripts/build-mothership-ships.py` (`--check` fails when stale, and runs in `scripts/check.sh`). Never edit it by hand. It needs `sse.starship-parts`.
- **Ships**: the nine jump and patrol ships of the Shipbreaker's Toolkit, from the 99 m raider to the 260 m exploration vessel; The Metamorphosis, a Grail VI in its own paint; and six small craft. The book's 17 m dropship is our own Dunlin light drop ship, from the starship parts pack (Alex, 26 Dec 2026: "use our drop ship - far better!"). The book's ground vehicle, the Comoco Sawtooth, is here too and can be driven: land, press "Put something here" on the Edit desk, pick it under Ground vehicles, then "Drive Comoco Sawtooth". A campaign that added this pack before version 0.1.1 does not have it: add starship-parts and this pack again, and the newer versions take the older ones' place.
- **From the book**: names, overall lengths, crews, sleepers and what each ship carries. The general arrangement follows its side views; the shapes are Shipyard parts. No text, deck plan, picture or maker's logo is copied, and the book itself is never in this repository.
- **Ours**: every weight, push, tankful, radiator and weapon figure. The book gives none. The sums come from the parts: the long ships manage 0.3 to 1 thousandths of a g on a 347 km/s exhaust, and carry the radiators their drives need.
- **Known gaps**: a jump's reach in parsecs is not set (the book gives a rating, no distance) and the voyage planner cannot jump a built ship yet (YD16).
- Check: `cargo test -p sse-kernel --test starship_packs` and `node --test packages/renderer/test/starship-packs.test.ts` (lengths against the book).
