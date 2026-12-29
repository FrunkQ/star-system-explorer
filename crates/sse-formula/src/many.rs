//! One formula worked out at many places in one go (RB8). A kernel loop that
//! asks a block at every depth of a column pays for the block's steps once
//! per depth; here each step is chosen once and runs down the whole list.
//! Each place gets the same operations in the same order as
//! [`crate::compiled`], so the same bits (`many_matches_one_at_a_time`).
//!
//! A line all of whose letters are one number for the whole list (the date, a
//! setting) is worked out once and handed to every place, and so is such a
//! part of a line (`shared`).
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
    /// How many places there are, while `n` is the one of a shared step.
    all: usize,
    /// A bit for each letter that is one number for the whole list.
    same: u64,
}

/// A formula's first answer, for many places at once.
pub struct Many {
    lines: Vec<Step>,
    /// The line of the answer asked for, then those of any others: all are
    /// worked out, for a refusal in one is the formula's.
    outputs: Vec<usize>,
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
    /// `first`: which of the formula's answers is wanted.
    pub fn new(p: &Parsed, first: usize) -> Option<Many> {
        if p.lines.len() > COLUMNS || p.inputs.len() > COLUMNS {
            return None;
        }
        let mut reads: Vec<u64> = vec![];
        let mut lines = vec![];
        for (_, root, _) in &p.lines {
            let ex = Tree {
                ex: &p.exprs,
                lines: &reads,
            };
            lines.push(step(&ex, *root)?);
            let these = ex.reads(*root);
            reads.push(these);
        }
        let of = |o: usize| p.lines.iter().position(|(_, _, x)| *x == Some(o));
        let mut outputs = vec![of(first)?];
        for o in (0..p.outputs.len()).filter(|o| *o != first) {
            outputs.push(of(o)?);
        }
        Some(Many {
            lines,
            outputs,
            letters: p.inputs.len(),
        })
    }

    /// The answer at each place, into `out`; `letter(k, column)` fills
    /// letter `k` for the places from `at` on, and `same` has a bit for each
    /// letter that is one number for them all. None where any place fails.
    pub fn run(
        &self,
        out: &mut [f64],
        same: u64,
        letter: impl Fn(usize, usize, &mut [f64]),
    ) -> Option<()> {
        // A short formula clears only a few columns (each place is written
        // before it is read, so the size changes no answer).
        const FEW: usize = 6;
        if self.letters <= FEW && self.lines.len() <= FEW {
            let (mut x, mut memo) = ([[0.0; BATCH]; FEW], [[0.0; BATCH]; FEW]);
            return self.run_in(out, same, letter, &mut x, &mut memo);
        }
        let mut x = [[0.0; BATCH]; COLUMNS];
        let mut memo = [[0.0; BATCH]; COLUMNS];
        self.run_in(out, same, letter, &mut x, &mut memo)
    }

    /// [`Many::run`] with room for the letters and the lines.
    fn run_in(
        &self,
        out: &mut [f64],
        same: u64,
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
                all: n,
                same,
            };
            for k in &self.outputs {
                line(*k, &mut c, &mut answer)?;
            }
            out.copy_from_slice(&c.memo[self.outputs[0]][..n]);
        }
        Some(())
    }
}

fn line(k: usize, c: &mut Ctx<'_>, out: &mut Column) -> Option<()> {
    if c.done & (1u64 << k) == 0 {
        // Kept for every place, though a shared step asked for one: all this
        // line reads is then shared too, so it gives one number.
        let (lines, n) = (c.lines, c.n);
        lines[k](c, out)?;
        if n < c.all {
            let one = out[0];
            out[n..c.all].fill(one);
        }
        c.memo[k][..c.all].copy_from_slice(&out[..c.all]);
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

/// The formula's steps, and the letters each line so far reads.
struct Tree<'a> {
    ex: &'a [Expr],
    lines: &'a [u64],
}

impl Tree<'_> {
    /// A bit for each letter a step reads, through any lines it reads.
    fn reads(&self, e: usize) -> u64 {
        match &self.ex[e] {
            Expr::Input(i) => 1u64 << i,
            // A line reads only lines before it.
            Expr::Line(k) => self.lines.get(*k).copied().unwrap_or(u64::MAX),
            Expr::Neg(a) | Expr::Not(a) => self.reads(*a),
            Expr::Bin(_, a, b) | Expr::Cmp(_, a, b) | Expr::And(a, b) | Expr::Or(a, b) => {
                self.reads(*a) | self.reads(*b)
            }
            Expr::Call(_, args) => args.iter().fold(0, |r, a| r | self.reads(*a)),
            Expr::If(t, a, b) => self.reads(*t) | self.reads(*a) | self.reads(*b),
            Expr::Whole(_) | Expr::Pi => 0,
        }
    }
}

/// A step, worked out once for the whole list where all it reads is one
/// number for the list.
fn step(ex: &Tree<'_>, e: usize) -> Option<Step> {
    let each = each_step(ex, e)?;
    if !matches!(ex.ex[e], Expr::Bin(..) | Expr::Call(..) | Expr::If(..)) {
        return Some(each);
    }
    let reads = ex.reads(e);
    Some(Box::new(move |c, out| {
        if c.n == 1 || reads & !c.same != 0 {
            return each(c, out);
        }
        let n = core::mem::replace(&mut c.n, 1);
        let done = each(c, out);
        c.n = n;
        done?;
        let one = out[0];
        out[1..n].fill(one);
        Some(())
    }))
}

fn each_step(ex: &Tree<'_>, e: usize) -> Option<Step> {
    Some(match &ex.ex[e] {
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
fn test(ex: &Tree<'_>, e: usize) -> Option<Test> {
    Some(match &ex.ex[e] {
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
