# Engine sound, from the ship's own figures (not built)

Alex, 27 Dec 2026: "can we estimate engine sounds from cgaracteristics and thrust levels?"; "also engine noise sounds - supersonic
crackle"; "the same hull creak under pressure can be used on any high g maneuvre and combined with engine noise from inside the
vessle - a hum or roar through hull"; "all thiese sounds sound like physics blocks?"; "they can be toyed with by users and
maybe reused elsewhere".

One sound source, driven by the ship's own state, for any ship in any flight. Every sum is a block with visible inputs and
outputs; the audio code only plays the numbers. No recording, and no noise where the sums give none.

## What it reads

| Figure | Where it is today |
|---|---|
| Thrust now | descent telemetry `thrust` (share of full) times the drive's thrust; the flight door for other flights |
| Exhaust speed | the drive's `isp_s` |
| Nozzle exit width and count | drawn in the build's drive parts, NOT a figure the kernel gives: the first thing to add |
| Air outside: density, speed of sound, loss by pitch | `SoundAir` (blocks, family `sse.sound`) |
| Push on the hull and its limits | block `sse.flight.hull_load` (built) |
| Hull: width, plate thickness, metal | a stand-in in `lander-hull.ts` until parts carry them |

## The blocks

| Block | In | Out | Law | Checked? |
|---|---|---|---|---|
| Engine loudness | thrust, exhaust speed, share made into sound | sound power, W | W = η F v / 2, η about 0.005 | Range 0.001 to 0.01 (Mayes et al. 1959) and about 0.0033 measured on SLS (Kellison and Gee 2023), from search summaries |
| Engine pitch | exhaust speed, nozzle width, count | pitch of the peak, Hz | f = St v / D, St about 0.02, D over all nozzles = D √n | Unchecked: NASA SP-8072 could not be opened here |
| Crackle | exhaust speed, speed of sound outside, air density | how lopsided the pressure is, 0 for none | none without air; begins as the jet outruns sound. A skewness of 0.3 or less is heard as no crackle, over 0.4 as distinct (Ffowcs Williams et al. 1975). Jets above about Mach 1.5 crackle | From search summaries. The curve between is not known: it needs the paper |
| Reaches the ear outside | sound power, distance, air | loudness by pitch | spreading and `sse.sound.viscous_loss`, `sse.sound.wave` | blocks exist |
| Through the hull | thrust, its unevenness, hull weight for each square metre, pitch | loudness inside by pitch | from the mount: the engine shakes the frame, in vacuum too. From outside air: the mass law, 6 dB quieter for each doubling of pitch or weight | Textbook mass law, source still to be cited. The unevenness of thrust is a stand-in |

## What is heard

- **Aboard, in vacuum:** the hum or roar through the frame, and the hull creaking. No crackle.
- **Aboard, in air:** that, plus the low part of the roar through the plates.
- **Outside, in air:** the roar, with crackle for a supersonic exhaust, late by its distance.
- **Outside, in vacuum:** nothing.
- Creak and engine mix as they are: the same `hull_load` drives the creak in a landing, a burn or a turn.

## Order of work

1. Nozzle exit width and count as figures of a drive part.
2. The five blocks, with the Kittiwake, a kerosene booster and an ion drive as worked examples.
3. One source in `packages/sound/src/` beside `wind-sound.ts`, fed through `hearHere`.
4. `hearHere` fed from other flights: only the landing screen does so today, so only a landing creaks.
5. Alex's ears.

## The sounds there are today: blocks or plain code

- **Blocks:** what air does to a sound (family `sse.sound`), and the load a hull creaks with (`sse.flight.hull_load`).
- **Plain code, to convert:** wind and air over a hull (`wind-sound.ts` `windDb`, `windVoice`: Strouhal 0.2 and the sixth power);
  thunder's carrying and which pitches survive (`thunder.ts` `carries`, `survivesTo`); rain's drop notes and level
  (`rain-sound.ts`); how often a hull creaks for a change of load, its parts' notes, smearing and settling (`hull.ts`).
- **Stays code:** making the samples themselves.
