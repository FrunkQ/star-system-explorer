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
use serde::{Deserialize, Serialize};
use sse_chronicle::{Event, Payload};
use sse_core::cbor::Value;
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

/// The event a page of books is kept as.
pub const BOOKS_PAGE: &str = "books.page";

/// Books as one table, for keeping in a chronicle: who holds an account and
/// what it opened with, then a row a transfer in date order. Names are said
/// once and rows point at them, so a galaxy's thousands of lines stay small.
/// Nothing in it knows what level it is for.
#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
pub struct Page {
    pub stocks: Vec<String>,
    pub flows: Vec<String>,
    pub accounts: Vec<PageAccount>,
    /// Date (seconds from the universe's origin), flow, from, to, then an
    /// amount a stock, the numbers after the date being places in the lists.
    pub rows: Vec<(i64, u32, u32, u32, Vec<i64>)>,
}

/// One account of a page.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct PageAccount {
    pub at: Address,
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub entry: String,
    /// What it opened with, an amount a stock; none for one that only
    /// receives.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub opened: Option<Vec<i64>>,
}

impl Page {
    pub fn is_empty(&self) -> bool {
        self.accounts.is_empty()
    }

    /// The books it holds, or why it is not a page.
    pub fn books(&self) -> Result<Books, String> {
        let amounts = |v: &Vec<i64>| -> Result<Amounts, String> {
            if v.len() != self.stocks.len() {
                return Err(format!(
                    "{} amounts for {} stocks",
                    v.len(),
                    self.stocks.len()
                ));
            }
            Ok(self.stocks.iter().cloned().zip(v.iter().copied()).collect())
        };
        let account = |i: u32| {
            self.accounts
                .get(i as usize)
                .map(|a| Account::new(&a.at, &a.entry))
                .ok_or_else(|| format!("no account {i} on the page"))
        };
        let mut out = Books::new();
        for (i, a) in self.accounts.iter().enumerate() {
            if let Some(v) = &a.opened {
                out.open(account(i as u32)?, amounts(v)?)?;
            }
        }
        for (at_s, flow, from, to, v) in &self.rows {
            out.post(Transfer {
                at_s: *at_s,
                flow: self
                    .flows
                    .get(*flow as usize)
                    .cloned()
                    .ok_or_else(|| format!("no flow {flow} on the page"))?,
                from: account(*from)?,
                to: account(*to)?,
                amounts: amounts(v)?,
            })?;
        }
        Ok(out)
    }

    /// The event that keeps it, for the caller to stamp, date and cause: on
    /// a branch it goes if the branch is thrown away and stays if it is kept.
    pub fn payload(&self) -> Payload {
        // Built value by value: a date is past 2^53 and would lose its last
        // digits on the way through a JSON number.
        let int = |n: i64| Value::Int(i128::from(n));
        let ints = |v: &[i64]| Value::Array(v.iter().map(|n| int(*n)).collect());
        let texts = |v: &[String]| Value::Array(v.iter().cloned().map(Value::Text).collect());
        let map = |v: Vec<(&str, Value)>| {
            Value::Map(v.into_iter().map(|(k, x)| (k.to_string(), x)).collect())
        };
        let account = |a: &PageAccount| {
            let mut v = vec![("at", Value::Text(a.at.to_string()))];
            if !a.entry.is_empty() {
                v.push(("entry", Value::Text(a.entry.clone())));
            }
            if let Some(o) = &a.opened {
                v.push(("opened", ints(o)));
            }
            map(v)
        };
        let row = |(at_s, flow, from, to, v): &(i64, u32, u32, u32, Vec<i64>)| {
            let place = |n: &u32| int(i64::from(*n));
            Value::Array(vec![
                int(*at_s),
                place(flow),
                place(from),
                place(to),
                ints(v),
            ])
        };
        Payload {
            data: Some(map(vec![
                ("stocks", texts(&self.stocks)),
                ("flows", texts(&self.flows)),
                (
                    "accounts",
                    Value::Array(self.accounts.iter().map(account).collect()),
                ),
                ("rows", Value::Array(self.rows.iter().map(row).collect())),
            ])),
            ..Default::default()
        }
    }

    /// The page an event keeps, if it keeps one.
    pub fn of_event(e: &Event) -> Result<Option<Page>, String> {
        if e.body.kind != BOOKS_PAGE {
            return Ok(None);
        }
        let data = e
            .body
            .payload
            .data
            .as_ref()
            .ok_or("a books page with no data")?;
        serde_json::to_value(data)
            .and_then(serde_json::from_value)
            .map(Some)
            .map_err(|x| format!("books page: {x}"))
    }
}

impl Books {
    /// These books as one page.
    pub fn page(&self) -> Page {
        let accounts: Vec<&Account> = self.accounts().into_iter().collect();
        let stocks: BTreeSet<&String> = self
            .opened
            .values()
            .chain(self.transfers.keys().map(|t| &t.amounts))
            .flat_map(BTreeMap::keys)
            .collect();
        let flows: BTreeSet<&String> = self.transfers.keys().map(|t| &t.flow).collect();
        let row = |a: &Amounts| -> Vec<i64> {
            stocks
                .iter()
                .map(|s| a.get(*s).copied().unwrap_or(0))
                .collect()
        };
        let place = |a: &Account| accounts.binary_search(&a).unwrap_or(0) as u32;
        Page {
            rows: self
                .transfers()
                .map(|t| {
                    let flow = flows.iter().position(|f| **f == t.flow).unwrap_or(0);
                    (
                        t.at_s,
                        flow as u32,
                        place(&t.from),
                        place(&t.to),
                        row(&t.amounts),
                    )
                })
                .collect(),
            accounts: accounts
                .iter()
                .map(|a| PageAccount {
                    at: a.at.clone(),
                    entry: a.entry.clone(),
                    opened: self.opened.get(*a).map(&row),
                })
                .collect(),
            stocks: stocks.iter().map(|s| s.to_string()).collect(),
            flows: flows.iter().map(|s| s.to_string()).collect(),
        }
    }
}
