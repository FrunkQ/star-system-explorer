//! Y2: which stars a sky draw fetches (night sky design section 4.3).
//!
//! For an observer at a place and time, each luminosity class has a
//! visibility radius: the distance at which its brightest member reaches the
//! limiting magnitude. The count tree (Y1) is walked inside that radius, so
//! the cost follows the stars found, not the volume. The kernel turns each
//! kept star into band magnitudes through dust (`sse_light::photometry`) and
//! keeps those at or above the limit.
//!
//! The radius here uses no dust, so it is an upper bound: dust only ever
//! dims, and every star inside is checked one by one with its own sight
//! line. It is capped at `SkyParams::max_radius_pc` (fudge F35).
//!
//! Dust: A_V along a sight line is the gas column met on the way, from the
//! galaxy envelope (`Local::gas_pc3`), over the gas column that gives one
//! magnitude, scaled by the gas's metallicity (dust follows metals).

use crate::patch::KMS_PC_MYR;
use crate::stars::{StarSystem, Stars};
use serde::{Deserialize, Serialize};
use sse_core::math as m;
use sse_core::order::Order as _;
use sse_core::{Draws, Stream};

/// The sky draw's settings (`provides.other.cosmology.sky`).
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
#[serde(default)]
pub struct SkyParams {
    /// Gas column (hydrogen and helium) per magnitude of V extinction at
    /// solar metallicity, solar masses per pc². From N_H / A_V = 2.21e21
    /// cm⁻² mag⁻¹ (Güver and Özel 2009, doi:10.1111/j.1365-2966.2009.15598.x)
    /// with helium (a mass factor of 1.36).
    pub gas_per_av_msun_pc2: f64,
    /// Steps along a sight line for its dust column: a step is
    /// `dust_step_pc` long near the start and grows to 1/`dust_steps` of the
    /// distance travelled, so the steps are fixed by the start and the
    /// direction alone (a farther star on the same line reads the same gas).
    pub dust_steps: u32,
    /// Shortest step along a sight line, pc.
    pub dust_step_pc: f64,
    /// Farthest a class is walked, pc (fudge F35).
    pub max_radius_pc: f64,
    /// Luminosity of the brightest class's brightest member, L☉ (the top
    /// class has no upper edge).
    pub top_lsun: f64,
    /// Margin added to the limit when choosing radii, magnitudes, so a star
    /// whose band correction is a little brighter than the bound still
    /// falls inside.
    pub radius_margin_mag: f64,
    /// Y4: how far other galaxies are looked for from our own halo's place
    /// (GZ12: the universe's home halo).
    pub galaxy_reach_mpc: f64,
    /// F17: the kinds of cloud the dust sits in. The gas gives a sight
    /// line's mean extinction; the clouds decide how it falls, as a keyed
    /// whole number of clouds of each kind, so most short sight lines are
    /// clear and a few cross a cloud. Empty spreads the dust as a smooth fog.
    pub clouds: Vec<CloudKind>,
    /// Y4 part 2: our galaxy's satellites.
    pub satellites: SatelliteParams,
}

/// One kind of interstellar cloud (Spitzer 1968, "Diffuse Matter in Space",
/// ch. 4; from Blaauw 1952's counts of Ca II velocity components): its V
/// extinction, how many a sight line meets per kpc in the plane, and its
/// radius. Only the shares `a_v * per_kpc` between kinds and each kind's
/// `a_v` steer the draw; the mean itself is the gas's.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct CloudKind {
    pub a_v: f64,
    pub per_kpc: f64,
    pub radius_pc: f64,
}

/// Spitzer's "standard" clouds (A_V 0.2, 8 to 12 per kpc, radius about 7 pc)
/// and "large" clouds (A_V 1, under 1 per kpc, radius about 15 pc).
pub fn spitzer_clouds() -> Vec<CloudKind> {
    vec![
        CloudKind {
            a_v: 0.2,
            per_kpc: 10.0,
            radius_pc: 7.0,
        },
        CloudKind {
            a_v: 1.0,
            per_kpc: 0.8,
            radius_pc: 15.0,
        },
    ]
}

/// What acts on our galaxy's satellites after they fall in (GH2, design
/// 7.3). The subhaloes themselves come from the host's assembly tree
/// (`assembly::tree`, GH1).
#[derive(Clone, PartialEq, Debug, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct SatelliteParams {
    /// Orbits and the four processes (`infall`).
    pub orbits: crate::infall::OrbitParams,
    /// How the host answers what its tree brings (GH3, `feed`).
    pub responses: crate::feed::ResponseParams,
    /// The shapes of what they leave behind (GH4, `remains`).
    pub remains: crate::remains::RemainsParams,
}

impl Default for SkyParams {
    fn default() -> Self {
        SkyParams {
            gas_per_av_msun_pc2: 21.0,
            dust_steps: 24,
            dust_step_pc: 20.0,
            max_radius_pc: 4000.0,
            top_lsun: 1.0e6,
            radius_margin_mag: 0.5,
            galaxy_reach_mpc: 12.0,
            clouds: spitzer_clouds(),
            satellites: SatelliteParams::default(),
        }
    }
}

/// One star a walk found, before its photometry.
#[derive(Clone, Debug)]
pub struct Found {
    pub system: StarSystem,
    pub class: usize,
}

impl Stars<'_> {
    /// The brightest luminosity a class can hold, L☉.
    pub fn class_top_lsun(&self, class: usize, sky: &SkyParams) -> f64 {
        self.params
            .class_edges_lsun
            .get(class)
            .copied()
            .unwrap_or(sky.top_lsun)
    }

    /// Grid coordinates (co-rotating, pc) of a galactic position at a time.
    pub fn to_grid(&self, xyz: [f64; 3], t_myr: f64) -> [f64; 3] {
        // from_grid rotates by the grid angle; undo it.
        let back = self.from_grid([xyz[0], -xyz[1], xyz[2]], t_myr);
        [back[0], -back[1], xyz[2]]
    }

    /// V extinction along a straight line between two galactic positions
    /// (pc) at a time, magnitudes.
    pub fn dust_av(&self, from: [f64; 3], to: [f64; 3], t_myr: f64, sky: &SkyParams) -> f64 {
        let d = [to[0] - from[0], to[1] - from[1], to[2] - from[2]];
        let len = m::sqrt(d[0] * d[0] + d[1] * d[1] + d[2] * d[2]);
        if len <= 0.0 {
            return 0.0;
        }
        let u = [d[0] / len, d[1] / len, d[2] / len];
        let at = |s: f64| [from[0] + s * u[0], from[1] + s * u[1], from[2] + s * u[2]];
        // The gas's dust per pc along the line, in steps laid from the start
        // whatever the end: each step reads the gas at its own middle, the
        // last is cut at the end. A nearer star on the same line reads a
        // prefix of a farther one's steps.
        let n = sky.dust_steps.max(1) as f64;
        let h0 = if sky.dust_step_pc > 0.0 {
            sky.dust_step_pc
        } else {
            len / n
        };
        let mut steps: Vec<(f64, f64, f64)> = Vec::new();
        let mut s0 = 0.0;
        while s0 < len {
            let s1 = s0 + h0.max(s0 / n);
            let (gas, feh) = self.env.gas_pc3(self.place(at(0.5 * (s0 + s1)), t_myr));
            steps.push((
                s0,
                s1.min(len),
                gas * m::pow(10.0, feh) / sky.gas_per_av_msun_pc2,
            ));
            s0 = s1;
        }
        let mean: f64 = steps.iter().map(|(a, b, k)| (b - a) * k).sum();
        let total: f64 = sky.clouds.iter().map(|c| c.a_v * c.per_kpc).sum();
        if total.is_nan() || total <= 0.0 || mean <= 0.0 {
            return mean;
        }
        // F17: the dust sits in clouds. Each kind takes its share of the
        // mean as an expected number of its clouds; the line crosses a
        // keyed whole number of them in each cloud-sized cell of space it
        // passes, so lines through the same cell meet the same clouds and
        // the mean over many lines is the gas's. Each cell's expected
        // number is the dust over the line's exact chord through it, so a
        // farther star on the same line (a longer chord in its last cell,
        // more cells) is never less dimmed (Poisson's inverse grows with
        // its mean for one unit).
        let draws = Draws::new(
            self.seed,
            self.galaxy.clone(),
            Stream::new("cosmos.sky.clouds.v1").expect("stream"),
        );
        let mut a_v = 0.0;
        for (kind, c) in sky.clouds.iter().enumerate() {
            if [c.a_v, c.per_kpc, c.radius_pc]
                .iter()
                .any(|v| v.is_nan() || *v <= 0.0)
            {
                continue;
            }
            let share = c.a_v * c.per_kpc / total;
            let size = 2.0 * c.radius_pc;
            let count = |key: [i64; 3], lambda: f64| {
                // 20 bits an axis and the kind above them (`poisson`
                // reads draw 2i, so the index stays below 2^63).
                let w = |v: i64| ((v + (1 << 19)) as u64) & 0xf_ffff;
                let i = w(key[0]) | (w(key[1]) << 20) | (w(key[2]) << 40) | ((kind as u64) << 60);
                crate::haloes::poisson(&draws, i, lambda) as f64 * c.a_v
            };
            // Where the line crosses a cell face, and where a step ends.
            let mut cuts: Vec<f64> = steps.iter().map(|st| st.1).collect();
            for j in 0..3 {
                if u[j] == 0.0 {
                    continue;
                }
                let k0 = m::floor(from[j] / size) as i64;
                let k1 = m::floor((from[j] + len * u[j]) / size) as i64;
                let (lo, hi) = (k0.min(k1), k0.max(k1));
                for k in (lo + 1)..=hi {
                    let s = (k as f64 * size - from[j]) / u[j];
                    if s > 0.0 && s < len {
                        cuts.push(s);
                    }
                }
            }
            cuts.order_by(f64::total_cmp);
            let mut run: Option<([i64; 3], f64)> = None;
            let (mut s0, mut i) = (0.0, 0);
            for s1 in cuts {
                if s1 <= s0 {
                    continue;
                }
                while steps[i].1 < s1 && i + 1 < steps.len() {
                    i += 1;
                }
                let key = at(0.5 * (s0 + s1)).map(|x| m::floor(x / size) as i64);
                let lambda = share * (s1 - s0) * steps[i].2 / c.a_v;
                run = match run {
                    Some((k, l)) if k == key => Some((k, l + lambda)),
                    Some((k, l)) => {
                        a_v += count(k, l);
                        Some((key, lambda))
                    }
                    None => Some((key, lambda)),
                };
                s0 = s1;
            }
            if let Some((k, l)) = run {
                a_v += count(k, l);
            }
        }
        a_v
    }

    /// The envelope's place for a galactic position (pc) at a time (Myr).
    pub fn place(&self, xyz: [f64; 3], t_myr: f64) -> crate::envelope::Place {
        crate::envelope::Place {
            r_kpc: m::sqrt(xyz[0] * xyz[0] + xyz[1] * xyz[1]) / 1000.0,
            phi: m::atan2(xyz[1], xyz[0]),
            z_pc: xyz[2],
            t_gyr: t_myr / 1000.0,
        }
    }

    /// Every fill star within its class's radius of a galactic position in
    /// the frame holding `t_myr`, through the count tree: `radii_pc[c]` is
    /// class c's radius. One walk serves every class, so the envelope reads
    /// and class shares are made once. Returns the stars, each class's
    /// count, and the walk's envelope reads.
    pub fn sky_walk(
        &self,
        radii_pc: &[f64],
        observer: [f64; 3],
        t_myr: f64,
    ) -> Result<(Vec<Found>, Vec<usize>, usize), String> {
        self.sky_walk_part(radii_pc, observer, t_myr, None)
    }

    /// The walk's centre (grid pc) at `t_myr`: where the stars now round the
    /// observer were laid as their frame began. They have gone round with the
    /// disc since, at the galaxy's own speed there, while the grid turns at
    /// one rate everywhere: a frame's turning is some 20 pc at the Sun's
    /// radius, and the two part by several.
    // plumbing: turns a place back by a speed over a radius times a time.
    pub fn walk_centre(&self, observer: [f64; 3], t_myr: f64) -> [f64; 3] {
        let [x, y, z] = observer;
        let (t0, since) = self.laid(t_myr);
        let r = m::hypot(x, y);
        let back = if r > 0.0 {
            self.env.circular(r / 1000.0).0 * KMS_PC_MYR / r * since
        } else {
            0.0
        };
        let (c, s) = (m::cos(back), m::sin(back));
        self.to_grid([x * c + y * s, y * c - x * s, z], t0)
    }

    /// Which octant round a walk's centre (grid pc) a cell's centre lies in:
    /// bit 0 set when its x is at or past the centre's, bit 1 for y, bit 2
    /// for z. A sky read in eight parts (`sky_walk_part`) gives each cell,
    /// and so each star, to exactly one part.
    pub fn octant_of(&self, cell: [i64; 3], centre: [f64; 3]) -> u8 {
        let c = self.params.cell_pc;
        (0..3).fold(0, |o, k| {
            if (cell[k] as f64 + 0.5) * c >= centre[k] {
                o | (1 << k)
            } else {
                o
            }
        })
    }

    /// `sky_walk` kept to one octant round the observer (`octant_of`) when
    /// `part` is given, so a long sky read can be asked in eight short
    /// ones that together find exactly the stars one walk finds.
    pub fn sky_walk_part(
        &self,
        radii_pc: &[f64],
        observer: [f64; 3],
        t_myr: f64,
        part: Option<u8>,
    ) -> Result<(Vec<Found>, Vec<usize>, usize), String> {
        let frame = self.frame_of(t_myr);
        let mut walks = vec![crate::star_tree::TreeWalk::new(self, frame)];
        // GH4: the stellar halo's stars, from the remains, with their own tree.
        if self.params.key_version >= 2 && self.has_remains() {
            walks.push(crate::star_tree::TreeWalk::remains(self, frame));
        }
        let centre = self.walk_centre(observer, t_myr);
        let mut out = vec![];
        let mut per = vec![];
        for (class, r) in radii_pc.iter().enumerate() {
            let before = out.len();
            for w in &walks {
                for (cell, _) in w.cells_within_part(class, centre, *r, part)? {
                    for s in w.draw(cell, Some(class))? {
                        out.push(Found { system: s, class });
                    }
                }
            }
            per.push(out.len() - before);
        }
        Ok((out, per, walks.iter().map(|w| w.reads()).sum()))
    }
}
