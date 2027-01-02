# GU10e Caves in ice sheets (2 Jan 2027)

Thread "Make caves worth exploring". No world had an ice cave: the `ice-cave` row asked for the material `ice`, and an ice
sheet is a cover lying on rock, so the row never matched.

- **`where.top`** (`landforms.rs`, `Where::top`): what lies on top, the cover where there is one, else the material. Any row
  may use it. `ice-cave` asks for `"top": ["ice"]`.
- **Floating ice has none**: ice whose ground is below the sea's level counts as water, since a cave there would be flooded.
- On Earth they come at Greenland's edge, in Iceland's ice cap and in the Yukon's ice fields. One point tried on the
  Antarctic Peninsula had none.
- A cave's words say "of ice" where it runs in ice, and "an ice cave mouth".
- Goldens: the landforms table's hash in the `ground` and `landforms` areas (23 lines, nothing else in them). The core
  golden did not move.

## Seen in the browser
- A flat pale band across a passage is the step where a wide stretch meets a narrower one, lit square on. Owed: widths that
  taper from one stretch to the next, for every kind of cave.
- A bright speck in one picture is most likely a hairline gap between faces, as GU10d found in its own cave. Casting
  rays from ten places in one ice cave found no hole. `sealed` hides such gaps only in record caves. Owed: the same elsewhere.
