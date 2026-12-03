# PQ10a: the top layer of icy ground and its colour sum

Track PQ (picture quality of worlds). Design `handover/design/SSE4-dirty-ice-and-coloured-frosts-design.md`
(accepted by Alex 1 Dec 2026), section 4. Builder thread "Build dirty ice and coloured frosts", 1 Dec 2026.

## What changed

What light sees of open airless ice is its top layer: a short list of materials with shares by mass. One balance and
one colour sum, read from facts the kernel already has, with no world named in the physics.

- `sse.surface.top_layer_share` (new): a supply's share of the layer, x = x_b + (x0 − x_b) e^(−S t / M), with
  x_b = s/S and the mixed column M = f_d τ. With M chosen that way the dust's share is PQ12's `ice_dust_lag` share
  exactly, so the old two-material case is kept (test `no_organics_is_the_old_lag`).
- `sse.surface.radiation_change` (new): the share of the organics that radiation has reddened and the share it has
  carried on to dark carbon before burial. κ = P / (M_layer D) for each step, burial at S / M_layer, with
  D_red = 1.45 eV per atom (methanol ice, Quirico et al. 2023) and D_dark = 350 eV per 16 amu (Brunetto et al. 2006);
  the layer column is 0.5 kg/m².
- `sse.light.grain_albedo`, `sse.light.albedo_from_reflectance`, `sse.light.intimate_mix` (new): Hapke's equivalent
  slab from a refractive index, a measured powder's reflectance inverted to a grain albedo, and grains in contact mixed
  by cross-section (x / ρ d).
- `sse_atoms::belts::layer_power` and `sse_field::Belts::layer_power_w_m2` (new): the belt's electron spectrum at a
  moon's orbit put through the top column (Katz-Penfold range). `sse-kernel/src/radiation.rs` reads the Solar System's
  measured fields by name, and any other planet's belts from its own moment and the star's wind.
- `sse-surface/src/top_layer.rs`: the materials (base surface pack `top_layer`: ice, dust, red residue, dark carbon,
  each a data-sheet row with density and grain size), organics carried by fresh ice (2.5e-4 of its mass), and
  `TopLayer::at(open time)`. The atlas runs it on open airless ice in place of the lag block's area mix; tiles carry
  `top_rgb` (thousandths at 650, 550 and 450 nm) and `albedo` is its 550 nm value. The renderer's `withRows` takes
  the hue from `top_rgb` where present. Survey options gain `belt_w_m2` (part of the Orbit atlas cache key); each
  world's surface record gains `radiation` and `top_layer` (shares, colour, one sentence).
- `ice_dust_lag` param `lag_time` refitted from 7.3e16 to 1.0e17 s: it was fitted to Callisto's 0.19 with ice and dust
  mixed by area; grains in contact darken faster, and the same fit under the new mix gives 1.0e17 s. Not a tune: the
  same fit redone for the mix the pictures now use (fudge row 0220 updated).

## What it shows (the catalogued Solar System, `sol_tests::top_layer_colours_icy_ground`)

Before the lag refit, Callisto, Ganymede, Iapetus and the Uranus moons were all 0.135 at 550 nm (86% dust by mass).
After it, the tile means (kernel against measured geometric albedo) are: Callisto 0.17 (0.19), Ganymede 0.20 (0.44),
Umbriel 0.18 (0.21), Oberon 0.18 (0.23), Titania 0.18 (0.27), Ariel 0.22 (0.39) and Miranda 0.25 (0.32). The E-ring
moons are near 0.90 to 0.98, and Triton, Pluto and Charon are about 0.18, which waits on frost (PQ10b). Europa's young ground carries 0.005% red residue. Saturn's moons show the red
then dark chain only faintly, for two known reasons with rows in the register: the ring fed from Mimas is about 100 to
1,000 times too strong (HF6), and the belts hold fast electrons only, no hot plasma or ions (at Europa the belt's
electrons arrive 4.3 times short of Cooper et al. 2001 and ions are absent, by PL0; the top 0.5 kg/m² keeps about a
ninth of what arrives, 3e-3 W/m², which is what the colour reads). The plasma design (PL
packages, thread "Design plasma radiation onto moons") closes the second; PQ10c waits for it.

## Gates

- `sse-surface` `top_layer_tests`: every base material has optics; no organics gives the old lag exactly; shares sum
  to one; weak radiation leaves red, strong leaves dark, red residue reddens the ice; the design's check (0.1% of
  1 µm dark grains in 40 µm ice gives 0.75 to 0.85 at 550 nm); an empty pack has no layer.
- `sse-kernel` `sol_tests::top_layer_colours_icy_ground`: every open-ice world's tiles carry the colour; Europa has
  radiation products, Callisto (outside the modelled belt) none. `fresh_ice_keeps_icy_ground_bright` (PQ12) still
  passes.

## Fudge rows

`pq10a-organic-share`, `pq10a-dust-grains`, `pq10a-dark-carbon`, `pq10a-residue-grains`, `pq10a-doses`,
`pq10a-belts-electrons`, `pq10a-stain-scale`; row 0220 (lag time) updated.

## Not done here

PQ10b (frost from the store: Pluto, Charon, Triton) follows PR 874. PQ10c (radiation paints Europa) waits for the
plasma design's PL2. PQ10d banked.

## Time cost

The PQ12 gate reads level-0 tiles of seventeen icy worlds (release build): 168 s without the top layer and 178 s
with it, about 6% for the whole run, which also covers the system's other work. So the layer adds under a tenth of
surface time on icy worlds, as the design estimated.
