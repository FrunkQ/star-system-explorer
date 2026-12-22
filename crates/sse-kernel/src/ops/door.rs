//! The door itself: hello, the pack stack, the universe, jobs, derivations and the kernel's own facts.

use crate::protocol::args;
use crate::*;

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
        for (i, p) in packs.iter().enumerate() {
            ms.push(
                sse_pack::PackManifest::from_value(p)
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
                for (id, af) in &stack.flows {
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
        };
        let manifest_id = u.manifest().id().hex();
        self.universe = Some(u);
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
        decls.sort_by(|a, b| a.id.cmp(&b.id));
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
        }: args::Derive,
    ) -> Result<Response, Response> {
        let given = self.world_given(world.as_ref(), at_s)?;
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
        let pack = &stack.flows[&flow].pack;
        let values = f
            .published_kinds()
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
        let given = self.world_given(world.as_ref(), at_s)?;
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
        Ok(Response::CampaignTagsListed {
            pack: serde_json::json!({
                "id": "campaign",
                "tags": set.block_of("campaign"),
            }),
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
