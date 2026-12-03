//! LD1: the light door. The one place that works out the light arriving at a
//! place (megastructures design, section 10.1; Alex said yes, 29 Nov 2026).
//!
//! Every reader that wants starlight at a place (a world's climate, a ship's
//! solar power and hull heat, a world's light description, a sensor's view of
//! a target, a survey's photon count) asks this door, per band, instead of
//! dividing a luminosity by 4πd² itself. Then the day something sits in the
//! light's path (a swarm round the star, a sunshade, a ring) or adds light (a
//! mirror, ringshine, planetshine, a city), it is one entry here and every
//! reader sees it, instead of a copy in each reader.
//!
//! ```text
//! light at P in band B = Σ sources ( law(L_B, d) × Π transmission of what is in the way )
//!                      + Σ light added at P inside B
//! ```
//!
//! - **Sources** come with their light already at the date asked (each
//!   caller reads its star's life line) and their distance from the place.
//!   A source's luminosity is the light it gives off in the band asked.
//! - **The law** is the spreading of light over a sphere, S = L / (4π d²):
//!   the formula block `sse.climate.insolation` (Catling and Kasting 2017,
//!   chapters 2 and 4). A caller inside a kernel call hands the door that
//!   block in force, so an edited universe reaches it (ER); a caller with no
//!   physics in force (the navigation crate) uses [`inverse_square`], the
//!   same arithmetic written out, which agrees with the shipped block to the
//!   last bit (tested in `sse-surface`).
//! - **In the way** ([`Between`]): a transmission per band, for one source or
//!   all. Empty today. Things local to one world (its planet, moons and rings)
//!   stay in the climate's shade (`sse-climate/src/shade.rs`), read after the
//!   door; things that enclose a star (swarms, shells) belong here (design
//!   10.2).
//! - **Added** ([`Added`]): light arriving at the place from something other
//!   than a source's own direct beam (ringshine SH2, planetshine SH3, mirrors,
//!   lamps). Empty today.
//!
//! **Identical to what it replaced.** With nothing in the way and nothing
//! added, the door's sum is exactly the sum each reader did for itself: the
//! same operations in the same order, starting from -0.0 as Rust's own
//! `Iterator::sum` does. A dark source (no light, no distance, or a law that
//! gives nothing) adds +0.0, as the climate's own sum did. The goldens did not
//! move when the readers came through here (LD1 log).
//!
//! **Bands.** A band is a wavelength interval. A transmission or an addition
//! counts towards a query only when its band covers the band asked (or, for an
//! addition, lies inside it); one that only partly overlaps is reported in the
//! notes, not guessed at, until sources carry spectra (MG3).
//!
//! **The rule** (standing, design 10.1): no new code works out light at a
//! place for itself. `scripts/audit-light-door.py` counts the places that
//! still do, on a ledger that may only shrink
//! (`handover/packages/LD-light-sites.txt`).
#![forbid(unsafe_code)]

use sse_core::math as m;

/// The citation of the law (the block `sse.climate.insolation` carries it).
pub const R_INVERSE_SQUARE: &str = "Catling, D. C. and Kasting, J. F. 2017, Atmospheric Evolution on Inhabited and Lifeless Worlds, Cambridge University Press, chapters 2 and 4: starlight spreads over a sphere, S = L / (4π d²). doi:10.1017/9781139020558";

/// A wavelength interval, metres.
#[derive(Clone, Copy, PartialEq, Debug)]
pub struct Band {
    pub from_m: f64,
    pub to_m: f64,
}

impl Band {
    /// Every wavelength: the whole light (bolometric).
    pub const ALL: Band = Band {
        from_m: 0.0,
        to_m: f64::INFINITY,
    };

    pub const fn new(from_m: f64, to_m: f64) -> Band {
        Band { from_m, to_m }
    }

    /// Whether this band holds all of `other`.
    pub fn covers(&self, other: &Band) -> bool {
        self.from_m <= other.from_m && self.to_m >= other.to_m
    }

    /// Whether the two share any wavelengths.
    pub fn overlaps(&self, other: &Band) -> bool {
        self.from_m < other.to_m && other.from_m < self.to_m
    }
}

/// One source of light as seen from the place asked about.
#[derive(Clone, Copy, PartialEq, Debug)]
pub struct Source<'a> {
    /// What it is (an address or a name), for the notes and for a
    /// [`Between`] that dims only this source. May be empty.
    pub name: &'a str,
    /// The light it gives off in the band asked, W (at the date asked).
    pub luminosity_w: f64,
    /// Its distance from the place, m.
    pub distance_m: f64,
}

impl<'a> Source<'a> {
    /// An unnamed source.
    pub const fn new(luminosity_w: f64, distance_m: f64) -> Source<'static> {
        Source {
            name: "",
            luminosity_w,
            distance_m,
        }
    }

    pub const fn named(name: &'a str, luminosity_w: f64, distance_m: f64) -> Source<'a> {
        Source {
            name,
            luminosity_w,
            distance_m,
        }
    }
}

/// Something in the light's path: the share of a source's light (or every
/// source's) that gets through, in a band.
#[derive(Clone, PartialEq, Debug)]
pub struct Between {
    /// The source it dims, by name; None dims every source.
    pub source: Option<String>,
    pub band: Band,
    /// Share that gets through, 0 to 1.
    pub transmission: f64,
    /// What it is, for the notes ("a swarm of collectors at 0.3 au").
    pub why: String,
}

/// Light arriving at the place from something other than a source's direct
/// beam, W/m², in a band.
#[derive(Clone, PartialEq, Debug)]
pub struct Added {
    pub band: Band,
    pub w_m2: f64,
    pub why: String,
}

/// The spreading law the door is handed: (luminosity W, distance m) to
/// W/m², or None when it cannot say (nothing in force).
pub type Law<'a> = &'a dyn Fn(f64, f64) -> Option<f64>;

/// S = L / (4π d²), written out, for callers with no physics in force. The
/// same arithmetic as the block `sse.climate.insolation` ([`R_INVERSE_SQUARE`]).
pub fn inverse_square(luminosity_w: f64, distance_m: f64) -> Option<f64> {
    Some(luminosity_w / (4.0 * m::PI * distance_m * distance_m))
}

/// The share of a target's light reaching each square metre at `distance_m`,
/// 1 / (4π d²): for a target seen from afar whose own description already
/// holds everything round it (the observing and sensing readers multiply
/// whole spectra by it).
pub fn dilution(distance_m: f64) -> f64 {
    1.0 / (4.0 * m::PI * distance_m * distance_m)
}

/// What one source sends to the place.
#[derive(Clone, PartialEq, Debug)]
pub struct Arrival {
    pub name: String,
    pub w_m2: f64,
}

/// The light arriving at a place in one band, with where it came from.
#[derive(Clone, PartialEq, Debug)]
pub struct Arriving {
    pub band: Band,
    /// Everything arriving, W/m².
    pub w_m2: f64,
    /// Each source's share after what is in the way, in the order given.
    pub from_sources: Vec<Arrival>,
    /// The light added at the place, W/m².
    pub added_w_m2: f64,
    /// What dimmed or added light, and what was left out and why.
    pub notes: Vec<String>,
}

/// The light door: what is in the way and what is added, for one place.
/// [`Door::open`] has neither: today's sum exactly.
#[derive(Clone, PartialEq, Debug, Default)]
pub struct Door {
    between: Vec<Between>,
    added: Vec<Added>,
}

impl Door {
    /// Nothing in the way, nothing added.
    pub const fn open() -> Door {
        Door {
            between: Vec::new(),
            added: Vec::new(),
        }
    }

    pub fn with_between(mut self, b: Between) -> Door {
        self.between.push(b);
        self
    }

    pub fn with_added(mut self, a: Added) -> Door {
        self.added.push(a);
        self
    }

    /// Whether nothing is in the way and nothing is added.
    pub fn is_open(&self) -> bool {
        self.between.is_empty() && self.added.is_empty()
    }

    /// One source's light at the place, W/m², after what is in the way.
    fn through(
        &self,
        band: &Band,
        s: &Source,
        law: Law,
        notes: &mut Option<&mut Vec<String>>,
    ) -> f64 {
        if !(s.luminosity_w > 0.0 && s.distance_m > 0.0) {
            return 0.0;
        }
        let Some(mut f) = law(s.luminosity_w, s.distance_m) else {
            return 0.0;
        };
        for b in &self.between {
            if b.source.as_deref().is_some_and(|n| n != s.name) {
                continue;
            }
            if b.band.covers(band) {
                f *= b.transmission;
                if let Some(n) = notes.as_deref_mut() {
                    n.push(format!(
                        "{}: {} lets {} through",
                        s.name, b.why, b.transmission
                    ));
                }
            } else if b.band.overlaps(band) {
                if let Some(n) = notes.as_deref_mut() {
                    n.push(format!(
                        "{}: {} covers only part of the band asked, so it is not applied until sources carry spectra",
                        s.name, b.why
                    ));
                }
            }
        }
        f
    }

    fn add(&self, band: &Band, mut s: f64, notes: &mut Option<&mut Vec<String>>) -> (f64, f64) {
        let mut added = -0.0;
        for a in &self.added {
            if band.covers(&a.band) {
                s += a.w_m2;
                added += a.w_m2;
                if let Some(n) = notes.as_deref_mut() {
                    n.push(format!("{} adds {:.3e} W/m²", a.why, a.w_m2));
                }
            } else if band.overlaps(&a.band) {
                if let Some(n) = notes.as_deref_mut() {
                    n.push(format!(
                        "{} lies only partly in the band asked, so it is not counted until it carries a spectrum",
                        a.why
                    ));
                }
            }
        }
        (s, added)
    }

    /// The light arriving at the place in `band`, W/m², from `sources`
    /// spread by `law`: the fast form, no notes.
    pub fn w_m2(&self, band: Band, sources: &[Source], law: Law) -> f64 {
        let mut s = -0.0;
        for src in sources {
            s += self.through(&band, src, law, &mut None);
        }
        if self.added.is_empty() {
            return s;
        }
        self.add(&band, s, &mut None).0
    }

    /// The whole light (every band) at the place, W/m².
    pub fn whole_w_m2(&self, sources: &[Source], law: Law) -> f64 {
        self.w_m2(Band::ALL, sources, law)
    }

    /// The light arriving at the place in `band`, with each source's share
    /// and what dimmed or added light.
    pub fn light_at(&self, band: Band, sources: &[Source], law: Law) -> Arriving {
        let mut notes = vec![];
        let mut s = -0.0;
        let mut from_sources = Vec::with_capacity(sources.len());
        for src in sources {
            let f = self.through(&band, src, law, &mut Some(&mut notes));
            s += f;
            from_sources.push(Arrival {
                name: src.name.to_string(),
                w_m2: f,
            });
        }
        let (w_m2, added_w_m2) = self.add(&band, s, &mut Some(&mut notes));
        Arriving {
            band,
            w_m2,
            from_sources,
            added_w_m2,
            notes,
        }
    }
}

#[cfg(test)]
mod tests;
