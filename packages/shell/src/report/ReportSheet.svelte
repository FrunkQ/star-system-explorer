<!--
  The Report sheet (feedback loop FB1, design sections 1 and 5): Help's "Report a problem" page. It answers before it
  files: as the person types, the nearest help passages show first ("Is it one of these?"). Then it asks two things,
  what happened and what they expected, and shows everything else that would be sent in a preview they can edit. The
  report goes one of two ways. Connected to Explorers (the pairing Publish uses), Send sends it from here: Tars files it
  on GitHub under his own name with the person's Explorers handle, and his replies and their answers stay in this sheet
  (FB4; Alex 18 Dec 2026: "If the users never feel they leave SSE - that is even better"). Or it opens GitHub's own
  issue form, filled in, for anyone who would rather use their GitHub account.
-->
<script lang="ts">
  import { Segmented } from "../../../chart-grammar/src/index.ts";
  import { SHELF, findPassages } from "../../../agents/src/tars.ts";
  import type { IdeaDraft } from "../../../agents/src/orac.ts";
  import { KNOWN_URL, STATE_WORDS, canSayStillBroken, codeLine, followsLine, stillBrokenTitle, keepReport, knownProblems, markReportsSeen, moved, newReportCode, refreshReports, type KeptReport, lookAtOpen, looksAtOpen } from "./my-reports.ts";
  import { connection, keepConnection, pairDevice, type Connected, type Pairing } from "../../../ui-contract/src/index.ts";
  import { answerThroughExplorers, explorersRefresher, sendFileThroughExplorers, sendThroughExplorers } from "./through-explorers.ts";
  import { BOARD_URL, DISCUSSIONS_URL, REPORT_KINDS, contextText, issueUrl, kindOf, readAwayNotice, titleFrom, type ReportContext, type ReportKind } from "./report.ts";

  // Two Help pages share the sheet (Alex, 16 Dec 2026: an idea is a page of its own, not hidden under problems):
  // Report a problem (broken or an import) and Suggest an idea.
  // draft: an idea Orac wrote for the GM (his new-physics-block issue), filled in here to read, edit and send like any.
  let { context, onask, idea = false, draft = null }: { context: ReportContext; onask: () => void; idea?: boolean; draft?: (IdeaDraft & { n: number }) | null } = $props();

  // svelte-ignore state_referenced_locally
  let kind = $state<ReportKind>(idea ? "idea" : "broken");
  const PROBLEMS = REPORT_KINDS.filter((x) => x.value !== "idea").map((x) => ({ value: x.value, label: x.label }));
  let what = $state("");
  let expected = $state("");
  let title = $state("");
  let titleTouched = $state(false);
  // The attached details, as text the person may edit; written afresh when the context changes (a new error).
  let details = $state("");
  // Each report carries a code the app can find it by later (My reports, FB3); a new one after each send.
  let code = $state(newReportCode());
  let shownFor: ReportContext | null = null;
  $effect(() => {
    if (context !== shownFor) {
      shownFor = context;
      details = `${idea && draft ? `${draft.note}\n` : ""}${contextText(context)}\n${codeLine(code)}`;
    }
  });
  $effect(() => {
    if (!titleTouched) title = titleFrom(what);
  });
  let draftShown = 0;
  $effect(() => {
    if (draft && draft.n !== draftShown) {
      draftShown = draft.n;
      what = draft.what;
      expected = draft.expected;
      title = draft.title;
      titleTouched = true;
      details = `${draft.note}\n${contextText(context)}\n${codeLine(code)}`;
    }
  });

  const k = $derived(kindOf(kind));
  // Only passages whose title shares a real word with what happened: the shelf's own search counts any shared word,
  // which offers "The chart" to every report that mentions a chart.
  const keyWords = $derived(new Set(what.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 5).map((w) => w.replace(/(ing|ed|es|s)$/, ""))));
  const near = $derived(kind !== "idea" && keyWords.size >= 2 ? findPassages(what, SHELF, 6).filter((p) => p.title.toLowerCase().split(/[^a-z0-9]+/).some((w) => w.length >= 4 && keyWords.has(w.replace(/(ing|ed|es|s)$/, "")))).slice(0, 3) : []);
  const ready = $derived(what.trim().length >= 10 && title.trim().length > 0);
  const href = $derived(ready ? issueUrl({ kind, title: title.trim(), what: what.trim(), expected: expected.trim(), context: details.trim() }) : undefined);

  let away = $state<string | null>(null);
  let looking = $state(looksAtOpen());
  // This device's Explorers connection (push.ts), the same one Publish uses; null until connected.
  let linked = $state<Connected | null>(connection());
  let pairing = $state<Pairing | null>(null);
  let sending = $state(false);
  let said = $state<string | null>(null);
  let problem = $state<string | null>(null);
  // A save or other file sent privately with the report (Explorers D-118; Alex 21 Dec 2026): only through Explorers.
  let file = $state<File | null>(null);
  let fileBox: HTMLInputElement | undefined = $state();
  // My reports and Known problems (FB3): read from GitHub's public data as the page opens; looking marks them seen.
  let mine = $state<KeptReport[]>([]);
  let changed = $state<Set<string>>(new Set());
  let known = $state<{ number: number; title: string; url: string }[]>([]);
  $effect(() => {
    void readAwayNotice().then((n) => (away = n));
    void refreshReports(undefined, undefined, false, linked ? explorersRefresher(linked.token) : undefined).then((rs) => {
      mine = [...rs].reverse();
      changed = new Set(moved(rs).map((r) => r.code));
      markReportsSeen();
    });
    void fetch(KNOWN_URL, { headers: { accept: "application/vnd.github+json" } })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => (known = knownProblems(j)))
      .catch(() => undefined);
  });
  // The fix did not work: a new report that names the one it follows, so Tars reopens that one with what is still
  // wrong and hands it back to whoever fixed it (Alex, 17 Dec 2026).
  function stillBroken(r: KeptReport) {
    kind = "broken";
    title = stillBrokenTitle(r);
    titleTouched = true;
    what = "";
    expected = "";
    details = `${followsLine(r)}\n${contextText(context)}\n${codeLine(code)}`;
    whatBox?.focus();
  }
  let whatBox: HTMLTextAreaElement | undefined = $state();
  function nextCode() {
    const next = newReportCode();
    details = details.replace(code, next);
    code = next;
  }
  function sent() {
    keepReport(code, title.trim());
    mine = [{ code, title: title.trim(), sent: new Date().toISOString(), state: "sent", seen: "sent" }, ...mine];
    nextCode();
  }
  // Send from here, through Explorers: connect first if this device is not yet (a short code to approve once).
  async function sendHere() {
    if (!ready || sending) return;
    problem = null;
    said = null;
    if (!linked) {
      const got = await pairDevice({
        version: context.build,
        wanted: () => !!pairing,
        onCode: (p) => {
          pairing = p;
          window.open(p.verification_url, "_blank", "noopener");
        },
      });
      pairing = null;
      if (!got.ok) return void (problem = got.why);
      linked = got.connected;
    }
    sending = true;
    const d = { kind, title: title.trim(), what: what.trim(), expected: expected.trim(), context: details.trim() };
    const got = await sendThroughExplorers(linked.token, d, code);
    sending = false;
    if (!got.ok) {
      if (got.status === 401) {
        keepConnection(null);
        linked = null;
      }
      return void (problem = `${got.why} You can still open it on GitHub.`);
    }
    keepReport(code, d.title, new Date(), "explorers");
    let files: string[] | undefined;
    let fileWhy = "";
    if (file) {
      sending = true;
      const f = await sendFileThroughExplorers(linked.token, code, { name: file.name, bytes: file });
      sending = false;
      if (f.ok) files = [f.file.name];
      else fileWhy = ` The file did not go: ${f.why}`;
    }
    mine = [{ code, title: d.title, sent: new Date().toISOString(), state: "queued", seen: "queued", via: "explorers", ...(files ? { files } : {}) }, ...mine];
    said = `Sent${linked.handle ? ` as ${linked.handle}` : ""}${files ? ", with your file sent privately" : ""}. Tars picks it up within a few hours; his replies show here, under Your reports.`;
    if (fileWhy) problem = `${fileWhy.trim()} Your report did go.`;
    else {
      file = null;
      if (fileBox) fileBox.value = "";
    }
    what = "";
    expected = "";
    titleTouched = false;
    nextCode();
  }
  // Answer Tars under a report sent through Explorers; he carries it to the issue on his next run.
  let answering = $state<string | null>(null);
  let answer = $state("");
  async function sendAnswer(r: KeptReport) {
    if (!linked || answer.trim().length < 2) return;
    const got = await answerThroughExplorers(linked.token, r.code, answer.trim());
    if (!got.ok) return void (problem = got.why);
    const note = { from: "you" as const, body: answer.trim(), at: new Date().toISOString(), carried: false };
    mine = mine.map((x) => (x.code === r.code ? { ...x, notes: [...(x.notes ?? []), note] } : x));
    answer = "";
    answering = null;
  }
</script>

<div class="report" data-report>
  {#if away}<p class="away" data-report-away>{away}</p>{/if}
  {#if idea}
  <p class="lead">
    Ideas are welcome. Tars checks each one against what is planned, and Alex decides what goes in and when; you hear the
    reason either way. Want to talk it over first? Post it in
    <a class="linkbtn" href="{DISCUSSIONS_URL}/categories/ideas" target="_blank" rel="noopener">Ideas</a>, where others can vote.
  </p>
  {:else}
  <p class="lead">
    Stuck rather than broken? <button type="button" class="linkbtn" data-report-ask onclick={onask}>Ask Tars</button> first, or ask in
    <a class="linkbtn" href="{DISCUSSIONS_URL}/categories/q-a" target="_blank" rel="noopener">Questions</a>.
  </p>
  {/if}

  {#if mine.length}
    <section class="mine" data-my-reports>
      <p class="k">Your reports</p>
      <ul>
        {#each mine.slice(0, 8) as r (r.code)}
          <li data-my-report={r.code} class:moved={changed.has(r.code)}>
            {#if r.url}<a href={r.url} target="_blank" rel="noopener">{r.title || r.code}</a>{:else}{r.title || r.code}{/if}:
            <b>{STATE_WORDS[r.state ?? "sent"]}</b>{#if r.bin && r.bin !== "Now"}, in the {r.bin} bin{/if}.
            {#if r.why && (changed.has(r.code) || r.via)}<span class="why">Tars: {r.why}</span>{/if}
            {#if r.via && linked}<button type="button" class="linkbtn" data-report-answer onclick={() => ((answering = answering === r.code ? null : r.code), (answer = ""))}>Answer</button>{/if}
            {#if answering === r.code}
              <span class="answer">
                <textarea rows="2" bind:value={answer} data-report-answer-text placeholder="Answer Tars, or add more"></textarea>
                <button type="button" onclick={() => void sendAnswer(r)} disabled={answer.trim().length < 2}>Send answer</button>
              </span>
            {/if}
            {#if r.files?.length}<span class="why" data-report-files>Sent privately with it: {r.files.join(", ")}</span>{/if}
            {#if r.via && (r.notes ?? []).some((n) => n.from === "you" && !n.carried)}<span class="why">Your answer is waiting for Tars to carry it over.</span>{/if}
            {#if !idea && canSayStillBroken(r)}<button type="button" class="linkbtn" data-still-broken onclick={() => stillBroken(r)}>Still broken?</button>{/if}
          </li>
        {/each}
      </ul>
      <label class="note"><input type="checkbox" data-reports-look checked={looking} onchange={(e) => lookAtOpen((looking = e.currentTarget.checked))} /> Look for replies each time the app opens. It asks {linked ? "Explorers and GitHub" : "GitHub"} about these reports.</label>
    </section>
  {/if}
  {#if known.length && !idea}
    <details class="known" data-known-problems>
      <summary>Known problems ({known.length}): yes, we know</summary>
      <ul>{#each known as k (k.number)}<li><a href={k.url} target="_blank" rel="noopener">{k.title}</a></li>{/each}</ul>
    </details>
  {/if}

  {#if !idea}<Segmented label="Kind of report" value={kind} options={PROBLEMS} onchange={(v) => (kind = v)} />{/if}

  <label class="field">
    <span>{k.what}</span>
    <textarea rows="3" bind:this={whatBox} bind:value={what} data-report-what placeholder={kind === "idea" ? "For example: let me name the seasons on a world" : "For example: the rings came in as moons after importing my SSE3 file"}></textarea>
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
    <p class="note">No names, notes or campaign text are attached. Reports are public on GitHub (sent from here, under your Explorers handle), and so is any file you add there: send a save privately below instead.</p>
  </details>

  {#if !idea}
    <label class="field">
      <span>A save or file that shows it (optional)</span>
      <input type="file" bind:this={fileBox} data-report-file onchange={(e) => (file = (e.currentTarget as HTMLInputElement).files?.[0] ?? null)} />
    </label>
    {#if file}<p class="note" data-report-file-note>Sent privately through Explorers with the report: only Alex and Tars can open it, it never goes on GitHub, and it is deleted after 30 days. It does not go with "open it on GitHub".</p>{/if}
  {/if}

  <p class="send">
    {#if href}
      <button type="button" class="primary" data-report-send disabled={sending || !!pairing} onclick={() => void sendHere()}>{linked ? (idea ? "Send the idea" : "Send the report") : "Connect to Explorers and send"}</button>
      <a class="linkbtn" {href} target="_blank" rel="noopener" data-report-github onclick={sent}>or open it on GitHub</a>
    {:else}
      <span class="primary off" aria-disabled="true" data-report-send>{idea ? "Send the idea" : "Send the report"}</span>
    {/if}
    <span class="note">{ready ? (linked ? "It goes from here: no GitHub account needed." : "Connect once with your free Explorers account, the same as for publishing; no GitHub account needed.") : idea ? "Say a little about the idea first." : "Say a little about what happened first."}</span>
  </p>
  {#if pairing}
    <p class="note" data-report-code>Your code: <b>{pairing.user_code}</b>. Approve it at <a class="linkbtn" href={pairing.verification_url} target="_blank" rel="noopener">{pairing.verification_url}</a>, then it sends. <button type="button" class="linkbtn" onclick={() => (pairing = null)}>Stop</button></p>
  {/if}
  {#if said}<p class="said" data-report-sent>{said}</p>{/if}
  {#if problem}<p class="problem" data-report-problem>{problem}</p>{/if}
  <p class="note">
    Replies come from Tars, our support AI, within a few hours: here when sent from here, on GitHub when opened there.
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
  .mine .k,
  .near .k {
    margin: 0 0 4px;
    font-weight: 600;
  }
  .mine ul,
  .known ul {
    margin: 4px 0 0;
    padding-left: 20px;
  }
  .mine a,
  .known a {
    color: var(--sse-accent-ink);
  }
  .mine li.moved {
    font-weight: 600;
  }
  .mine .why {
    display: block;
    font-weight: normal;
    color: var(--sse-ink-muted);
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
  button.primary {
    border: none;
    font: inherit;
    font-weight: 600;
    cursor: pointer;
  }
  button.primary:disabled {
    opacity: 0.6;
    cursor: progress;
  }
  .said {
    margin: 0;
    color: var(--sse-accent-ink);
  }
  .problem {
    margin: 0;
    color: var(--sse-alert);
  }
  .mine .answer {
    display: grid;
    gap: 4px;
    margin: 4px 0;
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
