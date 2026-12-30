# SV5: what players are told instead

Thread "Bring SSE3's megastructures into SSE4", 30 Dec 2026. Alex, 29 Dec: "so maybe needs an optional "appears as" for distant observers until
unhiddden by gm". This is the general store under it; the first use, how a star with a structure round it looks from afar, follows once each
audience gets its own copy of the campaign (SV8).

## Built

- **`set_known` takes `told: {value, until?}`** with a `field`: from then on that audience is given `value`, the whole value of the fact in its
  own shape, with no mark on it. It ends when the field is next set for them, or once they hear of the thing at `until`. `undo_known` puts it back.
- **Kept** as `observe.told.<audience>.<field>` on the thing (`crates/sse-observe/src/known.rs`). What is told to `everyone` holds for each
  audience with no setting of its own for that field, whether that is a cover or the truth.
- **Read** by `sse_observe::told_instead`: the covers in force for one thing and one audience. The scene puts them in place, so everything built
  from a scene already has them. The game master is never told a cover.
- **`known_to`** lists what each audience is told instead, for the game master's screens (`cover`).
- **A megastructure put in place is the game master's alone** until shown, like anything placed (Alex, 27 Dec). It had started known. Its card
  has the same eye as everything else.

## For whoever copies the record to players

`observe.told.*` and `until` must be in no copy: either shows there is something to hide. A cover may stand on a field with no true value.

## Not done, and known

- No screen sets a cover yet but by the intent; the star's card is the first.
