# IF1 and IF2: dark dust, hopping ice, and lines the tide cracks

Thread "Give icy worlds their real faces", from 31 Dec 2026. Alex (1 Jan 2027): "build the things we're missing one by
one. Ensure we build physics chains that are editable". Nothing here reads a world's name.

## What a world now does

- **Dust from outer moons (IF1).** Dust from deep space knocks ground off a planet's small outer moons and the swarm
  too small to draw (`moons.swarm_count`, `moons.swarm_width`); starlight drags it inward and the next large moon
  sweeps it up, head on where the dust goes round backward. Flow `sse.base.moon-dust`, module `outer_dust.rs`. Phoebe
  joins the Solar System pack (44 bodies). The swarm gave more when it was young.
- **Ice that hops (IF1).** On a slow, airless, warm enough moon, ice leaves dark warm ground and settles on bright cold
  ground, so a small lead in dust grows into black against white (Spencer and Denk 2010). `ice_hops.rs` steps a map
  of latitude, longitude, season and hour over the moon's age, every law a block.
- **Cracks from the daily tide (IF2).** A stretched orbit lifts a thin shell that floats on an ocean (30 m on Europa),
  which pulls its skin, which cracks some tens of metres deep. Each crack runs square to the hardest pull while the
  pull turns, so slow ones are chains of arcs. Flow `sse.base.tide-cracks`, module `tide_cracks.rs`. Spray leaves the
  ocean's organics beside them, browned by radiation.
- Blocks: 17 in `packs/base-physics/formulas/icy.json`. Settings: `top_layer.hops` and `top_layer.cracks` in the base
  surface pack. Surface record keys `outer_dust` and `tide_cracks` say what was worked out, in a sentence.

## Checked against

| What | Worked out | Published |
|---|---|---|
| Iapetus's dark and bright faces | under 0.2 and over 0.5 across each face (measured at each run of the kernel test) | about 0.05 and 0.6 (Spencer and Denk 2010) |
| Dust on Iapetus's front over its life | tens of centimetres | about 20 cm (Verbiscer et al. 2009) |
| Europa's daily tide | 26 m | about 30 m (Moore and Schubert 2000) |
| Pull on Europa's ice | 87 kPa | about 100 kPa (Hoppa et al. 1999) |
| Rhea, Dione, Tethys, Enceladus | as bright as before, no lines or dark side | bright |
| Callisto, Umbriel, Titania | as dark as before | dark |

## Also changed

- A moon with a published spin model carries its measured day. A day as long as the orbit is a lock that is seen
  (`sse_surface::day_is_its_orbit`), so Iapetus keeps one face to Saturn although the tides alone are too slow.
- Spray too slow to fly as far as its world is wide no longer snows on all of it: Europa's lands beside its cracks.

## Not done

See the fudge register, IF1 and IF2 rows. Largest: ridges have no height; the brown is organics alone (no salts, and
Io's sulphur is not drawn); a made-up giant has no captured swarm.
