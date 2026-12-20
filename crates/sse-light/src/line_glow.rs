//! One glowing-gas rule (one render engine design section 15, UR2b): thin
//! gas excited by something, giving the energy back at a few exact colours.
//! What does the exciting is the caller's: particles from a star's wind
//! falling into air (an aurora, `sse-field` `glow`), a hot star's
//! ultraviolet (a nebula or a star-forming knot, `sse-nebula`, the galaxy's
//! rings), the ultraviolet between galaxies (the web's hydrogen, later).
//! Each works out the power in each of the light table's lines; this block
//! is the one place those lines become what the eye and a screen get: each
//! line's colour, its power as the eye weighs it, and the colour of the mix.
//! Every view draws the result by the one Light mechanism, so an aurora, a
//! nebula and a galaxy's pink knots differ by their inputs, never by a
//! renderer's own colour sum.

use crate::colour::{colour_of_lines, response, Colour};
use crate::table::{Eye, LightTable};
use serde::{Deserialize, Serialize};

/// One line of a glow, ready to draw.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct GlowLine {
    /// The light table's line id.
    pub line: String,
    pub wavelength_m: f64,
    /// Power in the line, W (the caller's units of power, if not watts).
    pub power_w: f64,
    /// The power as the eye weighs it (CIE ȳ at the line), W: times 683 is
    /// lumens. Zero for a line the eye cannot see.
    pub seen_w: f64,
    /// The line's colour, linear sRGB of unit luminance (Y = 1), negative
    /// channels clipped: so `seen_w × rgb_linear` is the line's light on a
    /// screen. Black for a line the eye cannot see.
    pub rgb_linear: [f64; 3],
    /// True when a channel was clipped: a screen cannot show the line's own
    /// colour, only the nearest it can (every pure line lies outside).
    pub clipped: bool,
}

/// A glow: its lines and what they make together.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct LineGlow {
    pub lines: Vec<GlowLine>,
    /// All the lines' power, W.
    pub power_w: f64,
    /// All the lines as the eye weighs them, W (× 683 lumens).
    pub seen_w: f64,
    /// The mix to the eye; absent when no line is in the eye's range.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub colour: Option<Colour>,
}

/// The middle row of a 3×3 matrix's inverse: the weights that give
/// luminance Y from linear sRGB, for the XYZ-to-sRGB matrix `a`.
pub fn luminance_row(a: &[[f64; 3]; 3]) -> [f64; 3] {
    let det = a[0][0] * (a[1][1] * a[2][2] - a[1][2] * a[2][1])
        - a[0][1] * (a[1][0] * a[2][2] - a[1][2] * a[2][0])
        + a[0][2] * (a[1][0] * a[2][1] - a[1][1] * a[2][0]);
    [
        (a[1][2] * a[2][0] - a[1][0] * a[2][2]) / det,
        (a[0][0] * a[2][2] - a[0][2] * a[2][0]) / det,
        (a[0][2] * a[1][0] - a[0][0] * a[1][2]) / det,
    ]
}

/// One line's colour, linear sRGB of unit luminance with clipping, and its
/// eye weight ȳ; None outside the eye's range or where ȳ is nothing.
pub fn line_colour(eye: &Eye, lambda_m: f64) -> Result<Option<([f64; 3], bool, f64)>, String> {
    let nm = lambda_m * 1e9;
    if nm < eye.from_nm || nm > eye.to_nm {
        return Ok(None);
    }
    let xyz = response(eye, lambda_m)?;
    if xyz[1] <= 0.0 || xyz[1].is_nan() {
        return Ok(None);
    }
    let mut rgb = [0.0; 3];
    for (k, row) in eye.xyz_to_linear_srgb.iter().enumerate() {
        rgb[k] = (row[0] * xyz[0] + row[1] * xyz[1] + row[2] * xyz[2]) / xyz[1];
    }
    let clipped = rgb.iter().any(|v| *v < 0.0);
    for v in &mut rgb {
        *v = v.max(0.0);
    }
    // Back to unit luminance after clipping: Y of the clipped colour,
    // through the inverse of the eye's own XYZ-to-sRGB matrix.
    let y = luminance_row(&eye.xyz_to_linear_srgb)
        .iter()
        .zip(&rgb)
        .map(|(a, b)| a * b)
        .sum::<f64>();
    if y > 0.0 {
        for v in &mut rgb {
            *v /= y;
        }
    }
    Ok(Some((rgb, clipped, xyz[1])))
}

/// The glow of lines given as (light table id, power): each line's colour
/// and seen power, and the mix. A line the table does not know is refused;
/// one the eye cannot see is kept with no seen power.
pub fn line_glow(table: &LightTable, lines: &[(&str, f64)]) -> Result<LineGlow, String> {
    let eye = table.eye.as_ref().ok_or("the light table has no eye")?;
    let mut out: Vec<GlowLine> = Vec::new();
    for (id, p) in lines {
        if !(p.is_finite() && *p >= 0.0) {
            return Err(format!("line {id}: power must be zero or more, got {p}"));
        }
        let def = table
            .line(id)
            .ok_or_else(|| format!("the light table has no line {id}"))?;
        let (rgb, clipped, ybar) = line_colour(eye, def.at_m)?.unwrap_or(([0.0; 3], false, 0.0));
        if let Some(g) = out.iter_mut().find(|g| g.line == *id) {
            g.power_w += p;
            g.seen_w = g.power_w * ybar;
            continue;
        }
        out.push(GlowLine {
            line: def.id.clone(),
            wavelength_m: def.at_m,
            power_w: *p,
            seen_w: p * ybar,
            rgb_linear: rgb,
            clipped,
        });
    }
    let power_w = out.iter().map(|g| g.power_w).sum();
    let seen_w = out.iter().map(|g| g.seen_w).sum();
    let mix: Vec<(f64, f64)> = out.iter().map(|g| (g.wavelength_m, g.power_w)).collect();
    let c = colour_of_lines(eye, &mix)?;
    let colour = (c.xyz.iter().sum::<f64>() > 0.0).then_some(c);
    Ok(LineGlow {
        lines: out,
        power_w,
        seen_w,
        colour,
    })
}
