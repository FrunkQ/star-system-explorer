//! Steady burns from a drift (VS2): a craft that already moves cannot use
//! the straight torch flight, which starts at rest beside a world. It flies
//! two burns of equal length, one at each end of the flight, with a coast
//! between where the drive is strong enough: the first bends its drift onto
//! the line, the second matches the speed of what it meets. The laws are the
//! blocks [`TWO_BURNS`] and [`UNDER_PUSH`]; the code here only looks for the
//! burn length and the date the drive and the fuel allow.

use crate::kepler::{add, norm, V3};
use sse_physics::Law;

/// The two pushes, along one direction, that turn a drift into a meeting.
pub const TWO_BURNS: &str = "sse.flight.two_burns";
/// Place and speed under a steady push, along one direction.
pub const UNDER_PUSH: &str = "sse.flight.under_push";

/// Halvings when looking for a burn length or a date: past a double's digits. A flight that burns the whole way
/// spends speed as the square root of the time it has to spare, so a date found loosely is a price found badly.
const HALVINGS: u32 = 52;
/// How much longer each date tried is than the last, while looking for the first the ship can make.
const LONGER: f64 = 1.25;
/// Dates tried before giving up: from any start, past the age of any campaign.
const DATES: u32 = 120;

/// Two equal burns and the coast between, in the star's frame.
#[derive(Clone, Copy, PartialEq, Debug)]
pub struct TwoBurns {
    /// Start of the first burn to the end of the second, s.
    pub span_s: f64,
    /// Length of each burn, s.
    pub burn_s: f64,
    /// Steady push of each burn, m/s².
    pub first: V3,
    pub second: V3,
}

/// What a flight must do: how far off a drift would leave the craft (m), and
/// the change of speed that matches what it meets (m/s).
#[derive(Clone, Copy, PartialEq, Debug)]
pub struct Task {
    pub miss: V3,
    pub speed_change: V3,
}

impl TwoBurns {
    fn over(law: &Law, k: &Task, span_s: f64, burn_s: f64) -> Result<TwoBurns, String> {
        let mut out = TwoBurns {
            span_s,
            burn_s,
            first: [0.0; 3],
            second: [0.0; 3],
        };
        for i in 0..3 {
            let mut pushes = [0.0; 2];
            law.run_into(&[k.miss[i], k.speed_change[i], span_s, burn_s], &mut pushes)?;
            [out.first[i], out.second[i]] = pushes;
        }
        Ok(out)
    }

    /// The harder of the two pushes, m/s².
    pub fn hardest(&self) -> f64 {
        norm(self.first).max(norm(self.second))
    }

    /// Change of speed of each burn, m/s.
    pub fn dv_m_s(&self) -> [f64; 2] {
        [
            norm(self.first) * self.burn_s,
            norm(self.second) * self.burn_s,
        ]
    }

    /// How far a craft moving at `v` when the first burn starts has come `t` seconds on, and how it moves then.
    pub fn at(&self, v: V3, t: f64) -> Result<(V3, V3), String> {
        let law = sse_physics::law(UNDER_PUSH)?;
        let t = t.clamp(0.0, self.span_s);
        let coast = (self.span_s - 2.0 * self.burn_s).max(0.0);
        let mut left = t;
        let (mut way, mut v) = ([0.0; 3], v);
        for (push, long) in [
            (self.first, self.burn_s),
            ([0.0; 3], coast),
            (self.second, self.burn_s),
        ] {
            let run = left.min(long);
            for i in 0..3 {
                let mut o = [0.0; 2];
                law.run_into(&[v[i], push[i], run], &mut o)?;
                way[i] += o[0];
                v[i] = o[1];
            }
            left -= run;
            if left <= 0.0 {
                break;
            }
        }
        Ok((way, v))
    }

    /// The push at `t` seconds in: none while it coasts.
    pub fn push_at(&self, t: f64) -> V3 {
        if t < self.burn_s {
            self.first
        } else if t >= self.span_s - self.burn_s {
            self.second
        } else {
            [0.0; 3]
        }
    }
}

/// The two burns that do `task` in `span_s`, as short as a push of `limit`
/// m/s² allows (the shorter the burns, the less speed is spent on them).
/// None where even burning the whole way is not enough.
pub fn within(task: &Task, span_s: f64, limit: f64) -> Result<Option<TwoBurns>, String> {
    let law = sse_physics::law(TWO_BURNS)?;
    if span_s <= 0.0 {
        return Ok(None);
    }
    let whole = TwoBurns::over(&law, task, span_s, 0.5 * span_s)?;
    if whole.hardest() > limit {
        return Ok(None);
    }
    let (mut lo, mut best) = (0.0, whole);
    for _ in 0..HALVINGS {
        let mid = TwoBurns::over(&law, task, span_s, 0.5 * (lo + best.burn_s))?;
        if mid.hardest() <= limit {
            best = mid;
        } else {
            lo = mid.burn_s;
        }
    }
    Ok(Some(best))
}

/// The burns for a date already chosen: within `limit` where the drive can,
/// else burning the whole way at the push the date asks for (a plan's own
/// date can ask a hair more than the drive's figure, as for a torch flight).
pub fn for_date(task: &Task, span_s: f64, limit: Option<f64>) -> Result<TwoBurns, String> {
    if let Some(a) = limit {
        if let Some(b) = within(task, span_s, a)? {
            return Ok(b);
        }
    }
    TwoBurns::over(&sse_physics::law(TWO_BURNS)?, task, span_s, 0.5 * span_s)
}

/// The soonest flight of a push up to `limit` m/s² and at most `budget` m/s
/// of speed spent, to a target whose task changes with the date it is met
/// (`task` of the flight's seconds). None where no date tried can be made.
pub fn soonest(
    task: impl Fn(f64) -> Task,
    limit: f64,
    budget: f64,
) -> Result<Option<TwoBurns>, String> {
    let made = |t: f64| -> Result<Option<TwoBurns>, String> {
        Ok(within(&task(t), t, limit)?.filter(|b| {
            let [x, y] = b.dv_m_s();
            x + y <= budget
        }))
    };
    let (mut lo, mut t) = (0.0, 60.0);
    let mut best = None;
    for _ in 0..DATES {
        best = made(t)?;
        if best.is_some() {
            break;
        }
        lo = t;
        t *= LONGER;
    }
    let Some(mut best) = best else {
        return Ok(None);
    };
    for _ in 0..HALVINGS {
        let mid = 0.5 * (lo + best.span_s);
        match made(mid)? {
            Some(b) => best = b,
            None => lo = mid,
        }
    }
    Ok(Some(best))
}

/// How a craft moves once the first burn is done: its speed while it coasts, or at turnover, m/s.
pub fn cruise_m_s(b: &TwoBurns, v: V3) -> f64 {
    norm(add(v, b.first.map(|a| a * b.burn_s)))
}
