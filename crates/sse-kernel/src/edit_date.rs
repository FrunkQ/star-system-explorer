//! When a person's edit takes hold (ED16).
//!
//! An edit is dated by the time in view, and a later date wins. So a figure
//! typed while looking at an earlier date lost to one set at a later date:
//! the card took it, read the system back, and showed the old figure again
//! (a tester, 29 Dec 2026: "mass and radii undo themself"). A system is read
//! at its present, not at the date in view, so an edit is dated no earlier
//! than what the record holds there for the same facts: the last figure
//! typed is the one that stands, and an Undo takes it back.
use crate::protocol::Request;
use crate::*;

/// The date of the latest event, up to `read_s`, that sets or clears one of
/// `facts`, when that is later than `at_s`; else `at_s`.
fn over_what_is_held(ch: &Chronicle, facts: &[(Address, String)], at_s: i64, read_s: i64) -> i64 {
    let touches = |e: &Event| {
        facts.iter().any(|(a, f)| {
            let set = e.body.payload.set.get(a);
            let unset = e.body.payload.unset.get(a);
            set.is_some_and(|r| r.contains_key(f)) || unset.is_some_and(|r| r.contains(f))
        })
    };
    ch.events()
        .iter()
        .filter(|e| (at_s..=read_s).contains(&e.body.activated_at.s) && touches(e))
        .map(|e| e.body.activated_at.s)
        .max()
        .unwrap_or(at_s)
}

impl Kernel {
    /// The date an edit of these facts takes hold, asked for at `at_s`, on
    /// the main line or a what-if `branch`.
    pub(crate) fn edit_holds_from(
        &mut self,
        facts: &[(&str, &str)],
        at_s: i64,
        branch: Option<&str>,
    ) -> i64 {
        let named: Vec<(Address, String)> = facts
            .iter()
            .filter_map(|(a, f)| Some((a.parse().ok()?, f.to_string())))
            .collect();
        let mut held = at_s;
        for system in named
            .iter()
            .filter_map(|(a, _)| system_of(a))
            .collect::<std::collections::BTreeSet<_>>()
        {
            let own: Vec<_> = named
                .iter()
                .filter(|(a, _)| system.contains(a))
                .cloned()
                .collect();
            let found = self.on_system_line(&system.to_string(), branch, |ch, _, run| {
                // Reading the present costs a read of the system, so only
                // where something later is held at all.
                if over_what_is_held(ch, &own, at_s, i64::MAX) == at_s {
                    return Ok(at_s);
                }
                let read_s = adopt::read_second(ch, &system, run)?;
                Ok(over_what_is_held(ch, &own, at_s, read_s))
            });
            // An address outside this universe is refused by the edit itself.
            held = held.max(found.unwrap_or(at_s));
        }
        held
    }

    /// A person's edit (`set_value`, `set_values`), dated to hold.
    pub(crate) fn dated_to_hold(&mut self, req: Request) -> Request {
        match req {
            Request::SetAuthored { mut edit } => {
                edit.occurred_at_s =
                    self.edit_holds_from(&[(&edit.address, &edit.field)], edit.occurred_at_s, None);
                Request::SetAuthored { edit }
            }
            Request::SetAuthoredBatch {
                edits,
                occurred_at_s,
                evidence,
                source,
            } => {
                let facts: Vec<_> = edits
                    .iter()
                    .map(|e| (e.address.as_str(), e.field.as_str()))
                    .collect();
                let occurred_at_s = self.edit_holds_from(&facts, occurred_at_s, None);
                Request::SetAuthoredBatch {
                    edits,
                    occurred_at_s,
                    evidence,
                    source,
                }
            }
            other => other,
        }
    }
}
