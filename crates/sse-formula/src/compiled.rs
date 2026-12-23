//! Formulas compiled when they load (equation block design 8B, the fallback;
//! Alex's ruling of 29 Nov, equation blocks audit question 3).
//!
//! A checked formula becomes a tree of closures, one per step, built once at
//! load. Running it calls the closures; no step is looked up by number, and
//! no record of which inputs were read is kept unless asked for. Each step
//! does exactly what the walk in [`crate::Parsed`] does, in the same order
//! and through the same [`crate::number`], so the results are the same bits
//! and the refusals the same words (`compiled_matches_the_walk` holds every
//! base formula to that). A choice still works out only the side it takes,
//! and a line only when something needs it.
//!
//! Speed is then never a reason to write a block's maths again in Rust.

use crate::{number, Bin, Cmp, Expr, Func, Parsed};

/// Most lines and inputs a compiled formula holds (one bit each); a formula
/// past this runs by the walk.
pub const MAX_SLOTS: usize = 64;
/// Lines a short formula holds: its steps are kept in a list this long.
pub const SHORT: usize = 8;

type Value = Box<dyn Fn(&mut Ctx<'_>) -> Result<f64, String> + Send + Sync>;
type Test = Box<dyn Fn(&mut Ctx<'_>) -> Result<bool, String> + Send + Sync>;

pub(crate) struct Ctx<'a> {
    x: &'a [f64],
    lines: &'a [(String, Value)],
    memo: &'a mut [f64],
    done: u64,
    used: u64,
}

/// A formula compiled at load.
pub struct Compiled {
    lines: Vec<(String, Value)>,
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

fn line(k: usize, c: &mut Ctx<'_>) -> Result<f64, String> {
    if c.done & (1u64 << k) != 0 {
        return Ok(c.memo[k]);
    }
    let lines = c.lines;
    let (name, f) = &lines[k];
    let v = f(c).map_err(|e| format!("{name}: {e}"))?;
    c.memo[k] = v;
    c.done |= 1u64 << k;
    Ok(v)
}

impl Compiled {
    /// Compile a checked formula, or `None` when it holds more lines or
    /// inputs than [`MAX_SLOTS`] (it then runs by the walk).
    pub fn new(p: &Parsed) -> Option<Compiled> {
        if p.lines.len() > MAX_SLOTS || p.inputs.len() > MAX_SLOTS {
            return None;
        }
        let lines = p
            .lines
            .iter()
            .map(|(name, root, _)| Some((name.clone(), value(&p.exprs, *root)?)))
            .collect::<Option<Vec<_>>>()?;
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

    /// The outputs in order, and a bit for each input that was read.
    pub fn run(&self, x: &[f64]) -> Result<(Vec<f64>, u64), String> {
        let mut memo = [0.0; MAX_SLOTS];
        let mut c = Ctx {
            x,
            lines: &self.lines,
            memo: &mut memo,
            done: 0,
            used: 0,
        };
        let mut outs = vec![0.0; self.n_out];
        for &(k, o) in &self.outputs {
            outs[o] = line(k, &mut c)?;
        }
        Ok((outs, c.used))
    }

    /// [`Compiled::run`] into `outs` (one place per output, in order), with
    /// no allocation: the same steps, so the same bits.
    pub fn run_into(&self, x: &[f64], outs: &mut [f64]) -> Result<(), String> {
        // A short formula keeps its steps in a short list (nothing is read
        // before it is written, so its size changes no answer).
        if self.lines.len() <= SHORT {
            let mut memo = [0.0; SHORT];
            return self.run_with(x, &mut memo, outs);
        }
        let mut memo = [0.0; MAX_SLOTS];
        self.run_with(x, &mut memo, outs)
    }

    fn run_with(&self, x: &[f64], memo: &mut [f64], outs: &mut [f64]) -> Result<(), String> {
        let mut c = Ctx {
            x,
            lines: &self.lines,
            memo,
            done: 0,
            used: 0,
        };
        for &(k, o) in &self.outputs {
            outs[o] = line(k, &mut c)?;
        }
        Ok(())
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

/// A value step. `None` only for a malformed tree, which the checks at load
/// never pass; the walk then reports it in its own words.
fn value(ex: &[Expr], e: usize) -> Option<Value> {
    Some(match &ex[e] {
        Expr::Whole(n) => {
            let v = f64::from(*n);
            Box::new(move |_| Ok(v))
        }
        Expr::Pi => Box::new(|_| Ok(sse_core::math::PI)),
        Expr::Input(i) => {
            let i = *i;
            Box::new(move |c| {
                c.used |= 1u64 << i;
                Ok(c.x[i])
            })
        }
        Expr::Line(k) => {
            let k = *k;
            Box::new(move |c| line(k, c))
        }
        Expr::Neg(a) => {
            let a = value(ex, *a)?;
            Box::new(move |c| Ok(-a(c)?))
        }
        Expr::Bin(b, a, q) => {
            let (a, q, op) = (value(ex, *a)?, value(ex, *q)?, op_of(*b));
            Box::new(move |c| {
                let (x, y) = (a(c)?, q(c)?);
                number(op, &[x, y])
            })
        }
        Expr::Call(op, args) => {
            let op = *op;
            let args = args
                .iter()
                .map(|a| value(ex, *a))
                .collect::<Option<Vec<_>>>()?;
            match args.len() {
                1 => {
                    let a = args.into_iter().next()?;
                    Box::new(move |c| {
                        let x = a(c)?;
                        number(op, &[x])
                    })
                }
                // Two and three letters (max, clamp) make no list: a block
                // run in a kernel loop is asked millions of times.
                2 => {
                    let mut args = args.into_iter();
                    let (a, b) = (args.next()?, args.next()?);
                    Box::new(move |c| {
                        let v = [a(c)?, b(c)?];
                        number(op, &v)
                    })
                }
                3 => {
                    let mut args = args.into_iter();
                    let (a, b, d) = (args.next()?, args.next()?, args.next()?);
                    Box::new(move |c| {
                        let v = [a(c)?, b(c)?, d(c)?];
                        number(op, &v)
                    })
                }
                _ => Box::new(move |c| {
                    let mut v = Vec::with_capacity(args.len());
                    for a in &args {
                        v.push(a(c)?);
                    }
                    number(op, &v)
                }),
            }
        }
        Expr::If(t, a, b) => {
            let (t, a, b) = (test(ex, *t)?, value(ex, *a)?, value(ex, *b)?);
            Box::new(move |c| if t(c)? { a(c) } else { b(c) })
        }
        _ => return None,
    })
}

fn test(ex: &[Expr], e: usize) -> Option<Test> {
    Some(match &ex[e] {
        Expr::Cmp(op, a, b) => {
            let (a, b, op) = (value(ex, *a)?, value(ex, *b)?, *op);
            Box::new(move |c| {
                let (p, q) = (a(c)?, b(c)?);
                Ok(match op {
                    Cmp::Less => p < q,
                    Cmp::AtMost => p <= q,
                    Cmp::Greater => p > q,
                    Cmp::AtLeast => p >= q,
                    Cmp::Equal => p == q,
                })
            })
        }
        Expr::And(a, b) => {
            let (a, b) = (test(ex, *a)?, test(ex, *b)?);
            Box::new(move |c| Ok(a(c)? && b(c)?))
        }
        Expr::Or(a, b) => {
            let (a, b) = (test(ex, *a)?, test(ex, *b)?);
            Box::new(move |c| Ok(a(c)? || b(c)?))
        }
        Expr::Not(a) => {
            let a = test(ex, *a)?;
            Box::new(move |c| Ok(!a(c)?))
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
    }
}
