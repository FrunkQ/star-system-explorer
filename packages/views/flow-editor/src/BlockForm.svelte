<!--
  The block creator: one Equation from a form. The letters are read off the
  formula as it is typed; each says in words what it is, its kind and unit,
  and where its line comes from (an input of the block, a Look up on the data
  sheet, or a Model number with its grade and source). The kernel checks the
  form as you type (check_block) and answers in words; "Save as draft" files
  it as a change request, and it is in the Add block list from then on.
  Nothing changes in the physics until the request is adopted.
-->
<script lang="ts">
  import { draftBlock, type BlockChecked, type ViewSession, type Workspace } from "../../../ui-contract/src/index.ts";

  let { session, ws, onclose }: { session: ViewSession; ws: Workspace; onclose: () => void } = $props();

  type From = "input" | "lookup" | "model";
  type Row = { name: string; kind: string; unit: string; from: From; what: string; value: string; lo: string; hi: string; grade: string; srcText: string; srcLink: string; srcWhere: string; example: string };
  type Out = { name: string; kind: string; unit: string; example: string };

  let id = $state("campaign.");
  let name = $state("");
  let formula = $state("");
  let srcText = $state("");
  let srcLink = $state("");
  let srcWhere = $state("");
  let curious = $state("");
  let science = $state("");
  let rows = $state<Record<string, Row>>({});
  let outs = $state<Record<string, Out>>({});

  // Letters and outputs as the formula names them (equation block design 3).
  const WORDS = new Set(["exp", "expm1", "ln", "log10", "sqrt", "cbrt", "abs", "min", "max", "clamp", "sin", "cos", "tan", "atan2", "if", "then", "else", "and", "or", "not", "pi"]);
  const parsed = $derived.by(() => {
    const written: string[] = [];
    const read: string[] = [];
    for (const line of formula.split("\n")) {
      const m = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=(.*)$/.exec(line);
      if (!m) continue;
      for (const t of m[2]!.match(/[A-Za-z_][A-Za-z0-9_]*/g) ?? []) if (!WORDS.has(t) && !written.includes(t) && !read.includes(t)) read.push(t);
      if (!written.includes(m[1]!)) written.push(m[1]!);
    }
    return { letters: read.filter((x) => !written.includes(x)), outputs: written };
  });
  const blank = (): Row => ({ name: "", kind: "", unit: "1", from: "input", what: "", value: "", lo: "", hi: "", grade: "fitted", srcText: "", srcLink: "", srcWhere: "", example: "" });
  $effect(() => {
    const { letters, outputs } = parsed;
    const r: Record<string, Row> = {};
    for (const l of letters) r[l] = rows[l] ?? blank();
    const o: Record<string, Out> = {};
    for (const x of outputs) o[x] = outs[x] ?? { name: "", kind: "", unit: "1", example: "" };
    if (JSON.stringify(Object.keys(r)) !== JSON.stringify(Object.keys(rows))) rows = r;
    if (JSON.stringify(Object.keys(o)) !== JSON.stringify(Object.keys(outs))) outs = o;
  });

  const num = (t: string) => (t.trim() === "" ? undefined : Number(t));
  const source = (text: string, link: string, where: string) => {
    if (!text.trim()) return undefined;
    const l = link.trim();
    return { text: text.trim(), ...(l.startsWith("10.") ? { doi: l } : l ? { url: l } : {}), ...(where.trim() ? { where: where.trim() } : {}) };
  };
  const form = $derived.by(() => {
    const example: Record<string, number> = {};
    const letters = Object.fromEntries(
      Object.entries(rows).map(([sym, r]) => {
        const e = num(r.example);
        if (e !== undefined) example[sym] = e;
        const lo = num(r.lo);
        const hi = num(r.hi);
        const from =
          r.from === "input"
            ? { is: "input" as const }
            : r.from === "lookup"
              ? { is: "lookup" as const, what: r.what.trim(), property: "" }
              : { is: "model" as const, value: num(r.value) ?? Number.NaN, ...(lo !== undefined && hi !== undefined ? { range: [lo, hi] as [number, number] } : {}), grade: r.grade, source: source(r.srcText, r.srcLink, r.srcWhere) ?? { text: "" } };
        return [sym, { name: r.name.trim(), kind: r.kind.trim(), unit: r.unit.trim(), from }];
      }),
    );
    const outputs = Object.fromEntries(
      Object.entries(outs).map(([sym, o]) => {
        const e = num(o.example);
        if (e !== undefined) example[sym] = e;
        return [sym, { name: o.name.trim(), kind: o.kind.trim(), unit: o.unit.trim() }];
      }),
    );
    const src = source(srcText, srcLink, srcWhere);
    return {
      id: id.trim(),
      name: name.trim(),
      formula,
      letters,
      outputs,
      ...(src ? { source: src } : {}),
      ...(curious.trim() ? { curious: curious.trim() } : {}),
      ...(science.trim() ? { science: science.trim() } : {}),
      examples: Object.keys(example).length ? [{ ...example, tolerance: 0.001 }] : [],
    };
  });

  // The kernel checks the form as it is typed; the newest answer wins.
  let answer = $state<BlockChecked | null>(null);
  let failure = $state<string | null>(null);
  let saved = $state<string | null>(null);
  let gen = 0;
  $effect(() => {
    const f = form;
    const g = ++gen;
    saved = null;
    if (!f.formula.trim()) {
      answer = null;
      return;
    }
    const t = setTimeout(() => {
      draftBlock(session, ws, f as never).then((a) => {
        if (g !== gen) return;
        answer = a.ok ? a.result : null;
        failure = a.ok ? null : a.message;
      });
    }, 250);
    return () => clearTimeout(t);
  });

  async function save() {
    const a = await draftBlock(session, ws, form as never, true);
    if (a.ok && a.request) saved = `Saved as a draft: ${a.request.title}. Adopt it from the change requests, or use it in a flow with Add block.`;
    else failure = a.ok ? "The block does not pass yet." : a.message;
  }
</script>

<section class="maker" aria-label="New block">
  <header>
    <h2>New block</h2>
    <button type="button" class="quiet" onclick={onclose} aria-label="Close the block form">Close</button>
  </header>
  <p class="lede">One formula, every letter on a line from a source. SSE checks it as you type.</p>

  <div class="grid">
    <label>Name, in words<input bind:value={name} placeholder="Speed needed to escape" /></label>
    <label>Block id<input bind:value={id} spellcheck="false" placeholder="campaign.escape" /></label>
    <label class="wide">Formula<textarea bind:value={formula} rows="2" spellcheck="false" placeholder="v = sqrt(2 * G * M / R)"></textarea></label>
  </div>

  {#if Object.keys(rows).length}
    <h3>Letters</h3>
    {#each Object.entries(rows) as [sym, r] (sym)}
      <fieldset class="letter">
        <legend>{sym}</legend>
        <label>In words<input bind:value={r.name} placeholder="mass of the world" /></label>
        <label>Kind<input bind:value={r.kind} spellcheck="false" placeholder="body.mass" /></label>
        <label>Unit<input bind:value={r.unit} spellcheck="false" placeholder="kg" /></label>
        <label>Comes from
          <select bind:value={r.from}>
            <option value="input">an input of the block</option>
            <option value="lookup">the data sheet (Look up)</option>
            <option value="model">a Model number</option>
          </select>
        </label>
        {#if r.from === "lookup"}
          <label>Sheet row<input bind:value={r.what} spellcheck="false" placeholder="constants/G" /></label>
        {:else if r.from === "model"}
          <label>Value<input bind:value={r.value} inputmode="decimal" /></label>
          <label>Allowed from<input bind:value={r.lo} inputmode="decimal" /></label>
          <label>to<input bind:value={r.hi} inputmode="decimal" /></label>
          <label>Grade
            <select bind:value={r.grade}>
              <option value="derived">derived</option>
              <option value="measured">measured</option>
              <option value="fitted">fitted</option>
              <option value="assumed">assumed</option>
            </select>
          </label>
          <label>Its source<input bind:value={r.srcText} /></label>
          <label>DOI or address<input bind:value={r.srcLink} spellcheck="false" /></label>
          <label>Where in it<input bind:value={r.srcWhere} placeholder="table 2" /></label>
        {/if}
        <label>Worked example<input bind:value={r.example} inputmode="decimal" /></label>
      </fieldset>
    {/each}
  {/if}

  {#if Object.keys(outs).length}
    <h3>Results</h3>
    {#each Object.entries(outs) as [sym, o] (sym)}
      <fieldset class="letter">
        <legend>{sym}</legend>
        <label>In words<input bind:value={o.name} placeholder="escape speed" /></label>
        <label>Kind<input bind:value={o.kind} spellcheck="false" placeholder="body.escape_velocity" /></label>
        <label>Unit<input bind:value={o.unit} spellcheck="false" placeholder="m s-1" /></label>
        <label>Worked example<input bind:value={o.example} inputmode="decimal" /></label>
      </fieldset>
    {/each}
  {/if}

  <h3>Source and explanation</h3>
  <div class="grid">
    <label>Source<input bind:value={srcText} placeholder="the paper, or the law's usual name" /></label>
    <label>DOI or address<input bind:value={srcLink} spellcheck="false" /></label>
    <label>Where in it<input bind:value={srcWhere} placeholder="eq. 3" /></label>
    <label class="wide">For the curious<input bind:value={curious} placeholder="one plain sentence" /></label>
    <label class="wide">For the scientist<input bind:value={science} placeholder="the mechanism and the law" /></label>
  </div>

  <div class="verdict" aria-live="polite">
    {#if failure}<p class="bad">{failure}</p>
    {:else if !answer}<p class="muted">Type a formula to start.</p>
    {:else if answer.ok}
      <p class="good">It passes. {answer.face ? `Takes ${answer.face.inputs.map((p) => p.name).join(", ") || "nothing"}; gives ${answer.face.outputs.map((p) => p.name).join(", ")}.` : ""}</p>
      {#each answer.fudges as f (f)}<p class="muted">{f}.</p>{/each}
    {:else}
      <ul class="problems">{#each answer.problems as p, i (i)}<li><span class="at">{p.at}</span> {p.says}</li>{/each}</ul>
    {/if}
    {#if saved}<p class="good">{saved}</p>{/if}
  </div>
  <div class="actions">
    <button type="button" class="primary" disabled={!answer?.ok} onclick={save}>Save as draft</button>
  </div>
</section>

<style>
  .maker {
    padding: 12px 24px 16px 88px;
    border-top: var(--sse-line) solid var(--sse-ink);
    background: var(--sse-ground-raised);
    max-height: 60vh;
    overflow: auto;
  }
  header {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
  }
  h2 {
    margin: 0;
    font-family: var(--sse-font-display);
    font-size: 20px;
    font-weight: 400;
  }
  h3 {
    margin: 14px 0 6px;
    font-size: 11px;
    letter-spacing: 0.1em;
    text-transform: uppercase;
    color: var(--sse-ink-muted);
  }
  .lede,
  .muted {
    margin: 4px 0;
    font-size: 12px;
    color: var(--sse-ink-muted);
  }
  .grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
    gap: 8px 14px;
  }
  .wide {
    grid-column: 1 / -1;
  }
  label {
    display: flex;
    flex-direction: column;
    gap: 2px;
    font-size: 12px;
  }
  input,
  select,
  textarea {
    min-height: 32px;
    box-sizing: border-box;
    border: var(--sse-line) solid var(--sse-ink-faint);
    background: var(--sse-ground);
    color: var(--sse-ink);
    font-family: var(--sse-font-mono);
    font-size: 13px;
    padding: 4px 6px;
  }
  .letter {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(160px, 1fr));
    gap: 6px 12px;
    margin: 0 0 8px;
    border: var(--sse-line) dotted var(--sse-rule);
    padding: 6px 10px 10px;
  }
  legend {
    font-family: var(--sse-font-mono);
    font-size: 14px;
    padding: 0 4px;
  }
  .verdict {
    margin-top: 12px;
    min-height: 24px;
  }
  .good {
    margin: 4px 0;
    color: var(--sse-accent-ink);
  }
  .bad {
    margin: 4px 0;
    color: var(--sse-accent-ink);
    font-weight: 600;
  }
  .problems {
    margin: 0;
    padding-left: 18px;
    font-size: 13px;
  }
  .at {
    font-family: var(--sse-font-mono);
    font-size: 12px;
    color: var(--sse-ink-muted);
  }
  .actions {
    margin-top: 10px;
  }
  button {
    min-height: 36px;
    padding: 0 14px;
    border: var(--sse-line) solid var(--sse-ink);
    background: var(--sse-ground);
    color: var(--sse-ink);
    cursor: pointer;
  }
  button.primary {
    border-width: var(--sse-line-heavy);
  }
  button:disabled {
    opacity: 0.5;
    cursor: default;
  }
  button.quiet {
    border-color: transparent;
  }
  @media (max-width: 760px) {
    .maker {
      padding: 10px 12px;
      max-height: none;
    }
  }
</style>
