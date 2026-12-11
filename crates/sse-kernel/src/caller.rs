//! The kernel door's half of the one permission check (`sse_core::access`,
//! thread "Build one permission check", 6 Dec 2026).
//!
//! Every request is asked by the kernel's caller, the seat its session
//! opened as, never by whatever the request names. Before an op runs, `admit`:
//! - refuses it when the caller does not hold what the op table says it
//!   `needs` (`gm`, `seat` or a role);
//! - sets the audience a read is shown to from the caller (a player sees as
//!   themselves; leaving the audience out never means the GM's);
//! - checks an audience a write grants or reveals to is a plain audience;
//! - records a player's writes under their own seat, whatever writer or
//!   author the request names, and lets a player send intents only as itself.

use crate::protocol::{args, CallerFields, Who};
use crate::*;
use sse_core::access::{self, Caller};

/// What a seat may send and what applies without asking (the seat plan's `may_send` and `auto_approve`), given to
/// `set_caller` so the kernel judges its own caller's intents by the one rule.
#[derive(Clone, PartialEq, Debug, serde::Deserialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct SeatRules {
    #[serde(default)]
    pub may_send: Vec<String>,
    #[serde(default)]
    pub auto_approve: Vec<sse_trigger::intents::AutoApprove>,
}

impl Kernel {
    /// Let `req` in as the caller may ask it, or say why not.
    pub(crate) fn admit(&self, req: &mut Request) -> Result<(), Response> {
        let d = req.def();
        let c = &self.caller;
        access::may(c, d.op, d.needs).map_err(|e| err("not_permitted", e))?;
        let refused = |e: String| err("not_permitted", e);
        let bad_audience = |e: String| err("bad_audience", e);
        let CallerFields {
            audience,
            writer,
            by,
            seat,
        } = req.caller_fields();
        match audience {
            Some(Who::Text(a)) if d.reads => {
                *a = access::audience_for(c, Some(a)).map_err(refused)?
            }
            Some(Who::MaybeText(a)) if d.reads => {
                *a = Some(access::audience_for(c, a.as_deref()).map_err(refused)?)
            }
            Some(Who::Text(a)) => access::audience_name(a).map_err(bad_audience)?,
            Some(Who::MaybeText(Some(a))) => access::audience_name(a).map_err(bad_audience)?,
            _ => {}
        }
        if !c.is_gm() {
            for w in [writer, by].into_iter().flatten() {
                if let Who::MaybeText(w) = w {
                    *w = Some(access::writer_for(c, w.as_deref()));
                }
            }
            if let Some(Who::Text(s)) = seat {
                if *s != c.seat {
                    return Err(refused(format!(
                        "seat {} sends as itself, not as {s}",
                        c.seat
                    )));
                }
            }
        }
        if !c.is_gm() {
            if let Request::SendIntent {
                for_seat: Some(_), ..
            } = req
            {
                return Err(refused(
                    "only the game master's machine names the seat a request comes from".into(),
                ));
            }
            if let Request::Scene {
                observe: Some(_), ..
            } = req
            {
                return Err(refused(
                    "what an audience may know is the game master's to draft".into(),
                ));
            }
        }
        Ok(())
    }

    pub(crate) fn set_caller(
        &mut self,
        args::SetCaller { caller, rules }: args::SetCaller,
    ) -> Result<Response, Response> {
        let c: Caller = serde_json::from_value(caller)
            .map_err(|e| err("bad_request", format!("caller: {e}")))?;
        c.check().map_err(|e| err("bad_request", e))?;
        let rules: Option<SeatRules> = rules
            .map(serde_json::from_value)
            .transpose()
            .map_err(|e| err("bad_request", format!("rules: {e}")))?;
        // A lowered kernel never goes back up: the same seat only, and its rules may only narrow.
        let narrower = match (&rules, &self.rules) {
            (None, _) => true,
            (Some(n), None) => n.may_send.is_empty() && n.auto_approve.is_empty(),
            (Some(n), Some(o)) => {
                n.may_send.iter().all(|m| o.may_send.contains(m))
                    && n.auto_approve.iter().all(|a| o.auto_approve.contains(a))
            }
        };
        if !self.caller.is_gm() && (c != self.caller || !narrower) {
            return Err(err(
                "not_permitted",
                format!("seat {} cannot become another seat", self.caller.seat),
            ));
        }
        let r = Response::CallerSet {
            seat: c.seat.clone(),
            audience: c.audience.clone(),
        };
        self.caller = c;
        self.rules = rules;
        Ok(r)
    }

    /// This kernel's own caller as a seat of the one intent rule: the GM's sends every kind; a player's sends what
    /// its rules say (nothing when none were given).
    pub(crate) fn own_seat(
        &self,
        reg: &sse_trigger::intents::IntentRegistry,
    ) -> sse_trigger::intents::Seat {
        use sse_trigger::intents::Seat;
        let c = &self.caller;
        let base = if c.is_gm() {
            Seat::gm(reg)
        } else {
            Seat::table()
        };
        let rules = self.rules.clone().unwrap_or_else(|| SeatRules {
            may_send: if c.is_gm() { reg.names() } else { vec![] },
            auto_approve: vec![],
        });
        Seat {
            id: c.seat.clone(),
            label: String::new(),
            audience: c.audience.clone(),
            authority: c.authority,
            may_send: rules.may_send,
            auto_approve: rules.auto_approve,
            roles: c.roles.clone(),
            ..base
        }
    }

    pub(crate) fn replay(
        &mut self,
        args::Replay { request }: args::Replay,
    ) -> Result<Response, Response> {
        if matches!(*request, Request::Replay { .. } | Request::SetCaller { .. }) {
            return Err(err("bad_request", "a replayed change is one plain request"));
        }
        let was = std::mem::replace(&mut self.caller, Caller::gm());
        let rules = self.rules.take();
        let r = self.handle(*request);
        self.caller = was;
        self.rules = rules;
        Ok(r)
    }
}
