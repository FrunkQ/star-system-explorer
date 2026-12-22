<!--
  One block opened by hand (track BE, block editing design section 10 and its mock-up): where each letter's line comes
  from (a card per letter, lined into the equation), the formula, and what it gives, before and with the draft. Three
  common actions: change a number, add a factor, feed a letter from a table; the rest under More. Every action writes
  items of the one draft set (changes.ts); nothing changes in the physics until the Draft card adopts it. The words
  are generic so the same page serves a ship role's logic blocks: a logic form needs no source, and the subject is
  whatever the bench was opened for.
-->
<script lang="ts">
  import {
    addFactor,
    addTerm,
    constantIds,
    changeNumber,
    constant,
    draftForm,
    draftWorking,
    dropWorking,
    feedFromTable,
    freeLetter,
    keepExampleInputs,
    pastedRows,
    drawn,
    sayNumber,
    siText,
    tryDraft,
    type BlockForm,
    type ChangeItem,
    type ChangesTried,
    type DeriveRef,
    type Explanation,
    type FlowDoc,
    type ViewContext,
  } from "../../../ui-contract/src/index.ts";
  import type { AtomInfo } from "../../../ui-contract/src/index.ts";
  import { Lenses } from "../../../chart-grammar/src/index.ts";
  import CodeBlock from "./CodeBlock.svelte";

  let {
    ctx,
    block,
    node,
    doc,
    bench,
    onback,
  }: { ctx: ViewContext; block: string; node: string; doc: FlowDoc; bench: { ref: DeriveRef; label: string } | null; onback: () => void } = $props();
  const ws = $derived(ctx.workspace);
  const session = $derived(ctx.session);
  const editable = $derived(ws.mode === "edit" && session.seat.authority === "gm");

  // The block as shipped (or as the stack in force has it), opened as a form by the kernel.
  let shipped = $state<{ form: BlockForm | null; says: string[]; pack?: string } | null>(null);
  $effect(() => {
    const b = block;
    void ws.revision;
    shipped = null;
    if (!session.formOfBlock) {
      shipped = { form: null, says: ["This table cannot open blocks."] };
      return;
    }
    session.formOfBlock({ block: b }).then((r) => (shipped = r.ok ? { form: (r.result.form as BlockForm | undefined) ?? null, says: r.result.says, ...(r.result.pack ? { pack: r.result.pack } : {}) } : { form: null, says: [r.message] }));
  });
  // A block kept in Rust has no working to open: its page says what it is instead.
  let code = $state<AtomInfo | null>(null);
  $effect(() => {
    const b = block;
    code = null;
    session.atoms?.([b]).then((r) => {
      const a = r.ok ? r.atoms[0] : undefined;
      if (b === block && a?.code) code = a;
    });
  });
  const drafted = $derived.by(() => {
    void ws.revision;
    return draftForm(ws, block);
  });
  const form = $derived(drafted ?? shipped?.form ?? null);
  const items = $derived(ws.changes?.draft?.items ?? []);
  const madeItem = (id: string) => items.find((it): it is Extract<ChangeItem, { make: string }> => "make" in it && (it.number?.id === id || it.table?.id === id));

  // Values: the world's own inputs (through the kernel's explanation of what the node gives) and the draft tried.
  let explained = $state<Explanation | null>(null);
  let tried = $state<ChangesTried | null>(null);
  let lens = $state<"curious" | "science" | "engine">("curious");
  const published = $derived(doc.publishes.filter((p) => p.from.split(".")[0] === node));
  $effect(() => {
    void ws.revision;
    void JSON.stringify(items);
    const b = bench;
    const kind = published[0]?.kind;
    if (!b) return;
    if (kind) session.explain(b.ref, kind).then((r) => (explained = r.ok ? r.explanation : null));
    tryDraft(session, ws, b.ref).then((r) => (tried = r.ok ? r.result : null));
  });

  const portOf = (letter: string) => form?.ports?.[letter] ?? letter;
  const num = (v: number) => sayNumber(v, 4);
  // The kernel's dimension powers (m, kg, s, A, K, mol, cd) as its SI text ("kg s^-3"), then as people read it.
  const SI = ["m", "kg", "s", "A", "K", "mol", "cd"];
  const dimText = (d: number[]) =>
    siText(
      [1, 0, 2, 3, 4, 5, 6]
        .map((i) => (!d[i] ? "" : d[i] === 1 ? SI[i] : `${SI[i]}^${d[i]}`))
        .filter(Boolean)
        .join(" ") || "1",
    );

  type Source = { letter: string; head: string; name: string; value: string; raw?: number; note?: string; yours: boolean; changeable: boolean };
  const sources = $derived.by((): Source[] => {
    if (!form) return [];
    const who = bench?.label ? `From ${bench.label.split(" · ")[0]}` : "Comes in";
    return Object.entries(form.letters).map(([letter, l]): Source => {
      const f = l.from;
      if (f.is === "input") {
        const v = explained?.inputs.find((i) => i.port === portOf(letter));
        return { letter, head: who, name: l.name, value: v ? `${num(v.value.value)} ${dimText(v.value.dim)}`.trim() : "…", yours: false, changeable: false };
      }
      if (f.is === "lookup") {
        // `constants/sigma_SB`: the constant's id is the last part when no property is named.
        const id = f.property || f.what.split("/").pop() || f.what;
        let v = "";
        try {
          v = num(constant(id));
        } catch {
          v = id;
        }
        return { letter, head: "Look up · the data sheet", name: l.name, value: v, yours: false, changeable: false };
      }
      if (f.is === "model") {
        const mine = !!drafted && shipped?.form?.letters[letter]?.from.is === "model" && (shipped.form.letters[letter]!.from as { value: number }).value !== f.value;
        return { letter, head: `Number · ${f.grade}`, name: l.name, value: num(f.value), raw: f.value, yours: mine, changeable: true, ...(mine ? { note: `Shipped ${num((shipped!.form!.letters[letter]!.from as { value: number }).value)}` } : {}) };
      }
      if (f.is === "made") {
        const it = madeItem(f.box);
        if (it?.number) {
          const n = it.number;
          const cited = !!(n.source?.url || n.source?.doi);
          return { letter, head: `Number · ${n.grade}`, name: n.name, value: `${num(n.value)}${n.unit && n.unit !== "1" ? ` ${n.unit}` : ""}`, raw: n.value, yours: true, changeable: true, ...(!cited && !form.logic ? { note: "No source given. Listed as assumed." } : {}) };
        }
        if (it?.table) {
          const t = it.table.table as { name?: string; rows?: number[][]; grade?: string; axes?: { letter: string }[] };
          const by = Object.values(f.reads ?? {})[0] ?? t.axes?.[0]?.letter ?? "";
          return { letter, head: `Table · ${t.grade ?? "assumed"}`, name: t.name ?? f.box, value: `${t.rows?.length ?? 0} rows`, note: `Read by ${form.letters[by]?.name ?? by}`, yours: true, changeable: false };
        }
        return { letter, head: "Made elsewhere", name: l.name, value: f.box, yours: true, changeable: false };
      }
      return { letter, head: "Table", name: l.name, value: "", yours: false, changeable: false };
    });
  });

  const gives = $derived.by(() => {
    if (!form) return [];
    const flowVals = tried?.values.find((v) => v.flow === doc.id)?.values ?? [];
    return Object.entries(form.outputs).map(([letter, o]) => {
      const kind = doc.publishes.find((p) => p.from === `${node}.${portOf(letter)}`)?.kind;
      const v = kind ? flowVals.find((x) => x.kind === kind) : undefined;
      return { letter, name: (o as { name?: string }).name ?? letter, before: v?.before, after: v?.after, dim: v?.dim ?? "" };
    });
  });

  // ---------------------------------------------------------------- actions, each in a sheet
  type Sheet = "number" | "factor" | "term" | "table" | "formula" | null;
  let sheet = $state<Sheet>(null);
  let more = $state(false);
  let note = $state<string | null>(null);
  const open = (s: Sheet) => ((sheet = s), (more = false), (note = null));

  // Change a number
  let numLetter = $state("");
  let numValue = $state("");
  const changeable = $derived(sources.filter((s) => s.changeable));
  function startNumber(letter?: string) {
    const s = sources.find((x) => x.letter === (letter ?? changeable[0]?.letter));
    numLetter = s?.letter ?? "";
    numValue = s?.raw !== undefined ? String(s.raw) : "";
    open("number");
  }
  function doNumber() {
    const v = Number(numValue.trim());
    if (!form || !numLetter || !numValue.trim() || !Number.isFinite(v)) return (note = "Type a number.");
    changeNumber(ws, block, form, numLetter, v);
    sheet = null;
  }

  // Add a factor
  let fLetter = $state("c");
  let fName = $state("");
  let fUnit = $state("1");
  let fValue = $state("1");
  let fGrade = $state("assumed");
  let fSource = $state("");
  let fLink = $state("");
  function startFactor() {
    if (!form) return;
    fLetter = freeLetter(form);
    fName = "";
    fUnit = "1";
    fValue = "1";
    fGrade = "assumed";
    fSource = "";
    fLink = "";
    open("factor");
  }
  const linkPart = (s: string) => (/^10\.\d{4,}\//.test(s.trim()) ? { doi: s.trim() } : s.trim() ? { url: s.trim() } : {});
  function doFactor() {
    const v = Number(fValue.trim());
    if (!form) return;
    if (!fName.trim()) return (note = "Say what the factor is, in words.");
    if (!/^[A-Za-z][A-Za-z0-9_]*$/.test(fLetter) || form.letters[fLetter] || form.outputs[fLetter]) return (note = `${fLetter} is taken or is not a letter.`);
    if (!Number.isFinite(v)) return (note = "Type a number for its value.");
    const link = linkPart(fLink);
    addFactor(ws, block, form, {
      letter: fLetter,
      name: fName.trim(),
      unit: fUnit.trim() || "1",
      value: v,
      grade: link.doi || link.url ? fGrade : "assumed",
      ...(fSource.trim() || link.doi || link.url ? { source: { text: fSource.trim() || "As given", ...link } } : {}),
    });
    sheet = null;
  }

  // Add a term ("+c"): a Number starting at 0, or a constant on the data sheet; it takes the output's unit.
  let cLetter = $state("c");
  let cName = $state("");
  let cFrom = $state<"number" | "constant">("number");
  let cValue = $state("0");
  let cConstant = $state("");
  let cGrade = $state("assumed");
  let cSource = $state("");
  let cLink = $state("");
  const constants = constantIds().sort();
  const outUnit = $derived(form ? (Object.values(form.outputs)[0]?.unit ?? "1") : "1");
  function startTerm() {
    if (!form) return;
    cLetter = freeLetter(form);
    cName = "";
    cFrom = "number";
    cValue = "0";
    cConstant = constants[0] ?? "";
    cGrade = "assumed";
    cSource = "";
    cLink = "";
    open("term");
  }
  function doTerm() {
    const v = Number(cValue.trim());
    if (!form) return;
    if (!cName.trim()) return (note = "Say what the term is, in words.");
    if (!/^[A-Za-z][A-Za-z0-9_]*$/.test(cLetter) || form.letters[cLetter] || form.outputs[cLetter]) return (note = `${cLetter} is taken or is not a letter.`);
    if (cFrom === "number" && !Number.isFinite(v)) return (note = "Type a number for its value.");
    if (cFrom === "constant" && !cConstant) return (note = "Pick a constant from the data sheet.");
    const link = linkPart(cLink);
    addTerm(ws, block, form, {
      letter: cLetter,
      name: cName.trim(),
      value: v,
      grade: link.doi || link.url ? cGrade : "assumed",
      ...(cSource.trim() || link.doi || link.url ? { source: { text: cSource.trim() || "As given", ...link } } : {}),
      ...(cFrom === "constant" ? { constant: cConstant } : {}),
    });
    sheet = null;
  }

  // Feed from a table
  let tLetter = $state("");
  let tAxis = $state("");
  let tName = $state("");
  let tRows = $state("");
  let tGrade = $state("fitted");
  let tSource = $state("");
  let tLink = $state("");
  let tScale = $state<"linear" | "log">("linear");
  const inputLetters = $derived(form ? Object.entries(form.letters).filter(([, l]) => l.from.is === "input").map(([k]) => k) : []);
  // Any letter can be fed from a table, a made Number too (an added factor or term); one already read from a table not.
  const feedable = $derived(form ? Object.keys(form.letters).filter((k) => !(form.letters[k]!.from.is === "made" && madeItem((form.letters[k]!.from as { box: string }).box)?.table)) : []);
  const parsed = $derived(pastedRows(tRows));
  function startTable() {
    if (!form) return;
    tLetter = feedable.find((k) => form.letters[k]!.from.is === "model") ?? feedable[0] ?? "";
    tAxis = inputLetters.find((k) => k !== tLetter) ?? "";
    tName = "";
    tRows = "";
    tGrade = "fitted";
    tSource = "";
    tLink = "";
    tScale = "linear";
    open("table");
  }
  function doTable() {
    if (!form) return;
    if (!tLetter || !tAxis || tLetter === tAxis) return (note = "Pick the letter to feed and a different letter to read the table by.");
    if (parsed.rows.length < 2) return (note = "Paste at least two rows: a value to read by, then the value it gives.");
    if (parsed.bad.length) return (note = `These lines are not two numbers: ${parsed.bad.slice(0, 3).join("; ")}`);
    const link = linkPart(tLink);
    feedFromTable(ws, block, form, {
      letter: tLetter,
      axis: tAxis,
      rows: parsed.rows,
      name: tName.trim() || `${form.letters[tLetter]!.name} by ${form.letters[tAxis]!.name}`,
      grade: tGrade,
      scale: tScale,
      ...(tSource.trim() || link.doi || link.url ? { source: { text: tSource.trim() || "As given", ...link } } : {}),
    });
    sheet = null;
  }
  // The small plot of the pasted rows.
  const plot = $derived.by(() => {
    const r = parsed.rows;
    if (r.length < 2) return null;
    const xs = r.map((p) => (tScale === "log" ? Math.log10(Math.max(p[0], 1e-300)) : p[0]));
    const ys = r.map((p) => p[1]);
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const W = 280,
      H = 90;
    const sx = (x: number) => 6 + ((x - x0) / (x1 - x0 || 1)) * (W - 12);
    const sy = (y: number) => H - 6 - ((y - y0) / (y1 - y0 || 1)) * (H - 12);
    return { W, H, d: xs.map((x, i) => `${i ? "L" : "M"}${drawn(sx(x))},${drawn(sy(ys[i]!))}`).join(" "), pts: xs.map((x, i) => [sx(x), sy(ys[i]!)] as const) };
  });

  // More: edit the formula's text; go back to the shipped working.
  let fText = $state("");
  function startFormula() {
    fText = form?.formula ?? "";
    open("formula");
  }
  function doFormula() {
    if (!form || !fText.trim()) return (note = "The formula cannot be empty.");
    draftWorking(ws, block, keepExampleInputs({ ...form, formula: fText.trim() }));
    sheet = null;
  }
  function reset() {
    dropWorking(ws, block);
    more = false;
  }
  // A sheet opens under the actions and is scrolled into view (on a phone it may be below the fold).
  function reveal(el: HTMLElement) {
    el.scrollIntoView?.({ block: "nearest" });
  }
  const reach = $derived((tried?.sets.at(-1)?.reach ?? []).find((r) => r.includes(block)) ?? null);
</script>

<section class="page" aria-label="Block {form?.name ?? block}">
  <div class="top">
    <button type="button" class="back" onclick={onback}>← The flow</button>
    <span class="crumb">{doc.id} › {node}</span>
  </div>

  {#if code}
    <div class="pad"><CodeBlock atom={code} /></div>
  {:else if !shipped}
    <p class="muted pad" aria-live="polite">Opening the block…</p>
  {:else if !form}
    <div class="pad">
      <p class="lead">This block cannot be opened as a formula.</p>
      <ul class="says">{#each shipped.says as s (s)}<li>{s}</li>{/each}</ul>
    </div>
  {:else}
    <header class="head">
      <div class="title">
        <div class="k">{form.logic ? "Logic" : "Equation"} · {drafted ? "its working is yours, in draft" : "as shipped"}</div>
        <h2>{form.name}</h2>
        <div class="id">
          {block} · takes {Object.entries(form.letters).filter(([, l]) => l.from.is === "input").map(([k]) => k).join(", ") || "nothing"} · gives {Object.keys(form.outputs).join(", ")} (kept: other parts read it)
        </div>
      </div>
      {#if editable}
        <div class="acts" role="toolbar" aria-label="Change this block">
          <button type="button" onclick={() => startNumber()} disabled={!changeable.length}>Change a number</button>
          <button type="button" onclick={startFactor}>Add a factor</button>
          <button type="button" onclick={startTerm}>Add a term</button>
          <button type="button" onclick={startTable} disabled={!inputLetters.length}>Feed from a table</button>
          <div class="morewrap">
            <button type="button" class="more" aria-expanded={more} onclick={() => (more = !more)}>More</button>
            {#if more}
              <ul class="menu" role="menu">
                <li><button type="button" role="menuitem" onclick={startFormula}>Edit the formula's text</button></li>
                <li><button type="button" role="menuitem" disabled={!drafted} onclick={reset}>Back to the shipped working</button></li>
              </ul>
            {/if}
          </div>
        </div>
      {/if}
    </header>

  {#if sheet && form}
      <div class="sheet" use:reveal role="dialog" aria-label={sheet === "number" ? "Change a number" : sheet === "factor" ? "Add a factor" : sheet === "term" ? "Add a term" : sheet === "table" ? "Feed from a table" : "Edit the formula"}>
        {#if sheet === "number"}
          <h3>Change a number</h3>
          <label>Which <select bind:value={numLetter}>{#each changeable as s (s.letter)}<option value={s.letter}>{s.letter}: {s.name}</option>{/each}</select></label>
          <label>Value <input inputmode="decimal" bind:value={numValue} autocomplete="off" /></label>
          <div class="sa"><button type="button" class="primary" onclick={doNumber}>Put in the draft</button><button type="button" onclick={() => (sheet = null)}>Cancel</button></div>
        {:else if sheet === "factor"}
          <h3>Add a factor</h3>
          <p class="hint">A new letter multiplied in. It starts at 1, so nothing changes until you say what it is.</p>
          <div class="grid">
            <label>Letter <input bind:value={fLetter} maxlength="6" autocomplete="off" /></label>
            <label>What it is <input bind:value={fName} placeholder="Extra warmth scale" autocomplete="off" /></label>
            <label>Value <input inputmode="decimal" bind:value={fValue} autocomplete="off" /></label>
            <label>Unit <input bind:value={fUnit} autocomplete="off" /></label>
            {#if !form.logic}
              <label>How good <select bind:value={fGrade}><option value="assumed">assumed</option><option value="fitted">fitted</option><option value="measured">measured</option><option value="derived">derived</option></select></label>
              <label>Source <input bind:value={fSource} placeholder="Optional in your own campaign" autocomplete="off" /></label>
              <label class="wide">DOI or address <input bind:value={fLink} placeholder="Needed for any grade but assumed" autocomplete="off" /></label>
            {/if}
          </div>
          <div class="sa"><button type="button" class="primary" onclick={doFactor}>Put in the draft</button><button type="button" onclick={() => (sheet = null)}>Cancel</button></div>
        {:else if sheet === "term"}
        <h3>Add a term</h3>
        <p class="hint">A new letter added on, <code>+ {cLetter}</code>. It carries the unit of what the block gives ({outUnit}); a Number starts at 0, so nothing changes until you say what it is. A table can feed it afterwards.</p>
        <div class="grid">
          <label>Letter <input bind:value={cLetter} maxlength="6" autocomplete="off" /></label>
          <label>What it is <input bind:value={cName} placeholder="Tidal heating" autocomplete="off" /></label>
          <label>Its line <select bind:value={cFrom}><option value="number">a Number</option><option value="constant">a constant on the data sheet</option></select></label>
          {#if cFrom === "number"}
            <label>Value, in {outUnit} <input inputmode="decimal" bind:value={cValue} autocomplete="off" /></label>
            {#if !form.logic}
              <label>How good <select bind:value={cGrade}><option value="assumed">assumed</option><option value="fitted">fitted</option><option value="measured">measured</option><option value="derived">derived</option></select></label>
              <label>Source <input bind:value={cSource} placeholder="Optional in your own campaign" autocomplete="off" /></label>
              <label class="wide">DOI or address <input bind:value={cLink} placeholder="Needed for any grade but assumed" autocomplete="off" /></label>
            {/if}
          {:else}
            <label>Constant <select bind:value={cConstant}>{#each constants as c (c)}<option value={c}>{c}</option>{/each}</select></label>
          {/if}
        </div>
        <div class="sa"><button type="button" class="primary" onclick={doTerm}>Put in the draft</button><button type="button" onclick={() => (sheet = null)}>Cancel</button></div>
      {:else if sheet === "table"}
          <h3>Feed from a table</h3>
          <p class="hint">A letter's line replaced by a table, read by something the block already takes.</p>
          <div class="grid">
            <label>Feed <select bind:value={tLetter}>{#each feedable as k (k)}<option value={k}>{k}: {form.letters[k]!.name}</option>{/each}</select></label>
            <label>Read by <select bind:value={tAxis}>{#each inputLetters as k (k)}<option value={k}>{k}: {form.letters[k]!.name}</option>{/each}</select></label>
            <label class="wide">Name <input bind:value={tName} placeholder="Correction by starlight" autocomplete="off" /></label>
            <label class="wide">Rows: paste from a spreadsheet, two numbers a line ({tAxis ? `${form.letters[tAxis]?.unit}` : ""} then {tLetter ? `${form.letters[tLetter]?.unit}` : ""})
              <textarea bind:value={tRows} rows="5" spellcheck="false" placeholder={"100\t1.10\n500\t1.04\n1500\t1.00"}></textarea>
            </label>
            <label>Spacing <select bind:value={tScale}><option value="linear">even</option><option value="log">by powers of ten</option></select></label>
            {#if !form.logic}
              <label>How good <select bind:value={tGrade}><option value="fitted">fitted</option><option value="measured">measured</option><option value="assumed">assumed</option></select></label>
              <label>Source <input bind:value={tSource} autocomplete="off" /></label>
              <label>DOI or address <input bind:value={tLink} autocomplete="off" /></label>
            {/if}
          </div>
          {#if plot}
            <svg class="plot" width={plot.W} height={plot.H} role="img" aria-label="The pasted rows, plotted">
              <path d={plot.d} />
              {#each plot.pts as [x, y], i (i)}<circle cx={x} cy={y} r="2.5" />{/each}
            </svg>
            <p class="hint">{parsed.rows.length} rows{parsed.bad.length ? `; ${parsed.bad.length} lines not read` : ""}. Outside them the end value is held.</p>
          {/if}
          <div class="sa"><button type="button" class="primary" onclick={doTable}>Put in the draft</button><button type="button" onclick={() => (sheet = null)}>Cancel</button></div>
        {:else if sheet === "formula"}
          <h3>Edit the formula</h3>
          <p class="hint">One line per output, <code>out = expression</code>. Every letter it reads needs a line in.</p>
          <textarea bind:value={fText} rows="4" spellcheck="false"></textarea>
          <div class="sa"><button type="button" class="primary" onclick={doFormula}>Put in the draft</button><button type="button" onclick={() => (sheet = null)}>Cancel</button></div>
        {/if}
        {#if note}<p class="err" role="alert">{note}</p>{/if}
      </div>
    {/if}

    <div class="diagram">
      <div class="sources">
        {#each sources as s (s.letter)}
          <div class="row">
            <div class="src" class:yours={s.yours} data-letter={s.letter}>
              <div class="sh"><span class="k">{s.head}</span>{#if s.yours}<span class="k mine">yours</span>{/if}</div>
              <div class="sb">
                <span class="sn">{s.name}</span>
                {#if s.changeable && editable}
                  <button type="button" class="sv link" onclick={() => startNumber(s.letter)} aria-label="Change {s.name}, now {s.value}">{s.value}</button>
                {:else}
                  <span class="sv">{s.value}</span>
                {/if}
              </div>
              {#if s.note}<div class="snote">{s.note}</div>{/if}
            </div>
            <div class="line"></div>
          </div>
        {/each}
      </div>
      <div class="eqcol">
      <div class="eq" class:yours={!!drafted}>
        <div class="letters">
          {#each sources as s (s.letter)}<div class="lrow"><span class="ll">{s.letter}</span><span class="ln" title={form.letters[s.letter]?.name}>{form.letters[s.letter]?.name}</span></div>{/each}
        </div>
        <div class="fbox">
          <div class="k">Formula</div>
          <pre class="formula">{form.formula}</pre>
          {#if reach}<div class="reach">{reach.replace(/^[^:]*:\s*/, "")}</div>{/if}
        </div>
      </div>
      <div class="out">
        <div class="vline"></div>
        <div class="gives">
          {#each gives as g (g.letter)}
            <div class="k">Gives</div>
            <div class="gn">{g.name}</div>
            <div class="gv" data-gives={g.letter}>
              {#if g.before !== undefined}{num(g.before)} {siText(g.dim)}{:else}…{/if}
              {#if g.after !== undefined && g.before !== undefined && g.after !== g.before}→ <span class="to">{num(g.after)} {siText(g.dim)}</span>{/if}
            </div>
          {/each}
        </div>
      </div>
      </div>
    </div>

    {#if shipped.says.length && !drafted}
      <div class="notice"><div class="k">Opened from the shipped formula</div><ul class="says">{#each shipped.says as s (s)}<li>{s}</li>{/each}</ul></div>
    {/if}
    {#if explained}
      <div class="explain"><div class="k">Explain</div><Lenses text={explained.lenses} bind:lens /></div>
    {/if}
  {/if}

</section>

<style>
  .page {
    position: relative;
    overflow: auto;
    min-height: 0;
    padding: 12px 404px 24px 88px;
    display: flex;
    flex-direction: column;
    gap: 14px;
  }
  .top {
    display: flex;
    align-items: center;
    gap: 12px;
  }
  .back,
  .acts button,
  .sa button,
  .menu button {
    font: inherit;
    font-size: 13px;
    min-height: 36px;
    padding: 6px 14px;
    border: var(--sse-line) solid var(--sse-ink);
    background: transparent;
    color: var(--sse-ink);
    cursor: pointer;
  }
  button:disabled {
    opacity: 0.45;
    cursor: default;
  }
  .crumb,
  .muted,
  .id,
  .hint {
    font-size: 12px;
    color: var(--sse-ink-muted);
  }
  .id {
    font-family: var(--sse-font-mono);
    margin-top: 2px;
  }
  .pad {
    padding: 12px 0;
  }
  .k {
    font-size: 11px;
    letter-spacing: 0.1em;
    text-transform: uppercase;
    color: var(--sse-ink-muted);
  }
  .k.mine {
    color: var(--sse-accent-ink);
  }
  .head {
    display: flex;
    justify-content: space-between;
    align-items: flex-end;
    gap: 16px;
    flex-wrap: wrap;
  }
  h2 {
    margin: 2px 0 0;
    font-family: var(--sse-font-display);
    font-weight: 500;
    font-size: 30px;
    line-height: 1.1;
  }
  .acts {
    display: flex;
    gap: 8px;
    flex-wrap: wrap;
    justify-content: flex-end;
  }
  .acts .more {
    border-style: dashed;
  }
  .morewrap {
    position: relative;
  }
  .menu {
    position: absolute;
    right: 0;
    top: calc(100% + 4px);
    z-index: 3;
    margin: 0;
    padding: 4px;
    list-style: none;
    background: var(--sse-ground-raised);
    border: var(--sse-line) solid var(--sse-ink);
    box-shadow: var(--sse-card-shadow);
    min-width: 230px;
  }
  .menu button {
    width: 100%;
    text-align: left;
    border: 0;
  }
  .diagram {
    display: flex;
    align-items: stretch;
  }
  .sources {
    width: 340px;
    flex: none;
    display: flex;
    flex-direction: column;
  }
  .row,
  .lrow {
    min-height: 76px;
    display: flex;
    align-items: center;
  }
  .src {
    width: 290px;
    box-sizing: border-box;
    border: var(--sse-line) solid var(--sse-ink);
    background: var(--sse-ground-raised);
    padding: 8px 12px;
  }
  .src.yours,
  .eq.yours {
    border: var(--sse-line-heavy) solid var(--sse-accent);
  }
  .sh,
  .sb {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: 8px;
  }
  .sn,
  .gn {
    font-family: var(--sse-font-display);
    font-size: 16px;
  }
  .sv {
    font-family: var(--sse-font-mono);
    font-size: 13px;
    white-space: nowrap;
    text-decoration: underline;
    text-underline-offset: 3px;
  }
  .sv.link {
    border: 0;
    background: none;
    padding: 0;
    color: var(--sse-ink);
    cursor: pointer;
  }
  .snote {
    font-size: 12px;
    color: var(--sse-accent-ink);
    margin-top: 2px;
  }
  .line {
    flex: 1;
    height: 0;
    border-top: 1.25px solid var(--sse-ink);
    min-width: 16px;
  }
  .eq {
    width: 330px;
    flex: none;
    box-sizing: border-box;
    border: var(--sse-line) solid var(--sse-ink);
    background: var(--sse-ground-raised);
    box-shadow: 6px 6px 0 var(--sse-ink);
    display: flex;
  }
  .letters {
    padding: 0 12px;
    border-right: var(--sse-line) dotted var(--sse-rule);
  }
  .lrow {
    gap: 10px;
  }
  .ll {
    font-family: var(--sse-font-mono);
    font-size: 15px;
    min-width: 18px;
  }
  .ln {
    font-size: 13px;
    color: var(--sse-ink-muted);
    width: 92px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .eqcol {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
  }
  .fbox {
    flex: 1;
    display: flex;
    flex-direction: column;
    justify-content: center;
    padding: 14px;
    gap: 12px;
    min-width: 0;
  }
  .formula {
    margin: 0;
    font-family: var(--sse-font-display);
    font-size: 19px;
    line-height: 1.3;
    white-space: pre-wrap;
    word-break: break-word;
  }
  .reach {
    overflow-wrap: anywhere;
    font-size: 12px;
    color: var(--sse-ink-muted);
  }
  .out {
    display: flex;
    flex-direction: column;
    align-items: center;
    width: 330px;
  }
  .vline {
    height: 22px;
    border-left: 1.25px solid var(--sse-ink);
    margin-top: 6px;
  }
  .gives {
    border: var(--sse-line) dashed var(--sse-accent);
    padding: 8px 12px;
    background: var(--sse-ground-raised);
  }
  .gv {
    font-family: var(--sse-font-mono);
    font-size: 14px;
    white-space: nowrap;
  }
  .to {
    color: var(--sse-accent-ink);
  }
  .notice,
  .explain {
    border: var(--sse-line) solid var(--sse-rule);
    padding: 10px 14px;
  }
  .says {
    margin: 4px 0 0;
    padding-left: 18px;
    font-size: 13px;
  }
  .lead {
    font-family: var(--sse-font-display);
    font-size: 18px;
    margin: 0;
  }
  .sheet {
    position: relative;
    z-index: 2;
    border: var(--sse-line) solid var(--sse-ink);
    background: var(--sse-ground-raised);
    box-shadow: var(--sse-card-shadow);
    padding: 14px 18px;
    max-width: 640px;
  }
  .sheet h3 {
    margin: 0 0 6px;
    font-family: var(--sse-font-display);
    font-weight: 500;
    font-size: 20px;
  }
  .sheet label {
    display: flex;
    flex-direction: column;
    gap: 3px;
    font-size: 12px;
    color: var(--sse-ink-muted);
  }
  .grid {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 10px 14px;
  }
  .wide {
    grid-column: 1 / -1;
  }
  .sheet input,
  .sheet select,
  .sheet textarea {
    font-family: var(--sse-font-mono);
    font-size: 14px;
    color: var(--sse-ink);
    background: var(--sse-ground);
    border: var(--sse-line) solid var(--sse-ink-faint);
    padding: 6px 8px;
    min-height: 34px;
    box-sizing: border-box;
    width: 100%;
  }
  .sa {
    display: flex;
    gap: 10px;
    margin-top: 12px;
  }
  .sa .primary {
    background: var(--sse-ink);
    color: var(--sse-ground);
  }
  .plot {
    margin-top: 8px;
    border: var(--sse-line) solid var(--sse-rule);
  }
  .plot path {
    fill: none;
    stroke: var(--sse-accent);
    stroke-width: 1.5;
  }
  .plot circle {
    fill: var(--sse-ink);
  }
  .err {
    color: var(--sse-alert);
    font-size: 13px;
    margin: 8px 0 0;
  }
  @media (max-width: 760px) {
    .page {
      padding: 10px 12px 24px;
    }
    .diagram {
      flex-direction: column;
    }
    .sources,
    .src,
    .eq {
      width: 100%;
    }
    .row .line {
      display: none;
    }
    .eqcol,
    .out {
      width: 100%;
    }
    .row,
    .lrow {
      min-height: 0;
      padding: 4px 0;
    }
    .eq {
      margin: 8px 0;
      box-shadow: 4px 4px 0 var(--sse-ink);
    }
    .letters {
      display: none;
    }
    .grid {
      grid-template-columns: 1fr;
    }
    .sheet {
      max-width: none;
    }
  }
</style>
