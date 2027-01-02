//! Places on a round world, once for every engine (26 Dec 2026; the same few
//! sums had been written out in a dozen files of the surface and weather
//! engines). Geometry only: no physics lives here, so nothing here is a
//! block.
//!
//! A place is a unit vector: x towards latitude 0, longitude 0, z towards the
//! north pole. Angles are radians unless a name or a note says degrees. Each
//! function keeps the order of sums its callers had, so moving onto it moves
//! no bit.

use crate::math as m;

/// A direction or a vector in a world's own frame.
pub type V3 = [f64; 3];

#[inline]
pub fn dot(a: V3, b: V3) -> f64 {
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}

#[inline]
pub fn cross(a: V3, b: V3) -> V3 {
    [
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0],
    ]
}

/// `a` scaled to length 1 (a zero vector stays zero).
#[inline]
pub fn unit(a: V3) -> V3 {
    let l = m::sqrt(dot(a, a)).max(1e-300);
    [a[0] / l, a[1] / l, a[2] / l]
}

/// The angle between two places. Quick, and good to about 1e-8 rad.
#[inline]
pub fn angle(a: V3, b: V3) -> f64 {
    m::acos(dot(a, b).clamp(-1.0, 1.0))
}

/// The angle between two places, exact even where they nearly touch.
#[inline]
pub fn fine_angle(a: V3, b: V3) -> f64 {
    let c = cross(a, b);
    m::atan2(m::sqrt(dot(c, c)), dot(a, b))
}

/// Latitude of a place, radians.
#[inline]
pub fn latitude(v: V3) -> f64 {
    m::asin(v[2].clamp(-1.0, 1.0))
}

/// Latitude and longitude of a place, radians.
#[inline]
pub fn lat_lon_rad(v: V3) -> (f64, f64) {
    (latitude(v), m::atan2(v[1], v[0]))
}

/// Latitude and longitude of a place, degrees.
#[inline]
pub fn lat_lon(v: V3) -> (f64, f64) {
    let (la, lo) = lat_lon_rad(v);
    (la.to_degrees(), lo.to_degrees())
}

/// The place at a latitude and longitude, radians.
#[inline]
pub fn from_lat_lon_rad(la: f64, lo: f64) -> V3 {
    [m::cos(la) * m::cos(lo), m::cos(la) * m::sin(lo), m::sin(la)]
}

/// The place at a latitude and longitude, degrees.
#[inline]
pub fn from_lat_lon(lat_deg: f64, lon_deg: f64) -> V3 {
    from_lat_lon_rad(lat_deg.to_radians(), lon_deg.to_radians())
}

/// The `k`th of `n` places spread evenly over a sphere, each a golden turn on from the last and an even step north.
pub fn even_place(k: usize, n: usize) -> V3 {
    let z = -1.0 + 2.0 * (k as f64 + 0.5) / n.max(1) as f64;
    let r = m::sqrt((1.0 - z * z).max(0.0));
    let lo = (k as f64 * 0.618_033_988_749_894_9).fract() * 2.0 * m::PI;
    [r * m::cos(lo), r * m::sin(lo), z]
}

/// East and north at a latitude and longitude, radians. Defined at the poles
/// too, where the longitude picks them.
#[inline]
pub fn east_north_rad(la: f64, lo: f64) -> (V3, V3) {
    (
        [-m::sin(lo), m::cos(lo), 0.0],
        [
            -m::sin(la) * m::cos(lo),
            -m::sin(la) * m::sin(lo),
            m::cos(la),
        ],
    )
}

/// East and north at a latitude and longitude, degrees.
#[inline]
pub fn east_north(lat_deg: f64, lon_deg: f64) -> (V3, V3) {
    east_north_rad(lat_deg.to_radians(), lon_deg.to_radians())
}

/// Two level directions at `p`, at right angles: east and north, except
/// where |z| is `near_pole` or more, where they are measured from the x axis
/// instead so that they never vanish.
#[inline]
pub fn tangents(p: V3, near_pole: f64) -> (V3, V3) {
    let up = if p[2].abs() < near_pole {
        [0.0, 0.0, 1.0]
    } else {
        [1.0, 0.0, 0.0]
    };
    let e = unit(cross(up, p));
    (e, cross(p, e))
}

/// The place `ang` radians from `p`, setting off at `az` radians from
/// `frame.0` towards `frame.1` (level directions at `p`, at right angles).
#[inline]
pub fn travel(p: V3, frame: (V3, V3), ang: f64, az: f64) -> V3 {
    let (u, w) = frame;
    let (ca, sa, cz, sz) = (m::cos(ang), m::sin(ang), m::cos(az), m::sin(az));
    [
        p[0] * ca + sa * (cz * u[0] + sz * w[0]),
        p[1] * ca + sa * (cz * u[1] + sz * w[1]),
        p[2] * ca + sa * (cz * u[2] + sz * w[2]),
    ]
}

/// The place `a` along `e` and `b` along `n` on the plane touching the world
/// at `p`, dropped back onto the sphere (`a` and `b` in world radii).
#[inline]
pub fn offset(p: V3, e: V3, n: V3, a: f64, b: f64) -> V3 {
    unit([
        p[0] + a * e[0] + b * n[0],
        p[1] + a * e[1] + b * n[1],
        p[2] + a * e[2] + b * n[2],
    ])
}

/// The cosine of the edge of a cap `ang` radians wide from its centre (a cap
/// past the far side is the whole sphere): a place is inside when its dot
/// product with the centre is at least this.
#[inline]
pub fn cap_cos(ang: f64) -> f64 {
    m::cos(ang.min(m::PI))
}

/// The share of the sphere inside such a cap.
#[inline]
pub fn cap_share(ang: f64) -> f64 {
    0.5 * (1.0 - cap_cos(ang))
}

/// The side of a square cell, where `cells` of equal area cover a sphere of
/// radius `r` (in the units of `r`).
#[inline]
pub fn cell_side(r: f64, cells: usize) -> f64 {
    m::sqrt(4.0 * m::PI * r * r / cells.max(1) as f64)
}

/// The width of the disc with area `area`.
#[inline]
pub fn disc_width(area: f64) -> f64 {
    2.0 * m::sqrt(area / m::PI)
}

/// How steep a gradient (rise over run) is, degrees.
#[inline]
pub fn slope_deg(gradient: f64) -> f64 {
    m::atan(gradient).to_degrees()
}

#[cfg(test)]
mod tests {
    use super::*;

    const PLACES: [(f64, f64); 6] = [
        (0.0, 0.0),
        (51.5, -0.1),
        (-33.9, 151.2),
        (89.999, 12.0),
        (-90.0, 0.0),
        (4.5, 137.4),
    ];

    fn near(a: V3, b: V3) -> bool {
        (0..3).all(|i| (a[i] - b[i]).abs() < 1e-14)
    }

    #[test]
    fn a_place_goes_to_a_vector_and_back() {
        assert!(near(from_lat_lon(0.0, 0.0), [1.0, 0.0, 0.0]));
        assert!(near(from_lat_lon(0.0, 90.0), [0.0, 1.0, 0.0]));
        assert!(near(from_lat_lon(90.0, 0.0), [0.0, 0.0, 1.0]));
        for (la, lo) in PLACES {
            let v = from_lat_lon(la, lo);
            assert!((dot(v, v) - 1.0).abs() < 1e-15);
            let (a, o) = lat_lon(v);
            // Latitude is read off a cosine near a pole, so to 1e-5 degrees there.
            assert!((a - la).abs() < 1e-5, "{a} {la}");
            if la.abs() < 89.0 {
                assert!((o - lo).abs() < 1e-12, "{o} {lo}");
            }
        }
    }

    #[test]
    fn frames_are_level_and_square_and_turn_the_right_way() {
        for (la, lo) in PLACES {
            let p = from_lat_lon(la, lo);
            for (e, n) in [east_north(la, lo), tangents(p, 0.9), tangents(p, 0.999_999)] {
                assert!(dot(e, p).abs() < 1e-15 && dot(n, p).abs() < 1e-15);
                assert!(dot(e, n).abs() < 1e-15);
                assert!(near(cross(p, e), n), "north is a quarter turn left of east");
            }
        }
        // Away from the poles the two ways agree.
        let (a, b) = (
            east_north(51.5, -0.1),
            tangents(from_lat_lon(51.5, -0.1), 0.9),
        );
        assert!(near(a.0, b.0) && near(a.1, b.1));
    }

    #[test]
    fn travelling_an_angle_ends_that_angle_away() {
        for (la, lo) in PLACES {
            let p = from_lat_lon(la, lo);
            let f = tangents(p, 0.9);
            for ang in [1e-6, 0.1, 1.0, 3.0] {
                let q = travel(p, f, ang, 0.7);
                assert!((fine_angle(p, q) - ang).abs() < 1e-14);
                assert!((angle(p, q) - ang).abs() < 1e-8);
            }
            let q = offset(p, f.0, f.1, 3e-3, 4e-3);
            assert!((fine_angle(p, q) - m::atan(5e-3)).abs() < 1e-14);
        }
        // North from the equator is up the latitudes; east, up the longitudes.
        let o = from_lat_lon(0.0, 0.0);
        let f = east_north(0.0, 0.0);
        assert!((lat_lon(travel(o, f, 0.5, m::PI / 2.0)).0 - 0.5f64.to_degrees()).abs() < 1e-12);
        assert!((lat_lon(travel(o, f, 0.5, 0.0)).1 - 0.5f64.to_degrees()).abs() < 1e-12);
    }

    #[test]
    fn caps_and_cells_share_out_the_sphere() {
        assert!((cap_share(m::PI / 2.0) - 0.5).abs() < 1e-15);
        assert_eq!(cap_share(9.0), 1.0);
        assert_eq!(cap_cos(9.0), -1.0);
        let s = cell_side(2.0, 600);
        assert!((s * s * 600.0 - 16.0 * m::PI).abs() < 1e-12);
        assert!((disc_width(m::PI) - 2.0).abs() < 1e-15);
        assert!((slope_deg(1.0) - 45.0).abs() < 1e-12);
        assert_eq!(unit([0.0; 3]), [0.0; 3]);
    }
}
