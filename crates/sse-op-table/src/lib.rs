//! The kernel's op table (architecture review row 2, 6 Dec 2026).
//!
//! An op is declared ONCE: as a variant of `Request` with an `#[op(...)]`
//! line naming its cost class, whether it only reads, whether only the GM's
//! machine may send it, what it answers and what a weak device gets instead.
//! `#[derive(OpTable)]` makes everything else from that declaration:
//!
//! - `Request::TABLE`, one `OpDef` row per op (name, cost, reads, gm, edge,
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
//! - `gm` when only the GM's machine may send it (players send intents);
//! - `needs = "..."`: who may ask it (the one permission check,
//!   `sse_core::access`): `gm`, `seat` (anyone at the table) or a role.
//!   Left out: `gm` for a write or a `gm` op, else `seat`;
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
#[proc_macro_derive(OpTable, attributes(op, op_table))]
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
    gm: bool,
    needs: String,
    edge: String,
    answers: Vec<String>,
    door: Option<String>,
    writes_when: Option<String>,
    touches: Vec<String>,
    doc: String,
    /// Field names and types; `None` for a unit variant.
    fields: Option<Vec<(Ident, Type)>>,
    /// Per field: optional on the wire, and its description.
    field_info: Vec<(bool, String)>,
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
        let mut gm = false;
        let mut needs: Option<String> = None;
        let mut edge: Option<String> = None;
        let mut answers: Vec<String> = Vec::new();
        let mut door: Option<String> = None;
        let mut writes_when: Option<String> = None;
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
                    "gm" => gm = true,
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
                            "expected a cost class, `reads` or `writes`, `gm`, `needs`, `answers`, `edge`, `door`, `writes_when` or `touches`",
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
        let needs = needs.unwrap_or_else(|| if gm || !reads { "gm" } else { "seat" }.to_string());
        let note = edge.unwrap_or_default();
        let edge = match (gm, note.is_empty()) {
            (true, true) => "GM machine only".to_string(),
            (true, false) => format!("GM machine only; {note}"),
            (false, true) => "runs on every device".to_string(),
            (false, false) => note,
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
                .map(|f| (optional(f), doc_of(&f.attrs)))
                .collect(),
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
            gm,
            needs,
            edge,
            answers,
            door,
            writes_when,
            touches,
            doc,
            fields,
            field_info,
        });
    }

    let defs = rows.iter().map(|r| {
        let (op, cost, reads, gm, needs, edge) = (&r.op, &r.cost, r.reads, r.gm, &r.needs, &r.edge);
        let answers = &r.answers;
        let args = r
            .fields
            .iter()
            .flatten()
            .zip(&r.field_info)
            .map(|((f, t), (opt, doc))| {
                let (name, ty) = (f.to_string(), type_text(t));
                quote! { ArgDef { name: #name, ty: #ty, optional: #opt, doc: #doc } }
            });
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
                gm: #gm,
                needs: #needs,
                edge: #edge,
                answers: &[#(#answers),*],
                door: #door,
                writes_when: #writes_when,
                touches: &[#(#touches),*],
                doc: #doc,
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
                    #[derive(Clone, Debug, PartialEq)]
                    pub struct #v { #(pub #names: #types),* }
                });
                route_arms.push(quote! {
                    #name::#v { #(#names),* } => h.#method(args::#v { #(#names),* })
                });
            }
        }
    }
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

        /// Each op's arguments as a plain struct, for its handler to take apart.
        pub mod args {
            #[allow(unused_imports)]
            use super::*;
            #(#structs)*
        }
    })
}
