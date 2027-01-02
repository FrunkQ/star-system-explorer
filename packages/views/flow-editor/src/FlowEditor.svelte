<!--
  Flow editor: a real flow from the pack stack drawn as ink on the chart
  ground, inputs on the left, atoms by depth, published quantities on the
  right, with the values of one real subject. Changing a setting writes an item
  of the GM's draft change set (changes.ts); nothing changes in the physics
  until the Draft card adopts it. The selected node explains itself in the
  three lenses, and a node whose block is a formula opens as a block page
  ("Change this block", track BE) in place of the flow.
-->
<script lang="ts">
  import {
    PRESENT_S,
    ageYears,
    ownRowsOf,
    benchRef,
    CRAFT_DRAWN,
    diffFlow,
    draftParam,
    draftParamValue,
    facesHere,
    flowColumns,
    givenByWorld,
    lastRan,
    paramText,
    publishedText,
    readable,
    say,
    startsWhen,
    tagBlocks,
    tagLabel,
    tryDraft,
    type AtomInfo,
    type ChangesTried,
    type DeriveRef,
    type Derived,
    type Explanation,
    type FlowDoc,
    type FlowStartsRead,
    type Json,
    type SystemScene,
    type ViewContext,
  } from "../../../ui-contract/src/index.ts";
  import { Lenses, Padlock, References, Stamp, dateWords, defaultCalendarAt, fromPackCalendar } from "../../../chart-grammar/src/index.ts";
  import BlockPage from "./BlockPage.svelte";
  import FlowFace from "./FlowFace.svelte";
  import TagForm from "./TagForm.svelte";
  import StartsForm, { type Making } from "./StartsForm.svelte";

  let { ctx, scene, params }: { ctx: ViewContext; scene: SystemScene; params: Record<string, Json> } = $props();
  const ws = $derived(ctx.workspace);
  const session = $derived(ctx.session);

  const flows = $derived.by(() => {
    void ws.revision;
    return session.flows().filter((f) => !f.startsWith("toy."));
  });
  const flow = $derived(ws.bench?.flow ?? String(params.flow));
  // The flow on screen is the one on the bench, so the other views of the screen see the same one.
  $effect(() => {
    if (!ws.bench) ws.bench = { flow: String(params.flow) };
  });
  const inForce = $derived.by(() => {
    void ws.revision;
    return session.flowDoc(flow);
  });
  const doc = $derived(inForce?.doc);
  const shipped = $derived.by(() => {
    void ws.revision;
    const base = session.stack().base;
    for (let i = base.length - 1; i >= 0; i--) {
      const f = base[i]!.provides?.flows?.find((x) => x.id === flow);
      if (f) return f;
    }
    return undefined;
  });
  const changedFromShipped = $derived(doc && shipped ? diffFlow(shipped, doc).params : []);
  const isBase = $derived(!!inForce && session.stack().base.some((p) => p.id === inForce.pack));
  const draftItems = $derived(JSON.stringify(ws.changes?.draft?.items ?? []));
  const bench = $derived(benchRef(scene, ws, flow, doc));
  const editable = $derived(ws.mode === "edit" && session.seat.authority === "gm");

  let selected = $state<string | null>(null);
  $effect(() => {
    selected = ws.bench?.node || null;
  });
  const node = $derived(doc?.nodes.find((n) => n.id === selected) ?? doc?.nodes[0]);

  // Values now, and with the draft, for the bench's subject.
  let now = $state<Record<string, Derived> | null>(null);
  let noValues = $state<string | null>(null);
  let preview = $state<ChangesTried | null>(null);
  let gen = 0;
  $effect(() => {
    void ws.revision;
    const b = bench;
    const d = draftItems;
    const g = ++gen;
    if (!b) {
      now = null;
      noValues = null;
      preview = null;
      return;
    }
    session.derive(b.ref).then((r) => {
      if (g !== gen) return;
      now = r.ok ? r.values : null;
      noValues = r.ok ? null : readable(r.message);
    });
    if (d !== "[]") tryDraft(session, ws, b.ref).then((p) => g === gen && (preview = p.ok ? p.result : null));
    else preview = null;
  });
  const after = (kind: string) => {
    const v = preview?.values.find((x) => x.flow === flow)?.values.find((x) => x.kind === kind)?.after;
    return v === undefined ? null : { value: v };
  };

  // SF1: a flow that says how a craft feels is shown with the face it gives, for the values in force and for the draft's.
  const faces = $derived(doc?.starts?.some((s) => (typeof s === "string" ? s : s.at) === CRAFT_DRAWN) ? facesHere(session.stack().base) : null);
  const feelings = $derived(faces && now ? Object.fromEntries(Object.entries(now).map(([k, v]) => [k, v.value])) : null);
  const drafted = $derived(feelings && preview ? { ...feelings, ...Object.fromEntries(Object.keys(feelings).flatMap((k) => { const v = after(k); return v ? [[k, v.value]] : []; })) } : null);

  // The flow's own worked examples (its tests), to try it on where no body here uses it: each is a moment with its numbers.
  type Example = { name: string; inputs: DeriveRef["inputs"] };
  const examples = $derived.by<Example[]>(() => {
    const all = Array.isArray(doc?.tests) ? (doc.tests as unknown as Partial<Example>[]) : [];
    return doc?.inputs.some(givenByWorld) ? [] : all.filter((t): t is Example => typeof t?.name === "string" && !!t.inputs && doc!.inputs.every((i) => typeof t.inputs![i.name]?.value === "number"));
  });
  const tried = $derived(examples.find((t) => t.name === ws.bench?.label)?.name ?? "");
  function tryExample(name: string) {
    const t = examples.find((x) => x.name === name);
    if (t) ws.bench = { flow, label: t.name, ref: { flow, inputs: t.inputs } };
  }

  // CT1: what starts this flow, and when it last ran for the world on the bench (the kernel's own note of it).
  let starts = $state.raw<FlowStartsRead | null>(null);
  const run = $derived(ws.flowRun?.flow === flow && ws.flowRun.thing === (bench?.thing ?? "") ? ws.flowRun : null);
  let startsGen = 0;
  $effect(() => {
    void ws.revision;
    void ws.flowRun;
    const id = flow;
    const thing = bench?.thing;
    const g = ++startsGen;
    session.flowStarts?.({ flow: id, ...(thing ? { thing } : {}) }).then((r) => g === startsGen && (starts = r.ok ? r.result : null));
  });
  const points = $derived(starts ? startsWhen(starts, flow) : []);
  const startsRow = $derived(starts?.flows.find((f) => f.flow === flow));
  // CT3b: what it shipped with, where the campaign has changed that.
  const shippedWords = $derived(
    startsRow?.shipped?.length ? startsRow.shipped.map((s) => `${(starts!.points.find((p) => p.id === s.at)?.words ?? s.at).toLowerCase()}${s.when ? `, if ${s.when}` : ""}`).join("; ") : "only when asked",
  );
  const last = $derived(starts ? lastRan(starts, flow) : null);
  const calendar = $derived(ws.pack_calendar ? fromPackCalendar(ws.pack_calendar, ws.birth_s ?? null) : ws.time ? defaultCalendarAt(ws.time.epoch_s, ws.birth_s ?? null) : null);
  const lastWords = $derived(last && calendar ? dateWords(ageYears(last.at_s, ws.birth_s ?? PRESENT_S), calendar) : null);

  // CT2: a chain of the campaign's own: why it does not start for the world on the bench, and the form that says what
  // starts one (a new one from this flow or a block of it, or this one's own start).
  const mine = $derived(!!doc?.attach);
  const held = $derived.by(() => {
    if (!mine || !ws.selection) return null;
    const rows = ownRowsOf(ws, ws.selection).filter((r) => r.flow === flow);
    return rows.length ? (rows.find((r) => r.held)?.held ?? null) : (scene.subjects.find((s) => s.address === ws.selection) ? "it runs for another kind of thing, or nothing has reached its start yet" : null);
  });
  const heldFor = $derived(scene.subjects.find((s) => s.address === ws.selection)?.label ?? "this world");
  // CT4: the one confirm of "Redo this world".
  let redoing = $state(false);
  let making = $state.raw<Making | null>(null);
  const seen = $derived([...new Set(scene.subjects.flatMap((s) => s.facts.map((f) => f.field)))].sort());
  $effect(() => {
    void flow;
    making = null;
    redoing = false;
  });
  function makeFromBlock(atom: string) {
    void session.atoms?.([atom]).then((r) => r.ok && r.atoms[0] && (making = { mode: "new", id: atom, feeds: r.atoms[0] }));
  }

  // The flow's tag blocks: what it puts on (or takes off) the thing it runs for, and the form that adds or changes one.
  const tags = $derived(new Map(doc ? tagBlocks(doc).map((b) => [b.node, b]) : []));
  const tagSays = (id: string) => {
    const b = tags.get(id)!;
    return `${b.off ? "Take off" : "Add"} tag: ${ws.tags ? tagLabel(ws.tags, b.tag) : b.tag}`;
  };
  let tagging = $state<string | null>(null);
  $effect(() => {
    void flow;
    void node?.id;
    tagging = null;
  });

  // A node whose block is a formula can be opened as a block page.
  let openable = $state<string | null>(null);
  $effect(() => {
    const atom = node?.atom;
    openable = null;
    if (atom && session.formOfBlock) session.formOfBlock({ block: atom }).then((r) => node?.atom === atom && (openable = r.ok && r.result.form ? atom : null));
  });
  // The flow's blocks kept in Rust: they wear a padlock, and say why.
  let locked = $state.raw<ReadonlyMap<string, AtomInfo>>(new Map());
  const atomIds = $derived([...new Set(doc?.nodes.map((n) => n.atom) ?? [])].sort().join(" "));
  $effect(() => {
    const ids = atomIds;
    if (ids && session.atoms) session.atoms(ids.split(" ")).then((r) => ids === atomIds && r.ok && (locked = new Map(r.atoms.filter((a) => a.code).map((a) => [a.id, a]))));
  });
  const blockOpen = $derived(ws.bench?.flow === flow && ws.bench.block ? ws.bench.block : null);
  const blockNode = $derived(doc?.nodes.find((n) => n.atom === blockOpen && (!ws.bench?.node || n.id === ws.bench.node)) ?? doc?.nodes.find((n) => n.atom === blockOpen));
  function openBlock(n: { id: string; atom: string }) {
    ws.bench = { ...(ws.bench ?? { flow }), flow, node: n.id, block: n.atom };
  }
  function closeBlock() {
    if (ws.bench) {
      const { block: _, ...rest } = ws.bench;
      ws.bench = rest;
    }
  }

  // Explanation of the selected node, through the first quantity it publishes.
  let explained = $state<Explanation | null>(null);
  let explaining = 0;
  let lens = $state<"curious" | "science" | "engine">("curious");
  $effect(() => {
    void ws.revision;
    const kind = node && tags.has(node.id) ? `${node.id}.holds` : doc?.publishes.find((p) => p.from.split(".")[0] === node?.id)?.kind;
    const b = bench;
    explained = null;
    const g = ++explaining;
    if (kind && b) session.explain(b.ref, kind).then((r) => g === explaining && (explained = r.ok ? r.explanation : null));
  });

  // Layout, in CSS pixels. Columns: flow inputs, atoms by depth, published quantities.
  const PAD = 24,
    GAP = 64,
    IN_W = 160,
    NODE_W = 216,
    PUB_W = 200,
    HEAD = 50,
    ROW = 26,
    CHIP = 44;
  type Box = { id: string; x: number; y: number; h: number; ins: string[]; outs: string[]; params: [string, number][]; atom: string };
  const layout = $derived.by(() => {
    if (!doc) return null;
    const cols = flowColumns(doc);
    const port = (p: string) => p.split(".");
    const boxes = new Map<string, Box>();
    let tallest = 0;
    cols.forEach((col, c) => {
      let y = PAD;
      for (const id of col) {
        const n = doc.nodes.find((x) => x.id === id)!;
        const ins = [...new Set(doc.wires.filter((w) => port(w.to)[0] === id).map((w) => port(w.to)[1]!))];
        const outs = [...new Set([...doc.wires.filter((w) => port(w.from)[0] === id).map((w) => port(w.from)[1]!), ...doc.publishes.filter((p) => port(p.from)[0] === id).map((p) => port(p.from)[1]!)])];
        const ps = Object.entries(n.params ?? {});
        const h = HEAD + Math.max(ins.length, outs.length, 1) * ROW + (ps.length ? ps.length * (ROW + 14) + 8 : 0) + 10;
        boxes.set(id, { id, x: PAD + IN_W + GAP + c * (NODE_W + GAP), y, h, ins, outs, params: ps, atom: n.atom });
        y += h + 28;
      }
      tallest = Math.max(tallest, y);
    });
    const pubX = PAD + IN_W + GAP + cols.length * (NODE_W + GAP);
    const inputs = doc.inputs.map((i, k) => ({ ...i, x: PAD, y: PAD + k * (CHIP + 18) }));
    const pubs = doc.publishes.map((p, k) => ({ ...p, x: pubX, y: PAD + k * (CHIP + 18) }));
    const anchor = (p: string, side: "out" | "in"): [number, number] | null => {
      const [n, name] = port(p);
      if (n === "in") {
        const i = inputs.find((x) => x.name === name);
        return i ? [i.x + IN_W, i.y + CHIP / 2] : null;
      }
      const b = boxes.get(n!);
      if (!b) return null;
      const list = side === "out" ? b.outs : b.ins;
      const k = list.indexOf(name!);
      return [side === "out" ? b.x + NODE_W : b.x, b.y + HEAD + k * ROW + ROW / 2];
    };
    const curve = (a: [number, number], b: [number, number]) => {
      const dx = Math.max(30, (b[0] - a[0]) / 2);
      return `M${a[0]},${a[1]} C${a[0] + dx},${a[1]} ${b[0] - dx},${b[1]} ${b[0]},${b[1]}`;
    };
    const wires = [
      ...doc.wires.map((w) => ({ key: `${w.from}>${w.to}`, a: anchor(w.from, "out"), b: anchor(w.to, "in"), pub: false })),
      ...doc.publishes.map((p, k) => ({ key: `${p.from}>pub:${p.kind}`, a: anchor(p.from, "out"), b: [pubs[k]!.x, pubs[k]!.y + CHIP / 2] as [number, number], pub: true })),
    ]
      .filter((w) => w.a && w.b)
      .map((w) => ({ key: w.key, d: curve(w.a!, w.b!), pub: w.pub }));
    const height = Math.max(tallest, PAD + Math.max(inputs.length, pubs.length) * (CHIP + 18)) + PAD;
    return { boxes: [...boxes.values()], inputs, pubs, wires, width: pubX + PUB_W + PAD, height };
  });

  const num = (v: number) => (Math.abs(v) >= 1e5 || (Math.abs(v) < 1e-3 && v !== 0) ? v.toExponential(3) : String(Number(v.toPrecision(4))));
  const pretty = (k: string) => k.replace(/^[a-z]+\./, "").replace(/_/g, " ");
  const short = (atom: string) => atom.split(".").slice(-1)[0]!.replace(/_/g, " ");
  const UNIT: Record<string, string> = { w_m2: "W/m²", m_s: "m/s", l_sun: "L☉", m_sun: "M☉", au: "AU", gyr: "Gyr", one: "" };
  const inputText = (name: string) => {
    if (doc?.inputs.some((i) => i.name === name && givenByWorld(i))) return bench ? "from the world" : "pick a world";
    const v = bench?.ref.inputs[name];
    const u = v?.unit ? (UNIT[v.unit] ?? v.unit) : "";
    return v ? `${num(v.value)}${u ? ` ${u}` : ""}` : "no value";
  };

  // Fit the drawing to the room the screen leaves it (never enlarged); scroll below 60 %.
  let room = $state(0);
  const fit = $derived(layout && room ? Math.max(0.6, Math.min(1, room / layout.width)) : 1);
  const draftValue = (n: string, p: string) => {
    void draftItems;
    return draftParamValue(ws, flow, n, p);
  };
  const shippedValue = (n: string, p: string) => changedFromShipped.find((e) => e.node === n && e.param === p)?.before;

  let errors = $state<Record<string, string>>({});
  function commit(n: string, p: string, text: string, input: HTMLInputElement) {
    const v = Number(text.trim());
    const key = `${n}.${p}`;
    if (!text.trim() || !Number.isFinite(v)) {
      errors = { ...errors, [key]: "Type a number." };
      input.value = paramText(draftValue(n, p) ?? doc!.nodes.find((x) => x.id === n)!.params![p]!);
      return;
    }
    const { [key]: _, ...rest } = errors;
    errors = rest;
    draftParam(session, ws, flow, n, p, v);
  }
</script>

<section class="editor" aria-label="Flow editor">
  <header class="head" class:faced={faces && feelings}>
    <div class="title">
      <label class="k" for="flow-pick">Flow</label>
      <select id="flow-pick" value={flow} onchange={(e) => ws.openFlow((e.currentTarget as HTMLSelectElement).value)}>
        {#each flows as f (f)}<option value={f}>{f}</option>{/each}
      </select>
      {#if doc}<span class="meta">v{doc.version} · from {inForce?.pack}</span>{/if}
      {#if !isBase}<Stamp kind="changed-physics" title="Published by the campaign's own physics pack" />{/if}
    </div>
    {#if faces && feelings}<div class="its-face"><FlowFace {faces} {feelings} {drafted} /></div>{/if}
    <div class="starts" aria-label="What starts this flow">
      {#if points.length}
        <span class="k">Starts when</span>
        {#each points as p (p.id)}<span class="start" data-start={p.id} title="Runs for {p.runs_for}">{p.words}{#each p.when as w}<span class="if">{w.gives.length ? `${w.gives.map(pretty).join(", ")}: ` : ""}if {w.words}</span>{/each}</span>{/each}
        {#if editable && doc}
          <button type="button" class="run" data-change-start onclick={() => (making = { mode: mine ? "own" : "shipped", id: doc.id, feeds: doc, flow: doc })}>Change what starts it</button>
          {#if !mine}<button type="button" class="run" data-make-own onclick={() => (making = { mode: "new", id: doc.id, feeds: doc })}>Make my own from this</button>{/if}
        {/if}
        {#if startsRow?.shipped}<span class="muted" data-starts-changed>Changed. Shipped was: {shippedWords}.</span>{/if}
        {#if startsRow?.shown_only}<span class="muted" data-shown-only>Shown only; the kernel works this out directly.</span>{/if}
        {#if held}<span class="muted" data-held>Does not start for {heldFor}: {held}.</span>{/if}
        {#if startsRow?.kernel_direct && !startsRow.shown_only}<span class="muted">The kernel runs these same steps directly.</span>{/if}
      {/if}
      {#if bench?.thing}
        <span class="k">Last ran</span>
        <span class="last" title={last ? last.words : undefined}>{run ? `now, in ${say(run.ms / 1000, "time").text}` : (lastWords ?? "not yet for this world")}</span>
        <button type="button" class="run" onclick={() => ctx.runFlow?.(flow)}>Run now for this world</button>
        {#if editable && ctx.redoWorld}
          {#if redoing}
            <span class="muted">Works {bench.label} out from the start. The same physics gives the same world. It can take tens of seconds, and other worlds are worked out again when you next open them.</span>
            <button type="button" class="run" data-redo-yes onclick={() => ((redoing = false), ctx.redoWorld?.(bench!.thing!))}>Redo it</button>
            <button type="button" class="run" onclick={() => (redoing = false)}>Leave it</button>
          {:else}<button type="button" class="run" data-redo onclick={() => (redoing = true)}>Redo this world…</button>{/if}
        {/if}
      {/if}
    </div>
    {#if making && starts}{#key making}<StartsForm {making} {starts} {seen} {ctx} onclose={() => (making = null)} />{/key}{/if}
    <div class="for">
      {#if bench}<span class="k">Values for</span> {#if !tried}<span class="who">{bench.label}</span>{/if}{#if noValues}<span class="muted"> · {noValues}</span>{/if}{:else}<span class="muted">No body uses this flow yet; values show once one does.</span>{/if}
      {#if examples.length && (faces || !bench || noValues || tried)}
        <select class="try" aria-label="Try it on a worked example" value={tried} onchange={(e) => tryExample(e.currentTarget.value)} data-flow-example>
          <option value="" disabled>Try it on an example…</option>
          {#each examples as t}<option value={t.name}>{t.name}</option>{/each}
        </select>
      {/if}
      {#if !editable && session.seat.authority === "gm" && ctx.toEdit && doc?.nodes.some((n) => Object.keys(n.params ?? {}).length)}<button type="button" class="run" onclick={() => ctx.toEdit?.()} data-change-rules>Change its numbers</button>{/if}
    </div>
  </header>

  {#if !doc || !layout}
    <p class="muted pad">The stack has no flow {flow}.</p>
  {:else if blockOpen && blockNode}
    <BlockPage {ctx} block={blockOpen} node={blockNode.id} {doc} {bench} onback={closeBlock} />
  {:else}
    <div class="canvas" role="group" aria-label="Flow {flow}">
      <div class="room" bind:clientWidth={room}></div>
      <div class="sizer" style="width: {layout.width * fit}px; height: {layout.height * fit}px">
      <div class="plane" style="width: {layout.width}px; height: {layout.height}px; transform: scale({fit})">
        <svg class="wires" width={layout.width} height={layout.height} aria-hidden="true">
          {#each layout.wires as w (w.key)}<path d={w.d} class:pub={w.pub} />{/each}
        </svg>
        {#each layout.inputs as i (i.name)}
          <div class="chip input" style="left: {i.x}px; top: {i.y}px; width: {IN_W}px; height: {CHIP}px">
            <span class="cap">{i.name}</span>
            <span class="val">{inputText(i.name)}</span>
          </div>
        {/each}
        {#each layout.boxes as b (b.id)}
          <div class="node" class:sel={node?.id === b.id} data-flow-tag={tags.get(b.id)?.tag} style="left: {b.x}px; top: {b.y}px; width: {NODE_W}px; height: {b.h}px">
            <button type="button" class="nhead" aria-pressed={node?.id === b.id} onclick={() => (selected = b.id)} aria-label="Node {b.id}, {tags.has(b.id) ? tagSays(b.id) : short(b.atom)}{locked.has(b.atom) ? ", locked" : ""}">
              <span class="nid">{b.id}</span>
              <span class="atom">{tags.has(b.id) ? tagSays(b.id) : short(b.atom)}</span>
            </button>
            {#if locked.has(b.atom)}<span class="lock"><Padlock /></span>{/if}
            <div class="ports">
              <ul class="ins">{#each b.ins as p (p)}<li>{p}</li>{/each}</ul>
              <ul class="outs">{#each b.outs as p (p)}<li>{p}</li>{/each}</ul>
            </div>
            {#each b.params as [p, v] (p)}
              {@const dv = draftValue(b.id, p)}
              {@const was = shippedValue(b.id, p)}
              <div class="param" class:drafted={dv !== undefined}>
                <label for="p-{b.id}-{p}">{p.replace(/_/g, " ")}</label>
                {#if editable}
                  <input
                    id="p-{b.id}-{p}"
                    inputmode="decimal"
                    value={paramText(dv ?? v)}
                    onchange={(e) => commit(b.id, p, e.currentTarget.value, e.currentTarget)}
                    onkeydown={(e) => {
                      if (e.key === "Enter") e.currentTarget.blur();
                      if (e.key === "Escape") e.currentTarget.value = paramText(dv ?? v);
                    }}
                    aria-describedby="p-{b.id}-{p}-note"
                    autocomplete="off"
                    spellcheck="false"
                  />
                {:else}
                  <output id="p-{b.id}-{p}">{paramText(v)}</output>
                {/if}
                <span class="pnote" id="p-{b.id}-{p}-note">
                  {#if errors[`${b.id}.${p}`]}{errors[`${b.id}.${p}`]}
                  {:else if dv !== undefined}draft · in force {paramText(v)}
                  {:else if was !== undefined}changed · shipped {paramText(was)}{/if}
                </span>
              </div>
            {/each}
          </div>
        {/each}
        {#each layout.pubs as p (p.kind)}
          {@const v = now?.[p.kind]}
          {@const a = after(p.kind)}
          {@const said = v ? publishedText(p.kind, v) : null}
          <div class="chip pub" class:moved={a && v && a.value !== v.value} style="left: {p.x}px; top: {p.y}px; width: {PUB_W}px; height: {CHIP}px" data-kind={p.kind}>
            <span class="cap">{pretty(p.kind)}</span>
            <span class="val">
              {#if said}{num(said.value)} {said.unit}{:else}{noValues ? "no value" : "…"}{/if}
              {#if a && v && a.value !== v.value}<span class="to">→ {num(publishedText(p.kind, { ...v, value: a.value }).value)}</span>{/if}
            </span>
          </div>
        {/each}
      </div>
      </div>
    </div>

    {#if node}
      <aside class="explain" aria-label="Explain node {node.id}">
        <div class="ehead">
          <span class="k">Explain</span>
          <span class="nid">{node.id}</span>
          <span class="atom">{node.atom}</span>
          {#if openable === node.atom}<button type="button" class="change" onclick={() => openBlock(node)}>{editable ? "Change this block" : "Open this block"}</button>
          {:else if locked.has(node.atom)}<button type="button" class="change locked" onclick={() => openBlock(node)}><Padlock size={12} /> What this block does</button>{/if}
        </div>
        {#if editable && node.atom}<button type="button" class="change" data-chain-from-block onclick={() => makeFromBlock(node.atom)}>Make a chain from this block</button>{/if}
        {#if editable}<button type="button" class="change" data-tag-block aria-expanded={tagging === node.id} onclick={() => (tagging = tagging === node.id ? null : node.id)}>{tags.has(node.id) ? "Change this tag" : "Add a tag from this"}</button>{/if}
        {#if tagging === node.id}{#key node.id}<TagForm {ctx} {doc} node={node.id} dims={inForce?.dims ?? {}} onclose={() => (tagging = null)} />{/key}{/if}
        {#if tags.has(node.id) && explained?.shown !== undefined}<p data-tag-holds={explained.shown === true}>{tags.get(node.id)!.off ? (explained.shown ? "It is taken off here" : "It is left alone here") : explained.shown ? "It is on here" : "It is not on here"}, for {bench?.label}.</p>{/if}
        {#if locked.get(node.atom)?.note}<p class="locknote">{locked.get(node.atom)!.note}</p>{/if}
        {#if explained}
          <p class="formula">{explained.formula_display}</p>
          <Lenses text={explained.lenses} bind:lens />
          {#if explained.references.length}<References refs={explained.references} inline block={node.atom} />{/if}
        {:else if !doc.publishes.some((p) => p.from.split(".")[0] === node.id)}
          <p class="muted">This node publishes nothing directly; its values feed the nodes after it.</p>
        {:else}
          <p class="muted">{bench ? "Asking the kernel…" : "Explanations need real values: pick a body this flow serves."}</p>
        {/if}
      </aside>
    {/if}
  {/if}
</section>

<style>
  .editor {
    position: absolute;
    inset: 0;
    display: grid;
    grid-template-rows: auto minmax(0, 1fr) auto;
  }
  .head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 20px;
    padding: 14px 404px 10px 88px;
    border-bottom: var(--sse-line) solid var(--sse-rule);
  }
  @media (min-width: 1100px) {
    .head.faced {
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto;
    }
    .head.faced > * {
      grid-column: 1;
    }
    .head.faced > .its-face {
      grid-area: 1 / 2 / span 3;
    }
  }
  .title {
    display: flex;
    align-items: center;
    gap: 10px;
    min-width: 0;
  }
  select {
    min-height: 36px;
    max-width: 100%;
    border: var(--sse-line) solid var(--sse-ink);
    background: var(--sse-ground-raised);
    color: var(--sse-ink);
    font-family: var(--sse-font-mono);
    font-size: 13px;
    padding: 0 8px;
  }
  .k {
    font-size: 11px;
    letter-spacing: 0.1em;
    text-transform: uppercase;
    color: var(--sse-ink-muted);
  }
  .meta,
  .muted {
    font-size: 12px;
    color: var(--sse-ink-muted);
  }
  .starts {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px 10px;
  }
  .start {
    padding: 2px 8px;
    border: var(--sse-line) solid var(--sse-ink-faint);
    font-size: 12px;
  }
  .if {
    display: block;
    max-width: 60ch;
    color: var(--sse-ink-muted);
  }
  .last {
    font-size: 13px;
  }
  .run {
    font: inherit;
    font-size: 13px;
    min-height: 32px;
    padding: 4px 12px;
    border: var(--sse-line) solid var(--sse-ink);
    background: transparent;
    color: var(--sse-ink);
    cursor: pointer;
  }
  .who {
    font-family: var(--sse-font-display);
    font-style: italic;
    font-size: 16px;
  }
  .for {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px 10px;
    max-width: 100%;
  }
  .try {
    max-width: min(100%, 34ch);
    font-family: inherit;
  }
  .pad {
    padding: 24px;
  }
  .canvas {
    overflow: auto;
    min-height: 0;
    padding-left: 64px;
    padding-right: 404px;
  }
  .room {
    height: 0;
  }
  .sizer {
    position: relative;
  }
  .plane {
    position: relative;
    transform-origin: 0 0;
  }
  .wires {
    position: absolute;
    inset: 0;
    pointer-events: none;
  }
  .wires path {
    fill: none;
    stroke: var(--sse-ink);
    stroke-width: 1.25;
  }
  .wires path.pub {
    stroke-dasharray: 4 3;
    stroke: var(--sse-ink-muted);
  }
  .chip {
    position: absolute;
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    justify-content: center;
    padding: 0 10px;
    border: var(--sse-line) solid var(--sse-ink);
    background: var(--sse-ground);
  }
  .chip.pub {
    border-style: dashed;
  }
  .chip.pub.moved {
    border: var(--sse-line-heavy) solid var(--sse-accent);
  }
  .cap {
    font-size: 11px;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: var(--sse-ink-muted);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .val {
    font-family: var(--sse-font-mono);
    font-size: 13px;
    white-space: nowrap;
  }
  .to {
    color: var(--sse-accent-ink);
    font-weight: 600;
  }
  .node {
    position: absolute;
    box-sizing: border-box;
    border: var(--sse-line) solid var(--sse-ink);
    background: var(--sse-ground-raised);
    box-shadow: var(--sse-card-shadow);
  }
  .node.sel {
    outline: var(--sse-line-heavy) solid var(--sse-accent);
    outline-offset: 2px;
  }
  .nhead {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    justify-content: center;
    width: 100%;
    height: 50px;
    padding: 0 10px;
    border: 0;
    border-bottom: var(--sse-line) solid var(--sse-rule);
    background: transparent;
    color: var(--sse-ink);
    text-align: left;
    cursor: pointer;
  }
  .nid {
    font-family: var(--sse-font-mono);
    font-size: 12px;
    color: var(--sse-ink-muted);
  }
  .atom {
    font-family: var(--sse-font-display);
    font-size: 16px;
    line-height: 1.1;
  }
  .lock {
    position: absolute;
    top: 8px;
    right: 8px;
  }
  .locknote {
    margin: 6px 0;
    max-width: 78ch;
    font-size: 12px;
    color: var(--sse-ink-muted);
  }
  .change.locked {
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }
  .ports {
    display: flex;
    justify-content: space-between;
  }
  .ports ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .ports li {
    height: 26px;
    line-height: 26px;
    padding: 0 10px;
    font-family: var(--sse-font-mono);
    font-size: 11px;
    color: var(--sse-ink-muted);
  }
  .outs li {
    text-align: right;
  }
  .param {
    display: grid;
    grid-template-columns: 1fr 88px;
    align-items: center;
    column-gap: 8px;
    margin: 0 10px 8px;
    padding-top: 6px;
    border-top: var(--sse-line) dotted var(--sse-rule);
  }
  .param label {
    font-size: 12px;
  }
  .param input,
  .param output {
    width: 100%;
    box-sizing: border-box;
    border: 0;
    border-bottom: var(--sse-line) solid var(--sse-ink-faint);
    background: transparent;
    color: var(--sse-ink);
    font-family: var(--sse-font-mono);
    font-size: 14px;
    text-align: right;
    padding: 2px 0;
  }
  .param input:focus {
    outline: none;
    border-bottom: var(--sse-line-heavy) solid var(--sse-accent);
  }
  .param.drafted input {
    color: var(--sse-accent-ink);
    font-weight: 600;
  }
  .pnote {
    grid-column: 1 / -1;
    min-height: 14px;
    font-size: 11px;
    color: var(--sse-accent-ink);
  }
  .explain {
    border-top: var(--sse-line) solid var(--sse-ink);
    background: var(--sse-ground-raised);
    padding: 10px 404px 12px 88px;
    max-height: 34vh;
    overflow: auto;
  }
  .ehead {
    display: flex;
    align-items: baseline;
    gap: 10px;
  }
  .ehead .k {
    color: var(--sse-accent-ink);
  }
  .change {
    margin-left: auto;
    font: inherit;
    font-size: 13px;
    min-height: 32px;
    padding: 4px 12px;
    border: var(--sse-line) solid var(--sse-ink);
    background: transparent;
    color: var(--sse-ink);
    cursor: pointer;
  }
  .formula {
    margin: 6px 0 0;
    font-family: var(--sse-font-display);
    font-size: 18px;
  }
  @media (max-width: 760px) {
    .editor {
      position: relative;
    }
    .head {
      padding: 10px 12px;
    }
    /* The picker takes the room left on its line. Left to itself it is as wide as the longest block's name, and a new
       block with a long one pushed the whole page sideways. */
    .title {
      width: 100%;
    }
    .title select {
      flex: 1 1 0;
      width: 0;
      min-width: 0;
    }
    .canvas {
      padding: 0;
    }
    .explain {
      padding: 10px 12px;
      max-height: none;
    }
  }
</style>
