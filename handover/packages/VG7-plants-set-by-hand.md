# VG7: a world's plants set by hand (25 Dec 2026)

Thread "Build vegetation". Alex, 25 Dec 2026 18:51 UTC: "we need a control that makes then SUPER dense - like - not see the
ground density - maybe larger leaves and hidden detail underneath as never seen. possible?", and 18:52: "if a planet does have
vegetation maybe let the player tune the vegetation type there".

Reading taken: the setting belongs to the world, not to a view, so it is saved with the universe, can be undone, and every
screen draws it. The game master sets it; a seat at the table sees it.

## What was built

- **Two facts of a world**: `life.plants.growth` (`thick`, `jungle`; absent, as its climate feeds them) and
  `life.plants.shapes` (`branches` and the seven plans of VG6, by commas; absent, the world's own mix). They outrank what the
  physics gives, as `life.pigment.*` does.
- **Growth** (settings `life_plants.growths`): cover c becomes 1 - (1 - c)^stands, so bare ground stays bare. The read hands on
  how the low plants are packed (`look.growth`). The tint of the ground, near and from orbit, comes from the same cover.
- **Drawing**: bigger low plants spread to overlap, up to a width the eye still stands over or among; bushes part round the
  eye; the ground under them is dark. It draws no more plants than a full meadow does.
- **Controls** on the ground's card, under the hour, only where something grows: As grown, Thick, Jungle; This world's own, or
  any mix of shapes. The ground is laid again where you stand; an Undo does the same. On Explore they are shown but held:
  a change there opens a what-if, and the ground is not drawn from one.
- The world's picture key takes the two facts in, so its globe is drawn again.

## Owed

- Frame time on a real graphics card.
- The climate does not hear of it: a jungle set by hand makes no more rain or oxygen.
