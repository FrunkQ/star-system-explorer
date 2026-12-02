"""How long sunlight lets a molecule last (stray-numbers sweep, 26 Nov 2026).

Each gas row may carry `photochemistry.lifetime_1au`: the time, in seconds,
before light from a quiet Sun at 1 au breaks the molecule up or ionises it
(every destruction channel together). It grows as the square of the distance
from the star. Read by:

  - the ice ground block (`sse.surface.open_ice_loss`, via sse-surface): the
    share of a sublimed water molecule's hops that sunlight breaks up;
  - the comets of sse-small: each coma gas's scale length and the ion tail.

Before this both readers typed their own copy (a rate of 1.2e-5 per second in
sse-atoms, lifetimes in packs/base-small-bodies). The three lifetimes were first
recalled from Huebner, Keady and Lyon 1992. On 1 Dec 2026 they were checked
against Huebner and Mukherjee 2015's Tables 3 and 4 (the accepted manuscript,
uploaded by Alex), summing every quiet-Sun branch: water 1.206e-5 per second
(8.29e4 s), CO2 2.02e-6 (4.95e5 s), CO 7.49e-7 (1.34e6 s). All three agree at
two figures, so they are verified and unchanged.

TX0 (shrinking worlds and thin air design, section 5): each element row may
carry `photoionisation.rate_1au_quiet` and `rate_1au_active`, the rate in s-1
at which a quiet or an active Sun at 1 au ionises a neutral atom (Huebner and
Mukherjee 2015, Table 1, manuscript pages 84 and 85; ground state where the
table splits states). It grows as the inverse square of the distance, and the
lifetime is its inverse. The thin air's loss by ionisation (TX4) reads it for
every element the ground gives off.
"""

SOURCES = {
    "huebner1992": ("Huebner, W. F., Keady, J. J. and Lyon, S. P. 1992, Astrophysics and Space Science 195, 1: solar photo rates for planetary atmospheres and atmospheric pollutants (quiet- and active-Sun rate coefficients at 1 au for every photodissociation and photoionisation branch)", "10.1007/BF00644558", None, "unverified"),
    "huebner2015": ("Huebner, W. F. and Mukherjee, J. 2015, Planetary and Space Science 106, 11: photoionization and photodissociation rates in solar and blackbody radiation fields (quiet- and active-Sun rate coefficients at 1 au, Tables 1 to 10; read in the accepted manuscript)", "10.1016/j.pss.2014.11.022", None, "verified"),
}

# element id, quiet-Sun and active-Sun photoionisation rate at 1 au (s-1), as Table 1 prints them.
IONISATION = [
    ("h", 7.26e-8, 1.72e-7, ""),
    ("he", 5.64e-8, 1.68e-7, ""),
    ("li", 1.97e-4, 2.07e-4, ""),
    ("c", 5.63e-7, 1.26e-6, "ground state C(3P)"),
    ("n", 2.31e-7, 5.90e-7, ""),
    ("o", 2.44e-7, 6.59e-7, "ground state O(3P)"),
    ("ne", 1.84e-7, 5.87e-7, ""),
    ("na", 7.26e-6, 7.91e-6, ""),
    ("mg", 6.49e-7, 1.17e-6, ""),
    ("al", 1.20e-3, 1.30e-3, ""),
    ("si", 2.29e-5, 4.81e-5, ""),
    ("s", 1.37e-6, 3.00e-6, "ground state S(3P)"),
    ("ar", 3.42e-7, 7.74e-7, ""),
    ("k", 2.70e-5, 2.79e-5, ""),
    ("ca", 3.05e-4, 3.25e-4, ""),
    ("mn", 5.76e-7, 1.17e-6, ""),
    ("fe", 8.20e-6, 1.95e-5, ""),
]

# id, lifetime at 1 au under the quiet Sun (s), note.
LIFETIMES = [
    ("h2o", 8.3e4, "quiet Sun, all branches (mostly H2O to H + OH); about a day. The active Sun's is about half"),
    ("co2", 5.0e5, "quiet Sun, all branches (mostly CO2 to CO + O)"),
    ("co", 1.3e6, "quiet Sun, all branches (dissociation and ionisation to CO+)"),
]


def apply(substances, val):
    by_id = {s["id"]: s for s in substances}
    for sid, life, note in LIFETIMES:
        row = by_id[sid]
        row.setdefault("photochemistry", {})["lifetime_1au"] = val(
            life, "s", "huebner2015", at_place="1 au from a quiet Sun; scales as the distance squared", note=note)


def apply_elements(elements, val):
    """Add each element's photoionisation rate at 1 au, in place; returns the rows."""
    by_id = {e["id"]: e for e in elements}
    for eid, quiet, active, note in IONISATION:
        row = by_id[eid]
        assert "photoionisation" not in row, eid
        extra = {"note": note} if note else {}
        row["photoionisation"] = {
            "rate_1au_quiet": val(quiet, "s-1", "huebner2015", at_place="1 au from a quiet Sun; scales as the inverse square of the distance", **extra),
            "rate_1au_active": val(active, "s-1", "huebner2015", at_place="1 au from an active Sun; scales as the inverse square of the distance", **extra),
        }
    return elements
