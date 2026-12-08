//! `sse.model.table`, the Table block (design thread "Design editing physics
//! blocks by hand"): published numbers read off a table, with the table's
//! own data, units, reading rule and citation, in its own block on the flow.
//! The sibling of the Model number: a number of the model that comes as a
//! column against an axis rather than one value (an opacity against
//! temperature, a line strength against density).
//!
//! Config:
//!
//! ```json
//! { "name": "How opaque the gas is at each temperature",
//!   "axes":    [ { "letter": "T", "name": "temperature", "kind": "atmosphere.temperature", "unit": "K", "scale": "log" } ],
//!   "columns": [ { "letter": "kappa", "name": "opacity", "kind": "atmosphere.opacity", "unit": "cm2 g-1", "scale": "log" } ],
//!   "rows":    [ [1000, 0.01], [2000, 0.1], [4000, 3.0] ],
//!   "method":  "linear",
//!   "outside": "hold",
//!   "grade":   "measured",
//!   "source":  { "text": "...", "doi": "...", "where": "table 2" },
//!   "examples": [ { "T": 1500, "kappa": 0.0368, "tolerance": 0.01 } ] }
//! ```
//!
//! - One numeric axis for now; `axes` is a list so a second has room later.
//!   `by` (a category choosing between row sets) is reserved and refused.
//! - `rows` are in the declared units, converted to SI on reading; the axis
//!   value strictly increases down the rows (refused in words naming the
//!   row), at most [`MAX_ROWS`] rows.
//! - `method`: `linear` (straight between rows, in the declared scales, so
//!   both scales `log` is log-log) or `step` (the row at or below).
//! - `outside`: `hold` (the end value) or `extend` (the end segment's
//!   slope). Either way the axis port's valid range is the table's span, so
//!   a value read outside it is labelled extrapolated, never an error.
//! - `grade` and `source` (text, DOI or address, where) are required, as for
//!   a physics Equation. Fitted and assumed tables are the pack's fudges.
//! - `examples`: at least one, and at least one between rows, run at load.
//!
//! Worked through [`sse_core::math`] only, in a fixed order: no fused
//! multiply-add, no rearranging. "Why?" shows the two rows read between
//! and the source.

use crate::equation::SourceSpec;
use serde::Deserialize;
use serde_json::{json, Value as J};
use sse_core::math;
use sse_core::quantity::parse_unit;
use sse_core::Dimension;
use sse_flow::{Atom, AtomDecl, AtomError, BlockClass, Call, CostClass, Out, Port, Val};
use std::collections::BTreeMap;

pub const ID: &str = "sse.model.table";
/// Most rows one table holds (the list limit of the logic set).
pub const MAX_ROWS: usize = 4096;
pub const GRADES: [&str; 4] = ["derived", "measured", "fitted", "assumed"];

#[derive(Clone, Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Column {
    pub letter: String,
    #[serde(default)]
    pub name: Option<String>,
    pub kind: String,
    pub unit: String,
    #[serde(default = "linear")]
    pub scale: String,
}
fn linear() -> String {
    "linear".into()
}

#[derive(Clone, Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct TableCfg {
    pub name: String,
    pub axes: Vec<Column>,
    pub columns: Vec<Column>,
    pub rows: Vec<Vec<f64>>,
    #[serde(default = "linear")]
    pub method: String,
    #[serde(default = "hold")]
    pub outside: String,
    pub grade: String,
    pub source: SourceSpec,
    #[serde(default)]
    pub examples: Vec<BTreeMap<String, f64>>,
    /// Reserved: a category choosing between row sets.
    #[serde(default)]
    pub by: Option<J>,
    #[serde(default)]
    pub explain: Option<crate::equation::ExplainSpec>,
}
fn hold() -> String {
    "hold".into()
}

/// A table read and checked: its units' scales and dimensions, ready to run.
#[derive(Clone, Debug)]
pub struct Table {
    pub cfg: TableCfg,
    x_scale: f64,
    x_dim: Dimension,
    y: Vec<(f64, Dimension)>,
}

/// Where a reading came from: the rows it read between and whether it was
/// outside the table.
#[derive(Clone, Debug, PartialEq)]
pub struct Reading {
    pub values: Vec<f64>,
    /// Row indices read (the same twice for a step, or at an end).
    pub rows: (usize, usize),
    pub outside: bool,
}

impl Table {
    pub fn parse(config: Option<&J>) -> Result<Table, String> {
        let j = config.ok_or("a Table needs name, axes, columns, rows, grade and source")?;
        let c: TableCfg = serde_json::from_value(j.clone()).map_err(|e| format!("Table: {e}"))?;
        let me = format!("Table {:?}", c.name);
        if c.name.split_whitespace().count() < 2 {
            return Err(format!(
                "{me}: its name says what the table gives, in words"
            ));
        }
        if c.by.is_some() {
            return Err(format!(
                "{me}: `by` (choosing between row sets) is not built yet; use one table per set"
            ));
        }
        if c.axes.len() != 1 {
            return Err(format!("{me}: one axis for now ({} given)", c.axes.len()));
        }
        if c.columns.is_empty() {
            return Err(format!("{me}: give at least one column to read"));
        }
        let mut letters = vec![c.axes[0].letter.as_str()];
        for col in c.axes.iter().chain(&c.columns) {
            if !col
                .letter
                .chars()
                .next()
                .is_some_and(|ch| ch.is_ascii_alphabetic())
                || !col
                    .letter
                    .chars()
                    .all(|ch| ch.is_ascii_alphanumeric() || ch == '_')
            {
                return Err(format!("{me}: {:?} is not a letter name", col.letter));
            }
            if col.scale != "linear" && col.scale != "log" {
                return Err(format!(
                    "{me}: {}'s scale is linear or log, not {:?}",
                    col.letter, col.scale
                ));
            }
        }
        for col in &c.columns {
            if letters.contains(&col.letter.as_str()) {
                return Err(format!("{me}: the letter {} is used twice", col.letter));
            }
            letters.push(&col.letter);
        }
        if !GRADES.contains(&c.grade.as_str()) {
            return Err(format!("{me}: grade is one of {}", GRADES.join(", ")));
        }
        // A source is optional for a number a person assumes in their own
        // campaign (Alex, 8 Dec 2026, block editing question 5: listed as
        // "assumed, no source"); a measured, fitted or derived one needs it.
        let cited = !(c.source.doi.as_deref().is_none_or(str::is_empty)
            && c.source.url.as_deref().is_none_or(str::is_empty));
        if !cited && c.grade != "assumed" {
            return Err(format!(
                "{me}: its source needs a DOI or an address; with no source, its grade is assumed"
            ));
        }
        if cited && c.source.at.as_deref().is_none_or(str::is_empty) {
            return Err(format!(
                "{me}: say where in the source the numbers are (\"table 2\")"
            ));
        }
        if c.method != "linear" && c.method != "step" {
            return Err(format!(
                "{me}: method is linear or step, not {:?}",
                c.method
            ));
        }
        if c.outside != "hold" && c.outside != "extend" {
            return Err(format!(
                "{me}: outside is hold or extend, not {:?}",
                c.outside
            ));
        }
        if c.rows.len() < 2 {
            return Err(format!("{me}: a table needs at least two rows"));
        }
        if c.rows.len() > MAX_ROWS {
            return Err(format!(
                "{me}: at most {MAX_ROWS} rows ({} given)",
                c.rows.len()
            ));
        }
        let width = 1 + c.columns.len();
        for (i, r) in c.rows.iter().enumerate() {
            let n = i + 1;
            if r.len() != width {
                return Err(format!(
                    "{me}: row {n} has {} numbers; each row is the axis then {} column(s)",
                    r.len(),
                    c.columns.len()
                ));
            }
            if r.iter().any(|v| !v.is_finite()) {
                return Err(format!("{me}: row {n} holds a number that is not finite"));
            }
            if i > 0 && r[0] <= c.rows[i - 1][0] {
                return Err(format!(
                    "{me}: row {n}: {} must be more than the row before ({}); the axis goes up row by row",
                    r[0],
                    c.rows[i - 1][0]
                ));
            }
            for (k, col) in c.axes.iter().chain(&c.columns).enumerate() {
                if col.scale == "log" && r[k] <= 0.0 {
                    return Err(format!(
                        "{me}: row {n}: {} is on a log scale, so {} must be more than 0",
                        col.letter, r[k]
                    ));
                }
            }
        }
        let unit = |col: &Column| {
            parse_unit(&col.unit).map_err(|e| format!("{me}: {}'s unit: {e}", col.letter))
        };
        let (x_scale, x_dim) = unit(&c.axes[0])?;
        let y = c.columns.iter().map(unit).collect::<Result<Vec<_>, _>>()?;
        let t = Table {
            cfg: c,
            x_scale,
            x_dim,
            y,
        };
        t.check_examples()?;
        Ok(t)
    }

    fn me(&self) -> String {
        format!("Table {:?}", self.cfg.name)
    }

    fn to_scale(scale: &str, v: f64) -> f64 {
        if scale == "log" {
            math::log10(v)
        } else {
            v
        }
    }
    fn from_scale(scale: &str, v: f64) -> f64 {
        if scale == "log" {
            math::pow(10.0, v)
        } else {
            v
        }
    }

    /// Read every column at `x`, in the axis's declared unit; values come
    /// back in the columns' declared units.
    pub fn read(&self, x: f64) -> Result<Reading, String> {
        let c = &self.cfg;
        let ax = &c.axes[0];
        if ax.scale == "log" && x <= 0.0 {
            return Err(format!(
                "{}: {} is on a log scale, so it cannot be read at {x}",
                self.me(),
                ax.letter
            ));
        }
        let rows = &c.rows;
        let last = rows.len() - 1;
        let outside = x < rows[0][0] || x > rows[last][0];
        // The segment: the last row at or below x (clamped to the table).
        let mut i = 0;
        while i < last && rows[i + 1][0] <= x {
            i += 1;
        }
        if c.method == "step" {
            let k = if x < rows[0][0] { 0 } else { i };
            return Ok(Reading {
                values: rows[k][1..].to_vec(),
                rows: (k, k),
                outside,
            });
        }
        if outside && c.outside == "hold" {
            let k = if x < rows[0][0] { 0 } else { last };
            return Ok(Reading {
                values: rows[k][1..].to_vec(),
                rows: (k, k),
                outside,
            });
        }
        let (a, b) = if i == last {
            (last - 1, last)
        } else {
            (i, i + 1)
        };
        let tx = Self::to_scale(&ax.scale, x);
        let t0 = Self::to_scale(&ax.scale, rows[a][0]);
        let t1 = Self::to_scale(&ax.scale, rows[b][0]);
        let f = (tx - t0) / (t1 - t0);
        let values = c
            .columns
            .iter()
            .enumerate()
            .map(|(k, col)| {
                let y0 = Self::to_scale(&col.scale, rows[a][k + 1]);
                let y1 = Self::to_scale(&col.scale, rows[b][k + 1]);
                let step = (y1 - y0) * f;
                Self::from_scale(&col.scale, y0 + step)
            })
            .collect();
        Ok(Reading {
            values,
            rows: if x == rows[a][0] {
                (a, a)
            } else if x == rows[b][0] {
                (b, b)
            } else {
                (a, b)
            },
            outside,
        })
    }

    fn check_examples(&self) -> Result<(), String> {
        let c = &self.cfg;
        let me = self.me();
        if c.examples.is_empty() {
            return Err(format!(
                "{me}: give at least one worked example, one of them between rows"
            ));
        }
        let ax = &c.axes[0].letter;
        let mut between = false;
        for (n, e) in c.examples.iter().enumerate() {
            let n = n + 1;
            let x = *e
                .get(ax)
                .ok_or_else(|| format!("{me}: example {n} needs {ax}"))?;
            if c.rows.windows(2).any(|w| x > w[0][0] && x < w[1][0]) {
                between = true;
            }
            let tol = e.get("tolerance").copied().unwrap_or(1e-6);
            let r = self
                .read(x)
                .map_err(|m| format!("{me}: example {n}: {m}"))?;
            for (k, col) in c.columns.iter().enumerate() {
                let Some(want) = e.get(&col.letter) else {
                    continue;
                };
                let got = r.values[k];
                let off = if *want == 0.0 {
                    got.abs()
                } else {
                    ((got - want) / want).abs()
                };
                if off > tol {
                    return Err(format!(
                        "{me}: example {n}: at {ax} = {x} the table gives {} = {got}, the example says {want}",
                        col.letter
                    ));
                }
            }
        }
        if !between {
            return Err(format!(
                "{me}: one worked example must fall between two rows, so the reading rule is checked"
            ));
        }
        Ok(())
    }
}

pub struct TableBlock {
    decl: AtomDecl,
}

impl Default for TableBlock {
    fn default() -> Self {
        Self::new()
    }
}

impl TableBlock {
    pub fn new() -> Self {
        TableBlock {
            decl: AtomDecl {
                id: ID.into(),
                version: "1.0.0".into(),
                inputs: vec![],
                outputs: vec![],
                params: vec![],
                cost_class: CostClass::Trivial,
                references: vec![],
                explain: sse_flow::decl::ExplainText {
                    curious: "Numbers read off a published table, between its rows.".into(),
                    science: "A table that belongs to the model: an axis and columns with units and scales, a reading rule (linear in the declared scales, or step), what happens past its ends (hold or extend, labelled extrapolated), a grade and its source. Fitted and assumed tables are listed among the pack's fudges.".into(),
                    formula: String::new(),
                },
                class: Some(BlockClass::Engine),
                dims: None,
            },
        }
    }
}

impl Atom for TableBlock {
    fn decl(&self) -> &AtomDecl {
        &self.decl
    }
    fn eval(&self, _: &[f64], _: &[f64]) -> Result<Vec<f64>, AtomError> {
        Err(AtomError(format!(
            "{ID} is evaluated through its typed form"
        )))
    }
    fn ports(&self, config: Option<&J>) -> Option<(Vec<Port>, Vec<Port>)> {
        let t = Table::parse(config).ok()?;
        let ax = &t.cfg.axes[0];
        let rows = &t.cfg.rows;
        let span = (rows[0][0] * t.x_scale, rows[rows.len() - 1][0] * t.x_scale);
        Some((
            vec![Port {
                name: ax.letter.clone(),
                kind: ax.kind.clone(),
                dim: t.x_dim,
                valid: Some(span),
                shape: None,
                any_dim: false,
            }],
            t.cfg
                .columns
                .iter()
                .zip(&t.y)
                .map(|(col, (_, d))| Port {
                    name: col.letter.clone(),
                    kind: col.kind.clone(),
                    dim: *d,
                    valid: None,
                    shape: None,
                    any_dim: false,
                })
                .collect(),
        ))
    }
    fn check_config(&self, config: Option<&J>) -> Result<(), String> {
        Table::parse(config).map(|_| ())
    }
    fn eval_typed(&self, inputs: &[Val], _: &[f64], cx: &mut Call) -> Result<Out, AtomError> {
        let t = Table::parse(cx.config).map_err(AtomError)?;
        let x_si = match inputs.first() {
            Some(Val::Number(x)) => *x,
            _ => return Err(AtomError(format!("{ID}: the axis takes a number"))),
        };
        let x = x_si / t.x_scale;
        let r = t.read(x).map_err(AtomError)?;
        let c = &t.cfg;
        let row = |i: usize| json!(c.rows[i]);
        Ok(Out {
            values: r
                .values
                .iter()
                .zip(&t.y)
                .map(|(v, (s, _))| Val::Number(v * s))
                .collect(),
            note: Some(json!({
                "block": ID,
                "name": c.name,
                "at": {"letter": c.axes[0].letter, "value": x, "unit": c.axes[0].unit},
                "rows": [r.rows.0 + 1, r.rows.1 + 1],
                "read_between": [row(r.rows.0), row(r.rows.1)],
                "method": c.method,
                "outside": if r.outside { Some(c.outside.as_str()) } else { None },
                "grade": c.grade,
                "fudge": c.grade == "fitted" || c.grade == "assumed",
                "source": {"text": c.source.text, "doi": c.source.doi, "url": c.source.url, "where": c.source.at},
            })),
            ..Default::default()
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn cfg() -> J {
        json!({
            "name": "How opaque the gas is",
            "axes": [{"letter": "T", "kind": "atmosphere.temperature", "unit": "K", "scale": "log"}],
            "columns": [{"letter": "kappa", "kind": "atmosphere.opacity", "unit": "m2 kg-1", "scale": "log"}],
            "rows": [[1000, 0.01], [2000, 0.1], [4000, 3.0]],
            "grade": "measured",
            "source": {"text": "A table", "url": "https://example.org/t", "where": "table 2"},
            "examples": [{"T": 1500, "kappa": 0.03846, "tolerance": 0.001}]
        })
    }

    #[test]
    fn log_log_reads_between_rows_and_holds_past_the_ends() {
        let t = Table::parse(Some(&cfg())).unwrap();
        // Half way in log T between 1000 and 2000 is sqrt(2) * 1000, where
        // log-log gives sqrt(0.01 * 0.1).
        let r = t.read(math::sqrt(2.0) * 1000.0).unwrap();
        assert!((r.values[0] - math::sqrt(0.001)).abs() < 1e-12, "{r:?}");
        assert_eq!(r.rows, (0, 1));
        assert!(!r.outside);
        let past = t.read(9000.0).unwrap();
        assert_eq!(past.values, vec![3.0]);
        assert!(past.outside);
        assert_eq!(t.read(2000.0).unwrap().rows, (1, 1));
    }

    #[test]
    fn extend_follows_the_end_slope_and_step_takes_the_row_below() {
        let mut c = cfg();
        c["outside"] = json!("extend");
        c["axes"][0]["scale"] = json!("linear");
        c["columns"][0]["scale"] = json!("linear");
        c["rows"] = json!([[0, 0], [1, 2], [2, 4]]);
        c["examples"] = json!([{"T": 0.5, "kappa": 1}]);
        let t = Table::parse(Some(&c)).unwrap();
        assert_eq!(t.read(3.0).unwrap().values, vec![6.0]);
        assert_eq!(t.read(-1.0).unwrap().values, vec![-2.0]);
        c["method"] = json!("step");
        c["examples"] = json!([{"T": 1.5, "kappa": 2}]);
        let t = Table::parse(Some(&c)).unwrap();
        assert_eq!(t.read(1.99).unwrap().values, vec![2.0]);
    }

    #[test]
    fn bad_tables_are_refused_in_words() {
        let say = |f: &dyn Fn(&mut J)| {
            let mut c = cfg();
            f(&mut c);
            Table::parse(Some(&c)).unwrap_err()
        };
        assert!(say(&|c| c["rows"][2][0] = json!(1500))
            .contains("row 3: 1500 must be more than the row before (2000)"));
        assert!(say(&|c| c["rows"][1][1] = json!(-1)).contains("row 2: kappa is on a log scale"));
        assert!(say(&|c| c["examples"] = json!([{"T": 2000, "kappa": 0.1}]))
            .contains("between two rows"));
        assert!(
            say(&|c| c["examples"][0]["kappa"] = json!(0.05)).contains("the table gives kappa =")
        );
        assert!(say(&|c| c["source"]["where"] = json!("")).contains("where in the source"));
        assert!(say(&|c| c["by"] = json!("gas")).contains("not built yet"));
        assert!(say(&|c| c["rows"] = json!([[1, 2]])).contains("at least two rows"));
    }
}
