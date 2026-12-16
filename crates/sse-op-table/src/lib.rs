//! The kernel's op table (architecture review row 2, 6 Dec 2026).
//!
//! An op is declared ONCE: as a variant of `Request` with an `#[op(...)]`
//! line naming its cost class, whether it only reads, whether only the GM's
//! machine may send it, what it answers and what a weak device gets instead.
//! `#[derive(OpTable)]` makes everything else from that declaration:
//!
//! - `Request::TABLE`, one `OpDef` row per op (name, cost, reads, needs, edge,
//!   answers, the request's field names), in declaration order;
//! - `Request::op` and `Request::def`, the row of a request;
//! - `Request::at_s`, the date a request is asked at, from its `at_s` field
//!   (any type with `DateField`, in scope where the enum is);
//! - `args::<Variant>`, a plain struct of each op's fields, and
//!   `Request::route`, which hands each request to its handler, the method of
//!   the op's own name on the handler type (`fn survey_surface(&mut self,
//!   args::SurveySurface { .. }: args::SurveySurface) -> Answer`).
//!
//! The kernel's tests then write the TypeScript op table and check every row
//! against the contract (a case per op, answers as declared, reading ops
//! leaving the state alone) and the time declarations (TP4).
//!
//! The `#[op(...)]` line:
//! `#[op(light, reads, answers = "weather_read", edge = "...")]`
//! - one cost class: `trivial`, `light`, `medium` or `heavy`;
//! - one of `reads` (changes nothing a later call can see) or `writes`;
//! - `needs = "..."`: who may ask it (the one permission check,
//!   `sse_core::access`): `gm`, `seat` (anyone at the table) or a role.
//!   Left out: `gm` for a write, `seat` for a read;
//! - `answers = "type"` or `answers("a", "b")`: the response `type`s it gives
//!   besides `error`;
//! - `edge = "..."`: what a device below the cost class gets instead, or a
//!   note on the cost (left out: "runs on every device");
//! - on a write, `door = "shared" | "local" | "opening"`: how the write
//!   travels (packages/ui-contract/src/writes.ts): `shared` changes the
//!   universe everyone shares and goes only as a logged `write` intent,
//!   `local` changes only this machine's working state, `opening` starts a
//!   universe;
//! - on a write that writes only when asked, `writes_when = "field"`: the
//!   field that makes it a write when true or given (without it the op only
//!   previews, and is a read).
//! - on every write, `touches = "system record"`: the scopes of state it can
//!   change, from `SCOPES` (KR2c). A screen keeps what it read until a write
//!   touching one of its scopes lands, so a scope left out is a stale screen:
//!   when unsure, name it.
//!
//! - `stability = "settled" | "settling" | "internal"` (left out: settling):
//!   whether callers outside the app may rely on the op's name and shape. An
//!   op with an untyped (`serde_json::Value`) argument cannot be settled;
//! - `dates = "**.epoch_s **.arrive_s"`: names that are universe dates
//!   wherever they sit inside any of the op's arguments (`**.` any depth).
//!
//! On a field, `#[arg(...)]`:
//! - `code = "bad_pair"`: the error code a value that will not parse is refused
//!   with (left out: `bad_request`);
//! - `date = "universe" | "from_parent" | "none"`: the field is a universe date
//!   (whole seconds from the origin) or an offset from its parent's date. A
//!   top-level `at_s`, `from_s`, `to_s`, `when_s`, `depart_s`, `occurred_at_s`,
//!   `arrives_at_s` or `true_on_s` is a universe date unless it says otherwise;
//! - `dates = "from_s to_s at_s"`: paths inside the argument that are universe
//!   dates (through lists; `**.name` at any depth);
//! - `api = "address"`: the argument's type as callers read it, where the Rust
//!   type does not say it (left out: from the type and the unit suffix).
//!
//! The variant's `///` comment is the op's description and each field's is
//! the argument's; both go into the table (and out through `hello`). An op
//! with no description does not build.

use proc_macro::TokenStream;
use proc_macro2::{Span, TokenStream as Tokens};
use quote::{format_ident, quote};
use syn::{parse_macro_input, Data, DeriveInput, Fields, Ident, LitStr, Type};

/// The scopes of state a write can touch (KR2c, agreed with the drive-API
/// design): the universe's facts (`system`), the campaign's now (`clock`),
/// the galaxy and star map (`sky`), ships' flights (`flights`), the packs
/// (`stack`), the GM's record and chronicle (`record`), what players know
/// (`known`), what-if branches (`branches`), long jobs (`jobs`), and seats,
/// intents and rules (`session`).
const SCOPES: [&str; 10] = [
    "system", "clock", "sky", "flights", "stack", "record", "known", "branches", "jobs", "session",
];

/// See the crate documentation.
#[proc_macro_derive(OpTable, attributes(op, op_table, arg))]
pub fn derive_op_table(input: TokenStream) -> TokenStream {
    let input = parse_macro_input!(input as DeriveInput);
    match expand(&input) {
        Ok(t) => t.into(),
        Err(e) => e.to_compile_error().into(),
    }
}

struct Row {
    variant: Ident,
    op: String,
    cost: Ident,
    reads: bool,
    needs: String,
    edge: String,
    answers: Vec<String>,
    door: Option<String>,
    writes_when: Option<String>,
    touches: Vec<String>,
    doc: String,
    /// Field names and types; `None` for a unit variant.
    fields: Option<Vec<(Ident, Type)>>,
    /// Per field: optional on the wire, its description, and its `#[arg]`.
    field_info: Vec<(bool, String, ArgAttr)>,
    /// Each field's name on the wire, in declaration order.
    keys: Vec<String>,
    stability: String,
    dates: Vec<String>,
}

/// The text of the `///` comments among `attrs`, lines joined by spaces
/// (a blank comment line keeps a paragraph break).
fn doc_of(attrs: &[syn::Attribute]) -> String {
    let mut out = String::new();
    for a in attrs.iter().filter(|a| a.path().is_ident("doc")) {
        let syn::Meta::NameValue(nv) = &a.meta else {
            continue;
        };
        let syn::Expr::Lit(syn::ExprLit {
            lit: syn::Lit::Str(l),
            ..
        }) = &nv.value
        else {
            continue;
        };
        let line = l.value();
        let line = line.trim();
        if line.is_empty() {
            if !out.is_empty() && !out.ends_with("\n\n") {
                out.push_str("\n\n");
            }
        } else {
            if !out.is_empty() && !out.ends_with('\n') {
                out.push(' ');
            }
            out.push_str(line);
        }
    }
    out.trim_end().to_string()
}

/// A field's Rust type as text, without spaces (`Option<Vec<String>>`).
fn type_text(t: &Type) -> String {
    quote!(#t).to_string().replace(' ', "")
}

/// A field a request may leave out: an `Option`, or `#[serde(default)]`.
fn optional(f: &syn::Field) -> bool {
    let opt = matches!(&f.ty, Type::Path(p) if p.path.segments.last().is_some_and(|s| s.ident == "Option"));
    let default = f
        .attrs
        .iter()
        .filter(|a| a.path().is_ident("serde"))
        .any(|a| {
            let mut d = false;
            let _ = a.parse_nested_meta(|m| {
                if m.path.is_ident("default") {
                    d = true;
                }
                if m.input.peek(syn::Token![=]) {
                    let _: syn::Expr = m.value()?.parse()?;
                }
                Ok(())
            });
            d
        });
    opt || default
}

/// A field's name on the wire: its `#[serde(rename = "...")]`, else its own name (a raw `r#` prefix dropped).
fn wire_key(f: &syn::Field) -> String {
    let mut key = f
        .ident
        .as_ref()
        .expect("named")
        .to_string()
        .trim_start_matches("r#")
        .to_string();
    for a in f.attrs.iter().filter(|a| a.path().is_ident("serde")) {
        let _ = a.parse_nested_meta(|m| {
            if m.path.is_ident("rename") {
                let lit: syn::LitStr = m.value()?.parse()?;
                key = lit.value();
            } else if m.input.peek(syn::Token![=]) {
                let _: syn::Expr = m.value()?.parse()?;
            }
            Ok(())
        });
    }
    key
}

/// A field's `#[arg(...)]`, with its defaults filled in.
struct ArgAttr {
    code: String,
    date: Option<String>,
    dates: Vec<String>,
    api: String,
}

/// Names that are a universe date at the top of a request.
const DATE_NAMES: &[&str] = &[
    "at_s",
    "from_s",
    "to_s",
    "when_s",
    "depart_s",
    "occurred_at_s",
    "arrives_at_s",
    "true_on_s",
];

/// Names whose text is an address in the universe (`u:sol/sys:0`).
const ADDRESS_NAMES: &[&str] = &[
    "system",
    "address",
    "construct",
    "scope",
    "parent",
    "host",
    "a",
    "b",
];

/// Unit suffixes, longest first, and how the reference names them.
const UNITS: &[(&str, &str)] = &[
    ("_w_m2", "W/m²"),
    ("_m_s2", "m/s²"),
    ("_m_s", "m/s"),
    ("_km_s", "km/s"),
    ("_m2", "m²"),
    ("_m3", "m³"),
    ("_km", "kilometres"),
    ("_kg", "kilograms"),
    ("_au", "AU"),
    ("_pc", "parsecs"),
    ("_ly", "light years"),
    ("_myr", "million years"),
    ("_gyr", "billion years"),
    ("_yr", "years"),
    ("_days", "days"),
    ("_deg", "degrees"),
    ("_rad", "radians"),
    ("_k", "kelvin"),
    ("_w", "watts"),
    ("_t", "tonnes"),
    ("_g", "g"),
    ("_m", "metres"),
    ("_s", "seconds"),
];

/// The caller's name for a Rust type: `text`, `integer`, `number`,
/// `true or false`, `list of ...`, `any JSON`, else the type's own name.
fn api_of(t: &Type) -> String {
    let Type::Path(p) = t else {
        return match t {
            Type::Array(a) => format!("list of {}", api_of(&a.elem)),
            _ => type_text(t),
        };
    };
    let Some(last) = p.path.segments.last() else {
        return type_text(t);
    };
    let inner = || match &last.arguments {
        syn::PathArguments::AngleBracketed(a) => a.args.iter().find_map(|x| match x {
            syn::GenericArgument::Type(t) => Some(t.clone()),
            _ => None,
        }),
        _ => None,
    };
    let name = last.ident.to_string();
    match name.as_str() {
        "String" | "str" => "text".into(),
        "i64" | "i32" | "u64" | "u32" | "u16" | "u8" | "usize" | "Seconds" => "integer".into(),
        "f64" | "f32" => "number".into(),
        "bool" => "true or false".into(),
        "Value" => "any JSON".into(),
        "ShipArg" => "ship (a template id, or a Ship)".into(),
        "Option" | "Box" => inner().map_or(name.clone(), |t| api_of(&t)),
        "Vec" => inner().map_or(name.clone(), |t| format!("list of {}", api_of(&t))),
        "BTreeMap" => "map".into(),
        _ => name,
    }
}

/// A field's `#[arg(...)]`; `api` from the type, the unit suffix and the date.
fn arg_of(f: &syn::Field) -> syn::Result<ArgAttr> {
    let name = f.ident.as_ref().map(|i| i.to_string()).unwrap_or_default();
    let mut a = ArgAttr {
        code: "bad_request".into(),
        date: DATE_NAMES
            .contains(&name.as_str())
            .then(|| "universe".to_string()),
        dates: vec![],
        api: String::new(),
    };
    for at in f.attrs.iter().filter(|x| x.path().is_ident("arg")) {
        at.parse_nested_meta(|m| {
            let v = m.value()?.parse::<LitStr>()?.value();
            if m.path.is_ident("code") {
                a.code = v;
            } else if m.path.is_ident("date") {
                a.date = match v.as_str() {
                    "universe" | "from_parent" => Some(v),
                    "none" => None,
                    _ => return Err(m.error("date is \"universe\", \"from_parent\" or \"none\"")),
                };
            } else if m.path.is_ident("dates") {
                a.dates = v.split_whitespace().map(str::to_string).collect();
            } else if m.path.is_ident("api") {
                a.api = v;
            } else {
                return Err(m.error("an argument takes `code`, `date`, `dates` or `api`"));
            }
            Ok(())
        })?;
    }
    if a.api.is_empty() {
        let mut base = api_of(&f.ty);
        if ADDRESS_NAMES.contains(&name.as_str()) {
            base = base.replace("text", "address");
        }
        a.api = match a.date.as_deref() {
            Some("universe") => {
                base.replace("integer", "date").replace("number", "date") + " (universe seconds)"
            }
            Some(_) => format!("{base} (seconds from its parent's date)"),
            None => match UNITS.iter().find(|(s, _)| name.ends_with(s)) {
                Some((_, u)) if base.contains("number") || base.contains("integer") => {
                    format!("{base} ({u})")
                }
                _ => base,
            },
        };
    }
    Ok(a)
}

/// serde's `rename_all = "snake_case"` for a variant name.
fn snake(s: &str) -> String {
    let mut out = String::new();
    for (i, c) in s.chars().enumerate() {
        if c.is_uppercase() {
            if i > 0 {
                out.push('_');
            }
            out.extend(c.to_lowercase());
        } else {
            out.push(c);
        }
    }
    out
}

fn expand(input: &DeriveInput) -> syn::Result<Tokens> {
    let name = &input.ident;
    let mut handler: Option<Type> = None;
    let mut answer: Option<Type> = None;
    for a in input.attrs.iter().filter(|a| a.path().is_ident("op_table")) {
        a.parse_nested_meta(|m| {
            if m.path.is_ident("handler") {
                handler = Some(m.value()?.parse()?);
            } else if m.path.is_ident("answer") {
                answer = Some(m.value()?.parse()?);
            } else {
                return Err(m.error("expected `handler = Type` or `answer = Type`"));
            }
            Ok(())
        })?;
    }
    let (Some(handler), Some(answer)) = (handler, answer) else {
        return Err(syn::Error::new(
            Span::call_site(),
            "OpTable needs #[op_table(handler = Type, answer = Type)] on the enum",
        ));
    };
    let Data::Enum(data) = &input.data else {
        return Err(syn::Error::new(Span::call_site(), "OpTable is for an enum"));
    };

    let mut rows = Vec::new();
    for v in &data.variants {
        let mut cost: Option<Ident> = None;
        let mut access: Option<bool> = None;
        let mut needs: Option<String> = None;
        let mut edge: Option<String> = None;
        let mut answers: Vec<String> = Vec::new();
        let mut door: Option<String> = None;
        let mut writes_when: Option<String> = None;
        let mut stability = "settling".to_string();
        let mut dates: Vec<String> = vec![];
        let mut touches: Option<Vec<String>> = None;
        let mut seen = false;
        for a in v.attrs.iter().filter(|a| a.path().is_ident("op")) {
            seen = true;
            a.parse_nested_meta(|m| {
                let id = m.path.get_ident().map(|i| i.to_string()).unwrap_or_default();
                match id.as_str() {
                    "trivial" | "light" | "medium" | "heavy" => {
                        if cost.is_some() {
                            return Err(m.error("one cost class per op"));
                        }
                        let c = format!("{}{}", id[..1].to_uppercase(), &id[1..]);
                        cost = Some(Ident::new(&c, Span::call_site()));
                    }
                    "reads" | "writes" => {
                        if access.is_some() {
                            return Err(m.error("an op either `reads` or `writes`, once"));
                        }
                        access = Some(id == "reads");
                    }
                    "gm" => return Err(m.error("`gm` is gone: say who may ask it with `needs = \"gm\"`")),
                    "needs" => needs = Some(m.value()?.parse::<LitStr>()?.value()),
                    "edge" => edge = Some(m.value()?.parse::<LitStr>()?.value()),
                    "door" => {
                        let d = m.value()?.parse::<LitStr>()?.value();
                        if !matches!(d.as_str(), "shared" | "local" | "opening") {
                            return Err(m.error("door is \"shared\", \"local\" or \"opening\""));
                        }
                        door = Some(d);
                    }
                    "writes_when" => writes_when = Some(m.value()?.parse::<LitStr>()?.value()),
                    "stability" => {
                        let v = m.value()?.parse::<LitStr>()?.value();
                        if !matches!(v.as_str(), "settled" | "settling" | "internal") {
                            return Err(m.error(
                                "stability is \"settled\", \"settling\" or \"internal\"",
                            ));
                        }
                        stability = v;
                    }
                    "dates" => {
                        dates = m
                            .value()?
                            .parse::<LitStr>()?
                            .value()
                            .split_whitespace()
                            .map(str::to_string)
                            .collect()
                    }
                    "touches" => {
                        let list = m.value()?.parse::<LitStr>()?.value();
                        let mut t: Vec<String> = Vec::new();
                        for w in list.split_whitespace() {
                            if !SCOPES.contains(&w) {
                                return Err(m.error(format!(
                                    "`{w}` is not a scope; touches names some of: {}",
                                    SCOPES.join(" ")
                                )));
                            }
                            if t.iter().any(|x| x == w) {
                                return Err(m.error(format!("`{w}` named twice in touches")));
                            }
                            t.push(w.to_string());
                        }
                        if t.is_empty() {
                            return Err(m.error("touches names at least one scope"));
                        }
                        touches = Some(t);
                    }
                    "answers" => {
                        if m.input.peek(syn::Token![=]) {
                            answers.push(m.value()?.parse::<LitStr>()?.value());
                        } else {
                            let list;
                            syn::parenthesized!(list in m.input);
                            let lits = syn::punctuated::Punctuated::<LitStr, syn::Token![,]>::parse_terminated(&list)?;
                            answers.extend(lits.iter().map(LitStr::value));
                        }
                    }
                    _ => {
                        return Err(m.error(
                            "expected a cost class, `reads` or `writes`, `needs`, `answers`, `edge`, `door`, `writes_when`, `touches`, `stability` or `dates`",
                        ))
                    }
                }
                Ok(())
            })?;
        }
        let span = v.ident.span();
        if !seen {
            return Err(syn::Error::new(
                span,
                "every op is declared with #[op(cost, reads | writes, answers = \"...\")]",
            ));
        }
        let cost = cost.ok_or_else(|| {
            syn::Error::new(
                span,
                "#[op] needs a cost class: trivial, light, medium or heavy",
            )
        })?;
        let reads = access.ok_or_else(|| {
            syn::Error::new(span, "#[op] needs `reads` (changes nothing) or `writes`")
        })?;
        if answers.is_empty() {
            return Err(syn::Error::new(
                span,
                "#[op] needs `answers = \"type\"`: the response type it gives besides error",
            ));
        }
        let needs = needs.unwrap_or_else(|| if reads { "seat" } else { "gm" }.to_string());
        let note = edge.unwrap_or_default();
        let edge = if note.is_empty() {
            "runs on every device".to_string()
        } else {
            note
        };
        let fields: Option<Vec<(Ident, Type)>> = match &v.fields {
            Fields::Unit => None,
            Fields::Named(n) => Some(
                n.named
                    .iter()
                    .map(|f| (f.ident.clone().expect("named"), f.ty.clone()))
                    .collect(),
            ),
            Fields::Unnamed(_) => {
                return Err(syn::Error::new(span, "an op's fields are named"));
            }
        };
        let field_info = match &v.fields {
            Fields::Named(n) => n
                .named
                .iter()
                .map(|f| Ok((optional(f), doc_of(&f.attrs), arg_of(f)?)))
                .collect::<syn::Result<_>>()?,
            _ => vec![],
        };
        let keys: Vec<String> = match &v.fields {
            Fields::Named(n) => n.named.iter().map(wire_key).collect(),
            _ => vec![],
        };
        if reads && (door.is_some() || writes_when.is_some() || touches.is_some()) {
            return Err(syn::Error::new(
                span,
                "a reading op has no `door`, `writes_when` or `touches`",
            ));
        }
        if !reads && touches.is_none() {
            return Err(syn::Error::new(
                span,
                format!(
                    "a write names what it `touches`: some of the scopes {} (a screen re-reads only when a write touches its scopes)",
                    SCOPES.join(" ")
                ),
            ));
        }
        let touches = touches.unwrap_or_default();
        if !reads && door.is_none() {
            return Err(syn::Error::new(
                span,
                "a write names its `door`: \"shared\" (a logged write intent), \"local\" (this machine only) or \"opening\"",
            ));
        }
        if let Some(w) = &writes_when {
            if !fields.iter().flatten().any(|(f, _)| f == w) {
                return Err(syn::Error::new(
                    span,
                    format!("writes_when names `{w}`, not a field of this op"),
                ));
            }
        }
        if stability == "settled"
            && fields
                .iter()
                .flatten()
                .any(|(_, t)| type_text(t).contains("serde_json::Value"))
        {
            return Err(syn::Error::new(
                span,
                "an op with an untyped (serde_json::Value) argument cannot be settled",
            ));
        }
        let doc = doc_of(&v.attrs);
        if doc.is_empty() {
            return Err(syn::Error::new(
                span,
                "every op has a description: a `///` comment on its variant, for the GM and for callers",
            ));
        }
        rows.push(Row {
            variant: v.ident.clone(),
            op: snake(&v.ident.to_string()),
            cost,
            reads,
            needs,
            edge,
            answers,
            door,
            writes_when,
            touches,
            doc,
            fields,
            field_info,
            keys,
            stability,
            dates,
        });
    }

    let defs = rows.iter().map(|r| {
        let (op, cost, reads, needs, edge) = (&r.op, &r.cost, r.reads, &r.needs, &r.edge);
        let answers = &r.answers;
        let args = r
            .fields
            .iter()
            .flatten()
            .zip(&r.field_info)
            .map(|((f, t), (opt, doc, a))| {
                let (name, ty) = (f.to_string(), type_text(t));
                let api = &a.api;
                let date = match &a.date {
                    Some(d) => quote! { Some(#d) },
                    None => quote! { None },
                };
                let dates = &a.dates;
                quote! {
                    ArgDef {
                        name: #name, ty: #ty, api: #api, optional: #opt, doc: #doc,
                        date: #date, dates: &[#(#dates),*],
                    }
                }
            });
        let stability = &r.stability;
        let op_dates = &r.dates;
        let door = match &r.door {
            Some(d) => quote! { Some(#d) },
            None => quote! { None },
        };
        let writes_when = match &r.writes_when {
            Some(w) => quote! { Some(#w) },
            None => quote! { None },
        };
        let doc = &r.doc;
        let touches = &r.touches;
        quote! {
            OpDef {
                op: #op,
                cost: Cost::#cost,
                reads: #reads,
                needs: #needs,
                edge: #edge,
                answers: &[#(#answers),*],
                door: #door,
                writes_when: #writes_when,
                touches: &[#(#touches),*],
                doc: #doc,
                stability: #stability,
                dates: &[#(#op_dates),*],
                args: &[#(#args),*],
            }
        }
    });

    let def_arms = rows.iter().enumerate().map(|(i, r)| {
        let v = &r.variant;
        match r.fields {
            None => quote! { #name::#v => &Self::TABLE[#i] },
            Some(_) => quote! { #name::#v { .. } => &Self::TABLE[#i] },
        }
    });

    let mut at_arms = Vec::new();
    for r in &rows {
        let v = &r.variant;
        let Some(fs) = &r.fields else { continue };
        if !fs.iter().any(|(f, _)| f == "at_s") {
            continue;
        }
        at_arms.push(quote! { #name::#v { at_s, .. } => DateField::date(at_s) });
    }

    let mut structs = Vec::new();
    let mut route_arms = Vec::new();
    for r in &rows {
        let v = &r.variant;
        let method = format_ident!("{}", r.op);
        match &r.fields {
            None => route_arms.push(quote! { #name::#v => h.#method() }),
            Some(fs) => {
                let names: Vec<&Ident> = fs.iter().map(|(f, _)| f).collect();
                let types: Vec<&Type> = fs.iter().map(|(_, t)| t).collect();
                let doc = format!("The arguments of `{}` (see `{name}::{v}`).", r.op);
                structs.push(quote! {
                    #[doc = #doc]
                    #[derive(Clone, Debug)]
                    pub struct #v { #(pub #names: #types),* }
                });
                route_arms.push(quote! {
                    #name::#v { #(#names),* } => h.#method(args::#v { #(#names),* })
                });
            }
        }
    }
    // Which argument a request that would not parse got wrong: each field
    // is tried alone as its own type, in declaration order.
    let arg_arms = rows.iter().filter_map(|r| {
        let fs = r.fields.as_ref()?;
        let op = &r.op;
        let checks = fs.iter().zip(&r.field_info).map(|((f, t), (opt, _, a))| {
            let code = &a.code;
            let key = f.to_string();
            let missing = if *opt {
                quote! {}
            } else {
                quote! {
                    None => return Some(ArgError {
                        op: #op,
                        arg: #key,
                        code: "bad_request",
                        message: format!("missing field `{}`", #key),
                    }),
                }
            };
            quote! {
                match v.get(#key) {
                    Some(x) => {
                        if let Err(e) = serde_json::from_value::<#t>(x.clone()) {
                            return Some(ArgError {
                                op: #op,
                                arg: #key,
                                code: #code,
                                message: format!("{}: {e}", #key),
                            });
                        }
                    }
                    #missing
                    #[allow(unreachable_patterns)]
                    _ => {}
                }
            }
        });
        Some(quote! { #op => { #(#checks)* None } })
    });
    // The fields that say who is asking (`audience`, `writer`, `by`, `seat`), for the kernel door to set from the
    // caller (`Request::caller_fields`): each as `Who::Text`, `Who::MaybeText` or `Who::Json` by its type.
    let mut who_arms = Vec::new();
    for r in &rows {
        let v = &r.variant;
        let Some(fs) = &r.fields else { continue };
        let mut binds = Vec::new();
        let mut sets = Vec::new();
        for want in ["audience", "writer", "by", "seat"] {
            let Some((f, t)) = fs.iter().find(|(f, _)| f == want) else {
                continue;
            };
            let ty = quote!(#t).to_string().replace(' ', "");
            let kind = match ty.as_str() {
                "String" => quote!(Who::Text),
                "Option<String>" => quote!(Who::MaybeText),
                "Option<serde_json::Value>" => quote!(Who::Json),
                _ => continue,
            };
            let slot = format_ident!("{}", want);
            binds.push(quote!(#f));
            sets.push(quote!(#slot: Some(#kind(#f))));
        }
        if binds.is_empty() {
            continue;
        }
        who_arms.push(quote! {
            #name::#v { #(#binds,)* .. } => CallerFields { #(#sets,)* ..CallerFields::default() }
        });
    }
    // KS1: one way to read a request. A request is read once as a JSON value, its op picked by name and each
    // argument read alone as its own type, the same reads the argument check above makes, so the kernel carries
    // one copy of each argument's reading code instead of a second one through serde's tagged-enum buffer.
    let op_names: Vec<&String> = rows.iter().map(|r| &r.op).collect();
    let parse_arms = rows.iter().map(|r| {
        let v = &r.variant;
        let op = &r.op;
        match &r.fields {
            None => quote! { #op => Ok(#name::#v) },
            Some(fs) => {
                let sets = fs.iter().zip(&r.field_info).zip(&r.keys).map(|(((f, t), (opt, _, _)), key)| {
                    let missing = if type_text(t).starts_with("Option<") {
                        quote! { None }
                    } else if *opt {
                        quote! { ::core::default::Default::default() }
                    } else {
                        quote! { return Err(<serde_json::Error as serde::de::Error>::missing_field(#key)) }
                    };
                    quote! {
                        #f: match obj.remove(#key) {
                            Some(x) => serde_json::from_value::<#t>(x)?,
                            None => #missing,
                        }
                    }
                });
                quote! { #op => Ok(#name::#v { #(#sets),* }) }
            }
        }
    });
    let n = rows.len();

    Ok(quote! {
        impl #name {
            /// Every op, declared once on its variant (`#[op(...)]`), in declaration order.
            pub const TABLE: &'static [OpDef; #n] = &[#(#defs),*];

            /// This request's row of the op table.
            pub fn def(&self) -> &'static OpDef {
                match self { #(#def_arms),* }
            }

            /// This request's op name, as on the wire.
            pub fn op(&self) -> &'static str {
                self.def().op
            }

            /// The date this request is asked at (its `at_s`), if it has one.
            pub fn at_s(&self) -> Option<i64> {
                #[allow(unreachable_patterns)]
                match self {
                    #(#at_arms,)*
                    _ => None,
                }
            }

            /// For a request that would not parse: the op and the argument it
            /// got wrong, with serde's reason prefixed by the argument's name
            /// (`"rule: missing field `family`"`). None when the op is unknown
            /// or every argument parses alone (the fault is elsewhere).
            pub fn arg_error(v: &serde_json::Value) -> Option<ArgError> {
                let op = v.get("op")?.as_str()?;
                match op {
                    #(#arg_arms,)*
                    _ => None,
                }
            }

            /// The fields that say who is asking, for the kernel door to set
            /// from the caller (the one permission check).
            pub fn caller_fields(&mut self) -> CallerFields<'_> {
                #[allow(unreachable_patterns)]
                match self {
                    #(#who_arms,)*
                    _ => CallerFields::default(),
                }
            }

            /// Hand the request to its handler: the method of the op's own name.
            pub(crate) fn route(self, h: &mut #handler) -> #answer {
                match self { #(#route_arms),* }
            }
        }

        impl #name {
            /// Every op's name, as on the wire, in declaration order.
            pub const OP_NAMES: &'static [&'static str] = &[#(#op_names),*];

            /// Read a request from a JSON value: the op by its `op` field, then each argument alone (KS1).
            pub fn from_json_value(v: serde_json::Value) -> Result<Self, serde_json::Error> {
                use serde::de::Error as _;
                let mut v = v;
                let Some(obj) = v.as_object_mut() else {
                    return Err(serde_json::Error::custom(format!(
                        "invalid type: {}, expected internally tagged enum {}",
                        serde::de::Unexpected::Other("not a map"),
                        stringify!(#name)
                    )));
                };
                let op = match obj.remove("op") {
                    Some(serde_json::Value::String(s)) => s,
                    Some(_) => return Err(serde_json::Error::custom("invalid type for `op`, expected a string")),
                    None => return Err(serde_json::Error::missing_field("op")),
                };
                match op.as_str() {
                    #(#parse_arms,)*
                    other => Err(serde_json::Error::unknown_variant(other, Self::OP_NAMES)),
                }
            }
        }

        impl<'de> serde::Deserialize<'de> for #name {
            fn deserialize<D: serde::Deserializer<'de>>(d: D) -> Result<Self, D::Error> {
                // The op is checked where it is read, as serde's tagged enum did, so an unknown op's message (and
                // its position in the text) is unchanged; the other fields are kept as JSON values for
                // `from_json_value`.
                // The op's name, checked against the table as it is read.
                struct Op;
                impl<'de> serde::de::DeserializeSeed<'de> for Op {
                    type Value = String;
                    fn deserialize<D: serde::Deserializer<'de>>(self, d: D) -> Result<String, D::Error> {
                        d.deserialize_str(self)
                    }
                }
                impl<'de> serde::de::Visitor<'de> for Op {
                    type Value = String;
                    fn expecting(&self, f: &mut ::core::fmt::Formatter) -> ::core::fmt::Result {
                        f.write_str("variant identifier")
                    }
                    fn visit_str<E: serde::de::Error>(self, op: &str) -> Result<String, E> {
                        if #name::OP_NAMES.contains(&op) {
                            Ok(op.to_string())
                        } else {
                            Err(E::unknown_variant(op, #name::OP_NAMES))
                        }
                    }
                }
                struct Fields;
                impl<'de> serde::de::Visitor<'de> for Fields {
                    type Value = serde_json::Map<String, serde_json::Value>;
                    fn expecting(&self, f: &mut ::core::fmt::Formatter) -> ::core::fmt::Result {
                        f.write_str(concat!("internally tagged enum ", stringify!(#name)))
                    }
                    fn visit_map<A: serde::de::MapAccess<'de>>(self, mut m: A) -> Result<Self::Value, A::Error> {
                        use serde::de::Error as _;
                        let mut out = serde_json::Map::new();
                        let mut seen = false;
                        while let Some(k) = m.next_key::<String>()? {
                            if k == "op" && !seen {
                                seen = true;
                                let op = m.next_value_seed(Op)?;
                                out.insert(k, serde_json::Value::String(op));
                            } else {
                                let v: serde_json::Value = m.next_value()?;
                                out.insert(k, v);
                            }
                        }
                        if !seen {
                            return Err(A::Error::missing_field("op"));
                        }
                        Ok(out)
                    }
                }
                use serde::de::Error as _;
                let obj = d.deserialize_any(Fields)?;
                Self::from_json_value(serde_json::Value::Object(obj)).map_err(D::Error::custom)
            }
        }

        /// Each op's arguments as a plain struct, for its handler to take apart.
        pub mod args {
            #[allow(unused_imports)]
            use super::*;
            #(#structs)*
        }
    })
}
