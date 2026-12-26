//! The books: dated transfers with two ends, the one way anything changes
//! hands between things (`handover/design/SSE4-one-engine-interface.md`
//! section 3A).
//!
//! An account is a thing's address, or one named entry inside it (`hot`,
//! `gas`, `disc`). Accounts open with what their level's budget gave them and
//! change only by a [`Transfer`], which names both ends, a date and every
//! stock that moved together: a companion torn apart hands over its mass and
//! its turning in one line. So nothing is made or lost by construction, any
//! date is a read, and what is left to check is whether anyone spent what
//! they did not have ([`Books::overdrawn`]) and whether the books agree with
//! what the physics says is there.
//!
//! Amounts are signed whole units. A stock that can point either way
//! (momentum, turning) is named `signed` on its level row and may stand below
//! zero; every other stock may not.

use crate::level::Levels;
use sse_core::math as m;
use sse_core::Address;
use std::collections::{BTreeMap, BTreeSet};

/// Whole units by stock id.
pub type Amounts = BTreeMap<String, i64>;

/// Whose books: a thing, or one named entry of it.
#[derive(Clone, Debug, PartialEq, Eq, PartialOrd, Ord)]
pub struct Account {
    pub at: Address,
    /// Empty for the thing as a whole.
    pub entry: String,
}

impl Account {
    pub fn new(at: &Address, entry: &str) -> Self {
        Account {
            at: at.clone(),
            entry: entry.into(),
        }
    }
}

impl std::fmt::Display for Account {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        if self.entry.is_empty() {
            write!(f, "{}", self.at)
        } else {
            write!(f, "{} ({})", self.at, self.entry)
        }
    }
}

/// One dated transfer: the same line is what left one end and what reached
/// the other.
#[derive(Clone, Debug, PartialEq, Eq, PartialOrd, Ord)]
pub struct Transfer {
    /// Seconds from the universe's origin.
    pub at_s: i64,
    /// The flow's name on its level row.
    pub flow: String,
    pub from: Account,
    pub to: Account,
    pub amounts: Amounts,
}

/// An account that spent what it did not have.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Overdrawn {
    pub account: Account,
    pub stock: String,
    /// The first date it stood below zero, and by how much.
    pub at_s: i64,
    pub short: i128,
}

/// The books of one budget: who opened with what, and every transfer since.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Books {
    opened: BTreeMap<Account, Amounts>,
    /// In date order, then by name and ends, so the order they were written
    /// in never shows.
    transfers: BTreeMap<Transfer, u32>,
}

impl Books {
    pub fn new() -> Self {
        Books::default()
    }

    /// Open an account with its share. An account opens once.
    pub fn open(&mut self, account: Account, amounts: Amounts) -> Result<(), String> {
        if self.opened.contains_key(&account) {
            return Err(format!("{account} is already open"));
        }
        self.opened.insert(account, amounts);
        Ok(())
    }

    /// Write a transfer. An end nobody opened stands at nothing until then.
    /// Empty lines are left out; a transfer to itself is a fault.
    pub fn post(&mut self, mut t: Transfer) -> Result<(), String> {
        if t.from == t.to {
            return Err(format!("{} from {} to itself", t.flow, t.from));
        }
        t.amounts.retain(|_, n| *n != 0);
        if !t.amounts.is_empty() {
            *self.transfers.entry(t).or_default() += 1;
        }
        Ok(())
    }

    /// Every transfer in date order (a line written twice comes twice).
    pub fn transfers(&self) -> impl Iterator<Item = &Transfer> {
        self.transfers
            .iter()
            .flat_map(|(t, n)| std::iter::repeat_n(t, *n as usize))
    }

    /// Every account that opened or changed hands.
    pub fn accounts(&self) -> BTreeSet<&Account> {
        self.opened
            .keys()
            .chain(self.transfers.keys().flat_map(|t| [&t.from, &t.to]))
            .collect()
    }

    /// What the accounts `mine` picks hold together at a date, its own
    /// transfers included. What passes between two of them cancels.
    pub fn held(&self, at_s: i64, mine: impl Fn(&Account) -> bool) -> BTreeMap<String, i128> {
        let mut out: BTreeMap<String, i128> = BTreeMap::new();
        let mut add = |a: &Amounts, k: i128| {
            for (id, n) in a {
                *out.entry(id.clone()).or_default() += k * i128::from(*n);
            }
        };
        for (_, a) in self.opened.iter().filter(|(acc, _)| mine(acc)) {
            add(a, 1);
        }
        for t in self.transfers().take_while(|t| t.at_s <= at_s) {
            let k = i128::from(mine(&t.to)) - i128::from(mine(&t.from));
            if k != 0 {
                add(&t.amounts, k);
            }
        }
        out
    }

    /// What one account holds of a stock at a date.
    pub fn balance(&self, account: &Account, stock: &str, at_s: i64) -> i128 {
        self.held(at_s, |a| a == account)
            .get(stock)
            .copied()
            .unwrap_or(0)
    }

    /// What a thing and everything inside it hold at a date.
    pub fn under(&self, at: &Address, at_s: i64) -> BTreeMap<String, i128> {
        self.held(at_s, |a| at.contains(&a.at))
    }

    /// Every account and stock that ever stood below zero, by its first such
    /// date. Dates are whole: what comes in on a date can go out on it.
    pub fn overdrawn(&self, signed: impl Fn(&str) -> bool) -> Vec<Overdrawn> {
        let mut held: BTreeMap<(&Account, &str), i128> = BTreeMap::new();
        for (acc, a) in &self.opened {
            for (id, n) in a {
                held.insert((acc, id), i128::from(*n));
            }
        }
        let mut found: BTreeMap<(&Account, &str), (i64, i128)> = held
            .iter()
            .filter(|((_, id), n)| **n < 0 && !signed(id))
            .map(|(k, n)| (*k, (i64::MIN, -n)))
            .collect();
        let all: Vec<&Transfer> = self.transfers().collect();
        for day in all.chunk_by(|a, b| a.at_s == b.at_s) {
            let mut touched = BTreeSet::new();
            for t in day {
                for (id, n) in &t.amounts {
                    for (acc, k) in [(&t.from, -1), (&t.to, 1)] {
                        *held.entry((acc, id)).or_default() += k * i128::from(*n);
                        touched.insert((acc, id.as_str()));
                    }
                }
            }
            for k in touched.into_iter().filter(|k| !signed(k.1)) {
                if held[&k] < 0 {
                    found.entry(k).or_insert((day[0].at_s, -held[&k]));
                }
            }
        }
        found
            .into_iter()
            .map(|((acc, id), (at_s, short))| Overdrawn {
                account: acc.clone(),
                stock: id.to_string(),
                at_s,
                short,
            })
            .collect()
    }

    /// Check the books against the rows they were written under: every flow
    /// is one a row names, and carries only stocks that row lets it.
    pub fn check(&self, levels: &Levels) -> Result<(), String> {
        for t in self.transfers.keys() {
            let row = levels
                .rows
                .values()
                .flat_map(|l| &l.flows)
                .find(|f| f.name == t.flow)
                .ok_or_else(|| format!("no level row names the flow {:?}", t.flow))?;
            if let Some(id) = t.amounts.keys().find(|id| !row.carries.contains(id)) {
                return Err(format!("the flow {} does not carry {id}", t.flow));
            }
        }
        Ok(())
    }
}

/// Turns a run of real amounts into whole units with no drift: each count is
/// the rounded running total less what was already counted, so many small
/// steps come to the same units as one large one.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Counter {
    unit: f64,
    total: f64,
    counted: i64,
}

impl Counter {
    /// `unit` is what one whole unit stands for.
    pub fn new(unit: f64) -> Self {
        Counter {
            unit,
            total: 0.0,
            counted: 0,
        }
    }

    /// The whole units this next amount adds.
    pub fn count(&mut self, amount: f64) -> i64 {
        self.total += amount;
        let whole = m::round(self.total / self.unit) as i64;
        let add = whole - self.counted;
        self.counted = whole;
        add
    }
}
