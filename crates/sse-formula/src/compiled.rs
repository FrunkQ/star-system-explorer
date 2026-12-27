//! Formulas compiled when they load (equation block design 8B, the fallback;
//! Alex's ruling of 29 Nov, equation blocks audit question 3).
//!
//! A checked formula becomes a tree of closures, one per step, built once at
//! load. Running it calls the closures; no step is looked up by number. Each
//! step does exactly what the walk in [`crate::Parsed`] does, in the same
//! order and with the same maths as [`crate::number`], so the results are
//! the same bits (`compiled_matches_the_walk` holds every base formula to
//! that). A choice still works out only the side it takes, and a line only
//! when something needs it.
//!
//! A step hands on a plain number and marks the run when it refuses; a
//! marked run gives no answer, and the caller walks the formula once to
//! word the refusal. So the common case carries no error text, a step reads
//! its letters, lines and fixed numbers in place, and a step made only of
//! fixed numbers (`2 / 7`) is worked out once, at load.
//!
//! Speed is then never a reason to write a block's maths again in Rust.

use crate::{number, Bin, Cmp, Expr, Func, Parsed};
use sse_core::math as m;

/// Most lines and inputs a compiled formula holds (one bit each); a formula
/// past this runs by the walk.
pub const MAX_SLOTS: usize = 64;
/// Lines a short formula holds: its steps are kept in a list this long.
pub const SHORT: usize = 8;

type Value = Box<dyn Fn(&mut Ctx<'_>) -> f64 + Send + Sync>;
type Test = Box<dyn Fn(&mut Ctx<'_>) -> bool + Send + Sync>;

pub(crate) struct Ctx<'a> {
    x: &'a [f64],
    lines: &'a [Arg],
    memo: &'a mut [f64],
    done: u64,
    used: u64,
    /// A step refused: the numbers after it mean nothing.
    refused: bool,
}

impl Ctx<'_> {
    /// A step's answer, refused when it is no finite number.
    #[inline(always)]
    fn held(&mut self, v: f64) -> f64 {
        self.refused |= !v.is_finite();
        v
    }
}

/// What a step reads: a fixed number, a letter, a line, or another step.
enum Arg {
    Fixed(f64),
    Letter(usize),
    Line(usize),
    Step(Value),
}

impl Arg {
    #[inline(always)]
    fn get(&self, c: &mut Ctx<'_>) -> f64 {
        match self {
            Arg::Fixed(v) => *v,
            Arg::Letter(i) => {
                c.used |= 1u64 << i;
                c.x[*i]
            }
            Arg::Line(k) if c.done & (1u64 << k) != 0 => c.memo[*k],
            Arg::Line(k) => line(*k, c),
            Arg::Step(f) => f(c),
        }
    }
}

/// A formula compiled at load.
pub struct Compiled {
    lines: Vec<Arg>,
    /// (line, output index) for each line that is an output, in line order.
    outputs: Vec<(usize, usize)>,
    n_out: usize,
}

impl std::fmt::Debug for Compiled {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("Compiled")
            .field("lines", &self.lines.len())
            .finish()
    }
}

/// A line worked out for the first time in this run, and kept.
fn line(k: usize, c: &mut Ctx<'_>) -> f64 {
    let lines = c.lines;
    let v = lines[k].get(c);
    c.memo[k] = v;
    c.done |= 1u64 << k;
    v
}

impl Compiled {
    /// Compile a checked formula, or `None` when it holds more lines or
    /// inputs than [`MAX_SLOTS`] (it then runs by the walk).
    pub fn new(p: &Parsed) -> Option<Compiled> {
        Compiled::with(p, &[])
    }

    /// The same with some letters fixed (`Some` in `fixed`, by letter): every
    /// step made only of fixed numbers is worked out here, once, so a loop
    /// that changes one letter repeats only the steps that letter moves. The
    /// same bits as handing the letters over each time.
    pub fn with(p: &Parsed, fixed: &[Option<f64>]) -> Option<Compiled> {
        if p.lines.len() > MAX_SLOTS || p.inputs.len() > MAX_SLOTS {
            return None;
        }
        let mut lines: Vec<Arg> = Vec::with_capacity(p.lines.len());
        for (_, root, _) in &p.lines {
            let l = value(
                &p.exprs,
                *root,
                &Known {
                    fixed,
                    lines: &lines,
                },
            )?;
            lines.push(l);
        }
        let outputs = p
            .lines
            .iter()
            .enumerate()
            .filter_map(|(k, (_, _, o))| o.map(|o| (k, o)))
            .collect();
        Some(Compiled {
            lines,
            outputs,
            n_out: p.outputs.len(),
        })
    }

    /// The outputs in order, and a bit for each input that was read; `None`
    /// when a step refused (the walk words why).
    pub fn run(&self, x: &[f64]) -> Option<(Vec<f64>, u64)> {
        let mut memo = [0.0; MAX_SLOTS];
        let mut outs = vec![0.0; self.n_out];
        let used = self.run_with(x, &mut memo, &mut outs)?;
        Some((outs, used))
    }

    /// [`Compiled::run`] into `outs` (one place per output, in order), with
    /// no allocation: the same steps, so the same bits.
    pub fn run_into(&self, x: &[f64], outs: &mut [f64]) -> Option<()> {
        // A short formula keeps its steps in a short list (nothing is read
        // before it is written, so its size changes no answer).
        if self.lines.len() <= SHORT {
            let mut memo = [0.0; SHORT];
            return self.run_with(x, &mut memo, outs).map(|_| ());
        }
        let mut memo = [0.0; MAX_SLOTS];
        self.run_with(x, &mut memo, outs).map(|_| ())
    }

    fn run_with(&self, x: &[f64], memo: &mut [f64], outs: &mut [f64]) -> Option<u64> {
        let mut c = Ctx {
            x,
            lines: &self.lines,
            memo,
            done: 0,
            used: 0,
            refused: false,
        };
        for &(k, o) in &self.outputs {
            outs[o] = Arg::Line(k).get(&mut c);
        }
        (!c.refused).then_some(c.used)
    }
}

fn op_of(b: Bin) -> Func {
    match b {
        Bin::Add => Func::Add,
        Bin::Sub => Func::Subtract,
        Bin::Mul => Func::Multiply,
        Bin::Div => Func::Divide,
        Bin::Pow => Func::Power,
    }
}

/// A step of `op` on `args`, worked out now when every one is a fixed number
/// (and the step does not refuse them).
fn step(op: Func, args: Vec<Arg>) -> Option<Arg> {
    let fixed: Option<Vec<f64>> = args
        .iter()
        .map(|a| match a {
            Arg::Fixed(v) => Some(*v),
            _ => None,
        })
        .collect();
    if let Some(v) = fixed.and_then(|v| number(op, &v).ok()) {
        return Some(Arg::Fixed(v));
    }
    let n = args.len();
    let mut args = args.into_iter();
    let mut next = || args.next();
    // The commonest steps have their own closure; each does what `number`
    // does, and a division by zero is caught by its answer not being finite.
    Some(Arg::Step(match (op, n) {
        (Func::Add, 2) => {
            let (a, b) = (next()?, next()?);
            Box::new(move |c| {
                let (x, y) = (a.get(c), b.get(c));
                c.held(x + y)
            })
        }
        (Func::Subtract, 2) => {
            let (a, b) = (next()?, next()?);
            Box::new(move |c| {
                let (x, y) = (a.get(c), b.get(c));
                c.held(x - y)
            })
        }
        (Func::Multiply, 2) => {
            let (a, b) = (next()?, next()?);
            Box::new(move |c| {
                let (x, y) = (a.get(c), b.get(c));
                c.held(x * y)
            })
        }
        (Func::Divide, 2) => {
            let (a, b) = (next()?, next()?);
            Box::new(move |c| {
                let (x, y) = (a.get(c), b.get(c));
                c.held(x / y)
            })
        }
        (Func::Power, 2) => {
            let (a, b) = (next()?, next()?);
            Box::new(move |c| {
                let (x, y) = (a.get(c), b.get(c));
                c.held(m::pow(x, y))
            })
        }
        (Func::Min, 2) => {
            let (a, b) = (next()?, next()?);
            Box::new(move |c| {
                let (x, y) = (a.get(c), b.get(c));
                c.held(x.min(y))
            })
        }
        (Func::Max, 2) => {
            let (a, b) = (next()?, next()?);
            Box::new(move |c| {
                let (x, y) = (a.get(c), b.get(c));
                c.held(x.max(y))
            })
        }
        (Func::Sqrt, 1) => {
            let a = next()?;
            Box::new(move |c| {
                let x = a.get(c);
                c.held(m::sqrt(x))
            })
        }
        (Func::Exp, 1) => {
            let a = next()?;
            Box::new(move |c| {
                let x = a.get(c);
                c.held(m::exp(x))
            })
        }
        (_, 1..=3) => {
            let list = [next(), next(), next()];
            Box::new(move |c| {
                let mut v = [0.0; 3];
                for (v, a) in v.iter_mut().zip(list.iter().flatten()) {
                    *v = a.get(c);
                }
                number(op, &v[..n]).unwrap_or_else(|_| c.held(f64::NAN))
            })
        }
        _ => return None,
    }))
}

/// What is already known while compiling: the letters fixed, and the lines
/// before this one.
struct Known<'a> {
    fixed: &'a [Option<f64>],
    lines: &'a [Arg],
}

/// A value step. `None` only for a malformed tree, which the checks at load
/// never pass; the walk then reports it in its own words.
fn value(ex: &[Expr], e: usize, known: &Known<'_>) -> Option<Arg> {
    Some(match &ex[e] {
        Expr::Whole(n) => Arg::Fixed(f64::from(*n)),
        Expr::Pi => Arg::Fixed(m::PI),
        Expr::Input(i) => match known.fixed.get(*i) {
            Some(Some(v)) => Arg::Fixed(*v),
            _ => Arg::Letter(*i),
        },
        Expr::Line(k) => match known.lines.get(*k) {
            Some(Arg::Fixed(v)) => Arg::Fixed(*v),
            _ => Arg::Line(*k),
        },
        Expr::Neg(a) => match value(ex, *a, known)? {
            Arg::Fixed(v) => Arg::Fixed(-v),
            a => Arg::Step(Box::new(move |c| -a.get(c))),
        },
        Expr::Bin(b, a, q) => step(
            op_of(*b),
            vec![value(ex, *a, known)?, value(ex, *q, known)?],
        )?,
        Expr::Call(op, args) => {
            let args = args
                .iter()
                .map(|a| value(ex, *a, known))
                .collect::<Option<Vec<_>>>()?;
            step(*op, args)?
        }
        Expr::If(t, a, b) => {
            let (t, a, b) = (
                test(ex, *t, known)?,
                value(ex, *a, known)?,
                value(ex, *b, known)?,
            );
            Arg::Step(Box::new(move |c| if t(c) { a.get(c) } else { b.get(c) }))
        }
        _ => return None,
    })
}

fn test(ex: &[Expr], e: usize, known: &Known<'_>) -> Option<Test> {
    Some(match &ex[e] {
        Expr::Cmp(op, a, b) => {
            let (a, b, op) = (value(ex, *a, known)?, value(ex, *b, known)?, *op);
            Box::new(move |c| {
                let (p, q) = (a.get(c), b.get(c));
                match op {
                    Cmp::Less => p < q,
                    Cmp::AtMost => p <= q,
                    Cmp::Greater => p > q,
                    Cmp::AtLeast => p >= q,
                    Cmp::Equal => p == q,
                }
            })
        }
        Expr::And(a, b) => {
            let (a, b) = (test(ex, *a, known)?, test(ex, *b, known)?);
            Box::new(move |c| a(c) && b(c))
        }
        Expr::Or(a, b) => {
            let (a, b) = (test(ex, *a, known)?, test(ex, *b, known)?);
            Box::new(move |c| a(c) || b(c))
        }
        Expr::Not(a) => {
            let a = test(ex, *a, known)?;
            Box::new(move |c| !a(c))
        }
        _ => return None,
    })
}

#[cfg(test)]
mod tests {
    use crate::Parsed;
    use serde_json::json;

    /// A guard: the compiled form, like the walk, works out the second test
    /// of an `and` only when the first holds, and only the side a choice
    /// takes, so `ln` of a negative number is never reached.
    #[test]
    fn compiled_guards_like_the_walk() {
        let cfg = json!({
            "name": "Whether a number is past its guard",
            "formula": "y = if x > 0 and ln(x) > 1 then ln(x) else 0",
            "inputs": {"x": {"kind": "model.number", "unit": "1"}},
            "outputs": {"y": {"kind": "model.number", "unit": "1"}},
            "logic": true,
            "explain": {"curious": "A guard.", "science": "A guarded logarithm."},
            "examples": [{"x": 100.0, "y": 4.605170185988092}]
        });
        let p = Parsed::new(Some(&cfg)).expect("loads");
        assert!(p.compiled.is_some());
        for x in [-1.0, 0.0, 2.0, 10.0] {
            let (w, f) = (p.walk_numbers(&[x]), p.run_numbers(&[x]));
            assert_eq!(format!("{w:?}"), format!("{f:?}"), "at {x}");
            assert!(f.is_ok(), "at {x}: {f:?}");
        }
        assert_eq!(p.run_numbers(&[-1.0]).unwrap()[0], 0.0);
        // A letter fixed to a number the guard keeps out is still guarded.
        for x in [-1.0, 0.0, 2.0, 10.0] {
            let c = super::Compiled::with(&p, &[Some(x)]).expect("compiles");
            let (fixed, _) = c.run(&[f64::NAN]).expect("not refused");
            assert_eq!(fixed, p.run_numbers(&[x]).unwrap(), "at {x}");
        }
    }
}
