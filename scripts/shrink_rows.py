"""Rows for shrinking worlds and thin air made from the ground (TX0; shrinking
worlds and thin air design, handover/design/SSE4-shrinking-worlds-and-thin-air-design.md,
sections 4, 5 and 7).

Added to:
  iron               expansivity_liquid: how much molten iron grows per kelvin,
                     for the core term of a world's radius history
  earth-core-liquid  density_step_freezing: how much denser the solid inner core
                     is than the liquid it freezes from, for the inner core term
  crust-rock         faults: the displacement-to-length ratio of planetary thrust
                     faults and their dip, to turn a shell's shortening into
                     scarps (height from slip and dip, length from slip)
  na                 desorption: photon- and electron-stimulated desorption cross
                     sections of sodium from a silicate surface, and sputtering:
                     sodium's surface binding energy in feldspar, for the thin air
                     sources

Every number was read in the source's abstract through Consensus on 1 Dec 2026
(the scores are on the citations list, handover/citations/papers/). Not here
yet: sputter yields per mineral (the papers give them as tables against ion and
energy, which want the table block) and ionisation lifetimes of the metals
(Huebner and Mukherjee 2015's tables could not be reached; PHIDRATES' pages
and Heays et al. 2017's Table 19 failed to load). Nothing reads these rows yet:
TX1, TX2 and TX4 will.
"""

SOURCES = {
    "kamiya2021": ("Kamiya, A., Terasaki, H. and Kondo, T. 2021, American Mineralogist 106: precise determination of the effect of temperature on the density of solid and liquid iron, nickel and tin; liquid Fe 1818 to 1998 K at 1 bar, alpha = 2.42(1)e-4 K-1 taken as constant", "10.2138/am-2021-7509", None, "verified"),
    "cao2004": ("Cao, A. and Romanowicz, B. 2004, Geophysical Journal International 157, 1146: constraints on density and shear velocity contrasts at the inner core boundary; PREM's density jump 0.60 g/cm3 against PKiKP/PcP studies that find more, sometimes above 1.0 g/cm3", "10.1111/j.1365-246X.2004.02330.x", None, "verified"),
    "shearer1990": ("Shearer, P. M. and Masters, G. 1990, Geophysical Journal International 102, 491: the density and shear velocity contrast at the inner core boundary; PKiKP amplitudes bound the jump below 1.0 g/cm3", "10.1111/j.1365-246X.1990.tb04481.x", None, "verified"),
    "watters2000": ("Watters, T. R., Schultz, R. A. and Robinson, M. S. 2000, Geophysical Research Letters 27, 3659: displacement-length relations of thrust faults associated with lobate scarps on Mercury and Mars; gamma Mercury 6.5 +/- 3.2e-3, Mars 5.9 +/- 2.0e-3, about ten times below terrestrial thrusts", "10.1029/2000GL011554", None, "verified"),
    "watters2021": ("Watters, T. R. 2021, Communications Earth and Environment 2, 9: a case for limited global contraction of Mercury; dips below 25 degrees not supported by terrestrial analogues or forward models", "10.1038/s43247-020-00076-5", None, "verified"),
    "broquet2026": ("Broquet, A. and Andrews-Hanna, J. C. 2026, JGR Planets: Mercury's tectonic and geodynamic history 1, contractional landforms and strain by machine learning; fault dip 30 degrees, 25 to 35 degrees moves the contraction by about 20%", "10.1029/2025JE009584", None, "verified"),
    "yakshinskiy2000": ("Yakshinskiy, B. V. and Madey, T. E. 2000, Surface Science 451, 160: desorption induced by electronic transitions of Na from SiO2; ESD threshold about 4 eV, cross-section about 1e-19 cm2 at 11 eV; PSD threshold about 4 eV, cross-section about 3e-20 cm2 at 5 eV", "10.1016/S0039-6028(00)00022-4", None, "verified"),
    "killen2022": ("Killen, R. M., Morrissey, L. S. et al. 2022, Planetary Science Journal 3, 139 (and erratum): the influence of surface binding energy on sputtering in models of the sodium exosphere of Mercury; binding energies 0.27 to 7.9 eV, 7.9 eV from molecular dynamics for albite", "10.3847/PSJ/ac67de", None, "verified"),
}


def apply(mixtures, substances, val):
    """Add the TX0 rows, in place."""
    mix = {m["id"]: m for m in mixtures}
    sub = {s["id"]: s for s in substances}

    fe = mix["iron"]
    assert "expansivity_liquid" not in fe
    fe["expansivity_liquid"] = val(
        2.42e-4, "K-1", "kamiya2021",
        note="liquid iron at 1 bar, 1818 to 1998 K (the paper also gives alpha = 1.37e-3 - 6.0e-7 T). "
             "Deep in a core the pressure makes it several times smaller; the radius history takes it from here at low pressure only")

    core = mix["earth-core-liquid"]
    assert "density_step_freezing" not in core
    core["density_step_freezing"] = val(
        600.0, "kg m-3", "cao2004",
        note="PREM's jump at Earth's inner core boundary, as Cao and Romanowicz 2004 quote it; reflected-wave studies find more, "
             "up to above 1000; Shearer and Masters 1990 bound it below 1000 (shearer1990)")

    crust = mix["crust-rock"]
    assert "faults" not in crust
    crust["faults"] = {
        "displacement_length_ratio": val(
            6.5e-3, "1", "watters2000",
            note="lobate-scarp thrusts on Mercury, 6.5 +/- 3.2e-3 (n = 10); Mars 5.9 +/- 2.0e-3; terrestrial thrusts about ten times more"),
        "thrust_dip": val(
            30.0, "deg", "broquet2026",
            note="25 to 35 degrees argued, about 20% on the contraction; dips below 25 degrees not supported (watters2021); "
                 "weak graphite-lined faults can be shallower (Vergara Sassarini et al. 2026), which is a material property, not this row"),
    }

    na = sub["na"]
    assert "desorption" not in na and "sputtering" not in na
    na["desorption"] = {
        "photon_cross_section": val(
            3.0e-24, "m2", "yakshinskiy2000",
            note="3e-20 cm2 for photons of about 5 eV (threshold about 4 eV), Na on amorphous SiO2 as a model mineral surface"),
        "electron_cross_section": val(
            1.0e-23, "m2", "yakshinskiy2000",
            note="1e-19 cm2 for 11 eV electrons (threshold about 4 eV); at Mercury's cusps this release is negligible "
                 "(Killen et al. 2025: at most about 6e18 Na+ per second)"),
    }
    na["sputtering"] = {
        "binding_energy_feldspar": val(
            7.9, "eV", "killen2022",
            note="Na in albite, from molecular dynamics (Morrissey et al. 2022); exosphere models long used 0.27 eV. "
                 "A higher binding energy gives fewer, faster sputtered atoms"),
    }
