//! Who may see and do what: the one permission check (architecture review
//! row 14, thread "Build one permission check", 6 Dec 2026).
//!
//! Before this module the answer was worked out in about fourteen places with
//! five word sets ("gm", "all", "everyone", "*", "gm-only"), and the kernel
//! took the asker's audience, seat and writer from the request itself. Now:
//!
//! - every ask comes from a [`Caller`]: a seat id, an authority, an audience
//!   and the roles it holds. The session says who the caller is, never the
//!   request (`Kernel::set_caller`);
//! - every op declares what it [`needs`](holds) in the op table: `gm` (only
//!   the game master), `seat` (anyone at the table, reads shown through their
//!   own audience) or a role (`fly`, `plot`, `scan`, ...; the GM holds every
//!   role, a player the roles their seat lists). Crew roles are only new
//!   values here, never new checks;
//! - [`audience_for`] is the one rule for which audience a read is shown to;
//! - [`sees`] is the one rule for whether a note, holding or link with an
//!   audience and a tier is shown to a viewer.
//!
//! The TypeScript twin is `packages/ui-contract/src/access.ts`. Both are run
//! against the same cases, `tests/access/cases.json`, so they cannot drift.

use serde::{Deserialize, Serialize};

/// The game master's audience and seat id: sees everything.
pub const GM: &str = "gm";
/// The shared table's audience. An item for `everyone` is seen by every audience.
pub const EVERYONE: &str = "everyone";
/// In a rule (a tag grant): every audience except the GM's. Never a seat's audience.
pub const PLAYERS: &str = "players";

/// Joins audiences into one (CN2): a screen that plays several roles sees as
/// `cartographer+pilot` and knows whatever any of them knows. Only a seat or
/// a read names a joined audience; a view, a grant or a reveal is always given
/// to one of its members, so each role keeps its own knowledge.
pub const JOIN: char = '+';

/// The audiences `audience` sees as: itself, or each one it joins.
pub fn members(audience: &str) -> impl Iterator<Item = &str> {
    audience.split(JOIN)
}

/// The op-table need any seat meets.
pub const NEED_SEAT: &str = "seat";
/// The op-table need only the GM meets.
pub const NEED_GM: &str = "gm";

#[derive(Clone, Copy, PartialEq, Eq, Debug, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Authority {
    Gm,
    Player,
}

/// Who is asking: the seat the session opened as.
#[derive(Clone, PartialEq, Eq, Debug, Serialize, Deserialize)]
pub struct Caller {
    pub seat: String,
    pub authority: Authority,
    pub audience: String,
    /// Roles the seat holds beyond `seat` (crew roles, later).
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub roles: Vec<String>,
}

impl Default for Caller {
    fn default() -> Self {
        Caller::gm()
    }
}

impl Caller {
    /// The game master (the default: the machine that opened the universe).
    pub fn gm() -> Caller {
        Caller {
            seat: GM.into(),
            authority: Authority::Gm,
            audience: GM.into(),
            roles: vec![],
        }
    }
    pub fn is_gm(&self) -> bool {
        self.authority == Authority::Gm
    }
    /// Is this a caller a seat may be? A player never takes a reserved audience.
    pub fn check(&self) -> Result<(), String> {
        seat_audience(self.authority, &self.audience)
    }
}

/// Does `caller` meet an op's need?
pub fn holds(caller: &Caller, need: &str) -> bool {
    caller.is_gm()
        || need == NEED_SEAT
        || (need != NEED_GM && caller.roles.iter().any(|r| r == need))
}

/// The refusal when `caller` may not send `op`, which needs `need`.
pub fn may(caller: &Caller, op: &str, need: &str) -> Result<(), String> {
    if holds(caller, need) {
        return Ok(());
    }
    Err(if need == NEED_GM {
        format!("only the game master may {op}")
    } else {
        format!(
            "seat {} does not hold the role {need} that {op} needs",
            caller.seat
        )
    })
}

/// The audience a read is shown to. The GM may ask as any audience and,
/// asking for none, sees as the GM. A player sees only as their own, whatever
/// the request names; naming another audience is refused, never widened.
pub fn audience_for(caller: &Caller, asked: Option<&str>) -> Result<String, String> {
    if caller.is_gm() {
        return Ok(asked.filter(|a| !a.is_empty()).unwrap_or(GM).to_string());
    }
    match asked {
        None | Some("") => Ok(caller.audience.clone()),
        Some(a) if a == caller.audience => Ok(a.to_string()),
        Some(a) => Err(format!(
            "seat {} sees as {}, not {a}",
            caller.seat, caller.audience
        )),
    }
}

/// The writer an ask is recorded under: the GM may name one (a program, an
/// agent, `transfer`); a player's writes are always their own seat's.
pub fn writer_for(caller: &Caller, asked: Option<&str>) -> String {
    if caller.is_gm() {
        asked.filter(|a| !a.is_empty()).unwrap_or(GM).to_string()
    } else {
        caller.seat.clone()
    }
}

/// A name an audience may be given a view, a grant or a reveal under: one
/// plain word, never the GM's, never the rule wildcard, never dotted (a dot
/// collides with the grant fields `observe.view.<audience>.default`).
pub fn audience_name(a: &str) -> Result<(), String> {
    if a.is_empty() {
        return Err("an audience needs a name".into());
    }
    if a == GM || a == "all" {
        return Err("the game master sees everything already".into());
    }
    if a == PLAYERS || a == "*" {
        return Err(format!(
            "{a:?} means every player in a rule, not one audience"
        ));
    }
    if !a.bytes().all(|c| {
        c.is_ascii_lowercase() || c.is_ascii_digit() || c == b'_' || c == b'-' || c == b':'
    }) {
        return Err(format!(
            "audience {a:?}: lower-case letters, digits, '_', '-' and ':' only"
        ));
    }
    Ok(())
}

/// May a seat with this authority see as this audience? The GM's seat sees as
/// `gm`; a player seat as `everyone` (the table), a named audience, or several
/// of those joined ([`JOIN`]).
pub fn seat_audience(authority: Authority, audience: &str) -> Result<(), String> {
    match authority {
        Authority::Gm if audience == GM => Ok(()),
        Authority::Gm => Err(format!(
            "the game master's seat sees as {GM:?}, not {audience:?}"
        )),
        Authority::Player => members(audience)
            .filter(|a| *a != EVERYONE)
            .try_for_each(audience_name),
    }
}

/// Does a rule written for `rule` (an audience, or [`PLAYERS`]) apply to `audience`?
pub fn rule_applies(rule: &str, audience: &str) -> bool {
    rule == audience || (rule == PLAYERS && audience != GM)
}

/// Is an item (a note, holding or link) for `item` (audience names; `["everyone"]`
/// for the whole table, `["gm"]` for the GM alone) at `tier` shown to `viewer`,
/// whose data view there shows `shown` tiers (`None`: no view applies)? The GM
/// sees everything; an untiered item goes wherever its audience does.
pub fn sees(viewer: &str, item: &[String], tier: Option<&str>, shown: Option<&[String]>) -> bool {
    if viewer == GM {
        return true;
    }
    let audience = item
        .iter()
        .any(|a| a == EVERYONE || members(viewer).any(|m| a == m));
    audience
        && match tier {
            None => true,
            Some(t) => shown.is_some_and(|s| s.iter().any(|x| x == t)),
        }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::Value as J;

    fn caller(j: &J) -> Caller {
        serde_json::from_value(j.clone()).expect("a caller")
    }
    fn strs(j: &J) -> Vec<String> {
        j.as_array()
            .unwrap()
            .iter()
            .map(|s| s.as_str().unwrap().to_string())
            .collect()
    }
    fn opt(j: &J) -> Option<&str> {
        j.as_str()
    }
    fn res(r: Result<impl Serialize, String>) -> J {
        match r {
            Ok(v) => serde_json::json!({ "ok": v }),
            Err(_) => serde_json::json!({ "refused": true }),
        }
    }

    /// The cases the TypeScript twin also runs (`tests/ui/access.test.ts`).
    #[test]
    fn the_shared_cases_hold() {
        let path = concat!(env!("CARGO_MANIFEST_DIR"), "/../../tests/access/cases.json");
        let text = std::fs::read_to_string(path).expect("tests/access/cases.json");
        let cases: Vec<J> = serde_json::from_str(&text).expect("cases parse");
        assert!(cases.len() > 30, "the shared cases are all there");
        for c in &cases {
            let a = &c["args"];
            let got = match c["fn"].as_str().unwrap() {
                "holds" => J::Bool(holds(&caller(&a[0]), a[1].as_str().unwrap())),
                "audience_for" => res(audience_for(&caller(&a[0]), opt(&a[1]))),
                "writer_for" => J::String(writer_for(&caller(&a[0]), opt(&a[1]))),
                "audience_name" => res(audience_name(a[0].as_str().unwrap()).map(|_| true)),
                "seat_audience" => res(seat_audience(
                    serde_json::from_value(a[0].clone()).unwrap(),
                    a[1].as_str().unwrap(),
                )
                .map(|_| true)),
                "rule_applies" => {
                    J::Bool(rule_applies(a[0].as_str().unwrap(), a[1].as_str().unwrap()))
                }
                "sees" => {
                    let shown = a[3].as_array().map(|_| strs(&a[3]));
                    J::Bool(sees(
                        a[0].as_str().unwrap(),
                        &strs(&a[1]),
                        opt(&a[2]),
                        shown.as_deref(),
                    ))
                }
                f => panic!("unknown case fn {f}"),
            };
            assert_eq!(got, c["expect"], "{}", c["why"]);
        }
    }

    #[test]
    fn a_player_never_sees_as_the_gm_by_leaving_the_audience_out() {
        let p = Caller {
            seat: "crew".into(),
            authority: Authority::Player,
            audience: "crew".into(),
            roles: vec![],
        };
        assert_eq!(audience_for(&p, None).unwrap(), "crew");
        assert!(audience_for(&p, Some(GM)).is_err());
        assert_eq!(writer_for(&p, Some(GM)), "crew");
    }
}
