//! SW1: space weathering of bare ground. On a world with no air to speak
//! of, the star's wind and micrometeorites slowly darken and redden soil
//! (nanophase iron; Hapke 2001, Pieters and Noble 2016). Each sample of bare
//! ground matures with the time it has lain open, the younger of its
//! surface age and the age of the youngest crater whose ejecta cover it, so
//! young craters stay bright against dark old ground. The sums are the
//! `sse.surface.space_weathering` and `sse.surface.weathered_reflectance`
//! blocks, held once per world and run per sample.

use crate::{Body, SurfaceEnvelope};
use serde::{Deserialize, Serialize};
use sse_core::math as m;

/// Air at the ground at least this thick stops both the wind and the
/// micrometeorites, bar (10 Pa: a few metres of gas column stop dust grains
/// tens of micrometres across; Mars' 6 mbar does). A stand-in in the fudge
/// register.
pub const AIR_STOPS_BAR: f64 = 1.0e-4;

/// A host at least this massive is a star (solar masses), so an orbit about
/// it gives the world's distance from its star; below it the host is a
/// planet and the moon's distance comes from the planet.
pub const STAR_MSUN: f64 = 0.07;

/// How a world's bare ground weathers.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Weathering {
    /// False where air stops weathering: tiles then carry no maturity.
    pub active: bool,
    /// Time to come within 1/e of full maturity here, Myr.
    pub tau_myr: f64,
    pub wind_reaches_ground: bool,
    /// The star's wind flux against 1 AU.
    pub wind_flux_ratio: f64,
    /// Mature over fresh reflectance of the same soil at 650, 550 and
    /// 450 nm: a sample's reflectance is fresh × factor^maturity.
    pub mature_factor_rgb: [f64; 3],
    pub why: Vec<String>,
    /// The two blocks in force, held for the map's samples.
    #[serde(skip)]
    laws: Laws,
}

/// The weathering blocks held for a map; a record read back from text looks
/// them up again. Never part of what two records are compared by.
#[derive(Clone, Debug, Default)]
struct Laws(Option<(sse_physics::Law, sse_physics::Law)>);

impl PartialEq for Laws {
    fn eq(&self, _: &Self) -> bool {
        true
    }
}

impl Laws {
    fn held() -> Option<Self> {
        Some(Laws(Some((
            sse_physics::law("sse.surface.space_weathering").ok()?,
            sse_physics::law("sse.surface.weathered_reflectance").ok()?,
        ))))
    }
    fn maturity(&self, open_for_s: f64, wind: f64, open: bool) -> Option<f64> {
        let x = [open_for_s, wind, if open { 1.0 } else { 0.0 }];
        match &self.0 {
            Some((l, _)) => l.run1(&x).ok(),
            None => Self::held()?.maturity(open_for_s, wind, open),
        }
    }
    fn factors(&self, maturity: f64) -> Option<[f64; 3]> {
        let mut out = [1.0; 3];
        match &self.0 {
            Some((_, l)) => l.run_into(&[maturity], &mut out).ok()?,
            None => return Self::held()?.factors(maturity),
        }
        Some(out)
    }
    /// Time (s) for ground to come within 1/e of full maturity, found by
    /// halving on the block itself, whatever its formula.
    // plumbing: halving on the block itself; the law is `sse.surface.space_weathering`.
    fn time_to_mature_s(&self, wind: f64, open: bool) -> Option<f64> {
        let want = 1.0 - m::exp(-1.0);
        let (mut lo, mut hi) = (0.0, 1.0e13);
        while self.maturity(hi, wind, open)? < want {
            lo = hi;
            hi *= 2.0;
            if hi > 1.0e30 {
                return None;
            }
        }
        for _ in 0..60 {
            let mid = 0.5 * (lo + hi);
            if self.maturity(mid, wind, open)? < want {
                lo = mid;
            } else {
                hi = mid;
            }
        }
        Some(0.5 * (lo + hi))
    }
}

impl Weathering {
    /// Maturity, 0 to 1, of ground open for `age_myr`.
    pub fn maturity(&self, age_myr: f64) -> f64 {
        if !self.active {
            return 0.0;
        }
        self.laws
            .maturity(
                age_myr * 1.0e6 * sse_core::sheet::YR_JULIAN,
                self.wind_flux_ratio,
                self.wind_reaches_ground,
            )
            .unwrap_or(0.0)
    }

    /// Reflectance factors at 650, 550 and 450 nm at a maturity.
    pub fn factors(&self, maturity: f64) -> [f64; 3] {
        self.laws.factors(maturity).unwrap_or([1.0; 3])
    }
}

/// How `b`'s bare ground weathers; None for a world with no ground.
/// `star_au` is the distance from the star (a moon's is its planet's); when
/// absent it is read from the world's climate or its own orbit about a star.
pub fn weathering(b: &Body, e: &SurfaceEnvelope, star_au: Option<f64>) -> Option<Weathering> {
    if b.deep_envelope {
        return None;
    }
    let mut why = vec![];
    let d_au = star_au.or(match &b.climate {
        crate::Climate::Star { a_au, .. } => Some(*a_au),
        crate::Climate::Fixed { .. } => b
            .orbit
            .as_ref()
            .filter(|o| o.host_msun >= STAR_MSUN)
            .map(|o| o.a_au),
    });
    let ratio = match d_au {
        Some(d) if d > 0.0 => 1.0 / (d * d),
        _ => 0.0,
    };
    let dynamo = e.core.as_ref().is_some_and(|c| c.dynamo_now);
    let open = !dynamo && ratio > 0.0;
    let active = b.pressure_bar < AIR_STOPS_BAR;
    if !active {
        why.push(format!(
            "its air ({:.3} bar at the ground) stops the star's wind and the micrometeorites, so bare ground does not weather",
            b.pressure_bar
        ));
    } else {
        why.push(if dynamo {
            "its own magnetic field holds the star's wind off the ground; micrometeorites alone weather it".to_string()
        } else if ratio > 0.0 {
            format!("with no air and no field of its own, the star's wind ({ratio:.2} times its flux at 1 AU) and micrometeorites both reach the ground")
        } else {
            "its distance from a star is not known here, so only micrometeorites are counted".to_string()
        });
    }
    let laws = Laws::held()?;
    let tau_myr = laws.time_to_mature_s(ratio, open)? / (1.0e6 * sse_core::sheet::YR_JULIAN);
    if active {
        why.push(format!("soil matures over about {tau_myr:.0} Myr (Grier et al. 2001; Pieters and Noble 2016), darkening and reddening as nanophase iron builds up (Hapke 2001): young craters and their ejecta stay bright"));
    }
    Some(Weathering {
        active,
        tau_myr,
        wind_reaches_ground: open,
        wind_flux_ratio: ratio,
        mature_factor_rgb: laws.factors(1.0)?,
        why,
        laws,
    })
}

#[cfg(test)]
mod tests {
    use crate::scenario::{fixtures, settings};

    fn of(name: &str, star_au: Option<f64>) -> Option<super::Weathering> {
        let b = fixtures()
            .into_iter()
            .find(|f| f.body.label == name)
            .expect("fixture")
            .body;
        let e = crate::envelope(&settings(), &b);
        super::weathering(&b, &e, star_au)
    }

    #[test]
    fn only_airless_ground_weathers_and_fresh_ground_is_unchanged() {
        let moon = of("Moon", Some(1.0)).expect("ground");
        assert!(moon.active && moon.wind_reaches_ground);
        assert_eq!(moon.maturity(0.0), 0.0);
        assert_eq!(moon.factors(0.0), [1.0, 1.0, 1.0]);
        // Older ground is more mature, and the wind closer in speeds it.
        assert!(moon.maturity(1000.0) > moon.maturity(100.0));
        let close = of("Moon", Some(0.4)).expect("ground");
        assert!(close.tau_myr < moon.tau_myr);
        let earth = of("Earth", Some(1.0)).expect("ground");
        assert!(!earth.active);
        assert_eq!(earth.maturity(4000.0), 0.0);
    }
}
