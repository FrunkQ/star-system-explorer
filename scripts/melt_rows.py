"""Melting inside worlds: the rock rows the melt and lid blocks read (track HF,
package HF4b.0; design handover/design/SSE4-melt-and-heat-design.md section 8.1).

Rows added to three mixtures:
  mantle-rock  phases (solidus and liquidus fits, latent heat of fusion, the
               solidus rise of depleted rock), rigidity, creep (reference
               viscosity, temperature and activation energy, water weakening (HF7.1),
               melt weakening, Andrade exponent), melt (lock-up share, grain
               size, permeability law; HF7.0b: water partition, trapped melt,
               water solubility) and thermal (conductivity, diffusivity,
               heat capacity, expansivity)
  basalt       liquid density, liquid viscosity and solid density
  surface-ice  rigidity, Poisson's ratio and creep (viscosity near melting,
               activation energy) for an ice shell's tidal response (HF4c.2)

Every value here was written from memory on 26 Nov 2026, while the paper
search was out (until 1 Dec 2026): all rows are "unverified" until read at
source. Values that the thermal history already used as typed constants
(core.rs CoreSettings) keep exactly those values, so moving the reads to the
sheet changes no result.
"""

U = "unverified"

SOURCES = {
    "hirschmann2000": ("Hirschmann, M. M. 2000, Geochemistry, Geophysics, Geosystems 1, 1042: mantle solidus, experimental constraints and the effects of peridotite composition (dry peridotite solidus fit, 0 to 10 GPa)", "10.1029/2000GC000070", None, U),
    "katz2003": ("Katz, R. F., Spiegelman, M. and Langmuir, C. H. 2003, Geochemistry, Geophysics, Geosystems 4, 1073: a new parameterization of hydrous mantle melting (lherzolite liquidus fit)", "10.1029/2002GC000433", None, U),
    "andrault2011": ("Andrault, D. et al. 2011, Earth and Planetary Science Letters 304, 251: solidus and liquidus profiles of chondritic mantle (deep liquidus, Simon form)", "10.1016/j.epsl.2011.02.006", None, U),
    "morschhauser2011": ("Morschhauser, A., Grott, M. and Breuer, D. 2011, Icarus 212, 541: crustal recycling, mantle dehydration and the thermal evolution of Mars (solidus rise of depleted mantle)", "10.1016/j.icarus.2010.12.028", None, U),
    "hirth-kohlstedt2003": ("Hirth, G. and Kohlstedt, D. 2003, in Inside the Subduction Factory, AGU Geophysical Monograph 138, 83: rheology of the upper mantle and the mantle wedge (creep laws, water weakening)", "10.1029/138GM06", None, U),
    "mei2002": ("Mei, S., Bai, W., Hiraga, T. and Kohlstedt, D. L. 2002, Earth and Planetary Science Letters 201, 491: influence of melt on the creep behaviour of olivine-basalt aggregates (melt weakening exponent)", "10.1016/S0012-821X(02)00722-0", None, U),
    "jackson-faul2010": ("Jackson, I. and Faul, U. H. 2010, Physics of the Earth and Planetary Interiors 183, 151: grainsize-sensitive viscoelastic relaxation in olivine (Andrade exponent)", "10.1016/j.pepi.2010.09.005", None, U),
    "hirth-kohlstedt1996": ("Hirth, G. and Kohlstedt, D. L. 1996, Earth and Planetary Science Letters 144, 93: water in the oceanic upper mantle, implications for rheology, melt extraction and the evolution of the lithosphere (water partition between minerals and melt)", "10.1016/0012-821X(96)00154-9", None, U),
    "elkins-tanton2008": ("Elkins-Tanton, L. T. 2008, Earth and Planetary Science Letters 271, 181: linked magma ocean solidification and atmospheric growth for Earth and Mars (melt trapped in the freezing rock, volatiles kept)", "10.1016/j.epsl.2008.03.062", None, U),
    "lebrun2013": ("Lebrun, T. et al. 2013, Journal of Geophysical Research: Planets 118, 1155: thermal evolution of an early magma ocean in interaction with the atmosphere (water solubility in magma, after Carroll and Holloway 1994)", "10.1002/jgre.20068", None, U),
    "costa2009": ("Costa, A., Caricchi, L. and Bagdassarov, N. 2009, Geochemistry, Geophysics, Geosystems 10, Q03010: a model for the rheology of particle-bearing suspensions and partially molten rocks (rheological lock-up)", "10.1029/2008GC002138", None, U),
    "bierson-nimmo2016": ("Bierson, C. J. and Nimmo, F. 2016, JGR Planets 121, 2211: a test for Io's magma ocean, modeling tidal dissipation with a partially molten mantle (grain size, porous flow)", "10.1002/2016JE005005", None, U),
    "miller2014": ("Miller, K. J., Zhu, W., Montesi, L. G. J. and Gaetani, G. A. 2014, Earth and Planetary Science Letters 388, 273: experimental quantification of permeability of partially molten mantle rock (k = d^2 phi^n / C)", "10.1016/j.epsl.2013.12.003", None, U),
    "stolper-walker1980": ("Stolper, E. and Walker, D. 1980, Contributions to Mineralogy and Petrology 74, 7: melt density and the average composition of basalt", "10.1007/BF00375484", None, U),
    "cowan-abbot2014": ("Cowan, N. B. and Abbot, D. S. 2014, The Astrophysical Journal 781, 27: water cycling between ocean and mantle, super-Earths need not be waterworlds (regassing by hydrated oceanic crust at spreading ridges)", "10.1088/0004-637X/781/1/27", None, U),
    "cerpa2022": ("Cerpa, N. G., Arcay, D. and Padron-Navarta, J. A. 2022, Nature Geoscience: sea-level stability over geological time owing to limited deep subduction of hydrated mantle (10 to 20 per cent of subducted water reaches the deep mantle)", "10.1038/s41561-022-00924-3", None, U),
    "beuthe2015": ("Beuthe, M. 2015, Icarus 248, 109: tides on Europa, the membrane paradigm (elastic ice's shear modulus and Poisson's ratio, Table 3)", "10.1016/j.icarus.2014.10.027", None, U),
    "goldsby-kohlstedt2001": ("Goldsby, D. L. and Kohlstedt, D. L. 2001, JGR 106, 11017: superplastic deformation of ice, experimental observations (activation energy of diffusion creep)", "10.1029/2000JB900336", None, U),
    "tobie2003": ("Tobie, G., Choblet, G. and Sotin, C. 2003, JGR 108, 5124: tidally heated convection, constraints on Europa's ice shell thickness (ice viscosity near its melting point)", "10.1029/2003JE002099", None, U),
    "giordano2008": ("Giordano, D., Russell, J. K. and Dingwell, D. B. 2008, Earth and Planetary Science Letters 271, 123: viscosity of magmatic liquids, a model", "10.1016/j.epsl.2008.03.038", None, U),
}


def apply(mixtures, val):
    """Add the melt rows to mantle-rock and basalt, in place."""
    by_id = {m["id"]: m for m in mixtures}
    mr = by_id["mantle-rock"]
    mr["phases"] = {
        "solidus": {"fit": "T = a P^2 + b P + c, T in degC, P in GPa", "coeffs": [-5.104, 132.899, 1120.661],
                    "valid_gpa": [0.0, 10.0], "src": "hirschmann2000", "check": U, "note": "dry peridotite"},
        "liquidus": {"fit": "T = a P^2 + b P + c, T in degC, P in GPa", "coeffs": [-2.0, 45.0, 1780.0],
                     "valid_gpa": [0.0, 10.0], "src": "katz2003", "check": U, "note": "dry lherzolite"},
        "liquidus_deep": {"fit": "T = T0 (P / P0 + 1)^(1 / c), T in K, P in GPa", "coeffs": [1940.0, 29.0, 1.9],
                          "src": "andrault2011", "check": U, "note": "chondritic mantle; the base of a magma ocean"},
        "latent_fusion": val(4.0e5, "J kg-1", "turcotte2014", U, note="6e5 is also quoted"),
        "solidus_rise_depleted": val(150.0, "K", "morschhauser2011", U, note="at 20% melt taken"),
        "solidus_rise_depleted_at": val(0.2, "1", "morschhauser2011", U,
                                        note="share of the mantle taken as melt at which the solidus has risen by solidus_rise_depleted (linear)"),
        # HF7.1: water lowers the solidus (melt design 3.3, deferred to HF7).
        "solidus_water_drop": {"fit": "dT = a X^b, dT in K, X water in the melt in wt%", "coeffs": [43.0, 0.75],
                               "src": "katz2003", "check": U, "note": "hydrous peridotite melting"},
    }
    mr["rigidity"] = val(6.5e10, "Pa", "turcotte2014", U, note="shear modulus of the upper mantle")
    mr["creep"] = {
        "viscosity_ref": val(1.0e21, "Pa s", "hirth-kohlstedt2003", U, note="wet upper mantle at t_ref; calibrated on Earth"),
        "t_ref": val(1600.0, "K", "hirth-kohlstedt2003", U),
        "activation": val(3.0e5, "J mol-1", "hirth-kohlstedt2003", U),
        # HF7.1 (mantle water design section 3): water weakens olivine as
        # (C / C_ref)^-r, C floored where rock behaves as dry. Replaces the
        # typed dry factor 100.
        "water_exponent": val(1.2, "1", "hirth-kohlstedt2003", U, note="r: about 1 for diffusion creep, 1.2 for dislocation creep"),
        "water_ref": val(1.25e-4, "1", "hirth-kohlstedt1996", U,
                         note="mass fraction of water in the mantle viscosity_ref was calibrated on (Earth's upper mantle, 50 to 200 ppm)"),
        "water_floor": val(1.0e-5, "1", "hirth-kohlstedt1996", U,
                           note="mass fraction below which rock creeps as dry (nominally anhydrous minerals keep about 10 ppm)"),
        "melt_weakening": val(26.0, "1", "mei2002", U, note="viscosity falls as exp(-a phi)"),
        "andrade_exponent": val(0.3, "1", "jackson-faul2010", U),
    }
    mr["melt"] = {
        "lockup_share": val(0.4, "1", "costa2009", U, note="melt share above which the mush flows as a liquid"),
        "grain_size": val(1.0e-2, "m", "bierson-nimmo2016", U, note="1 mm to 1 cm argued"),
        "permeability_exponent": val(2.6, "1", "miller2014", U),
        "permeability_constant": val(58.0, "1", "miller2014", U, note="k = d^2 phi^n / C"),
        # HF7.0b (design SSE4-mantle-water-design.md 8B): how much water a
        # freezing magma ocean leaves in its rock.
        "water_partition": val(0.01, "1", "hirth-kohlstedt1996", U,
                               note="water in the minerals over water in the melt they grew from"),
        "trapped_share": val(0.01, "1", "elkins-tanton2008", U,
                             note="melt left between grains when a magma ocean's rock locks up"),
        "water_solubility": {"fit": "x = a p^b, x mass fraction of water in the melt, p water vapour pressure in Pa",
                             "coeffs": [6.8e-8, 0.7], "src": "lebrun2013", "check": U,
                             "note": "after Carroll and Holloway 1994; basaltic to peridotitic melt"},
    }
    th = mr.setdefault("thermal", {})
    th["conductivity"] = val(3.0, "W m-1 K-1", "turcotte2014", U)
    th["diffusivity"] = val(1.0e-6, "m2 s-1", "turcotte2014", U)
    th["heat_capacity"] = val(1200.0, "J kg-1 K-1", "turcotte2014", U)
    th["expansivity"] = val(1.5e-5, "K-1", "turcotte2014", U)
    b = by_id["basalt"]
    b["density"] = val(2900.0, "kg m-3", "turcotte2014", U)
    b["density_liquid"] = val(2800.0, "kg m-3", "stolper-walker1980", U)
    b["viscosity_liquid"] = val(10.0, "Pa s", "giordano2008", U, note="10 to 100 Pa s")
    # HF4c.2: how an ice shell over an ocean gives under a tide (Maxwell ice:
    # elastic, then creeping near its melting point).
    ice = by_id["surface-ice"]
    ice["rigidity"] = val(3.5e9, "Pa", "beuthe2015", U, note="elastic ice Ih; read in Beuthe 2015 Table 3 on 3 Dec 2026")
    ice["poisson_ratio"] = val(0.33, "1", "beuthe2015", U, note="elastic ice Ih; read in Beuthe 2015 Table 3 on 3 Dec 2026")
    ice["creep"] = {
        "viscosity_melting": val(1.0e14, "Pa s", "tobie2003", U,
                                 note="near the melting point; 1e13 to 1e15 argued, set by the grain size (fudge register hf4c-ice-melting-viscosity)"),
        "activation": val(5.94e4, "J mol-1", "goldsby-kohlstedt2001", U, note="diffusion creep"),
    }
    # HF7.1 (mantle water design section 4): sinking plates carry the water
    # of crust hydrated by an ocean back into the mantle.
    b["regassing"] = {
        "hydrated_thickness": val(3.0e3, "m", "cowan-abbot2014", U, note="depth cracks let seawater into the crust"),
        "hydrated_water": val(0.05, "1", "cowan-abbot2014", U, note="mass fraction of water in hydrated crust"),
        "efficiency": val(0.10, "1", "cerpa2022", U, note="share of the slab's water that survives dehydration into the deep mantle: 10 to 20 per cent (Cerpa et al. 2022); about 9 per cent averaged over time (van Keken et al. 2011)"),
        "ridge_per_circumference": val(1.5, "1", "cowan-abbot2014", U, note="spreading ridge length over the world's circumference (Earth's about 65,000 km)"),
    }
