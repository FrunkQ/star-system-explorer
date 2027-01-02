//! The door itself: hello, the pack stack, the universe, jobs, derivations and the kernel's own facts.

use crate::protocol::args;
use crate::*;
use sse_core::order::Order as _;

/// Facts said as the fact table describes them, with its units.
pub(crate) struct FactWords(pub std::sync::Arc<sse_record::facts::FactTable>);

impl sse_core::predicate::Said for FactWords {
    fn name(&self, field: &str) -> String {
        let (bare, host) = match field.strip_prefix("parent.") {
            Some(f) => (f, true),
            None => (field, false),
        };
        let gas = bare.strip_prefix("atmosphere.composition.");
        let words = match self.0.get(bare) {
            _ if gas.is_some() => format!(
                "share of {} in the air",
                crate::atmos::gas_name(gas.unwrap_or_default())
            ),
            Some(k) if !k.describes.is_empty() => k.describes.clone(),
            _ => crate::block_maker::kind_says(bare)
                .map_or_else(|| bare.to_string(), |w| w.to_string()),
        };
        if host {
            format!("its host's {words}")
        } else {
            words
        }
    }
    fn unit(&self, field: &str) -> String {
        let bare = field.strip_prefix("parent.").unwrap_or(field);
        self.0
            .get(bare)
            .and_then(|k| k.unit.clone())
            .filter(|u| u != "1")
            .unwrap_or_default()
    }
}

impl Kernel {
    pub(crate) fn hello(&mut self) -> Result<Response, Response> {
        Ok(Response::Hello {
            kernel_version: KERNEL_VERSION.into(),
            build: self.stamp.clone(),
            generator_epoch: sse_core::GENERATOR_EPOCH,
            protocol: PROTOCOL.into(),
            harness_version: sse_core::harness::HARNESS_VERSION.into(),
            draw_algorithm: sse_core::draw::DRAW_ALGORITHM.into(),
            ops: ops(),
            tiers: tiers(),
        })
    }

    pub(crate) fn pack_fingerprint(
        &mut self,
        args::PackFingerprint { packs }: args::PackFingerprint,
    ) -> Result<Response, Response> {
        let fingerprints = if packs.is_empty() {
            self.stack
                .as_ref()
                .map(|(s, _)| {
                    s.packs
                        .iter()
                        .map(|(id, version, hash)| format!("{id}@{version}#{}", hash.hex()))
                        .collect()
                })
                .unwrap_or_default()
        } else {
            let mut out = Vec::new();
            for (i, p) in packs.iter().enumerate() {
                let m = sse_pack::PackManifest::from_value(p)
                    .map_err(|e| err("bad_pack", format!("pack {i}: {e}")))?;
                out.push(m.fingerprint());
            }
            out
        };
        Ok(Response::PackFingerprints { fingerprints })
    }

    pub(crate) fn load_stack(
        &mut self,
        args::LoadStack { packs }: args::LoadStack,
    ) -> Result<Response, Response> {
        // The reference Solar System is read under the stack in force.
        self.reference = None;
        let mut ms = Vec::new();
        // Each is let go as soon as it is read: a browser kernel never gives back the most it has held.
        for (i, p) in packs.into_iter().enumerate() {
            ms.push(
                sse_pack::PackManifest::from_value(&p)
                    .map_err(|e| err("bad_pack", format!("pack {i}: {e}")))?,
            );
        }
        Ok(match sse_physics::resolve_on_floor(&ms, KERNEL_VERSION) {
            Err(issues) => Response::StackRejected {
                report: sse_pack::report(&issues),
                issues: issues.iter().map(|i| i.to_string()).collect(),
            },
            Ok(stack) => {
                // The sheet first (MP17a): its units join the
                // stack's before flows compile, and its Look up
                // blocks read it while flows are checked.
                let mut stack = stack;
                let observe = match load_observe(&ms) {
                    Ok(o) => o,
                    Err(problems) => {
                        let issues: Vec<sse_pack::StackIssue> = problems
                            .iter()
                            .map(|m| sse_pack::StackIssue {
                                pack: "observe".into(),
                                message: m.clone(),
                            })
                            .collect();
                        return Ok(Response::StackRejected {
                            report: sse_pack::report(&issues),
                            issues: problems,
                        });
                    }
                };
                // MP1c (design 7A.6): the sheet's units join the
                // session's; a pack unit of the same id must agree.
                let standard = sse_core::Units::standard();
                let mut clashes = vec![];
                for u in observe.reference.units() {
                    if let Ok(have) = stack.units.get(&u.id) {
                        let built_in = standard.get(&u.id).is_ok();
                        if !built_in && (have.scale != u.scale || have.dim != u.dim) {
                            clashes.push(format!(
                                        "unit {} on the master data sheet disagrees with the pack unit of that id",
                                        u.id
                                    ));
                            continue;
                        }
                    }
                    stack.units.insert(u);
                }
                if !clashes.is_empty() {
                    let issues: Vec<sse_pack::StackIssue> = clashes
                        .iter()
                        .map(|m| sse_pack::StackIssue {
                            pack: "reference".into(),
                            message: m.clone(),
                        })
                        .collect();
                    return Ok(Response::StackRejected {
                        report: sse_pack::report(&issues),
                        issues: clashes,
                    });
                }
                // ER2: the block library in force, each block with
                // the settings this stack's `provides.blocks` give it.
                // Flows compile against it, so they follow an edit.
                // ER3a and ER3c: the formula blocks come from the stack,
                // and a pack may give a block a new working (a box that
                // keeps its contract), compiled with the stack's kinds,
                // units and boxes, under the sheet for its Look ups.
                let _sheet_for_blocks = sse_flow::sheet::Scope::new(sheet_of(&observe.reference));
                let blocks = match sse_physics::Blocks::from_stack(
                    &ms,
                    &stack.kinds,
                    &stack.units,
                    &stack.boxes,
                    &crate::kernel_blocks,
                ) {
                    Ok(b) => std::sync::Arc::new(b),
                    Err(es) => {
                        let issues: Vec<sse_pack::StackIssue> = es
                            .into_iter()
                            .map(|(pack, message)| sse_pack::StackIssue { pack, message })
                            .collect();
                        return Ok(Response::StackRejected {
                            report: sse_pack::report(&issues),
                            issues: issues.iter().map(|i| i.to_string()).collect(),
                        });
                    }
                };
                let atoms = kernel_atoms_in_force(&blocks);
                let _sheet = sse_flow::sheet::Scope::new(sheet_of(&observe.reference));
                let cx = Context {
                    atoms: &atoms,
                    kinds: &stack.kinds,
                    units: &stack.units,
                };
                let mut flows = BTreeMap::new();
                // TG2: physics flows never read tags or kept values.
                let mut problems: Vec<String> = tags::physics_wall(&stack);
                // Boxes (J3): each one's own golden cases, then flows
                // compiled with the stack's boxes inlined.
                for (id, b) in &stack.boxes {
                    for m in sse_flow::boxes::run_box_tests(b, &cx, &stack.boxes) {
                        problems.push(format!("{} (box {id}): test {m}", stack.box_packs[id]));
                    }
                }
                let facts_named = if observe.facts.is_empty() {
                    self.facts()
                } else {
                    observe.facts.clone()
                };
                for (id, af) in &stack.flows {
                    problems.extend(
                        sse_physics::starts::problems(
                            &af.doc,
                            &|f| facts_named.knows(f),
                            sse_physics::starts::is_base_pack(&af.pack),
                        )
                        .into_iter()
                        .chain(crate::own_chains::check(
                            &af.doc,
                            &facts_named,
                            &stack.kinds,
                        ))
                        .map(|m| format!("{} (flow {id}): {m}", af.pack)),
                    );
                    match Flow::compile_with(af.doc.clone(), &cx, &stack.boxes) {
                        Ok(f) => {
                            flows.insert(id.clone(), f);
                        }
                        Err(es) => problems.extend(
                            es.into_iter()
                                .map(|e| format!("{} (flow {id}): {e}", af.pack)),
                        ),
                    }
                }
                // CT3: one chain sets one fact of a thing, never two.
                problems.extend(crate::own_chains::two_writers(
                    stack.flows.values().map(|f| &f.doc),
                ));
                // Each flow's own golden cases (H5.5) run here too, so an
                // edited flow whose cases no longer hold is refused with
                // the failing case named, not loaded to drift silently.
                if problems.is_empty() {
                    for (id, f) in &flows {
                        for m in f.run_tests(&cx) {
                            problems
                                .push(format!("{} (flow {id}): test {m}", stack.flows[id].pack));
                        }
                    }
                }
                // ND6: each pack's reproduction checks, run here on
                // the reader's machine; one outside its tolerance
                // refuses the stack with the numbers side by side.
                let mut reports = vec![];
                if problems.is_empty() {
                    let (r, p) = trust::reports(&ms, &flows, &cx);
                    reports = r;
                    problems.extend(p);
                }
                if !problems.is_empty() {
                    let issues: Vec<sse_pack::StackIssue> = problems
                        .iter()
                        .map(|m| sse_pack::StackIssue {
                            pack: "flow".into(),
                            message: m.clone(),
                        })
                        .collect();
                    return Ok(Response::StackRejected {
                        report: sse_pack::report(&issues),
                        issues: problems,
                    });
                }
                // The physics in force from here on: the rest of the
                // load (codes, adopting a universe) reads the new one.
                let flows = std::sync::Arc::new(flows);
                let physics = std::sync::Arc::new(sse_physics::Physics::build_with(
                    &ms,
                    Some(&stack),
                    observe.reference.clone(),
                    flows.clone(),
                    blocks,
                ));
                let _in_force = sse_physics::Scope::new(&physics);
                // CT3: the chains that start when a world's facts are worked
                // out, held with this physics so every reader of a system
                // finds them.
                crate::world_chains::hold(&stack, &flows, &ms, &facts_named);
                // ND2: the flow a star's colour is worked out by, the same way.
                crate::star_light::hold(&stack, &flows);
                // SD1: every block the door reads parses, and no by-id
                // thing is redefined without `replaces`.
                let refused = crate::settings_door::refusals(&physics, &ms);
                if !refused.is_empty() {
                    return Ok(Response::StackRejected {
                        report: sse_pack::report(&refused),
                        issues: refused.iter().map(|i| i.to_string()).collect(),
                    });
                }
                let codes = match sse_codes::Codes::load(&ms) {
                    Ok(c) => c,
                    Err(problems) => {
                        let issues: Vec<sse_pack::StackIssue> = problems
                            .iter()
                            .map(|m| sse_pack::StackIssue {
                                pack: "codes".into(),
                                message: m.clone(),
                            })
                            .collect();
                        return Ok(Response::StackRejected {
                            report: sse_pack::report(&issues),
                            issues: problems,
                        });
                    }
                };
                let adopted = match self.universe.as_mut() {
                    Some(u) => u.adopt(&stack)?,
                    None => None,
                };
                let r = Response::StackLoaded {
                    stack_hash: stack.hash.hex(),
                    flows: flows.keys().cloned().collect(),
                    publishers: stack.publishers.len() as u32,
                    fictional_kinds: stack.fictional_kinds.iter().cloned().collect(),
                    adopted,
                };
                sse_physics::starts::carry(&self.physics, &physics);
                self.physics = physics;
                self.atoms = atoms;
                self.stack = Some((stack, flows));
                self.reports = reports;
                self.observe = observe;
                self.codes = codes;
                // Read through the door; a block that does not read
                // was refused above, so only an absent one is none.
                self.time = if ms.iter().any(|p| p.provides.other.contains_key("time")) {
                    self.physics
                        .read::<sse_time::epoch::TimeSettings>()
                        .ok()
                        .map(|t| (*t).clone())
                } else {
                    None
                };
                self.water_zone = zones::from_packs(&ms);
                let mut base = crate::block_maker::BasePhysics::from_packs(&ms);
                // The library below the campaign's pack: the one in force
                // unless the campaign's pack gives a block a new working.
                base.blocks = if ms.iter().any(|m| {
                    crate::block_maker::is_campaign_pack(&m.id) && !m.provides.blocks.is_empty()
                }) {
                    let below: Vec<sse_pack::PackManifest> = ms
                        .iter()
                        .filter(|m| !crate::block_maker::is_campaign_pack(&m.id))
                        .cloned()
                        .collect();
                    let stack = &self.stack.as_ref().expect("just loaded").0;
                    sse_physics::Blocks::from_stack(
                        &below,
                        &stack.kinds,
                        &stack.units,
                        &stack.boxes,
                        &crate::kernel_blocks,
                    )
                    .ok()
                    .map(std::sync::Arc::new)
                } else {
                    Some(self.physics.blocks().clone())
                };
                self.base_physics = std::sync::Arc::new(base);
                r
            }
        })
    }

    pub(crate) fn open_universe(
        &mut self,
        args::OpenUniverse { id, seed }: args::OpenUniverse,
    ) -> Result<Response, Response> {
        let root = Address::universe(&id).map_err(|e| err("bad_address", format!("{e}")))?;
        let seed_text = seed.clone();
        let seed = Seed::from_text(&seed);
        let chronicle = Chronicle::new();
        let packs = self
            .stack
            .as_ref()
            .map(|(s, _)| pack_refs(s))
            .unwrap_or_default();
        let u = Universe {
            root: root.clone(),
            seed,
            seed_text,
            chronicle,
            branches: BTreeMap::new(),
            packs,
            looks: BTreeMap::new(),
            runs: BTreeMap::new(),
            record: Chronicle::new(),
            flights: Default::default(),
            copy: None,
            made: Default::default(),
        };
        let manifest_id = u.manifest().id().hex();
        self.universe = Some(u);
        sse_physics::starts::forget_tags(&self.physics);
        Ok(Response::UniverseOpened {
            root: root.to_string(),
            manifest_id,
        })
    }

    pub(crate) fn manifest(&mut self) -> Result<Response, Response> {
        let m = self.universe()?.manifest();
        Ok(Response::Manifest {
            manifest: serde_json::to_value(&m).expect("manifest is plain data"),
            manifest_id: m.id().hex(),
        })
    }

    pub(crate) fn atoms(&mut self, args::Atoms { ids }: args::Atoms) -> Result<Response, Response> {
        let port = |p: &sse_flow::Port| {
            let mut j = serde_json::json!({
                "name": p.name, "kind": p.kind, "dim": p.dim.to_string(), "valid": p.valid,
            });
            // Logic ports only, so physics atoms list as before.
            if let Some(s) = &p.shape {
                j["shape"] = serde_json::json!(s.to_string());
            }
            if p.any_dim {
                j["any_dim"] = serde_json::json!(true);
            }
            j
        };
        let mut atoms = Vec::new();
        let mut missing = Vec::new();
        let want: Option<std::collections::BTreeSet<&str>> =
            ids.as_ref().map(|v| v.iter().map(String::as_str).collect());
        let mut decls: Vec<&sse_flow::AtomDecl> = self.atoms.decls().collect();
        decls.order_by(|a, b| a.id.cmp(&b.id));
        for d in decls {
            if want.as_ref().is_some_and(|w| !w.contains(d.id.as_str())) {
                continue;
            }
            atoms.push(serde_json::json!({
                "id": d.id,
                "version": d.version,
                "inputs": d.inputs.iter().map(port).collect::<Vec<_>>(),
                "outputs": d.outputs.iter().map(port).collect::<Vec<_>>(),
                "params": d.params.iter().map(|p| serde_json::json!({
                    "name": p.name, "dim": p.dim.to_string(), "default": p.default,
                    "range": p.range, "description": p.description,
                })).collect::<Vec<_>>(),
                "cost_class": d.cost_class,
                "references": d.references,
                "explain": d.explain,
            }));
            // CB2: a code block's working is kernel code (locked; a PR or a
            // fork changes it): the 18 Rust atoms and every `Code` block.
            if d.class == Some(sse_flow::BlockClass::Code) || self.physics.blocks().is_code(&d.id) {
                let last = atoms.last_mut().expect("just pushed");
                last["code"] = serde_json::json!(true);
                // RB4: why it is locked, and what each port carries, for
                // the block's page (a formula block names its own letters).
                last["note"] = serde_json::json!(crate::block_maker::CODE_BLOCK_NOTE);
                for (side, ports) in [("inputs", &d.inputs), ("outputs", &d.outputs)] {
                    for (i, p) in ports.iter().enumerate() {
                        if let Some(says) = crate::block_maker::kind_says(&p.kind) {
                            last[side][i]["says"] = serde_json::json!(says);
                        }
                    }
                }
            }
            if let Some(c) = d.class {
                let last = atoms.last_mut().expect("just pushed");
                last["class"] = serde_json::json!(c);
                if let Some(r) = d.dims {
                    last["dims"] = serde_json::json!(r);
                }
            }
        }
        if let Some(w) = &want {
            for id in w {
                if !atoms.iter().any(|a| a["id"] == *id) {
                    missing.push(*id);
                }
            }
        }
        if !missing.is_empty() {
            return Err(err(
                "unknown_atom",
                format!("no atom {}", missing.join(", ")),
            ));
        }
        Ok(Response::Atoms { atoms })
    }

    pub(crate) fn pack_reports(
        &mut self,
        args::PackReports { pack }: args::PackReports,
    ) -> Result<Response, Response> {
        let reports: Vec<&trust::PackReport> = self
            .reports
            .iter()
            .filter(|r| pack.as_deref().is_none_or(|p| p == r.pack))
            .collect();
        if let Some(p) = &pack {
            if reports.is_empty() {
                return Err(err(
                    "unknown_pack",
                    format!("{p} is not in the stack in force"),
                ));
            }
        }
        Ok(Response::PackReports {
            reports: serde_json::to_value(reports).map_err(|e| err("internal", e.to_string()))?,
        })
    }

    pub(crate) fn pace_ladder(&mut self) -> Result<Response, Response> {
        pace::ladder()
    }

    pub(crate) fn state_hash(
        &mut self,
        args::StateHash { scope, at_s }: args::StateHash,
    ) -> Result<Response, Response> {
        let u = self.universe()?;
        let st = u.chronicle.state_at(UniverseTime::seconds(at_s));
        let hash = match scope {
            None => st.hash(),
            Some(s) => st.hash_scope(&s.parse().map_err(|e| err("bad_address", format!("{e}")))?),
        };
        Ok(Response::StateHash { hash: hash.hex() })
    }

    pub(crate) fn derive(
        &mut self,
        args::Derive {
            flow,
            inputs,
            world,
            at_s,
            start,
            thing,
            facts,
        }: args::Derive,
    ) -> Result<Response, Response> {
        let given = self.world_given(world.as_ref(), at_s, [(flow.as_str(), &inputs)])?;
        let (stack, flows) = self
            .stack
            .as_ref()
            .ok_or_else(|| err("no_stack", "load a pack stack first"))?;
        let f = flows
            .get(&flow)
            .ok_or_else(|| err("unknown_flow", format!("no flow {flow:?} in the stack")))?;
        let mut verdict = None;
        let point = match &start {
            None => sse_physics::starts::ASKED,
            Some(s) => {
                let p = sse_physics::starts::point(s).ok_or_else(|| {
                    err(
                        "unknown_start",
                        format!("no start point {s:?}; see flow_starts"),
                    )
                })?;
                if !sse_physics::starts::declares(&f.doc, p.id) {
                    return Err(err(
                        "not_started_here",
                        format!("{flow} does not declare that it starts at {s}"),
                    ));
                }
                // The flow's own condition decides, before its inputs are
                // asked for: a fact that is not known is then said as such.
                let v = self.start_verdict(
                    f,
                    p.id,
                    thing.as_deref().unwrap_or(""),
                    &inputs,
                    facts.unwrap_or_default(),
                )?;
                if v.gives.is_empty() {
                    sse_physics::starts::note_tags(f, p.id, thing.as_deref().unwrap_or(""), vec![]);
                    return Ok(Response::Derived {
                        values: BTreeMap::new(),
                        work_units: 0,
                        held: v.held,
                    });
                }
                verdict = Some(v);
                p.id
            }
        };
        let (ins, typed) = self.flow_inputs(f, &inputs, &stack.units, &given)?;
        let cx = Context {
            atoms: &self.atoms,
            kinds: &stack.kinds,
            units: &stack.units,
        };
        let ev = f
            .eval_with(&cx, &ins, &typed, &sse_flow::Env::empty())
            .map_err(|e| err("eval", e.to_string()))?;
        sse_physics::starts::note(&flow, point, thing.as_deref().unwrap_or(""));
        // A bench trying values out says nothing of the world itself.
        if point != sse_physics::starts::ASKED {
            sse_physics::starts::note_tags(f, point, thing.as_deref().unwrap_or(""), ev.tags());
        }
        let pack = &stack.flows[&flow].pack;
        let values = f
            .published_kinds()
            .filter(|k| verdict.as_ref().is_none_or(|v| v.gives.contains(*k)))
            .map(|k| {
                let q = ev.published(k).unwrap();
                let v = DerivedValue {
                    value: q.value,
                    dim: q.dim.to_string(),
                    validity: serde_json::to_value(ev.validity_of(k).unwrap())
                        .unwrap()
                        .as_str()
                        .unwrap()
                        .to_string(),
                    fictional: stack.is_fictional(k),
                    publisher: format!("{pack}/{}@{}", f.doc.id, f.doc.version),
                    estimated: estimated_laws(&ev.upstream_atoms(k)),
                };
                (k.to_string(), v)
            })
            .collect();
        Ok(Response::Derived {
            values,
            work_units: ev.work_units as u32,
            held: verdict.map(|v| v.held).unwrap_or_default(),
        })
    }

    /// CT1: what a flow's starts at `at` say of the thing whose facts and
    /// inputs a caller gives.
    fn start_verdict(
        &self,
        f: &Flow,
        at: &'static str,
        thing: &str,
        inputs: &BTreeMap<String, InputSpec>,
        facts: BTreeMap<String, StartFact>,
    ) -> Result<sse_physics::starts::Verdict, Response> {
        use sse_core::cbor::Value;
        let units = &self.stack.as_ref().expect("a loaded stack").0.units;
        let si = |s: &InputSpec| match &s.unit {
            Some(u) => units
                .q(s.value, u)
                .map(|q| q.value)
                .map_err(|e| err("bad_unit", e.to_string())),
            None => Ok(s.value),
        };
        let mut subject = sse_core::predicate::Subject::default();
        for i in &f.doc.inputs {
            if let Some(s) = inputs.get(&i.name) {
                subject.facts.insert(i.kind.clone(), Value::Float(si(s)?));
            }
        }
        for (k, v) in facts {
            let v = match v {
                StartFact::Flag(b) => Value::Bool(b),
                StartFact::Text(t) => Value::Text(t),
                StartFact::Number(s) => Value::Float(si(&s)?),
            };
            match k.strip_prefix("parent.") {
                Some(p) => subject.parent.insert(p.into(), v),
                None => subject.facts.insert(k, v),
            };
        }
        sse_physics::starts::note_asked(&f.doc.id, at, thing, &subject);
        Ok(sse_physics::starts::verdict(
            &f.doc,
            at,
            &subject,
            &FactWords(self.facts()),
        ))
    }

    /// CT1: the start points, and where each flow of the stack starts.
    pub(crate) fn flow_starts(
        &mut self,
        args::FlowStarts { flow, thing }: args::FlowStarts,
    ) -> Result<Response, Response> {
        use sse_physics::starts;
        let (_, flows) = self
            .stack
            .as_ref()
            .ok_or_else(|| err("no_stack", "load a pack stack first"))?;
        if let Some(id) = &flow {
            if !flows.contains_key(id) {
                return Err(err("unknown_flow", format!("no flow {id:?} in the stack")));
            }
        }
        let said = FactWords(self.facts());
        let shipped = |id: &str| self.base_physics.starts_of(id);
        let rows_of = |of: &[sse_flow::StartDoc]| -> Vec<FlowStart> {
            of.iter()
                .filter(|s| s.at != starts::ASKED)
                .map(|s| FlowStart {
                    at: s.at.clone(),
                    when: s.when.as_ref().map(|w| w.words(&said)),
                    condition: s
                        .when
                        .as_ref()
                        .map(|w| serde_json::to_value(w).expect("a condition is JSON")),
                    gives: s.gives.clone(),
                })
                .collect()
        };
        Ok(Response::FlowStarts {
            reads_as: crate::own_chains::READS_AS
                .iter()
                .map(|(kind, fact)| (kind.to_string(), fact.to_string()))
                .collect(),
            points: starts::TABLE
                .iter()
                .map(|p| StartPointRow {
                    id: p.id.into(),
                    words: p.words.into(),
                    runs_for: p.runs_for.into(),
                    on_screen: p.on_screen,
                    own: p.own,
                })
                .collect(),
            flows: flows
                .iter()
                .filter(|(id, _)| flow.as_ref().is_none_or(|want| want == *id))
                .map(|(id, f)| FlowStartsRow {
                    flow: id.clone(),
                    starts: rows_of(&f.doc.starts),
                    shipped: shipped(id)
                        .filter(|was| f.doc.attach.is_none() && **was != f.doc.starts)
                        .map(|was| rows_of(was)),
                    shown_only: f.doc.attach.is_none()
                        && starts::declares(&f.doc, starts::WORLD_RESOLVED)
                        && !starts::drives_worlds(&f.doc),
                    not_at: if flow.is_none() || f.doc.attach.is_some() {
                        BTreeMap::new()
                    } else {
                        starts::TABLE
                            .iter()
                            .filter(|p| p.id != starts::ASKED)
                            .filter_map(|p| {
                                crate::own_chains::may_start(
                                    &f.doc,
                                    shipped(id).unwrap_or(&f.doc.starts),
                                    p.id,
                                    &said.0,
                                )
                                .map(|why| (p.id.to_string(), why))
                            })
                            .collect()
                    },
                    kernel_direct: sse_climate::stages::is_kernel_flow(id)
                        || id == sse_formation::stages::SYSTEM_FORMATION_FLOW,
                    ran: thing.as_deref().map_or_else(Vec::new, |t| {
                        starts::last_ran(&self.physics, id, t)
                            .into_iter()
                            .map(|r| FlowRan {
                                start: r.at.into(),
                                at_s: r.at_s,
                            })
                            .collect()
                    }),
                })
                .collect(),
        })
    }

    pub(crate) fn explain(
        &mut self,
        args::Explain {
            flow,
            inputs,
            kind,
            world,
            at_s,
        }: args::Explain,
    ) -> Result<Response, Response> {
        let given = self.world_given(world.as_ref(), at_s, [(flow.as_str(), &inputs)])?;
        let (stack, flows) = self
            .stack
            .as_ref()
            .ok_or_else(|| err("no_stack", "load a pack stack first"))?;
        let f = flows
            .get(&flow)
            .ok_or_else(|| err("unknown_flow", format!("no flow {flow:?} in the stack")))?;
        let (ins, typed) = self.flow_inputs(f, &inputs, &stack.units, &given)?;
        let cx = Context {
            atoms: &self.atoms,
            kinds: &stack.kinds,
            units: &stack.units,
        };
        let ev = f
            .eval_with(&cx, &ins, &typed, &sse_flow::Env::empty())
            .map_err(|e| err("eval", e.to_string()))?;
        let x = ev
            .explain(&kind)
            .or_else(|| ev.explain_port(&kind))
            .ok_or_else(|| {
                err(
                    "unknown_kind",
                    format!("{kind:?} is not published by {flow} (or a node.port)"),
                )
            })?;
        Ok(Response::Explanation {
            explanation: serde_json::to_value(&x).unwrap(),
            fictional: stack.is_fictional(&kind),
        })
    }

    pub(crate) fn draw(
        &mut self,
        args::Draw {
            address,
            stream,
            counter,
        }: args::Draw,
    ) -> Result<Response, Response> {
        let u = self.universe()?;
        let a: Address = address
            .parse()
            .map_err(|e| err("bad_address", format!("{e}")))?;
        let s = Stream::new(&stream).map_err(|e| err("bad_stream", e.to_string()))?;
        let d = Draws::new(u.seed, a, s);
        Ok(Response::Drawn {
            hex: format!("{:016x}", d.u64(counter as u64)),
            unit: d.unit(counter as u64),
        })
    }

    pub(crate) fn start_job(
        &mut self,
        args::StartJob { job }: args::StartJob,
    ) -> Result<Response, Response> {
        let units = match job {
            JobSpec::Benchmark { units } => units,
            JobSpec::Sweep { .. } => {
                let s = sweep::Sweep::start(self, job)?;
                let id = self.next_job;
                self.next_job += 1;
                let total = s.total();
                self.jobs.insert(
                    id,
                    Job {
                        total,
                        done: 0,
                        hasher: Hasher::new("sse.kernel.sweep.v1"),
                        sweep: Some(s),
                    },
                );
                return Ok(Response::JobStarted {
                    job: id,
                    total_units: total,
                    cost: Cost::Heavy,
                });
            }
        };
        if units == 0 {
            return Err(err("bad_job", "a job needs at least one unit"));
        }
        let id = self.next_job;
        self.next_job += 1;
        self.jobs.insert(
            id,
            Job {
                total: units,
                done: 0,
                hasher: Hasher::new("sse.kernel.benchmark.v1"),
                sweep: None,
            },
        );
        let cost = if units <= 1_000 {
            Cost::Trivial
        } else if units <= 1_000_000 {
            Cost::Light
        } else if units <= 100_000_000 {
            Cost::Medium
        } else {
            Cost::Heavy
        };
        Ok(Response::JobStarted {
            job: id,
            total_units: units,
            cost,
        })
    }

    pub(crate) fn step_job(&mut self, a: args::StepJob) -> Result<Response, Response> {
        Ok(match a {
            args::StepJob { job, budget }
                if self.jobs.get(&job).is_some_and(|j| j.sweep.is_some()) =>
            {
                let mut j = self.jobs.remove(&job).unwrap();
                let mut s = j.sweep.take().unwrap();
                let stepped = s.step(self, budget.max(1));
                match stepped {
                    Err(e) => {
                        s.finish(self);
                        return Err(e);
                    }
                    Ok(()) if s.done() => {
                        let done = s.units_done();
                        let result = s.finish(self);
                        Response::JobDone {
                            job,
                            done_units: done,
                            result,
                        }
                    }
                    Ok(()) => {
                        let (done, total) = (s.units_done(), s.total());
                        j.done = done;
                        j.total = total;
                        j.sweep = Some(s);
                        self.jobs.insert(job, j);
                        Response::JobProgress {
                            job,
                            done_units: done,
                            total_units: total,
                        }
                    }
                }
            }
            args::StepJob { job, budget } => {
                let j = self.jobs.get_mut(&job).ok_or_else(|| {
                    err(
                        "unknown_job",
                        format!("no job {job} (finished or cancelled)"),
                    )
                })?;
                let end = j.total.min(j.done.saturating_add(budget.max(1)));
                for i in j.done..end {
                    j.hasher.update(&bench_unit(i).to_bits().to_be_bytes());
                }
                j.done = end;
                if j.done < j.total {
                    Response::JobProgress {
                        job,
                        done_units: j.done,
                        total_units: j.total,
                    }
                } else {
                    let j = self.jobs.remove(&job).unwrap();
                    Response::JobDone {
                        job,
                        done_units: j.done,
                        result: serde_json::json!({ "digest": j.hasher.finish().hex() }),
                    }
                }
            }
        })
    }

    pub(crate) fn cancel_job(
        &mut self,
        args::CancelJob { job }: args::CancelJob,
    ) -> Result<Response, Response> {
        let j = self
            .jobs
            .remove(&job)
            .ok_or_else(|| err("unknown_job", format!("no job {job}")))?;
        if let Some(s) = j.sweep {
            s.finish(self);
        }
        Ok(Response::JobCancelled { job })
    }

    pub(crate) fn campaign_tags(&mut self) -> Result<Response, Response> {
        let stack_tags = self.observe.tags.clone();
        let u = self.universe()?;
        let set = campaign_tags(u, &stack_tags)?;
        let mut pack = serde_json::json!({
            "id": "campaign",
            "tags": set.block_of("campaign"),
        });
        // TG16: packs' tags the campaign dressed, by id, as they now look.
        let worn: BTreeMap<&String, tags::Look> = set
            .tags
            .iter()
            .filter(|(_, (p, _))| p != "campaign")
            .map(|(id, _)| (id, set.look_of(id)))
            .filter(|(id, l)| *l != stack_tags.look_of(id))
            .collect();
        if !worn.is_empty() {
            pack["worn"] = serde_json::to_value(worn).expect("plain data");
        }
        Ok(Response::CampaignTagsListed { pack })
    }

    /// `tags_in` (TG10): the tags on everything in a scope, each with what put
    /// it there and who knows it, beside every declaration in force.
    pub(crate) fn tags_in(
        &mut self,
        args::TagsIn { scope, at_s }: args::TagsIn,
    ) -> Result<Response, Response> {
        let stack_tags = self.observe.tags.clone();
        let plain: sse_observe::Disclosure =
            serde_json::from_value(serde_json::json!({})).expect("every part has a default");
        let disclosure = self
            .observe
            .setup
            .as_ref()
            .map_or(&plain, |s| &s.disclosure);
        let u = self
            .universe
            .as_ref()
            .ok_or_else(|| err("no_universe", "open a universe first"))?;
        let scope = match scope {
            Some(s) => in_universe(&u.root, &s)?,
            None => u.root.clone(),
        };
        let set = campaign_tags(u, &stack_tags)?;
        // Labels are read as the last word on each thing, as who knows it is.
        let at = UniverseTime::seconds(i64::MAX);
        let mut state = u.chronicle.state_at(at);
        let written: std::collections::BTreeSet<Address> = state.facts.keys().cloned().collect();
        withdraw::drop_withdrawn(&mut state.facts);
        let kept = u.record.state_at(at).facts;
        let said = self.flow_tags(at_s.unwrap_or(i64::MAX));
        // A thing nobody has written of may carry a flow's tag all the same;
        // one that was withdrawn stays away.
        for a in said.keys().filter_map(|a| a.parse::<Address>().ok()) {
            if u.root.contains(&a) && !written.contains(&a) {
                state.facts.entry(a).or_default();
            }
        }
        let mut things = serde_json::Map::new();
        for (a, f) in state.facts.iter().filter(|(a, _)| scope.contains(a)) {
            let of = said.get(&a.to_string());
            let authored = sse_sift::authored_tags(f);
            let mut facts = f.clone();
            facts.extend(kept.get(a).cloned().unwrap_or_default());
            let subject = sse_sift::Subject {
                address: Some(a.clone()),
                facts,
                parent: a
                    .parent()
                    .and_then(|p| state.facts.get(&p).cloned())
                    .unwrap_or_default(),
                now_s: i64::MAX,
                ..Default::default()
            };
            let excepted: Vec<(&str, &str, bool)> = f
                .iter()
                .filter_map(|(k, v)| {
                    let (who, tag) = k.strip_prefix("observe.except.")?.split_once(".tag.")?;
                    let Value::Text(l) = v else { return None };
                    let told = sse_observe::Landmark::parse(l)? == sse_observe::Landmark::Known;
                    (!who.contains('.')).then_some((who, tag, told))
                })
                .collect();
            let (rules, seed) = (&self.observe.rules, Some(&u.seed));
            let on: Vec<serde_json::Value> =
                crate::flow_tags::tags_on(rules, &subject, &authored, seed, of)
                    .into_values()
                    .map(|t| {
                        let own = match f.get(&format!(
                            "{}{}",
                            sse_observe::scene::TAG_TIER_PREFIX,
                            t.tag
                        )) {
                            Some(Value::Text(x)) if disclosure.ladder.rank(x).is_some() => Some(x),
                            _ => None,
                        };
                        let mut j = serde_json::json!({
                            "tag": t.tag,
                            "by": if t.rule == sse_sift::rules::AUTHORED { "gm" } else { "rule" },
                            "tier": own.map_or(disclosure.tag_tier(&t.tag), |x| x.as_str()),
                        });
                        if own.is_some() {
                            j["set_tier"] = true.into();
                        }
                        // Who was told of it, or kept from it, apart from the rest.
                        let to: serde_json::Map<String, serde_json::Value> = excepted
                            .iter()
                            .filter(|(_, tag, _)| *tag == t.tag)
                            .map(|(who, _, told)| (who.to_string(), (*told).into()))
                            .collect();
                        if !to.is_empty() {
                            j["told"] = to.into();
                        }
                        let flow = t.rule.strip_prefix(crate::flow_tags::BY_FLOW);
                        if let Some(flow) = flow {
                            j["by"] = "flow".into();
                            j["flow"] = flow.into();
                            let when = of
                                .into_iter()
                                .flatten()
                                .find(|x| x.flow == flow && x.said.tag == t.tag);
                            j["at_s"] = when.map(|x| x.at_s).into();
                            let said = when.filter(|x| x.said.value.is_some());
                            if let Some(x) = said {
                                j["dim"] = x.said.dim.clone().into();
                            }
                        }
                        if t.rule != sse_sift::rules::AUTHORED {
                            if flow.is_none() {
                                j["rule"] = t.rule.clone().into();
                            }
                            j["why"] = serde_json::to_value(&t.evidence).expect("plain data");
                        }
                        j
                    })
                    .collect();
            // A tag taken off a thing no rule would put it on is simply not there.
            let ruled = crate::flow_tags::tags_on(rules, &subject, &BTreeMap::new(), seed, of);
            let held: Vec<&String> = authored
                .iter()
                .filter(|(t, on)| !**on && ruled.contains_key(*t))
                .map(|(t, _)| t)
                .collect();
            if on.is_empty() && held.is_empty() {
                continue;
            }
            let mut j = serde_json::json!({ "on": on });
            if !held.is_empty() {
                j["held"] = serde_json::json!(held);
            }
            if let Some(n) = crate::names::typed_common(f) {
                j["name"] = n.into();
            }
            things.insert(a.to_string(), j);
        }
        let with_pack = |pack: &str, v: serde_json::Value| {
            let mut v = v;
            v["pack"] = pack.into();
            v
        };
        let plain = |x: Result<serde_json::Value, serde_json::Error>| x.expect("plain data");
        let tags: Vec<serde_json::Value> = set
            .tags
            .values()
            .map(|(p, t)| {
                let mut j = with_pack(p, plain(serde_json::to_value(t)));
                // Its group even where only its name says so.
                match set.group_of(&t.id) {
                    Some(g) => j["group"] = g.id.clone().into(),
                    None => {
                        j.as_object_mut().expect("an object").remove("group");
                    }
                }
                j
            })
            .collect();
        let groups: Vec<serde_json::Value> = set
            .groups
            .values()
            .map(|(p, g)| with_pack(p, plain(serde_json::to_value(g))))
            .collect();
        let tiers: Vec<&String> = disclosure.ladder.rungs.iter().map(|(t, _)| t).collect();
        Ok(Response::TagsRead {
            tags: serde_json::json!({"things": things, "tags": tags, "groups": groups, "tiers": tiers}),
        })
    }

    /// `edit_tag` (TG10): the campaign's own tag named, coloured, grouped or
    /// taken off the list.
    pub(crate) fn edit_tag(
        &mut self,
        args::EditTag {
            id,
            label,
            about,
            colour,
            carries,
            group,
            group_label,
            gone,
        }: args::EditTag,
    ) -> Result<Response, Response> {
        const LETTERS: usize = 64;
        let stack_tags = self.observe.tags.clone();
        let u = self.universe()?;
        let set = campaign_tags(u, &stack_tags)?;
        let bad = |m: String| err("bad_tag", m);
        let words = |what: &str, s: String, most: usize| -> Result<String, Response> {
            let s = s.trim().to_string();
            if s.is_empty() || s.chars().count() > most || s.chars().any(char::is_control) {
                return Err(bad(format!("a tag's {what} is 1 to {most} letters")));
            }
            Ok(s)
        };
        if id.is_empty() || id.len() > 2 * LETTERS || id.contains(char::is_whitespace) {
            return Err(bad(format!("tag {id:?} needs a name with no spaces")));
        }
        let mut d = match set.tags.get(&id) {
            // A pack's words are the pack's; what its tag wears is the GM's.
            Some((p, t))
                if p != "campaign"
                    && label.is_none()
                    && about.is_none()
                    && group.is_none()
                    && gone.is_none() =>
            {
                let mut t = t.clone();
                let f = look_field(u, tags::LOOK_TAG, &id, colour, carries)?;
                let (_, text) = f.first_key_value().expect("one field");
                if let Value::Text(x) = text {
                    let l: tags::Look = sse_core::json::from_text(x).expect("just written");
                    t.wear(l.over(&stack_tags.tags[&id].1.look()));
                }
                keep_campaign_tag(u, f)?;
                return Ok(Response::TagEdited {
                    tag: serde_json::to_value(&t).expect("plain data"),
                    state_hash: latest_hash(&u.chronicle),
                });
            }
            Some((p, _)) if p != "campaign" => {
                return Err(bad(format!("tag {id} belongs to the pack {p}")))
            }
            Some((_, t)) => t.clone(),
            None => tags::TagDecl {
                id: id.clone(),
                label: id.clone(),
                about: None,
                why: None,
                group: None,
                source: tags::Source::Authored,
                tier: None,
                colour: None,
                carries: BTreeMap::new(),
                gone: false,
            },
        };
        if let Some(l) = label {
            d.label = words("label", l, LETTERS)?;
        }
        if let Some(a) = about {
            d.about = (!a.trim().is_empty())
                .then(|| words("description", a, 400))
                .transpose()?;
        }
        let mut look = d.look();
        look.change(colour, carries).map_err(bad)?;
        d.wear(look);
        let mut f = BTreeMap::new();
        if let Some(g) = group {
            if g.is_empty() {
                d.group = None;
            } else {
                if !set.groups.contains_key(&g) {
                    let l = group_label
                        .ok_or_else(|| bad(format!("no tag group {g}: give it a label")))?;
                    if g.len() > 2 * LETTERS || g.contains(char::is_whitespace) || g.contains('.') {
                        return Err(bad(format!(
                            "tag group {g:?} needs a name with no spaces or dots"
                        )));
                    }
                    let new = tags::TagGroup {
                        id: g.clone(),
                        label: words("group", l, LETTERS)?,
                        about: None,
                        colour: None,
                        carries: BTreeMap::new(),
                        applies_to: vec![],
                        exclusive: false,
                    };
                    f.insert(
                        format!("{}{g}", tags::CAMPAIGN_GROUP),
                        Value::Text(serde_json::to_string(&new).expect("plain data")),
                    );
                }
                d.group = Some(g);
            }
        }
        if let Some(g) = gone {
            d.gone = g;
        }
        let mut errs = vec![];
        let mut one = tags::TagSet::default();
        one.add(
            "campaign",
            tags::TagBlock {
                groups: vec![],
                tags: vec![d.clone()],
            },
            &mut errs,
        );
        if let Some(e) = errs.first() {
            return Err(bad(e.clone()));
        }
        f.insert(
            format!("{}{id}", tags::CAMPAIGN_FIELD),
            Value::Text(serde_json::to_string(&d).expect("plain data")),
        );
        keep_campaign_tag(u, f)?;
        Ok(Response::TagEdited {
            tag: serde_json::to_value(&d).expect("plain data"),
            state_hash: latest_hash(&u.chronicle),
        })
    }

    /// `edit_tag_group` (TG16): what every tag of a group carries unless it
    /// has its own.
    pub(crate) fn edit_tag_group(
        &mut self,
        args::EditTagGroup {
            id,
            colour,
            carries,
        }: args::EditTagGroup,
    ) -> Result<Response, Response> {
        let stack_tags = self.observe.tags.clone();
        let u = self.universe()?;
        if !campaign_tags(u, &stack_tags)?.groups.contains_key(&id) {
            return Err(err("bad_tag", format!("no tag group {id}")));
        }
        let f = look_field(u, tags::LOOK_GROUP, &id, colour, carries)?;
        keep_campaign_tag(u, f)?;
        let set = campaign_tags(u, &stack_tags)?;
        Ok(Response::TagGroupEdited {
            group: serde_json::to_value(&set.groups[&id].1).expect("plain data"),
            state_hash: latest_hash(&u.chronicle),
        })
    }

    /// `read_reach` (MP1c): every block of the registry in one of the three
    /// groups for a change to `constant`.
    pub(crate) fn read_reach(
        &self,
        args::ReadReach { constant, value }: args::ReadReach,
    ) -> Result<Response, Response> {
        let constant: &str = &constant;
        use sse_atoms::reach::{self, Reach};
        use sse_core::constants::Constants;
        let real = Constants::REAL.get(constant).ok_or_else(|| {
            err(
                "no_constant",
                format!(
                    "{constant} is not a constant blocks read through the handle (they read {})",
                    Constants::IDS.join(", ")
                ),
            )
        })?;
        let in_force = self
            .observe
            .reference
            .handle()
            .get(constant)
            .unwrap_or(real);
        let (mut follows, mut estimated, mut cannot) = (vec![], vec![], vec![]);
        // A block uses the constant when it reads it or a row worked out
        // from it (Omega_m from Omega_c).
        let sheet = &self.observe.reference;
        let uses = |reads: &[&str]| reads.iter().any(|r| sheet.rests_on(r, constant));
        for d in self.atoms.decls() {
            match reach::of(&d.id) {
                Some(Reach::Follows(reads)) => follows.push(serde_json::json!({
                    "block": d.id, "reads": reads, "uses_it": uses(reads),
                })),
                Some(Reach::Estimated { reads, law }) => estimated.push(serde_json::json!({
                    "block": d.id, "reads": reads, "law": law,
                })),
                None => {
                    cannot.push(serde_json::json!({"block": d.id, "why": reach::CANNOT_FOLLOW}))
                }
            }
        }
        // DM1: the cosmos chain's stages, which read the Cosmos group.
        for (stage, r) in reach::STAGES {
            match r {
                Some(Reach::Follows(reads)) => follows.push(serde_json::json!({
                    "block": stage, "reads": reads, "uses_it": uses(reads),
                })),
                Some(Reach::Estimated { reads, law }) => estimated.push(serde_json::json!({
                    "block": stage, "reads": reads, "law": law,
                })),
                None => cannot.push(serde_json::json!({
                    "block": stage,
                    "why": "tuned to the observed galaxy population: keeps our universe's numbers, not following your change",
                })),
            }
        }
        Ok(Response::Reach {
            constant: constant.to_string(),
            real,
            in_force,
            proposed: value,
            follows,
            estimated,
            cannot_follow: cannot,
        })
    }
}

/// What the GM gave one group or pack's tag to carry, with a change made.
fn look_field(
    u: &crate::Universe,
    of: &str,
    id: &str,
    colour: Option<String>,
    carries: Option<BTreeMap<String, String>>,
) -> Result<BTreeMap<String, Value>, Response> {
    let field = format!("{of}{id}");
    let rec = u.record.state_at(UniverseTime::seconds(i64::MAX));
    let mut l: tags::Look = match rec.get(&u.root, &field) {
        Some(Value::Text(t)) => {
            sse_core::json::from_text(t).map_err(|e| err("bad_record", format!("{field}: {e}")))?
        }
        _ => tags::Look::default(),
    };
    l.change(colour, carries).map_err(|m| err("bad_tag", m))?;
    let text = Value::Text(serde_json::to_string(&l).expect("plain data"));
    Ok(BTreeMap::from([(field, text)]))
}
