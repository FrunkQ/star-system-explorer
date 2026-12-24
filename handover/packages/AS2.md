# AS2: sound in a gas (FH7)

From the accepted audioscope design (sections 3.3, 9, 19), the sound design section 4 and From here section 9: how sound
travels and is changed in a world's own air, as editable blocks the sound package can read. The proof asked for is one
clip heard in three atmospheres.

## What was done
- **Eleven blocks** (`packs/base-physics/formulas/sound.json`, written by `scripts/build-sound-blocks.py`): heat held in
  shaking molecules, how long the shaking lags (measured, or estimated), what a wave too quick for it meets, speed and
  loss from that, the loss every gas has, density, how loud a shout starts, how far it carries, the lowest note a mouth
  rings at, and how thick air slows the vocal folds.
- **Each gas's numbers** are rows of the weather pack (`weather.sound`): vibrations, spin, and measured waiting times by
  pair, each with its source. A pack can add a gas or a pair.
- **`crates/sse-weather/src/sound_air.rs`** runs the blocks over the world's own gases, pressure and the warmth at that
  place and time. Water (or another liquid's vapour) is added over a world's own sea when its gas list lacks it.
- **`weather { want: "sound" }` gains `air`**: 28 pitches with speed and loss, the voice numbers, a shout's reach, and
  which gases were estimated. Absent with no air. No protocol change, and the core golden does not move (its one sound
  ask is the Moon). New area golden `sound`.
- **`packages/ui-contract/src/sound-air.ts`** compares two airs: `airPath(home, here, distance, maker)` and plain words
  for the caption. The air a clip was recorded in is asked of the kernel like any other; no Earth numbers are typed.
- **`packages/sound/src/path.ts`** bends samples: colour, note, loss and lateness of each pitch. No Web Audio in it.
- A bare **voice** and a **speaker** (a suit's) are separate: a speaker keeps its own pitch.

## Checked against
| World | Here | Published |
|---|---|---|
| Earth, 20 °C, 1.17% vapour | 343.9 m/s; loss within 12% from 125 Hz to 8 kHz | ISO 9613-1 |
| Mars, dry, 740 Pa | 0.033 (200 K) to 0.17 (300 K) nepers/m at 500 Hz | about 0.03 to 0.1 (Bass and Chambers 2001) |
| Mars, 240 K | 247 m/s low, 254 high | step near 240 Hz of about 10 m/s (Maurice et al. 2022) |
| Venus, 737 K | 412 m/s | about 410 (Petculescu and Lueptow 2007) |
| Titan, 94 K | 198 m/s | about 194 to 200 (Huygens; the same paper) |

Warm Mars is up to 1.7 times lossier here than Bass and Chambers. The wait in carbon dioxide comes from two 1938
measurements; it agrees with shock tube data to 10% at 737 K.

## Not done here
- Nothing plays it yet: the Listen panel (FH13) and the audioscope (AS1, AS4) do.
- No recording is shipped. The listening page uses Kennedy's 1961 inaugural address (public domain) or a clip of your own.
- Wind, the ground's echo and air layers that bend sound (fudge row `AS2-still-air`).

## Traps
- A new formula family needs its document in `packs/base-physics/pack.json` once by hand before `SSE_BLESS=1 cargo test -p
  sse-atoms` can write it: the test loads the pack first and stops on the count.
- Millikan and White's line makes carbon dioxide wake 1.7 to 2 times too soon at room temperature and below. Keep the pair.
- A trace of water (200 parts in a million) more than doubles Mars's waking rate, which is why real Mars turns near 240 Hz.
