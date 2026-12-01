"""The grains of a system's drifting dust (TX3, shrinking worlds and thin air design section 7).

One mixture row, `interplanetary-dust`: the bulk density of the grains that
reach Earth, read by sse-small's dust march (`small_bodies.dust`) for how hard
starlight pushes them, how fast drag brings them in and how readily they
break. Carrillo-Sánchez et al. 2016 model Earth's infall with 2.2 g/cm³,
after the meteorite and dust-particle densities Consolmagno et al. 2008
gathered; the abstract was read, the density as quoted, so unverified.
"""

U = "unverified"

SOURCES = {
    "carrillosanchez2016": ("Carrillo-Sánchez, J. D., Nesvorný, D., Pokorný, P., Janches, D. and Plane, J. M. C. 2016, Geophysical Research Letters 43, 11979: sources of cosmic dust in the Earth's atmosphere; 43 ± 14 t/day, dust grains of 2.2 g/cm³", "10.1002/2016GL071697", None, U),
}


def apply(mixtures, val):
    """Add the interplanetary dust row, in place."""
    assert not any(m["id"] == "interplanetary-dust" for m in mixtures)
    mixtures.append({
        "id": "interplanetary-dust",
        "names": {"physics": "interplanetary dust particles", "plain": "space dust", "story": "meteoric dust"},
        "recipe": {},
        "by": "mass",
        "note": "the porous rock and carbon grains, tenths of a millimetre across, that drift between the planets and rain onto them",
        "density": val(2200.0, "kg m-3", "carrillosanchez2016", U, note="bulk density of the grains, pores included; after Consolmagno et al. 2008"),
    })
