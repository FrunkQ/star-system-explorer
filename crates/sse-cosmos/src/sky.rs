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

use crate::stars::{StarSystem, Stars, KMS_PC_MYR};
use serde::{Deserialize, Serialize};
use sse_core::math as m;

/// The sky draw's settings (`provides.other.cosmology.sky`).
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
#[serde(default)]
pub struct SkyParams {
    /// Gas column (hydrogen and helium) per magnitude of V extinction at
    /// solar metallicity, solar masses per pc². From N_H / A_V = 2.21e21
    /// cm⁻² mag⁻¹ (Güver and Özel 2009, doi:10.1111/j.1365-2966.2009.15598.x)
    /// with helium (a mass factor of 1.36).
    pub gas_per_av_msun_pc2: f64,
    /// Steps along a sight line for its dust column.
    pub dust_steps: u32,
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
    /// (GZ12: the universe's home halo), and the radius inside which a web
    /// halo is taken to be part of our own (fudge F37).
    pub galaxy_reach_mpc: f64,
    pub home_exclusion_mpc: f64,
    /// Y4 part 2: our galaxy's satellites.
    pub satellites: SatelliteParams,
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
            max_radius_pc: 4000.0,
            top_lsun: 1.0e6,
            radius_margin_mag: 0.5,
            galaxy_reach_mpc: 12.0,
            home_exclusion_mpc: 0.3,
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
        let n = sky.dust_steps.max(1);
        let ds = len / n as f64;
        let mut col = 0.0;
        for i in 0..n {
            let f = (i as f64 + 0.5) / n as f64;
            let p = [from[0] + f * d[0], from[1] + f * d[1], from[2] + f * d[2]];
            let (gas, feh) = self.env.gas_pc3(self.place(p, t_myr));
            col += gas * m::pow(10.0, feh) * ds;
        }
        col / sky.gas_per_av_msun_pc2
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

    /// The walk's centre: where the stars round the observer at `t_myr`
    /// were drawn, in grid coordinates (pc). A frame's stars are drawn at its
    /// start, each in its cell, then go round on their own orbits, which near
    /// the observer turn with the disc's rotation curve there, not with the
    /// grid (`cell_rotation_kms_kpc` is a fixed convention). So the observer
    /// is carried back to the frame's start on the local standard of rest's
    /// circle and read in the grid then. Before LG2 the observer's own place
    /// was read in the grid of the frame's start, which left the walk behind
    /// it by the disc's whole turn since the frame began (about 22 pc at the
    /// Sun's radius by a frame's end): a 5 pc read late in a frame found 2 of
    /// its 63 nearest stars.
    pub fn walk_centre(&self, observer: [f64; 3], t_myr: f64) -> [f64; 3] {
        let t0 = self.frame_of(t_myr) as f64 * self.params.frame_myr;
        let r = m::hypot(observer[0], observer[1]);
        let back = if r > 0.0 {
            let (v_c, _) = self.env.circular(r / 1000.0);
            -(v_c * KMS_PC_MYR / r) * (t_myr - t0)
        } else {
            0.0
        };
        let (c, s) = (m::cos(back), m::sin(back));
        let o = [
            observer[0] * c - observer[1] * s,
            observer[0] * s + observer[1] * c,
            observer[2],
        ];
        self.to_grid(o, t0)
    }

    /// How far a star may have strayed from the local standard of rest since
    /// its frame opened (pc): the old disc's dispersion (`sigma_r_10` and
    /// `sigma_z_10` together) for the time since. A walk widens by this, so
    /// a star drawn just outside a reach and carried into it is found; a
    /// faster one (a halo star, a few in a hundred) can still be missed late
    /// in a frame, a soft edge of the frame convention.
    pub fn walk_drift_pc(&self, t_myr: f64) -> f64 {
        let t0 = self.frame_of(t_myr) as f64 * self.params.frame_myr;
        m::hypot(self.params.sigma_r_10, self.params.sigma_z_10) * KMS_PC_MYR * (t_myr - t0)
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
        let drift = self.walk_drift_pc(t_myr);
        let mut out = vec![];
        let mut per = vec![];
        for (class, r) in radii_pc.iter().enumerate() {
            let before = out.len();
            let r = if *r > 0.0 { *r + drift } else { *r };
            for w in &walks {
                for (cell, _) in w.cells_within_part(class, centre, r, part)? {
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
