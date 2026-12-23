//! One formula worked out at many places in one go (RB8). A kernel loop that
//! asks a block at every depth of a column pays for the block's steps once
//! per depth; here each step is chosen once and runs down the whole list.
//! Each place gets the same operations in the same order as
//! [`crate::compiled`], so the same bits (`many_matches_one_at_a_time`).
//!
//! It only ever gives answers: a formula with a choice in it does not build,
//! and a run in which any step fails or is not finite gives none. The caller
//! then asks one place at a time, which works, or says what was wrong.

use crate::{number, Bin, Expr, Func, Parsed};

/// Places worked out together; a longer list is taken in turns.
pub const BATCH: usize = 64;
/// Letters and lines a formula may hold here (its columns live on the stack).
const COLUMNS: usize = 16;

type Column = [f64; BATCH];
type Step = Box<dyn Fn(&mut Ctx<'_>, &mut Column) -> Option<()> + Send + Sync>;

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
        let mut x = [[0.0; BATCH]; COLUMNS];
        let mut memo = [[0.0; BATCH]; COLUMNS];
        let mut answer = [0.0; BATCH];
        for (turn, out) in out.chunks_mut(BATCH).enumerate() {
            let n = out.len();
            for (k, column) in x[..self.letters].iter_mut().enumerate() {
                letter(k, turn * BATCH, &mut column[..n]);
            }
            let mut c = Ctx {
                n,
                x: &x,
                lines: &self.lines,
                memo: &mut memo,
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
        _ => return None,
    })
}
