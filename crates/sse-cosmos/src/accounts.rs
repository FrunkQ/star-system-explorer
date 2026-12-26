//! The matter of one patch of the web, on the engine's books (GW1; design
//! SSE4-galaxies-fed-by-the-web, section 5): level rows `halo` and
//! `progenitor` in `packs/base-cosmos/levels.json`.
//!
//! A patch opens with all its matter loose, for a patch is a volume of
//! starting places, so none crosses its faces. Haloes gather it, loose or as
//! smaller haloes that gathered it first, and every handover is one dated
//! line. So the patch holds the same to the last unit at any date, whatever
//! its galaxies did. Shortcut: a halo draws only on its own patch, even near
//! its face (fudge GW1b).

use crate::assembly::{tree, Level, Tree};
use crate::cosmology::Cosmology;
use crate::haloes::{Cell, Halo, Haloes};
use sse_core::math as m;
use sse_core::Address;
use sse_resolve::books::{Account, Books, Counter, Transfer};

/// The one stock: all matter, dark and gas.
pub const MATTER: &str = "matter";
/// What one unit of it stands for, solar masses.
pub const UNIT_MSUN: f64 = 1.0e4;
/// A patch's matter in no halo yet.
pub const LOOSE: &str = "loose";
/// The first date loose matter is counted in from, and the steps in
/// ln(1 + z) after it.
const FIRST_Z: f64 = 20.0;
const STEPS: u32 = 60;

fn units(msun: f64) -> i64 {
    m::round(msun / UNIT_MSUN) as i64
}

/// A redshift as whole seconds from the start.
pub fn at_s(c: &Cosmology, z: f64) -> i64 {
    let gyr = c.time_of_scale(1.0 / (1.0 + z));
    m::round(gyr * 1.0e9 * sse_core::quantity::consts::JULIAN_YEAR) as i64
}

/// Every handover of matter in a patch, from the start to today.
// plumbing: writes the mass lines and the trees out as transfers.
pub fn of_cell(hs: &Haloes, cell: &Cell) -> Result<Books, String> {
    let patch: Address = cell.address.parse().map_err(|e| format!("{e:?}"))?;
    let loose = Account::new(&patch, LOOSE);
    let mut books = Books::new();
    let all = units(cell.mass);
    books.open(loose.clone(), [(MATTER.to_string(), all)].into())?;
    for h in &cell.haloes {
        let t = tree(hs.cosmo, hs.seed, h, 0.0, &hs.params.assembly, Level::Chart)?;
        gather(hs.cosmo, &mut books, &loose, h, &t)?;
    }
    Ok(books)
}

/// One halo's intake: what fell in as haloes, and the rest loose, as it grew.
// plumbing: as `of_cell`.
fn gather(
    c: &Cosmology,
    books: &mut Books,
    patch: &Account,
    h: &Halo,
    t: &Tree,
) -> Result<(), String> {
    let account = |a: &str| -> Result<Account, String> {
        let a: Address = a.parse().map_err(|e| format!("{e:?}"))?;
        Ok(Account::new(&a, ""))
    };
    let halo = account(&h.address)?;
    let mut post = |flow: &str, from: &Account, to: &Account, z: f64, n: i64| {
        books.post(Transfer {
            at_s: at_s(c, z),
            flow: flow.into(),
            from: from.clone(),
            to: to.clone(),
            amounts: [(MATTER.to_string(), n)].into(),
        })
    };
    let mut rest = units(h.mass);
    for p in &t.progenitors {
        let n = units(p.mass_at_infall_msun);
        let from = account(&p.address)?;
        post("gather", patch, &from, p.z_infall, n)?;
        post("arrive", &from, &halo, p.z_infall, n)?;
        rest -= n;
    }
    let mut count = Counter::new(1.0);
    let mut had = 0.0;
    for k in (0..=STEPS).rev() {
        let u = m::ln(1.0 + FIRST_Z) * f64::from(k) / f64::from(STEPS);
        let z = m::exp(u) - 1.0;
        let share = h.mass_at(z) / h.mass;
        post(
            "loose",
            patch,
            &halo,
            z,
            count.count((share - had) * rest as f64),
        )?;
        had = share;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::haloes::HaloParams;
    use sse_core::Seed;
    use sse_resolve::harness::two_ends;
    use sse_resolve::Levels;

    fn rows() -> Levels {
        Levels::load(
            &[sse_builtin::text("packs/base-cosmos/levels.json")],
            &|_| true,
        )
        .unwrap()
    }

    /// The harness's closure and two ends, on the busiest patch of a block:
    /// to the unit, at every date, not only today.
    #[test]
    fn a_patch_never_gains_or_loses_matter() {
        let (c, w) = crate::g3_tests::world();
        let hs = Haloes {
            cosmo: &c,
            web: &w,
            params: HaloParams::default(),
            seed: Seed::from_text("gw1"),
            universe: Address::universe("gw1").unwrap(),
        };
        let cell = (0..8)
            .map(|x| hs.cell([x, 0, 0]))
            .max_by(|a, b| (a.halo_mass / a.mass).total_cmp(&(b.halo_mass / b.mass)))
            .unwrap();
        assert!(cell.haloes.len() > 5 && cell.halo_mass > 0.05 * cell.mass);
        let books = of_cell(&hs, &cell).unwrap();
        two_ends(&rows(), &books).unwrap();
        let patch: Address = cell.address.parse().unwrap();
        for z in [30.0, 8.0, 3.0, 1.0, 0.3, 0.0] {
            let all = books.under(&patch, at_s(&c, z));
            assert_eq!(all[MATTER], i128::from(units(cell.mass)), "z {z}");
        }
        // Each halo ends with exactly the catalogue's mass, and nothing is
        // left standing with one it swallowed.
        let now = at_s(&c, 0.0);
        let mut held = 0;
        for h in &cell.haloes {
            let a = Account::new(&h.address.parse().unwrap(), "");
            assert_eq!(books.balance(&a, MATTER, now), i128::from(units(h.mass)));
            held += units(h.mass);
        }
        let left = books.balance(&Account::new(&patch, LOOSE), MATTER, now);
        assert_eq!(left, i128::from(units(cell.mass) - held));
        assert!(left >= 0);
    }

    /// The harness's third check for both rows: a halo and what fell into it
    /// are the same whichever patch was looked at first.
    #[test]
    fn haloes_and_what_fell_in_do_not_depend_on_the_order_of_looking() {
        let (c, w) = crate::g3_tests::world();
        let hs = Haloes {
            cosmo: &c,
            web: &w,
            params: HaloParams::default(),
            seed: Seed::from_text("gw1"),
            universe: Address::universe("gw1").unwrap(),
        };
        let patch_of = |a: &Address| crate::home::cell_of(&a.to_string()).unwrap();
        let mut keys: Vec<Address> = vec![];
        for x in 0..3 {
            let cell = hs.cell([x, 0, 0]);
            for h in cell.haloes.iter().take(3) {
                keys.push(h.address.parse().unwrap());
                let t = tree(&c, hs.seed, h, 0.0, &hs.params.assembly, Level::Chart).unwrap();
                let fell = t.progenitors.iter().take(2);
                keys.extend(fell.map(|p| p.address.parse::<Address>().unwrap()));
            }
        }
        assert!(keys.len() > 12, "{}", keys.len());
        let mut seen = 0;
        sse_resolve::harness::order_free(&keys, |a| {
            let books = of_cell(&hs, &hs.cell(patch_of(a)))?;
            let level = if a.to_string().contains("/prog:") {
                "progenitor"
            } else {
                "halo"
            };
            let mut t = sse_resolve::Thing::stub(a.clone(), level, 1);
            let now = at_s(&c, 0.0);
            // All that ever came to it, whether or not it still stands.
            let came: i64 = books
                .transfers()
                .filter(|p| p.to.at == *a && p.at_s <= now)
                .map(|p| p.amounts[MATTER])
                .sum();
            t.claims.insert(MATTER.into(), came);
            seen += 1;
            Ok(t)
        })
        .unwrap();
        assert_eq!(seen, 3 * keys.len());
    }
}
