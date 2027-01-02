//! Rule predicates: declarative conditions over one subject's facts (H6.6).
//!
//! A predicate reads facts by name. `parent.<field>` reads the parent's
//! facts. Every evaluation returns the facts it read, so a tag or a sifter
//! hit can always show its evidence.

use crate::cbor::Value;
use crate::order::Order as _;
use crate::Address;
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet};

/// What a predicate is evaluated against.
#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
pub struct Subject {
    pub address: Option<Address>,
    pub facts: BTreeMap<String, Value>,
    pub parent: BTreeMap<String, Value>,
    pub tags: BTreeSet<String>,
    /// Universe time of the reading, seconds (for `within`).
    pub now_s: i64,
}

impl Subject {
    pub fn new(facts: BTreeMap<String, Value>) -> Self {
        Subject {
            facts,
            ..Default::default()
        }
    }
    pub fn get(&self, field: &str) -> Option<&Value> {
        match field.strip_prefix("parent.") {
            Some(f) => self.parent.get(f),
            None => self.facts.get(field),
        }
    }
    pub fn num(&self, field: &str) -> Option<f64> {
        as_num(self.get(field)?)
    }
}

pub fn as_num(v: &Value) -> Option<f64> {
    match v {
        Value::Float(f) => Some(*f),
        Value::Int(i) => Some(*i as f64),
        _ => None,
    }
}

#[derive(Clone, Copy, PartialEq, Eq, Debug, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum Op {
    Lt,
    Le,
    Gt,
    Ge,
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
#[serde(tag = "if", rename_all = "kebab-case")]
pub enum Predicate {
    All {
        of: Vec<Predicate>,
    },
    Any {
        of: Vec<Predicate>,
    },
    Not {
        p: Box<Predicate>,
    },
    /// The fact exists.
    Has {
        field: String,
    },
    /// Numeric range: `min` and `max` are inside it, `above` and `below` are
    /// not (a mass above 0). `margin` widens the range for staying in a
    /// state once entered (hysteresis), in the field's own units.
    Range {
        field: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        above: Option<f64>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        below: Option<f64>,
        #[serde(default)]
        min: Option<f64>,
        #[serde(default)]
        max: Option<f64>,
        #[serde(default)]
        margin: f64,
    },
    /// Equal to a text, number or boolean.
    Is {
        field: String,
        value: Value,
    },
    /// `left op factor * right`, e.g. orbit < 1.0 * roche_limit.
    Compare {
        left: String,
        op: Op,
        right: String,
        #[serde(default = "one")]
        factor: f64,
        /// Relative hysteresis on the factor once entered.
        #[serde(default)]
        margin: f64,
    },
    /// |a - b| <= tolerance * |b| (a day equal to a year).
    Near {
        a: String,
        b: String,
        tolerance: f64,
    },
    /// The subject carries a tag.
    Tag {
        tag: String,
    },
    /// A time fact (seconds) falls between now + `from_s` and now + `to_s`
    /// ("this star dies within the campaign").
    Within {
        field: String,
        from_s: i64,
        to_s: i64,
    },
}
fn one() -> f64 {
    1.0
}

/// One fact a predicate read.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Read {
    pub field: String,
    pub value: Value,
}

/// Result of an evaluation with its evidence.
#[derive(Clone, PartialEq, Debug, Default)]
pub struct Eval {
    pub holds: bool,
    pub read: Vec<Read>,
}

impl Predicate {
    /// Evaluate. `staying` selects the widened (hysteresis) form.
    pub fn eval(&self, s: &Subject, staying: bool) -> Eval {
        let mut read = Vec::new();
        let holds = self.go(s, staying, &mut read);
        read.order_by(|a, b| a.field.cmp(&b.field));
        read.dedup();
        Eval { holds, read }
    }

    fn go(&self, s: &Subject, staying: bool, read: &mut Vec<Read>) -> bool {
        let note = |f: &str, read: &mut Vec<Read>| {
            if let Some(v) = s.get(f) {
                read.push(Read {
                    field: f.into(),
                    value: v.clone(),
                });
            }
        };
        match self {
            Predicate::All { of } => of.iter().all(|p| p.go(s, staying, read)),
            Predicate::Any { of } => of.iter().any(|p| p.go(s, staying, read)),
            Predicate::Not { p } => !p.go(s, staying, read),
            Predicate::Has { field } => {
                note(field, read);
                s.get(field).is_some()
            }
            Predicate::Range {
                field,
                above,
                below,
                min,
                max,
                margin,
            } => {
                note(field, read);
                let m = if staying { *margin } else { 0.0 };
                s.num(field).is_some_and(|x| {
                    min.is_none_or(|lo| x >= lo - m)
                        && max.is_none_or(|hi| x <= hi + m)
                        && above.is_none_or(|lo| x > lo - m)
                        && below.is_none_or(|hi| x < hi + m)
                })
            }
            Predicate::Is { field, value } => {
                note(field, read);
                match (s.get(field), value) {
                    (Some(a), b) if a == b => true,
                    (Some(a), b) => matches!((as_num(a), as_num(b)), (Some(x), Some(y)) if x == y),
                    _ => false,
                }
            }
            Predicate::Compare {
                left,
                op,
                right,
                factor,
                margin,
            } => {
                note(left, read);
                note(right, read);
                let (Some(l), Some(r)) = (s.num(left), s.num(right)) else {
                    return false;
                };
                let f = if staying {
                    match op {
                        Op::Lt | Op::Le => factor * (1.0 + margin),
                        Op::Gt | Op::Ge => factor * (1.0 - margin),
                    }
                } else {
                    *factor
                };
                let rhs = f * r;
                match op {
                    Op::Lt => l < rhs,
                    Op::Le => l <= rhs,
                    Op::Gt => l > rhs,
                    Op::Ge => l >= rhs,
                }
            }
            Predicate::Near { a, b, tolerance } => {
                note(a, read);
                note(b, read);
                matches!((s.num(a), s.num(b)), (Some(x), Some(y)) if (x - y).abs() <= tolerance * y.abs())
            }
            Predicate::Tag { tag } => {
                if s.tags.contains(tag) {
                    read.push(Read {
                        field: format!("tag:{tag}"),
                        value: Value::Bool(true),
                    });
                }
                s.tags.contains(tag)
            }
            Predicate::Within {
                field,
                from_s,
                to_s,
            } => {
                note(field, read);
                s.num(field).is_some_and(|t| {
                    let t = t as i64;
                    t >= s.now_s.saturating_add(*from_s) && t <= s.now_s.saturating_add(*to_s)
                })
            }
        }
    }
}

/// How a condition says its fields: a fact's name in words, and its unit
/// ("" for a plain number).
pub trait Said {
    fn name(&self, field: &str) -> String;
    fn unit(&self, field: &str) -> String;
}

impl Predicate {
    /// Every field the condition reads, once each, in order.
    pub fn fields(&self) -> BTreeSet<&str> {
        let mut out = BTreeSet::new();
        self.each(&mut |p| match p {
            Predicate::Has { field }
            | Predicate::Range { field, .. }
            | Predicate::Is { field, .. }
            | Predicate::Within { field, .. } => {
                out.insert(field.as_str());
            }
            Predicate::Compare { left, right, .. } => {
                out.extend([left.as_str(), right.as_str()]);
            }
            Predicate::Near { a, b, .. } => out.extend([a.as_str(), b.as_str()]),
            _ => {}
        });
        out
    }

    /// Whether any part reads a tag.
    pub fn reads_tags(&self) -> bool {
        let mut found = false;
        self.each(&mut |p| found |= matches!(p, Predicate::Tag { .. }));
        found
    }

    fn each<'a>(&'a self, f: &mut dyn FnMut(&'a Predicate)) {
        f(self);
        match self {
            Predicate::All { of } | Predicate::Any { of } => of.iter().for_each(|p| p.each(f)),
            Predicate::Not { p } => p.each(f),
            _ => {}
        }
    }

    /// The condition in words: "mass above 0 kg and hydrogen envelope share
    /// of the mass at most 0.5".
    pub fn words(&self, said: &dyn Said) -> String {
        let n = |v: f64, field: &str| {
            let u = said.unit(field);
            if u.is_empty() {
                number_words(v)
            } else {
                format!("{} {u}", number_words(v))
            }
        };
        let join = |of: &[Predicate], with: &str| {
            of.iter()
                .map(|p| {
                    let w = p.words(said);
                    match p {
                        Predicate::All { of } | Predicate::Any { of } if of.len() > 1 => {
                            format!("({w})")
                        }
                        _ => w,
                    }
                })
                .collect::<Vec<_>>()
                .join(with)
        };
        match self {
            Predicate::All { of } => join(of, " and "),
            Predicate::Any { of } => join(of, " or "),
            Predicate::Not { p } => match &**p {
                Predicate::Has { field } => format!("{} not known", said.name(field)),
                Predicate::Is { field, value } => {
                    format!("{} not {}", said.name(field), value_words(value))
                }
                p => format!("not ({})", p.words(said)),
            },
            Predicate::Has { field } => format!("{} known", said.name(field)),
            Predicate::Range {
                field,
                above,
                below,
                min,
                max,
                ..
            } => {
                let parts: Vec<String> = [
                    ("above", above),
                    ("at least", min),
                    ("below", below),
                    ("at most", max),
                ]
                .iter()
                .filter_map(|(w, v)| v.map(|v| format!("{w} {}", n(v, field))))
                .collect();
                format!("{} {}", said.name(field), parts.join(" and "))
            }
            Predicate::Is { field, value } => match value {
                Value::Bool(true) => said.name(field),
                Value::Bool(false) => format!("not {}", said.name(field)),
                v => format!("{} is {}", said.name(field), value_words(v)),
            },
            Predicate::Compare {
                left,
                op,
                right,
                factor,
                ..
            } => {
                let op = match op {
                    Op::Lt => "below",
                    Op::Le => "at most",
                    Op::Gt => "above",
                    Op::Ge => "at least",
                };
                let times = if *factor == 1.0 {
                    String::new()
                } else {
                    format!("{factor} times ")
                };
                format!("{} {op} {times}{}", said.name(left), said.name(right))
            }
            Predicate::Near { a, b, tolerance } => format!(
                "{} within {tolerance} of {} (a share of it)",
                said.name(a),
                said.name(b)
            ),
            Predicate::Tag { tag } => format!("tagged {tag}"),
            Predicate::Within {
                field,
                from_s,
                to_s,
            } => format!(
                "{} between {from_s} and {to_s} s from the date",
                said.name(field)
            ),
        }
    }

    /// The parts of a condition that do not hold for `s`, in words, a fact
    /// that is not known named by its id. Empty when it holds.
    pub fn unmet(&self, s: &Subject, said: &dyn Said) -> Vec<String> {
        if self.eval(s, false).holds {
            return vec![];
        }
        if let Predicate::All { of } = self {
            return of.iter().flat_map(|p| p.unmet(s, said)).collect();
        }
        let missing: Vec<String> = self
            .fields()
            .into_iter()
            .filter(|f| s.get(f).is_none())
            .map(|f| format!("no {} ({f})", said.name(f)))
            .collect();
        if missing.is_empty() {
            vec![format!("it needs {}", self.words(said))]
        } else {
            missing
        }
    }
}

fn value_words(v: &Value) -> String {
    match v {
        Value::Text(t) => t.clone(),
        Value::Bool(b) => (if *b { "true" } else { "false" }).into(),
        v => as_num(v).map_or_else(|| "a value".into(), number_words),
    }
}

/// A number as a person writes it: powers of ten only for the very large
/// and the very small.
fn number_words(v: f64) -> String {
    if v != 0.0 && !(1e-3..1e6).contains(&v.abs()) {
        format!("{v:e}")
    } else {
        format!("{v}")
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    struct Plain;
    impl Said for Plain {
        fn name(&self, f: &str) -> String {
            f.rsplit('.').next().unwrap().into()
        }
        fn unit(&self, f: &str) -> String {
            (if f.ends_with("mass") { "kg" } else { "" }).into()
        }
    }

    fn alexs() -> Predicate {
        serde_json::from_str(
            r#"{"if":"all","of":[{"if":"range","field":"body.mass","above":3e24},
                {"if":"range","field":"atmosphere.o2_fraction","below":0.25}]}"#,
        )
        .unwrap()
    }

    fn world(mass: f64, o2: Option<f64>) -> Subject {
        let mut s = Subject::default();
        s.facts.insert("body.mass".into(), Value::Float(mass));
        if let Some(x) = o2 {
            s.facts
                .insert("atmosphere.o2_fraction".into(), Value::Float(x));
        }
        s
    }

    #[test]
    fn a_threshold_is_strict_and_says_itself() {
        let p = alexs();
        assert_eq!(
            p.words(&Plain),
            "mass above 3e24 kg and o2_fraction below 0.25"
        );
        assert!(p.eval(&world(3.1e24, Some(0.21)), false).holds);
        assert!(!p.eval(&world(3e24, Some(0.21)), false).holds);
        assert!(!p.eval(&world(3.1e24, Some(0.25)), false).holds);
    }

    #[test]
    fn what_is_not_met_is_named() {
        let p = alexs();
        assert_eq!(
            p.unmet(&world(1e24, None), &Plain),
            [
                "it needs mass above 3e24 kg",
                "no o2_fraction (atmosphere.o2_fraction)"
            ]
        );
        assert!(p.unmet(&world(4e24, Some(0.1)), &Plain).is_empty());
    }
}
