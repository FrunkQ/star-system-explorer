//! The op table (`Request::TABLE`, `#[derive(OpTable)]`) against what the
//! kernel really does. Each op is declared once, on its `Request` variant;
//! these checks hold every row to the contract cases (core and areas):
//! what it answers, that a reading op changes nothing, and that the
//! TypeScript copy of the table is the one the kernel makes.

use crate::protocol::*;
use crate::Kernel;
use serde_json::Value;
use std::collections::BTreeSet;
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
    let mut out = Vec::new();
    for (name, reqs) in sequences() {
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
    }
    out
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
    const PLAYER_WRITES: [&str; 14] = [
        "set_caller",
        "load_stack",
        "open_universe",
        "import_chronicle",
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
        if d.gm {
            assert!(
                d.needs == "gm" || d.op == "send_intent",
                "{} runs on the GM's machine only",
                d.op
            );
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

/// The TypeScript op table (`packages/contracts/src/generated/ops.ts`) is
/// written from `Request::TABLE` here, like the ts-rs types; CI checks the
/// committed copy is current (`git diff --exit-code` on the folder).
#[test]
fn the_typescript_op_table_is_written() {
    let path = root().join("packages/contracts/src/generated/ops.ts");
    let text = typescript_table();
    std::fs::write(&path, &text).unwrap();
    assert!(text.contains("  survey_surface: { cost: \"heavy\", reads: true"));
    assert!(text.contains(
        "  set_home: { cost: \"medium\", reads: false, gm: true, needs: \"gm\", door: \"shared\""
    ));
    let path = root().join("packages/contracts/src/generated/commands.md");
    let text = commands_reference();
    std::fs::write(&path, &text).unwrap();
    assert!(text.contains("\n## `local_stars`\n"));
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
         - **GM**: only the game master's machine sends it.\n",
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
            "- {}, {}{}\n- Answers: {}\n- Edge: {}\n",
            cost.as_str().unwrap(),
            access,
            if d.gm { ", GM only" } else { "" },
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
                    "| `{}` | `{}` | {} | {} |\n",
                    a.name,
                    a.ty,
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
         \x20* Every kernel op: cost class, whether it only reads, whether only the GM's machine sends it, who may ask it (`needs`:\n\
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
        let args: Vec<String> = d.fields().map(q).collect();
        out.push_str(&format!(
            "  {}: {{ cost: {}, reads: {}, gm: {}, needs: {}{}{}{}, answers: [{}], args: [{}] }},\n",
            d.op,
            cost,
            d.reads,
            d.gm,
            q(d.needs),
            door,
            when,
            touches,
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
