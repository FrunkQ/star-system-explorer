//! The one line glow block (UR2b): lines to colours and eye-weighted power.

use crate::line_glow::line_glow;
use crate::table::LightTable;

#[test]
fn hydrogen_lines_glow_red_and_weigh_as_the_eye_does() {
    let t = LightTable::base();
    let g = line_glow(&t, &[("ha", 2.0), ("hb", 2.0 / 2.86)]).unwrap();
    assert_eq!(g.lines.len(), 2);
    let ha = &g.lines[0];
    // H-alpha sits far down the eye's curve: ȳ(656 nm) is about 0.07 to 0.09.
    let k = ha.seen_w / ha.power_w;
    assert!(k > 0.05 && k < 0.11, "ȳ(Hα) {k}");
    // Its colour is red with unit luminance.
    assert!(ha.rgb_linear[0] > ha.rgb_linear[1] && ha.rgb_linear[0] > ha.rgb_linear[2]);
    let y = 0.2126 * ha.rgb_linear[0] + 0.7152 * ha.rgb_linear[1] + 0.0722 * ha.rgb_linear[2];
    assert!((y - 1.0).abs() < 0.02, "unit luminance {y}");
    assert!(ha.clipped);
    // The totals are the lines' sums, and the mix is red.
    assert!((g.power_w - (2.0 + 2.0 / 2.86)).abs() < 1e-12);
    assert!((g.seen_w - g.lines.iter().map(|l| l.seen_w).sum::<f64>()).abs() < 1e-15);
    let c = g.colour.unwrap();
    assert_eq!(c.linear_srgb[0], 1.0);
}

#[test]
fn the_same_line_twice_adds_and_unseen_lines_carry_no_light() {
    let t = LightTable::base();
    let one = line_glow(&t, &[("oiii", 3.0)]).unwrap();
    let two = line_glow(&t, &[("oiii", 1.0), ("oiii", 2.0)]).unwrap();
    assert_eq!(two.lines.len(), 1);
    assert!((two.lines[0].seen_w - one.lines[0].seen_w).abs() < 1e-12);
    // Lyman-alpha (121.6 nm) is power the eye never sees.
    if t.line("lya").is_some() {
        let uv = line_glow(&t, &[("lya", 5.0)]).unwrap();
        assert_eq!(uv.seen_w, 0.0);
        assert!(uv.colour.is_none());
    }
    assert!(line_glow(&t, &[("no-such-line", 1.0)]).is_err());
    assert!(line_glow(&t, &[("ha", -1.0)]).is_err());
}
