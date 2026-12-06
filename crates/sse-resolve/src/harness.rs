//! The one test harness every level runs (R0; conserved chain standing
//! rule): closure of the stock, indifference to the order of looking, and
//! two ends to every flow. Each level adds one test that calls all three.

use crate::level::{Level, Stock};
use crate::thing::Thing;
use sse_core::Address;
use std::collections::BTreeMap;

/// Children's claims against the parent's stock. Exact for `budgets`;
/// within the row's tolerance for `expected` (returns the worst ratio);
/// `none` has nothing to close and returns 1.
pub fn closure(
    level: &Level,
    stock: &BTreeMap<String, u64>,
    children: &[Thing],
) -> Result<f64, String> {
    let (ids, tol) = match &level.stock {
        Stock::Budgets { ids } => (ids, 0.0),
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
        let sum: u128 = children
            .iter()
            .map(|t| *t.claims.get(id).unwrap_or(&0) as u128)
            .sum();
        if tol == 0.0 {
            if sum != have as u128 {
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

/// One end of a flow: what left, or what arrived.
#[derive(Clone, Debug, PartialEq)]
pub struct End {
    pub flow: String,
    pub from: Address,
    pub to: Address,
    pub amount: u64,
}

/// Every flow out has exactly one flow in with the same name, ends and
/// amount, and nothing arrives that never left.
pub fn two_ends(outs: &[End], ins: &[End]) -> Result<(), String> {
    let mut left: Vec<&End> = ins.iter().collect();
    for o in outs {
        match left.iter().position(|i| *i == o) {
            Some(p) => {
                left.remove(p);
            }
            None => {
                return Err(format!(
                    "{} from {} to {} ({}) never arrives",
                    o.flow, o.from, o.to, o.amount
                ))
            }
        }
    }
    if let Some(i) = left.first() {
        return Err(format!(
            "{} arrives at {} from {} but never left",
            i.flow, i.to, i.from
        ));
    }
    Ok(())
}
