//! One formula worked out at many places in one go (RB8). A kernel loop that
//! asks a block at every depth of a column pays for the block's steps once
//! per depth; here each step is chosen once and runs down the whole list.
//! Each place gets the same operations in the same order as
//! [`crate::compiled`], so the same bits (`many_matches_one_at_a_time`).
//!
//! A choice works out the side its places take, or both where they differ,
//! and each place keeps its own side's answer.
//!
//! It only ever gives answers: a run in which any step fails or is not
//! finite, even on a side its place does not take, gives none. The caller
//! then asks one place at a time, which works, or says what was wrong.

use crate::{number, Bin, Cmp, Expr, Func, Parsed};

/// Places worked out together; a longer list is taken in turns.
pub const BATCH: usize = 64;
/// Letters and lines a formula may hold here (its columns live on the stack).
const COLUMNS: usize = 16;

type Column = [f64; BATCH];
type Step = Box<dyn Fn(&mut Ctx<'_>, &mut Column) -> Option<()> + Send + Sync>;
type Marks = [bool; BATCH];
type Test = Box<dyn Fn(&mut Ctx<'_>, &mut Marks) -> Option<()> + Send + Sync>;

struct Ctx<'a> {
    n: usize,
    x: &'a [Column],
    lines: &'a [Step],
    memo: &'a mut [Column],
    done: u64,
}

/// A formula of one answer, for many places at once.
pub struct Many {
    lines: Vec<Step>,
    output: usize,
    letters: usize,
}

impl std::fmt::Debug for Many {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("Many")
            .field("lines", &self.lines.len())
            .finish()
    }
}

impl Many {
    pub fn new(p: &Parsed) -> Option<Many> {
        if p.lines.len() > COLUMNS || p.inputs.len() > COLUMNS || p.outputs.len() != 1 {
            return None;
        }
        let lines = p
            .lines
            .iter()
            .map(|(_, root, _)| step(&p.exprs, *root))
            .collect::<Option<Vec<_>>>()?;
        Some(Many {
            lines,
            output: p.lines.iter().position(|(_, _, o)| *o == Some(0))?,
            letters: p.inputs.len(),
        })
    }

    /// The answer at each place, into `out`; `letter(k, column)` fills
    /// letter `k` for the places from `at` on. None where any place fails.
    pub fn run(&self, out: &mut [f64], letter: impl Fn(usize, usize, &mut [f64])) -> Option<()> {
        // A short formula clears only a few columns (each place is written
        // before it is read, so the size changes no answer).
        const FEW: usize = 6;
        if self.letters <= FEW && self.lines.len() <= FEW {
            let (mut x, mut memo) = ([[0.0; BATCH]; FEW], [[0.0; BATCH]; FEW]);
            return self.run_in(out, letter, &mut x, &mut memo);
        }
        let mut x = [[0.0; BATCH]; COLUMNS];
        let mut memo = [[0.0; BATCH]; COLUMNS];
        self.run_in(out, letter, &mut x, &mut memo)
    }

    /// [`Many::run`] with room for the letters and the lines.
    fn run_in(
        &self,
        out: &mut [f64],
        letter: impl Fn(usize, usize, &mut [f64]),
        x: &mut [Column],
        memo: &mut [Column],
    ) -> Option<()> {
        let mut answer = [0.0; BATCH];
        for (turn, out) in out.chunks_mut(BATCH).enumerate() {
            let n = out.len();
            for (k, column) in x[..self.letters].iter_mut().enumerate() {
                letter(k, turn * BATCH, &mut column[..n]);
            }
            let mut c = Ctx {
                n,
                x,
                lines: &self.lines,
                memo,
                done: 0,
            };
            line(self.output, &mut c, &mut answer)?;
            out.copy_from_slice(&answer[..n]);
        }
        Some(())
    }
}

fn line(k: usize, c: &mut Ctx<'_>, out: &mut Column) -> Option<()> {
    if c.done & (1u64 << k) == 0 {
        let lines = c.lines;
        lines[k](c, out)?;
        c.memo[k][..c.n].copy_from_slice(&out[..c.n]);
        c.done |= 1u64 << k;
    } else {
        out[..c.n].copy_from_slice(&c.memo[k][..c.n]);
    }
    Some(())
}

/// Every place's answer from its two, refused as [`number`] refuses.
fn both(out: &mut [f64], b: &[f64], f: impl Fn(f64, f64) -> f64) -> Option<()> {
    let mut fine = true;
    for (x, y) in out.iter_mut().zip(b) {
        *x = f(*x, *y);
        fine &= x.is_finite();
    }
    fine.then_some(())
}

fn step(ex: &[Expr], e: usize) -> Option<Step> {
    Some(match &ex[e] {
        Expr::Whole(n) => {
            let v = f64::from(*n);
            Box::new(move |c, out| {
                out[..c.n].fill(v);
                Some(())
            })
        }
        Expr::Pi => Box::new(|c, out| {
            out[..c.n].fill(sse_core::math::PI);
            Some(())
        }),
        Expr::Input(i) => {
            let i = *i;
            Box::new(move |c, out| {
                out[..c.n].copy_from_slice(&c.x[i][..c.n]);
                Some(())
            })
        }
        Expr::Line(k) => {
            let k = *k;
            Box::new(move |c, out| line(k, c, out))
        }
        Expr::Neg(a) => {
            let a = step(ex, *a)?;
            Box::new(move |c, out| {
                a(c, out)?;
                out[..c.n].iter_mut().for_each(|x| *x = -*x);
                Some(())
            })
        }
        Expr::Bin(op, a, b) => {
            let (a, b, op) = (step(ex, *a)?, step(ex, *b)?, *op);
            Box::new(move |c, out| {
                let mut y = [0.0; BATCH];
                a(c, out)?;
                b(c, &mut y)?;
                let (out, y) = (&mut out[..c.n], &y[..c.n]);
                match op {
                    Bin::Add => both(out, y, |p, q| p + q),
                    Bin::Sub => both(out, y, |p, q| p - q),
                    Bin::Mul => both(out, y, |p, q| p * q),
                    // Over zero is never finite, so it is refused too.
                    Bin::Div => both(out, y, |p, q| p / q),
                    Bin::Pow => both(out, y, sse_core::math::pow),
                }
            })
        }
        Expr::Call(op, args) => {
            let op = *op;
            let args = args
                .iter()
                .map(|a| step(ex, *a))
                .collect::<Option<Vec<_>>>()?;
            let mut args = args.into_iter();
            match (args.next(), args.next(), args.next(), args.next()) {
                (Some(a), None, None, None) => Box::new(move |c, out| {
                    a(c, out)?;
                    for x in &mut out[..c.n] {
                        *x = number(op, &[*x]).ok()?;
                    }
                    Some(())
                }),
                (Some(a), Some(b), None, None) => Box::new(move |c, out| {
                    let mut y = [0.0; BATCH];
                    a(c, out)?;
                    b(c, &mut y)?;
                    let (out, y) = (&mut out[..c.n], &y[..c.n]);
                    match op {
                        Func::Max => both(out, y, f64::max),
                        Func::Min => both(out, y, f64::min),
                        _ => {
                            for (x, y) in out.iter_mut().zip(y) {
                                *x = number(op, &[*x, *y]).ok()?;
                            }
                            Some(())
                        }
                    }
                }),
                (Some(a), Some(b), Some(d), None) => Box::new(move |c, out| {
                    let (mut y, mut z) = ([0.0; BATCH], [0.0; BATCH]);
                    a(c, out)?;
                    b(c, &mut y)?;
                    d(c, &mut z)?;
                    for ((x, y), z) in out[..c.n].iter_mut().zip(&y).zip(&z) {
                        *x = number(op, &[*x, *y, *z]).ok()?;
                    }
                    Some(())
                }),
                _ => return None,
            }
        }
        Expr::If(t, a, b) => {
            let (t, a, b) = (test(ex, *t)?, step(ex, *a)?, step(ex, *b)?);
            Box::new(move |c, out| {
                let mut yes = [false; BATCH];
                t(c, &mut yes)?;
                let yes = &yes[..c.n];
                if yes.iter().all(|y| *y) {
                    return a(c, out);
                }
                b(c, out)?;
                if yes.iter().any(|y| *y) {
                    let mut x = [0.0; BATCH];
                    a(c, &mut x)?;
                    for ((o, x), yes) in out.iter_mut().zip(&x).zip(yes) {
                        if *yes {
                            *o = *x;
                        }
                    }
                }
                Some(())
            })
        }
        _ => return None,
    })
}

/// A yes or no at every place. The second test of an `and` (an `or`) is
/// worked out only where some place's first leaves it open.
fn test(ex: &[Expr], e: usize) -> Option<Test> {
    Some(match &ex[e] {
        Expr::Cmp(op, a, b) => {
            let (a, b, op) = (step(ex, *a)?, step(ex, *b)?, *op);
            Box::new(move |c, yes| {
                let (mut x, mut y) = ([0.0; BATCH], [0.0; BATCH]);
                a(c, &mut x)?;
                b(c, &mut y)?;
                let holds: fn(&f64, &f64) -> bool = match op {
                    Cmp::Less => |p, q| p < q,
                    Cmp::AtMost => |p, q| p <= q,
                    Cmp::Greater => |p, q| p > q,
                    Cmp::AtLeast => |p, q| p >= q,
                    Cmp::Equal => |p, q| p == q,
                };
                for ((yes, x), y) in yes[..c.n].iter_mut().zip(&x).zip(&y) {
                    *yes = holds(x, y);
                }
                Some(())
            })
        }
        Expr::And(a, b) => either(test(ex, *a)?, test(ex, *b)?, true),
        Expr::Or(a, b) => either(test(ex, *a)?, test(ex, *b)?, false),
        Expr::Not(a) => {
            let a = test(ex, *a)?;
            Box::new(move |c, yes| {
                a(c, yes)?;
                yes[..c.n].iter_mut().for_each(|y| *y = !*y);
                Some(())
            })
        }
        _ => return None,
    })
}

/// Two tests joined: the second decides where the first says `open`.
fn either(a: Test, b: Test, open: bool) -> Test {
    Box::new(move |c, yes| {
        a(c, yes)?;
        if yes[..c.n].contains(&open) {
            let mut second = [false; BATCH];
            b(c, &mut second)?;
            for (y, s) in yes[..c.n].iter_mut().zip(&second) {
                if *y == open {
                    *y = *s;
                }
            }
        }
        Some(())
    })
}
