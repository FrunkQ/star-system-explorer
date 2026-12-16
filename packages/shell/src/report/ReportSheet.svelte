<!--
  The Report sheet (feedback loop FB1, design sections 1 and 5): Help's "Report a problem" page. It answers before it
  files: as the person types, the nearest help passages show first ("Is it one of these?"). Then it asks two things,
  what happened and what they expected, and shows everything else that would be sent in a preview they can edit. The
  report leaves as GitHub's own issue form, filled in; the person presses Submit there. Nothing is sent from here.
-->
<script lang="ts">
  import { Segmented } from "../../../chart-grammar/src/index.ts";
  import { SHELF, findPassages } from "../../../agents/src/tars.ts";
  import { BOARD_URL, DISCUSSIONS_URL, REPORT_KINDS, contextText, issueUrl, kindOf, readAwayNotice, titleFrom, type ReportContext, type ReportKind } from "./report.ts";

  let { context, onask }: { context: ReportContext; onask: () => void } = $props();

  let kind = $state<ReportKind>("broken");
  let what = $state("");
  let expected = $state("");
  let title = $state("");
  let titleTouched = $state(false);
  // The attached details, as text the person may edit; written afresh when the context changes (a new error).
  let details = $state("");
  let shownFor: ReportContext | null = null;
  $effect(() => {
    if (context !== shownFor) {
      shownFor = context;
      details = contextText(context);
      if (context.error && kind === "idea") kind = "broken";
    }
  });
  $effect(() => {
    if (!titleTouched) title = titleFrom(what);
  });

  const k = $derived(kindOf(kind));
  // Only passages whose title shares a real word with what happened: the shelf's own search counts any shared word,
  // which offers "The chart" to every report that mentions a chart.
  const keyWords = $derived(new Set(what.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 5).map((w) => w.replace(/(ing|ed|es|s)$/, ""))));
  const near = $derived(kind !== "idea" && keyWords.size >= 2 ? findPassages(what, SHELF, 6).filter((p) => p.title.toLowerCase().split(/[^a-z0-9]+/).some((w) => w.length >= 4 && keyWords.has(w.replace(/(ing|ed|es|s)$/, "")))).slice(0, 3) : []);
  const ready = $derived(what.trim().length >= 10 && title.trim().length > 0);
  const href = $derived(ready ? issueUrl({ kind, title: title.trim(), what: what.trim(), expected: expected.trim(), context: details.trim() }) : undefined);

  let away = $state<string | null>(null);
  $effect(() => {
    void readAwayNotice().then((n) => (away = n));
  });
</script>

<div class="report" data-report>
  {#if away}<p class="away" data-report-away>{away}</p>{/if}
  <p class="lead">
    Stuck rather than broken? <button type="button" class="linkbtn" data-report-ask onclick={onask}>Ask Tars</button> first, or ask in
    <a class="linkbtn" href="{DISCUSSIONS_URL}/categories/q-a" target="_blank" rel="noopener">Questions</a>.
  </p>

  <Segmented label="Kind of report" value={kind} options={REPORT_KINDS.map((x) => ({ value: x.value, label: x.label }))} onchange={(v) => (kind = v)} />

  <label class="field">
    <span>{k.what}</span>
    <textarea rows="3" bind:value={what} data-report-what placeholder={kind === "idea" ? "For example: let me name the seasons on a world" : "For example: the rings came in as moons after importing my SSE3 file"}></textarea>
  </label>

  {#if near.length}
    <div class="near" data-report-near>
      <p class="k">Is it one of these?</p>
      {#each near as p (p.id)}
        <details><summary>{p.title}</summary><p>{p.text}</p></details>
      {/each}
    </div>
  {/if}

  <label class="field">
    <span>{k.expected}</span>
    <textarea rows="2" bind:value={expected} data-report-expected></textarea>
  </label>

  <details class="preview" open={!!context.error}>
    <summary>What is sent with it (edit anything first)</summary>
    <label class="field">
      <span>Title</span>
      <input type="text" bind:value={title} oninput={() => (titleTouched = true)} data-report-title maxlength="120" />
    </label>
    <label class="field">
      <span>Details from the app</span>
      <textarea rows="7" class="mono" bind:value={details} data-report-details></textarea>
    </label>
    <p class="note">No names, notes or campaign text are attached. Reports are public on GitHub, and so is any file you add there: leave out a save you would not share.</p>
  </details>

  <p class="send">
    {#if href}
      <a class="primary" {href} target="_blank" rel="noopener" data-report-send>Open the report on GitHub</a>
    {:else}
      <span class="primary off" aria-disabled="true" data-report-send>Open the report on GitHub</span>
    {/if}
    <span class="note">{ready ? "It opens filled in: check it and press Submit there. A free GitHub account is needed for now." : "Say a little about what happened first."}</span>
  </p>
  <p class="note">
    Replies come from Tars, our support AI, within a few hours, on GitHub.
    {#if BOARD_URL}<a class="linkbtn" href={BOARD_URL} target="_blank" rel="noopener">Where every report stands</a>{/if}
  </p>
</div>

<style>
  .report {
    display: grid;
    gap: 10px;
  }
  .lead,
  .note {
    margin: 0;
  }
  .note {
    color: var(--sse-ink-muted);
    font-size: 13px;
  }
  .away {
    margin: 0;
    padding: 8px 10px;
    border-left: 3px solid var(--sse-accent);
    background: color-mix(in srgb, var(--sse-accent) 10%, transparent);
  }
  .field {
    display: grid;
    gap: 4px;
  }
  .field span {
    font-weight: 600;
  }
  textarea,
  input {
    font: inherit;
    width: 100%;
    box-sizing: border-box;
  }
  .mono {
    font-family: var(--sse-font-mono);
    font-size: 12px;
  }
  .near .k {
    margin: 0 0 4px;
    font-weight: 600;
  }
  .near details p {
    margin: 4px 0 6px 16px;
    color: var(--sse-ink-muted);
  }
  .preview > summary {
    cursor: pointer;
  }
  .preview .field {
    margin-top: 8px;
  }
  .send {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 14px;
    margin: 0;
  }
  .primary {
    display: inline-block;
    padding: 6px 14px;
    border-radius: 4px;
    background: var(--sse-accent);
    color: var(--sse-on-ink);
    text-decoration: none;
    font-weight: 600;
  }
  .primary.off {
    opacity: 0.5;
    cursor: not-allowed;
  }
  .linkbtn {
    border: none;
    background: none;
    padding: 0;
    height: auto;
    color: var(--sse-accent-ink);
    font: inherit;
    text-decoration: underline;
    cursor: pointer;
  }
</style>
