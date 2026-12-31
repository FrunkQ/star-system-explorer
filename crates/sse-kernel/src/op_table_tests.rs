//! The op table (`Request::TABLE`, `#[derive(OpTable)]`) against what the
//! kernel really does. Each op is declared once, on its `Request` variant;
//! these checks hold every row to the contract cases (core and areas):
//! what it answers, that a reading op changes nothing, and that the
//! TypeScript copy of the table is the one the kernel makes.

use crate::protocol::*;
use crate::Kernel;
use serde_json::Value;
use std::collections::{BTreeMap, BTreeSet};
use std::path::PathBuf;

fn root() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../..")
}

fn json(p: &str) -> Value {
    serde_json::from_str(&std::fs::read_to_string(root().join(p)).unwrap()).unwrap()
}

/// The contract's request files: the core sequence, then each area's.
fn sequences() -> Vec<(String, Value)> {
    let mut v = vec![("core".to_string(), json("tests/contract/requests.json"))];
    let mut areas: Vec<PathBuf> = std::fs::read_dir(root().join("tests/contract/areas"))
        .unwrap()
        .map(|e| e.unwrap().path())
        .filter(|p| p.extension().is_some_and(|e| e == "json"))
        .collect();
    areas.sort();
    for p in areas {
        let name = p.file_stem().unwrap().to_string_lossy().to_string();
        let reqs = serde_json::from_str(&std::fs::read_to_string(&p).unwrap()).unwrap();
        v.push((name, reqs));
    }
    v
}

/// Everything a later call can see: the stack, the universe's chronicle and
/// record, its branches and look-aheads, and the jobs. Caches are left out:
/// keeping a result is not a write.
fn seen(k: &Kernel) -> String {
    let stack = k.stack.as_ref().map(|(s, _)| s.hash.hex());
    let u = k.universe.as_ref().map(|u| {
        (
            u.root.to_string(),
            u.chronicle.head().hex(),
            u.chronicle.len(),
            u.record.head().hex(),
            u.record.len(),
            u.branches
                .iter()
                .map(|(b, h)| format!("{b}={}", h.hex()))
                .collect::<Vec<_>>(),
            u.looks.keys().cloned().collect::<Vec<_>>(),
            u.packs.len(),
        )
    });
    let jobs: Vec<u32> = k.jobs.keys().copied().collect();
    format!("{stack:?} {u:?} {jobs:?} {}", k.next_job)
}

/// One step of a contract sequence: (sequence, case number, op, the
/// response's type, whether what a later call can see changed).
type Step = (String, usize, String, String, bool);

/// Run every contract sequence as `contract::run` does, noting each step.
fn steps() -> Vec<Step> {
    let packs = crate::contract::load_packs(&root().join("tests/fixtures/packs"));
    let ran = sse_each::each(sequences(), |(name, reqs)| {
        let mut out = Vec::new();
        let mut k = Kernel::new();
        let mut branch = String::new();
        for (i, r) in reqs.as_array().unwrap().iter().enumerate() {
            let req = crate::contract::expand(r, &packs, &branch);
            let op = req["op"].as_str().unwrap_or("").to_string();
            let before = seen(&k);
            let resp: Value = serde_json::from_str(&k.handle_json(&req.to_string())).unwrap();
            let changed = seen(&k) != before;
            if resp["type"] == "branch_opened" {
                branch = resp["branch"].as_str().unwrap().to_string();
            }
            let ty = resp["type"].as_str().unwrap_or("").to_string();
            out.push((name.clone(), i, op, ty, changed));
        }
        out
    });
    ran.into_iter().flatten().collect()
}

fn row(op: &str) -> Option<&'static OpDef> {
    Request::TABLE.iter().find(|d| d.op == op)
}

/// Every response type the kernel has, from the `Response` enum's source
/// (serde's snake case of each variant).
fn response_types() -> BTreeSet<String> {
    let src = std::fs::read_to_string(root().join("crates/sse-kernel/src/protocol.rs")).unwrap();
    let start = src.find("pub enum Response {").unwrap();
    let body = &src[start..];
    let body = &body[..body.find("\n}\n").unwrap()];
    body.lines()
        .filter_map(|l| l.strip_prefix("    "))
        .filter(|l| l.chars().next().is_some_and(|c| c.is_ascii_uppercase()))
        .map(|l| {
            let name: String = l
                .chars()
                .take_while(|c| c.is_ascii_alphanumeric())
                .collect();
            let mut s = String::new();
            for (i, c) in name.chars().enumerate() {
                if c.is_uppercase() && i > 0 {
                    s.push('_');
                }
                s.extend(c.to_lowercase());
            }
            s
        })
        .collect()
}

/// Who may ask each op (the one permission check, `sse_core::access`): a
/// player's machine may change only its own working state (the opening, its
/// what-if branches, jobs, held flights) and send intents; every other write,
/// and the GM's truth (`record`, `export_chronicle`), needs the GM. A new
/// write that a player may send is a decision, made here, never a default.
#[test]
fn every_op_says_who_may_ask_it() {
    const PLAYER_WRITES: [&str; 15] = [
        "set_caller",
        "load_stack",
        "open_universe",
        "import_chronicle",
        "take_copy",
        "branch",
        "branch_set",
        "discard",
        "start_job",
        "step_job",
        "cancel_job",
        "hold_flights",
        "run_formation",
        "send_intent",
        "replay",
    ];
    for d in Request::TABLE {
        assert!(
            ["gm", "seat"].contains(&d.needs) || !d.needs.is_empty(),
            "{}",
            d.op
        );
        if !d.reads {
            let want = if PLAYER_WRITES.contains(&d.op) {
                "seat"
            } else {
                "gm"
            };
            assert_eq!(d.needs, want, "{} writes: who may ask it", d.op);
        }
    }
    for op in ["record", "export_chronicle"] {
        let d = Request::TABLE.iter().find(|d| d.op == op).unwrap();
        assert_eq!(d.needs, "gm", "{op} is the GM's truth");
    }
}

#[test]
fn the_table_is_well_formed() {
    let mut names = BTreeSet::new();
    let types = response_types();
    assert!(types.contains("error") && types.contains("weather_read"));
    for d in Request::TABLE {
        assert!(names.insert(d.op), "{} is declared twice", d.op);
        assert!(!d.edge.is_empty(), "{}", d.op);
        for a in d.answers {
            assert!(
                types.contains(*a),
                "{} answers {a}, which is no response type",
                d.op
            );
            assert_ne!(
                *a, "error",
                "{}: every op may answer error; leave it out",
                d.op
            );
        }
    }
    // The wire names are serde's: every op name parses as a request.
    for d in Request::TABLE {
        let r = serde_json::from_value::<Request>(serde_json::json!({ "op": d.op }));
        if let Err(e) = r {
            assert!(!e.to_string().contains("unknown variant"), "{}: {e}", d.op);
        }
    }
}

/// Every op answers only what its row declares (or an error), in every
/// contract case; and a reading op leaves everything a later call can see
/// as it was.
#[test]
fn every_op_answers_as_declared_and_reading_ops_change_nothing() {
    let mut faults = Vec::new();
    for (seq, i, op, ty, changed) in steps() {
        let Some(d) = row(&op) else {
            continue; // the contract's deliberate unknown op
        };
        if ty != "error" && !d.answers.contains(&ty.as_str()) {
            faults.push(format!(
                "{seq} case {i}: {op} answered {ty}, not in its row's answers {:?}",
                d.answers
            ));
        }
        if d.reads && changed {
            faults.push(format!(
                "{seq} case {i}: {op} is declared `reads` but changed what a later call sees"
            ));
        }
    }
    assert!(faults.is_empty(), "{}", faults.join("\n"));
}

/// The check goes red: a reading op that writes, and an answer not declared.
#[test]
fn the_table_check_fails_a_wrong_row() {
    let mut k = Kernel::new();
    let packs = crate::contract::load_packs(&root().join("tests/fixtures/packs"));
    let stack = serde_json::json!({"op": "load_stack", "packs": [packs["base-physics"]]});
    let before = seen(&k);
    k.handle_json(&stack.to_string());
    assert_ne!(seen(&k), before, "loading a stack is seen");
    let before = seen(&k);
    k.handle_json(r#"{"op":"open_universe","id":"t","seed":"t"}"#);
    assert_ne!(seen(&k), before, "opening a universe is seen");
    let before = seen(&k);
    let r = k.handle_json(
        r#"{"op":"set_authored","edit":{"address":"u:t/sys:0/body:1","field":"body.mass","value":1.0,"occurred_at_s":0}}"#,
    );
    assert!(r.contains("authored"), "{r}");
    assert_ne!(seen(&k), before, "an authored edit is seen");
    let before = seen(&k);
    k.handle_json(r#"{"op":"state_hash","at_s":0}"#);
    assert_eq!(seen(&k), before, "a state hash is not");
    assert!(row("set_authored").is_some_and(|d| !d.reads));
    assert!(row("state_hash").is_some_and(|d| d.reads));
    assert!(!row("state_hash").unwrap().answers.contains(&"authored"));
}

/// A request's date comes from the table's accessor, not from the JSON.
#[test]
fn a_request_knows_its_date() {
    let r: Request = serde_json::from_str(r#"{"op":"state_hash","at_s":42}"#).unwrap();
    assert_eq!(r.at_s(), Some(42));
    assert_eq!(r.op(), "state_hash");
    let r: Request = serde_json::from_str(r#"{"op":"hello"}"#).unwrap();
    assert_eq!(r.at_s(), None);
    let r: Request = serde_json::from_str(r#"{"op":"read_activity","stars":[],"at_s":7}"#).unwrap();
    assert_eq!(r.at_s(), Some(7));
    let r: Request = serde_json::from_str(r#"{"op":"read_activity","stars":[]}"#).unwrap();
    assert_eq!(r.at_s(), None);
}

/// A request that will not parse is put down to the argument it got wrong,
/// refused with that argument's own code and its name before serde's words.
#[test]
fn a_bad_argument_is_named_at_the_door() {
    let mut k = crate::Kernel::new();
    let mut ask =
        |j: &str| -> serde_json::Value { serde_json::from_str(&k.handle_json(j)).unwrap() };
    let r = ask(r#"{"op":"read_novae","node":{"node":"nonsense"},"from_myr":1,"to_myr":2}"#);
    assert_eq!(r["code"], "bad_pair", "{r}");
    assert!(r["message"].as_str().unwrap().starts_with("node: "), "{r}");
    let r = ask(r#"{"op":"plan_route","from":"earth"}"#);
    assert_eq!(r["code"], "bad_request", "{r}");
    assert_eq!(r["message"], "missing field `ship`", "{r}");
    let r = ask(r#"{"op":"plan_route","ship":7,"from":"earth","fixture":"sol"}"#);
    assert!(r["message"].as_str().unwrap().starts_with("ship: "), "{r}");
    // An unknown op keeps serde's own words.
    let r = ask(r#"{"op":"nonsense"}"#);
    assert!(
        r["message"]
            .as_str()
            .unwrap()
            .starts_with("unknown variant"),
        "{r}"
    );
}

/// Every error code the kernel writes has one of the few kinds callers may
/// branch on: a new code either follows a naming rule (`bad_`, `unknown_`,
/// `no_`, `_refused`, `_failed`) or is given its kind in `error_kind`.
#[test]
fn every_error_code_has_a_kind() {
    fn walk(dir: &std::path::Path, out: &mut Vec<std::path::PathBuf>) {
        for e in std::fs::read_dir(dir).unwrap() {
            let p = e.unwrap().path();
            if p.is_dir() {
                walk(&p, out);
            } else if p.extension().is_some_and(|x| x == "rs")
                && !p.to_string_lossy().contains("test")
            {
                out.push(p);
            }
        }
    }
    let mut files = vec![];
    walk(
        &std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("src"),
        &mut files,
    );
    let mut codes = std::collections::BTreeSet::new();
    for f in files {
        let text = std::fs::read_to_string(&f).unwrap();
        for (i, _) in text.match_indices("err(") {
            let rest = text[i + 4..].trim_start();
            if let Some(r) = rest.strip_prefix('"') {
                let code: String = r.chars().take_while(|c| *c != '"').collect();
                if code
                    .chars()
                    .all(|c| c.is_ascii_lowercase() || c == '_' || c.is_ascii_digit())
                {
                    codes.insert(code);
                }
            }
        }
    }
    assert!(codes.len() > 100, "found {} codes", codes.len());
    let other: Vec<&String> = codes
        .iter()
        .filter(|c| crate::error_kind(c) == "other")
        .collect();
    assert!(other.is_empty(), "codes with no kind: {other:?}");
}

/// The date column (agreed with the time pipeline, PR 1027): top-level dates
/// are universe seconds; the flight ops name the dates deep in their
/// arguments; a log piece's and a committed leg's own times are dates.
#[test]
fn dates_are_declared_on_the_table() {
    let row = |op: &str| Request::TABLE.iter().find(|d| d.op == op).unwrap();
    let arg = |op: &str, a: &str| *row(op).args.iter().find(|x| x.name == a).unwrap();
    assert_eq!(arg("state_hash", "at_s").date, Some("universe"));
    assert_eq!(arg("state_hash", "at_s").api, "date (universe seconds)");
    assert!(row("plan_route").dates.contains(&"**.epoch_s"));
    assert!(row("hello").dates.is_empty());
    assert_eq!(arg("log_flight", "piece").dates, ["at_s", "from_s", "to_s"]);
    assert_eq!(
        arg("commit_flight", "legs").dates,
        ["at_s", "from_s", "to_s"]
    );
    for d in Request::TABLE {
        assert!(
            matches!(d.stability, "settled" | "settling" | "internal"),
            "{}",
            d.op
        );
        for a in d.args {
            assert!(!a.api.is_empty(), "{}.{}", d.op, a.name);
        }
    }
}

/// The TypeScript op table (`packages/contracts/src/generated/ops.ts`) is
/// written from `Request::TABLE` here, like the ts-rs types; CI checks the
/// committed copy is current (`git diff --exit-code` on the folder).
#[test]
fn the_typescript_op_table_is_written() {
    let path = root().join("packages/contracts/src/generated/ops.ts");
    let text = typescript_table();
    std::fs::write(&path, &text).unwrap();
    assert!(text.contains("  survey_surface: { cost: \"heavy\", reads: true"));
    assert!(text
        .contains("  set_home: { cost: \"medium\", reads: false, needs: \"gm\", door: \"shared\""));
    let path = root().join("packages/contracts/src/generated/commands.md");
    let text = commands_reference();
    std::fs::write(&path, &text).unwrap();
    assert!(text.contains("\n## `local_stars`\n"));
}

/// The descriptions the browser kernel reads from a file (`op_read`),
/// written from the table and left alone when nothing changed, so cargo has
/// nothing to rebuild.
#[test]
fn the_op_notes_file_is_written() {
    let mut notes = BTreeMap::new();
    for d in Request::TABLE {
        notes.insert(d.op.to_string(), d.doc);
        for a in d.args.iter().filter(|a| !a.doc.is_empty()) {
            notes.insert(format!("{}.{}", d.op, a.name), a.doc);
        }
    }
    let text = serde_json::to_string_pretty(&notes).unwrap() + "\n";
    let path = root().join(crate::op_read::OP_NOTES);
    if std::fs::read_to_string(&path).ok().as_deref() != Some(text.as_str()) {
        std::fs::write(&path, text).unwrap();
    }
}

/// The reference for every kernel command, written beside the TypeScript
/// table from the same rows: what each does, what it costs, how a write
/// travels, and its arguments.
fn commands_reference() -> String {
    let mut out = String::from(
        "<!-- This file was generated from the kernel's op table (Request::TABLE, crates/sse-kernel). Do not edit it. -->\n\n\
         # Kernel commands\n\n\
         Every command the kernel answers, in declaration order, from its one declaration on its `Request` variant \
         (`handover/how-to-add-an-op.md`). Send one as JSON with its name in `op`, for example \
         `{\"op\": \"hello\"}`; the answer's `type` is one of those listed, or `error`.\n\n\
         - **Cost**: trivial, light, medium or heavy; a device below the class gets the edge note instead.\n\
         - **Reads** changes nothing a later call can see. A **write** names its door: `shared` changes the universe \
         everyone shares and travels only as a logged write intent; `local` changes this machine's working state only; \
         `opening` starts a universe. It names the scopes of state it **touches** (system, clock, sky, flights, stack, \
         record, known, branches, jobs, session): a screen re-reads only when a write touches one of its scopes.\n\
         - **Needs**: who may ask it: `gm` (the game master), `seat` (anyone at the table) or a role.\n\
         - **Stability**: `settled` names and shapes outside callers may rely on; `settling` may still change; \
         `internal` is the app's own.\n\
         - **Dates** on the wire are whole seconds from the universe's origin (`date (universe seconds)`); an offset \
         from its parent's date says so.\n",
    );
    for d in Request::TABLE {
        let cost = serde_json::to_value(d.cost).unwrap();
        let access = match (d.door, d.writes_when) {
            (None, _) => "reads".to_string(),
            (Some(door), None) => format!("writes ({door})"),
            (Some(door), Some(w)) => {
                format!("writes ({door}) when `{w}` is given; otherwise reads")
            }
        };
        let access = if d.touches.is_empty() {
            access
        } else {
            format!("{access}; touches {}", d.touches.join(", "))
        };
        out.push_str(&format!("\n## `{}`\n\n{}\n\n", d.op, d.doc));
        out.push_str(&format!(
            "- {}, {}; needs {}; {}\n- Answers: {}\n- Edge: {}\n",
            cost.as_str().unwrap(),
            access,
            d.needs,
            d.stability,
            d.answers
                .iter()
                .map(|a| format!("`{a}`"))
                .collect::<Vec<_>>()
                .join(", "),
            d.edge
        ));
        if !d.args.is_empty() {
            out.push_str("\n| argument | type | | what |\n|---|---|---|---|\n");
            for a in d.args {
                out.push_str(&format!(
                    "| `{}` | {} | {} | {} |\n",
                    a.name,
                    a.api.replace('|', "\\|"),
                    if a.optional { "optional" } else { "required" },
                    a.doc.replace('|', "\\|").replace("\n\n", " ")
                ));
            }
        }
    }
    out
}

fn typescript_table() -> String {
    let q = |s: &str| serde_json::to_string(s).unwrap();
    let mut out = String::from(
        "// This file was generated from the kernel's op table (Request::TABLE, crates/sse-kernel). Do not edit it.\n\
         // Each op is declared once, on its Request variant: handover/how-to-add-an-op.md.\n\
         import type { Request } from \"./Request\";\n\
         import type { Response } from \"./Response\";\n\n\
         /**\n\
         \x20* Every kernel op: cost class, whether it only reads, who may ask it (`needs`:\n\
         \x20* \"gm\", \"seat\" or a role; ui-contract access.ts), how a write travels (`door`; `writesWhen` names the field that\n\
         \x20* makes a preview a write), the scopes a write `touches`, the response types it gives besides `error`, and its\n\
         \x20* argument names. Descriptions and argument types: `commands.md` beside this file, and `hello`.\n\
         \x20*/\n\
         export const OPS = {\n",
    );
    for d in Request::TABLE {
        let answers: Vec<String> = d.answers.iter().map(|a| q(a)).collect();
        let cost = serde_json::to_value(d.cost).unwrap();
        let door = d
            .door
            .map(|x| format!(", door: {}", q(x)))
            .unwrap_or_default();
        let when = d
            .writes_when
            .map(|x| format!(", writesWhen: {}", q(x)))
            .unwrap_or_default();
        let touches = if d.touches.is_empty() {
            String::new()
        } else {
            let t: Vec<String> = d.touches.iter().map(|x| q(x)).collect();
            format!(", touches: [{}]", t.join(", "))
        };
        let list = |xs: &[&str]| xs.iter().map(|x| q(x)).collect::<Vec<_>>().join(", ");
        let dates = if d.dates.is_empty() {
            String::new()
        } else {
            format!(", dates: [{}]", list(d.dates))
        };
        let args: Vec<String> = d
            .args
            .iter()
            .map(|a| {
                let mut x = format!("{{ name: {}", q(a.name));
                if a.optional {
                    x.push_str(", optional: true");
                }
                if let Some(t) = a.date {
                    x.push_str(&format!(", date: {}", q(t)));
                }
                if !a.dates.is_empty() {
                    x.push_str(&format!(", dates: [{}]", list(a.dates)));
                }
                x + " }"
            })
            .collect();
        out.push_str(&format!(
            "  {}: {{ cost: {}, reads: {}, needs: {}{}{}{}, stability: {}{}, answers: [{}], args: [{}] }},\n",
            d.op,
            cost,
            d.reads,
            q(d.needs),
            door,
            when,
            touches,
            q(d.stability),
            dates,
            answers.join(", "),
            args.join(", ")
        ));
    }
    out.push_str(
        "} as const;\n\n\
         /** A kernel op's name. */\n\
         export type Op = keyof typeof OPS;\n\
         /** The request of one op. */\n\
         export type Ask<O extends Op> = Extract<Request, { op: O }>;\n\
         /** What one op may answer: its declared response types, or an error. */\n\
         export type Answer<O extends Op> = Extract<Response, { type: (typeof OPS)[O][\"answers\"][number] | \"error\" }>;\n\
         /** How a write travels: the shared universe (a logged write intent), this machine only, or opening a universe. */\n\
         export type Door = \"shared\" | \"local\" | \"opening\";\n\
         /** Whether outside callers may rely on an op (`settled`), it may still change, or it is the app's own. */\n\
         export type Stability = \"settled\" | \"settling\" | \"internal\";\n\
         /** A date argument: whole seconds from the universe's origin, or seconds from its parent's date. */\n\
         export type DateKind = \"universe\" | \"from_parent\";\n\
         /** Who may ask an op (the one permission check): \"gm\", \"seat\" or a role; an op not in the table needs the GM. */\n\
         export function needsOf(op: string): string {\n\
         \x20 return Object.prototype.hasOwnProperty.call(OPS, op) ? OPS[op as Op].needs : \"gm\";\n\
         }\n\
         /** A scope of state a write can touch (KR2c): a screen keeps what it read until a write touching its scope lands. */\n\
         export type Scope = \"system\" | \"clock\" | \"sky\" | \"flights\" | \"stack\" | \"record\" | \"known\" | \"branches\" | \"jobs\" | \"session\";\n\
         /** The scopes a write touches; none for a read (or an op this build does not know: every scope, to be safe). */\n\
         export function touchesOf(op: string): readonly Scope[] {\n\
         \x20 if (!Object.prototype.hasOwnProperty.call(OPS, op)) return ALL_SCOPES;\n\
         \x20 const d = OPS[op as Op] as { touches?: readonly Scope[] };\n\
         \x20 return d.touches ?? [];\n\
         }\n\
         /** Every scope. */\n\
         export const ALL_SCOPES: readonly Scope[] = [\"system\", \"clock\", \"sky\", \"flights\", \"stack\", \"record\", \"known\", \"branches\", \"jobs\", \"session\"];\n\
         /** Whether an op only reads (any other op may write). */\n\
         export function readsOnly(op: string): boolean {\n\
         \x20 return Object.prototype.hasOwnProperty.call(OPS, op) && OPS[op as Op].reads;\n\
         }\n",
    );
    out
}
