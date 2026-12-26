//! The one test harness every level runs (R0; conserved chain standing
//! rule): closure of the stock, indifference to the order of looking, and
//! two ends to every flow. Each level adds one test that calls all three.

use crate::books::{Amounts, Books};
use crate::level::{Level, Levels, Stock};
use crate::thing::Thing;
use sse_core::Address;
use std::collections::BTreeMap;

/// Children's claims against the parent's stock. Exact for `budgets`;
/// within the row's tolerance for `expected` (returns the worst ratio);
/// `none` has nothing to close and returns 1.
pub fn closure(level: &Level, stock: &Amounts, children: &[Thing]) -> Result<f64, String> {
    let (ids, tol) = match &level.stock {
        Stock::Budgets { ids, .. } => (ids, 0.0),
        Stock::Expected { ids, tolerance, .. } => (ids, *tolerance),
        Stock::None { .. } => {
            if let Some(t) = children.iter().find(|t| !t.claims.is_empty()) {
                return Err(format!(
                    "level {}: {} claims stock on a level with none",
                    level.id, t.address
                ));
            }
            return Ok(1.0);
        }
    };
    let mut worst: f64 = 1.0;
    for id in ids {
        let have = *stock
            .get(id)
            .ok_or_else(|| format!("level {}: parent has no stock {id}", level.id))?;
        let sum: i128 = children
            .iter()
            .map(|t| *t.claims.get(id).unwrap_or(&0) as i128)
            .sum();
        if tol == 0.0 {
            if sum != have as i128 {
                return Err(format!(
                    "level {}: stock {id} holds {have}, children claim {sum}",
                    level.id
                ));
            }
            continue;
        }
        let ratio = if have == 0 {
            1.0
        } else {
            sum as f64 / have as f64
        };
        if (ratio - 1.0).abs() > tol {
            return Err(format!(
                "level {}: stock {id} closes to {ratio}, outside {tol}",
                level.id
            ));
        }
        if (ratio - 1.0).abs() > (worst - 1.0).abs() {
            worst = ratio;
        }
    }
    Ok(worst)
}

/// The same address gives the same Thing whatever was looked at first:
/// `make` runs over `keys` forwards, backwards and each key twice, and
/// every answer must match. `make` must be the level's real path (it may
/// hold caches; the harness is there to catch one leaking order).
pub fn order_free(
    keys: &[Address],
    mut make: impl FnMut(&Address) -> Result<Thing, String>,
) -> Result<(), String> {
    let mut first = BTreeMap::new();
    for k in keys {
        first.insert(k.clone(), make(k)?);
    }
    for k in keys.iter().rev().chain(keys.iter()) {
        let t = make(k)?;
        if first.get(k) != Some(&t) {
            return Err(format!(
                "{k}: a different answer after looking elsewhere first"
            ));
        }
    }
    Ok(())
}

/// The books close: every flow is one a row names with stocks it may carry,
/// and nobody ever spent what they did not have. (Both ends of a transfer are
/// one line, so nothing leaves without arriving.)
pub fn two_ends(levels: &Levels, books: &Books) -> Result<(), String> {
    books.check(levels)?;
    let signed = |id: &str| levels.rows.values().any(|l| l.signed(id));
    match books.overdrawn(signed).first() {
        Some(o) => Err(format!(
            "{} is {} short of {} at {} s",
            o.account, o.short, o.stock, o.at_s
        )),
        None => Ok(()),
    }
}
