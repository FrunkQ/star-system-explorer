"""U-235's fission energy split on its isotope row (track RK, package RK1 part 2).

The fusion reactions this file once wrote are reactant mixes now (scripts/mix_rows.py,
YD17a): their energy is worked out in the kernel from the sheet's AME2020 masses
(crates/sse-nav/src/mix.rs), checked there against Fitzpatrick's 17.59 MeV for D-T.
"""

SOURCES = {
    "fitzpatrick-fusion": ("Fitzpatrick, R., Plasma physics lecture notes, Nuclear fusion reactions, University of Texas at Austin: D-T releases 17.59 MeV, the neutron carrying 14.05 MeV and the alpha 3.541 MeV", None, "https://farside.ph.utexas.edu/teaching/plasma1/Fusionhtml/node6.html", "unverified"),
    "sher-beck1981": ("Sher, R. and Beck, C. 1981, Fission energy release for 16 fissioning nuclides, EPRI NP-1771, Stanford University, Table VI (U-235, thermal): 202.48 MeV in all, fragments 169.12, prompt neutrons 4.79, prompt gammas 6.97, delayed betas 6.50, delayed gammas 6.33, neutrinos 8.75 MeV per fission", None, "https://www.osti.gov/servlets/purl/6614291", "unverified"),
}

def fission_u235(val):
    """U-235 thermal fission energy per fission, by where it goes (Sher and Beck 1981)."""
    s, U = "sher-beck1981", "unverified"
    parts = {
        "fragments": val(169.12, "MeV", s, U), "prompt_neutrons": val(4.79, "MeV", s, U),
        "prompt_gammas": val(6.97, "MeV", s, U), "delayed_betas": val(6.50, "MeV", s, U),
        "delayed_gammas": val(6.33, "MeV", s, U), "neutrinos": val(8.75, "MeV", s, U, note="leave the reactor unseen"),
    }
    total = val(202.48, "MeV", s, U, note="all of it, neutrinos included")
    assert abs(sum(p["v"] for p in parts.values()) - total["v"]) < 0.1
    return {"total": total, "split": parts,
            "recoverable": val(round(total["v"] - parts["neutrinos"]["v"], 2), "MeV", s, U, note="worked out: the total less the neutrinos")}
