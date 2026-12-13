//! The TypeScript fact table (`packages/contracts/src/generated/facts.ts`),
//! written from the kernel's built-in fact table here, as ops.ts is from the
//! op table; CI checks the committed copy is current (`git diff
//! --exit-code` on the folder). Pack names (`provides.other.facts`) and kept
//! kinds join at load; the screens read those through the kernel.

#[test]
fn the_typescript_fact_table_is_written() {
    let path = crate::sol_tests::root().join("packages/contracts/src/generated/facts.ts");
    let text = typescript_facts();
    std::fs::write(&path, &text).unwrap();
    assert!(text.contains("  \"body.mass\": { shape: \"number\", unit: \"kg\""));
}

fn typescript_facts() -> String {
    let rows = crate::builtin_fact_rows().expect("the built-in fact table");
    let table = sse_record::facts::FactTable::from_packs(&[("sse.kernel".into(), rows)])
        .expect("the built-in fact table reads");
    let q = |s: &str| serde_json::to_string(s).unwrap();
    let row = |k: &sse_record::facts::FactKind| {
        let mut parts = vec![format!(
            "shape: {}",
            serde_json::to_string(&k.shape).unwrap()
        )];
        if let Some(u) = &k.unit {
            parts.push(format!("unit: {}", q(u)));
        }
        parts.push(format!(
            "stability: {}",
            serde_json::to_string(&k.stability).unwrap()
        ));
        if !k.choices.is_empty() {
            let c: Vec<String> = k.choices.iter().map(String::as_str).map(q).collect();
            parts.push(format!("choices: [{}]", c.join(", ")));
        }
        if let Some(r) = &k.replaced_by {
            parts.push(format!("replaced_by: {}", q(r)));
        }
        parts.push(format!("describes: {}", q(&k.describes)));
        format!("{{ {} }}", parts.join(", "))
    };
    let kinds = table.kinds();
    let (fams, exact): (Vec<&sse_record::facts::FactKind>, Vec<_>) =
        kinds.iter().copied().partition(|k| k.id.contains('*'));
    let mut out = String::from(
        "// This file was generated from the kernel's fact table (crates/sse-record/fact-table.json). Do not edit it.\n\
         // Each name is declared once there, with its SI unit, shape and stability: handover/design/SSE4-fact-names.md.\n\n\
         /** What a stored value is. */\n\
         export type FactShape = \"number\" | \"flag\" | \"choice\" | \"ref\" | \"text\" | \"list\" | \"map\" | \"any\";\n\
         /** How far a name is promised to packs, saves and the API. */\n\
         export type FactStability = \"settled\" | \"settling\" | \"internal\" | \"deprecated\";\n\
         /** One declared name: a number's value is in `unit` (SI; \"1\" for a pure number). */\n\
         export interface FactRow { shape: FactShape; unit?: string; stability: FactStability; choices?: readonly string[]; replaced_by?: string; describes: string }\n\n\
         /** Every built-in fact name. */\n\
         export const FACTS = {\n",
    );
    for k in exact {
        out.push_str(&format!("  {}: {},\n", q(&k.id), row(k)));
    }
    out.push_str(
        "} as const satisfies Record<string, FactRow>;\n\n\
         /** Families of names: `*` stands for one part, a trailing `**` for one or more. */\n\
         export const FACT_FAMILIES = {\n",
    );
    for k in fams {
        out.push_str(&format!("  {}: {},\n", q(&k.id), row(k)));
    }
    out.push_str(
        "} as const satisfies Record<string, FactRow>;\n\n\
         /** A built-in fact name. */\n\
         export type FactName = keyof typeof FACTS;\n\n\
         function matches(pattern: string, name: string): boolean {\n\
         \x20 const p = pattern.split(\".\");\n\
         \x20 const n = name.split(\".\");\n\
         \x20 if (p[p.length - 1] === \"**\") {\n\
         \x20   const head = p.slice(0, -1);\n\
         \x20   return n.length > head.length && head.every((s, i) => s === \"*\" || s === n[i]);\n\
         \x20 }\n\
         \x20 return p.length === n.length && p.every((s, i) => s === \"*\" || s === n[i]);\n\
         }\n\n\
         /** The row a stored name answers to (exact names before families), or undefined when the built-in table does not\n\
         \x20* declare it (a pack's name, a kept kind, or the GM's own `misc.*`). */\n\
         export function factRow(name: string): FactRow | undefined {\n\
         \x20 if (Object.prototype.hasOwnProperty.call(FACTS, name)) return FACTS[name as FactName];\n\
         \x20 for (const [p, r] of Object.entries(FACT_FAMILIES)) if (matches(p, name)) return r;\n\
         \x20 return undefined;\n\
         }\n",
    );
    out
}
