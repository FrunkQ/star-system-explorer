//! What `#[derive(OpTable)]`'s code leans on: reading one argument of a
//! request, and the ops' descriptions, which the browser kernel reads from a
//! file beside it instead of compiling them in (size review, 27 Dec 2026).

use crate::protocol::{ArgDef, ArgError, OpDef};
use std::collections::BTreeMap;
use std::sync::OnceLock;

/// A request that would not read: serde's reason and, when one argument is
/// to blame, that argument.
pub(crate) struct BadRequest {
    pub error: serde_json::Error,
    pub arg: Option<ArgError>,
}

impl From<serde_json::Error> for BadRequest {
    fn from(error: serde_json::Error) -> Self {
        BadRequest { error, arg: None }
    }
}

impl BadRequest {
    /// An argument the op cannot do without was left out.
    #[cold]
    pub fn missing(op: &'static str, arg: &'static str) -> Self {
        BadRequest {
            error: <serde_json::Error as serde::de::Error>::missing_field(arg),
            arg: Some(ArgError {
                op,
                arg,
                code: "bad_request",
                message: format!("missing field `{arg}`"),
            }),
        }
    }
}

/// Take one argument out of a request and read it as its own type: one copy
/// of this per type, however many ops have such an argument. `at` is its op
/// and its refusal code, for naming it when it will not read.
#[inline(never)]
pub(crate) fn read_arg<T: serde::de::DeserializeOwned>(
    obj: &mut serde_json::Map<String, serde_json::Value>,
    arg: &'static str,
    at: Option<(&'static str, &'static str)>,
) -> Result<Option<T>, BadRequest> {
    let Some(x) = obj.remove(arg) else {
        return Ok(None);
    };
    match serde_json::from_value(x) {
        Ok(v) => Ok(Some(v)),
        Err(error) => Err(refused(arg, at, error)),
    }
}

#[cold]
fn refused(
    arg: &'static str,
    at: Option<(&'static str, &'static str)>,
    error: serde_json::Error,
) -> BadRequest {
    let arg = at.map(|(op, code)| ArgError {
        op,
        arg,
        code,
        message: format!("{arg}: {error}"),
    });
    BadRequest { error, arg }
}

/// Every op's description under its name, and each argument's under
/// `op.argument`: written from the op table by the kernel's tests, as the
/// TypeScript op table beside it is.
pub(crate) const OP_NOTES: &str = "packages/contracts/src/generated/op-notes.json";

/// A text of the op table that only `hello` and the tests read: compiled in
/// natively, left out of the browser kernel (`description` reads it there).
pub(crate) const fn compiled_note(text: &'static str) -> &'static str {
    if sse_builtin::FETCHED {
        ""
    } else {
        text
    }
}

fn fetched(name: &str) -> &'static str {
    static NOTES: OnceLock<BTreeMap<String, String>> = OnceLock::new();
    NOTES
        .get_or_init(|| {
            sse_core::json::from_text(sse_builtin::text(OP_NOTES)).expect("the op notes file reads")
        })
        .get(name)
        .map_or("", String::as_str)
}

/// What an op does, in words.
pub(crate) fn description(d: &OpDef) -> &'static str {
    if sse_builtin::FETCHED {
        fetched(d.op)
    } else {
        d.doc
    }
}

/// What an argument of an op is, in words (empty when it has no comment).
pub(crate) fn arg_description(d: &OpDef, a: &ArgDef) -> &'static str {
    if sse_builtin::FETCHED {
        fetched(&format!("{}.{}", d.op, a.name))
    } else {
        a.doc
    }
}
