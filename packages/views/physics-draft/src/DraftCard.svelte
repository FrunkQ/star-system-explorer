<!--
  The Draft card (track BE, block editing design sections 7 and 10): everything drafted on the physics screen is one
  change set, shown in words with what stops it, its effect on the subject the bench was opened for (each value saying
  whether the world's own fact follows it yet), and every check it moves, which the GM confirms one by one ("That is
  what I mean", recorded as a departure) or not at all. Adopt adds it to the campaign's adopted sets, the record the
  campaign file keeps, with one Undo; Withdraw takes any set off, and the later sets that use what it made if the GM
  says so. Orac's proposals (and the shipped sample) wait here until opened as the draft or declined. Generic words:
  the same card serves a ship role's logic blocks.
-->
<script lang="ts">
  import {
    adoptDraft,
    benchRef,
    confirmDeparture,
    declineRequest,
    dependantsOf,
    discardDraft,
    dropItem,
    openRequest,
    paramText,
    readable,
    sayNumber,
    setDraft,
    siText,
    tryDraft,
    undoLastSet,
    withdrawSet,
    setWords,
    type ChangeRequest,
    type ChangesTried,
    type CheckMove,
    type Json,
    type SystemScene,
    type ViewContext,
  } from "../../../ui-contract/src/index.ts";
  import { Card } from "../../../chart-grammar/src/index.ts";

  let { ctx, scene, params }: { ctx: ViewContext; scene: SystemScene; params: Record<string, Json> } = $props();
  const ws = $derived(ctx.workspace);
  const session = $derived(ctx.session);
  const editable = $derived(ws.mode === "edit" && session.seat.authority === "gm");

  const draft = $derived(ws.changes?.draft ?? null);
  const adopted = $derived(ws.changes?.adopted ?? []);
  const draftKey = $derived(JSON.stringify(draft?.items ?? []));
  const proposed = $derived(ws.requests.filter((r) => r.status === "draft" && r.edits.length));
  const closed = $derived(ws.requests.filter((r) => r.status === "declined" || r.status === "superseded"));
  const bench = $derived(ws.bench ? benchRef(scene, ws, ws.bench.flow, session.flowDoc(ws.bench.flow)?.doc) : null);
  const subject = $derived(bench?.label.split(" · ")[0] ?? null);

  // The last answer stays on the card until the next one arrives (no flicker); Adopt is offered only on a fresh one.
  let tried = $state<ChangesTried | null>(null);
  let failed = $state<string | null>(null);
  let triedFor = $state("");
  const key = $derived(`${ws.revision}|${draftKey}|${JSON.stringify(bench?.ref ?? null)}`);
  let gen = 0;
  $effect(() => {
    const k = key;
    const ref = bench?.ref ?? null;
    const g = ++gen;
    if (!draft?.items.length && !adopted.length) {
      tried = null;
      failed = null;
      triedFor = k;
      return;
    }
    tryDraft(session, ws, ref).then((r) => {
      if (g !== gen) return;
      tried = r.ok ? r.result : null;
      failed = r.ok ? null : r.message;
      triedFor = k;
    });
  });
  const fresh = $derived(triedFor === key);
  // The draft's own report is the last set the kernel tried; the adopted sets come first, in order.
  const mine = $derived(draft?.items.length && tried ? (tried.sets.at(-1) ?? null) : null);
  const adoptedReports = $derived(tried ? tried.sets.slice(0, adopted.length) : []);
  const problems = $derived([...(mine?.problems ?? []), ...(draft?.items.length ? (tried?.problems ?? []) : [])].map((p) => readable(p.says)));
  const confirmed = $derived(
    (draft?.items ?? []).flatMap((it) => ("departs" in it ? [{ flow: it.departs.flow, test: it.departs.test, kind: it.departs.kind, was: it.was, now: it.now, because: it.because }] : [])),
  );
  const moved = $derived(mine?.checks ?? []);
  /**
   * One row for each check, in one order whether it is confirmed or not, so a tick never moves the rows under the next
   * press; it keeps its words too, for the same reason. Once the kernel has tried the draft with a confirmation in it, a
   * check it still lists is open again.
   */
  const asked = new Map<string, CheckMove>();
  const checks = $derived.by(() => {
    const id = (c: { flow: string; test: string; kind: string }) => `${c.flow} ${c.test} ${c.kind}`;
    const rows = new Map<string, { key: string; move?: CheckMove; done?: (typeof confirmed)[number] }>();
    for (const c of moved) {
      asked.set(id(c), c);
      rows.set(id(c), { key: id(c), move: c });
    }
    for (const c of confirmed) {
      if (fresh && rows.has(id(c))) continue;
      const was = asked.get(id(c));
      rows.set(id(c), { key: id(c), done: c, ...(was && was.now === c.now ? { move: was } : {}) });
    }
    return [...rows.values()].sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
  });
  const values = $derived(
    draft?.items.length && tried
      ? tried.values.flatMap((f) => f.values.filter((v) => v.before !== undefined && v.after !== undefined && v.before !== v.after).map((v) => ({ ...v, flow: f.flow })))
      : [],
  );
  const canAdopt = $derived(fresh && !!mine && mine.applies && !problems.length && !moved.length);

  let said = $state("");
  let note = $state<string | null>(null);
  let busy = $state(false);
  let asking = $state<number | null>(null);

  const words = (res: Awaited<ReturnType<typeof adoptDraft>>, ok: string) =>
    res.status === "applied" ? ok : res.status === "refused" ? readable(res.reason) : res.status === "pending" ? "Sent to the GM." : res.message;
  async function adopt() {
    busy = true;
    const res = await adoptDraft(session, ws, said);
    busy = false;
    if (res.status === "applied") said = "";
    note = words(res, "Adopted. It is saved with the campaign; every value it reaches is worked out again and marked as your physics.");
  }
  async function withdraw(i: number, also: boolean) {
    busy = true;
    asking = null;
    const res = await withdrawSet(session, ws, i, also);
    busy = false;
    note = words(res, ws.changes?.adopted.length ? "Withdrawn. The other adopted changes stay." : "Withdrawn. The shipped physics is back in force.");
  }
  async function undo() {
    busy = true;
    const res = await undoLastSet(session, ws);
    busy = false;
    note = words(res, "Undone.");
  }
  function confirm(c: CheckMove, on: boolean) {
    if (on) confirmDeparture(ws, c);
  }
  function unconfirm(c: (typeof confirmed)[number]) {
    const items = draft!.items;
    setDraft(ws, items.filter((it) => !("departs" in it && it.departs.flow === c.flow && it.departs.test === c.test && it.departs.kind === c.kind)), draft!.said);
  }
  function open(r: ChangeRequest) {
    if (draft?.items.length) {
      note = "Adopt or discard the draft first: there is one draft at a time.";
      return;
    }
    if (ws.bench?.flow !== r.flow) ws.openFlow(r.flow);
    openRequest(ws, r);
    note = null;
  }

  const num = (v: number) => sayNumber(v, 4);
  const pretty = (k: string) => k.replace(/^[a-z]+\./, "").replace(/_/g, " ");
  const who = (by: string, fixture?: boolean) => (by === "orac" ? (fixture ? "Orac · sample" : "Orac") : by === "gm" ? "you" : by);
  // The kernel's reach is "Follows…" or "Does not reach yet: why", sometimes after the block's id ("<block>: Follows: …").
  const follows = (reach: string) => /(^|: )Follows\b/.test(reach) && !/Does not reach yet/.test(reach);
  const notWhy = (reach: string) => reach.replace(/^.*?Does not reach yet:?\s*/, "");
</script>

<div class="wrap">
  <Card title="Draft" subtitle="one set · one Undo">
    {#if !draft?.items.length}
      <p class="prose">Nothing in draft. Change a setting on the flow, or open a block with "Change this block": it comes here with its effect, for you to adopt or discard.</p>
    {:else}
      <section class="block" aria-label="What you have changed">
        <h3>What you have changed</h3>
        {#if mine}
          <ol class="lines">
            <!-- A confirmed check is not said again here: its own row below says it, and holds its tick. -->
            {#each mine.lines as l, i (i)}
              {@const item = draft.items[i]}
              {#if !(item && "departs" in item)}
                <li>
                  <span>{l}</span>
                  {#if editable}<button type="button" class="x" aria-label="Take out: {l}" disabled={mine.lines.length !== draft.items.length} onclick={() => dropItem(ws, i)}>×</button>{/if}
                </li>
              {/if}
            {/each}
          </ol>
        {:else if failed}
          <p class="problems" role="alert">{readable(failed)}</p>
        {:else}
          <p class="muted" aria-live="polite">Trying it with the kernel…</p>
        {/if}
      </section>

      {#if mine?.warns?.length}
        <section class="block" aria-label="Know before you adopt">
          <h3>Know before you adopt</h3>
          <ul class="lines">{#each mine.warns as w (w)}<li>{w}</li>{/each}</ul>
        </section>
      {/if}

      {#if problems.length}
        <section class="block" aria-label="Before it can be adopted">
          <h3>Before it can be adopted</h3>
          <ul class="problems" role="alert">{#each problems as p (p)}<li>{p}</li>{/each}</ul>
        </section>
      {/if}

      {#if mine}
        <section class="block" aria-label="Before and with it">
          <h3>Before and with it{subject ? `, on ${subject}` : ""}</h3>
          {#if !bench}
            <p class="muted">Open the flow from a value's why? to see its effect on that subject.</p>
          {:else if !values.length}
            <p class="muted">No value of {subject} moves.</p>
          {:else}
            <ul class="values">
              {#each values as v (v.flow + v.kind)}
                <li data-kind={v.kind}>
                  <div class="vrow"><span>{pretty(v.kind)}</span><span class="n">{num(v.before!)} → <b>{num(v.after!)}</b> {siText(v.dim)}</span></div>
                  {#if follows(v.reach)}
                    <span class="badge">Follows</span>
                  {:else}
                    <span class="badge not">Does not reach yet</span>
                    <div class="why">{notWhy(v.reach)}</div>
                  {/if}
                </li>
              {/each}
            </ul>
            <p class="muted">It applies to everything this physics serves, not only {subject}.</p>
          {/if}
        </section>

        {#if moved.length || confirmed.length}
          <section class="block" aria-label="Checks it moves">
            <h3>{moved.length === 1 && !confirmed.length ? "A check no longer holds" : "Checks it moves"}</h3>
            {#each checks as { key: k, move: c, done } (k)}
              <div class="check" class:done data-check={c?.kind ?? done?.kind}>
                {#if c}
                  <p><span class="test">{c.test}</span>: {pretty(c.kind)} should be {num(c.expected)}{c.now !== undefined ? `; with this change it is ${num(c.now)}` : "; this change gives no value"} (within {num(c.tol)}).</p>
                {:else if done}
                  <p><span class="test">{done.test}</span>: {pretty(done.kind)} was {num(done.was)}, now {num(done.now)}.</p>
                {/if}
                {#if done}
                  <label><input type="checkbox" checked disabled={!editable} onchange={() => unconfirm(done)} /> That is what I mean (recorded as a departure)</label>
                {:else if c && editable && c.departs}
                  <label><input type="checkbox" onchange={(e) => confirm(c, e.currentTarget.checked)} /> That is what I mean (recorded as a departure)</label>
                {/if}
              </div>
            {/each}
          </section>
        {/if}
      {/if}

      {#if editable}
        <label class="said">Call it <input bind:value={said} placeholder={mine ? setWords(draft) : ""} autocomplete="off" /></label>
        <div class="actions">
          <button type="button" class="primary" disabled={!canAdopt || busy} onclick={adopt}>Adopt</button>
          <button type="button" disabled={busy} onclick={() => discardDraft(ws)}>Discard</button>
          <span class="state">{!mine ? "" : problems.length ? `${problems.length} thing${problems.length === 1 ? "" : "s"} stop${problems.length === 1 ? "s" : ""} this draft.` : moved.length ? `Confirm or undo ${moved.length} moved check${moved.length === 1 ? "" : "s"}.` : "Nothing stops this draft."}</span>
        </div>
      {/if}
    {/if}

    {#if proposed.length}
      <h3>Proposed</h3>
      <ul class="list" aria-label="Proposed changes">
        {#each proposed as r (r.id)}
          <li class="held prop">
            <span class="t">{r.title} <span class="by" class:orac={r.author === "orac"}>{who(r.author, r.fixture)}</span></span>
            {#if r.rationale}<span class="edits words">{r.rationale}</span>{/if}
            <span class="edits">{r.flow}: {r.edits.map((e) => `${e.node}.${e.param} ${paramText(e.before)} → ${paramText(e.after)}`).join("; ")}</span>
            {#if r.fixture}<span class="edits">A sample in the shape Orac drafts. Ask Orac under Agents for real ones.</span>{/if}
            {#if editable}
              <span class="pacts"><button type="button" class="link" disabled={busy} onclick={() => open(r)}>Open as draft</button><button type="button" class="link" disabled={busy} onclick={() => declineRequest(ws, r.id)}>Decline</button></span>
            {/if}
          </li>
        {/each}
      </ul>
    {/if}

    {#if adopted.length}
      <h3>In force in this campaign</h3>
      <ul class="list" aria-label="Adopted changes">
        {#each adopted as s, i (i)}
          {@const rep = adoptedReports[i]}
          {@const deps = dependantsOf(ws, i)}
          <li class="held">
            <span class="t">{s.said || setWords(s)} <span class="by">· {who(s.by)}, {s.items.length} change{s.items.length === 1 ? "" : "s"}</span></span>
            {#if rep && !rep.applies}<span class="edits bad">No longer applies: {[...rep.problems.map((p) => p.says), ...rep.checks.map((c) => c.says)].map(readable).join("; ")}</span>{/if}
            {#if editable}
              {#if asking === i}
                <span class="ask">
                  {deps.length} later change{deps.length === 1 ? "" : "s"} use{deps.length === 1 ? "s" : ""} what this made.
                  <button type="button" class="link" onclick={() => withdraw(i, true)}>Withdraw all {deps.length + 1}</button>
                  <button type="button" class="link" onclick={() => (asking = null)}>Keep them</button>
                </span>
              {:else}
                <button type="button" class="link" disabled={busy} onclick={() => (deps.length ? (asking = i) : withdraw(i, false))}>Withdraw</button>
              {/if}
            {/if}
          </li>
        {/each}
      </ul>
      {#if editable}<div class="actions pad"><button type="button" disabled={busy} onclick={undo}>Undo the last</button></div>{/if}
    {/if}

    {#if closed.length && params.show_closed !== false}
      <details>
        <summary>Closed ({closed.length})</summary>
        <ul class="list">{#each closed as r (r.id)}<li class="held"><span class="t">{r.title}</span><span class="edits">{r.status}</span></li>{/each}</ul>
      </details>
    {/if}

    {#if note}<p class="note" role="status">{note}</p>{/if}
  </Card>
</div>

<style>
  ul.problems {
    margin: 4px 0 0;
    padding-left: 16px;
    font-size: 13px;
    overflow-wrap: anywhere;
  }
  .block {
    padding: 4px 18px 8px;
    border-top: var(--sse-line) solid var(--sse-rule);
  }
  .block h3 {
    padding: 8px 0 4px;
  }
  .lines {
    margin: 0;
    padding-left: 18px;
    font-size: 13px;
    line-height: 1.5;
  }
  .lines li span {
    overflow-wrap: anywhere;
  }
  .test {
    color: var(--sse-ink-muted);
  }
  .x {
    margin-left: 6px;
    border: 0;
    background: none;
    color: var(--sse-ink-muted);
    cursor: pointer;
    font-size: 15px;
  }
  .values {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .values li {
    padding: 7px 0;
    border-bottom: var(--sse-line) dotted var(--sse-rule);
  }
  .vrow {
    display: flex;
    justify-content: space-between;
    gap: 8px;
    font-size: 13px;
  }
  .badge {
    display: inline-block;
    margin-top: 3px;
    font-size: 11px;
    letter-spacing: 0.1em;
    text-transform: uppercase;
    border: var(--sse-line) solid var(--sse-ink);
    padding: 1px 5px;
  }
  .badge.not {
    color: var(--sse-accent-ink);
    border: var(--sse-line) dashed var(--sse-accent-ink);
  }
  .values .why {
    font-family: var(--sse-font-body);
    font-size: 12px;
    color: var(--sse-ink-muted);
    margin: 2px 0 0;
  }
  .check {
    border: var(--sse-line) solid var(--sse-rule);
    padding: 8px 10px;
    margin: 6px 0;
    font-size: 13px;
  }
  .check p {
    margin: 0 0 6px;
    overflow-wrap: anywhere;
  }
  .check label,
  .said {
    display: flex;
    gap: 8px;
    align-items: center;
    font-size: 13px;
  }
  .said {
    padding: 10px 18px 0;
    color: var(--sse-ink-muted);
  }
  .said input {
    flex: 1;
    min-height: 34px;
    border: var(--sse-line) solid var(--sse-ink-faint);
    background: var(--sse-ground);
    color: var(--sse-ink);
    padding: 0 8px;
    font: inherit;
  }
  .actions {
    padding: 0 18px 12px;
    align-items: center;
  }
  .state {
    font-size: 12px;
    color: var(--sse-ink-muted);
  }
  .bad {
    color: var(--sse-accent-ink);
  }
  .words {
    font-family: var(--sse-font-display);
    font-size: 13px;
    color: var(--sse-ink);
  }
  .pacts,
  .ask {
    grid-column: 1 / -1;
    display: flex;
    gap: 8px;
    align-items: center;
    flex-wrap: wrap;
    font-size: 12px;
    margin-top: 4px;
  }
  .held .pacts .link,
  .held .ask .link {
    grid-column: auto;
    grid-row: auto;
  }
  h3 {
    margin: 0;
    padding: 12px 18px 4px;
    font-size: 11px;
    font-weight: 400;
    letter-spacing: 0.1em;
    text-transform: uppercase;
    color: var(--sse-ink-muted);
  }
  .list {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .t {
    font-family: var(--sse-font-display);
    font-size: 15px;
  }
  .by {
    flex: none;
    font-size: 11px;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--sse-ink-muted);
  }
  .by.orac {
    color: var(--sse-accent-ink);
  }
  .why {
    margin: 8px 0 4px;
    font-family: var(--sse-font-display);
    font-size: 15px;
  }
  .n {
    text-align: right;
    font-family: var(--sse-font-mono);
    font-size: 12px;
    white-space: nowrap;
  }
  .problems {
    margin: 8px 0 0;
    color: var(--sse-accent-ink);
  }
  .muted {
    margin: 6px 0 0;
    color: var(--sse-ink-muted);
    font-size: 12px;
  }
  .prose {
    margin: 0;
    padding: 12px 18px 14px;
    font-family: var(--sse-font-display);
    font-size: 15px;
    line-height: 1.5;
  }
  .actions {
    display: flex;
    gap: 8px;
    margin-top: 12px;
  }
  .actions button,
  .link {
    min-height: 40px;
    padding: 0 16px;
    border: var(--sse-line) solid var(--sse-ink);
    background: transparent;
    color: var(--sse-ink);
    font-family: var(--sse-font-body);
    font-size: 14px;
    cursor: pointer;
  }
  .actions .primary {
    background: var(--sse-ink);
    color: var(--sse-on-ink);
  }
  button:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
  .held {
    display: grid;
    grid-template-columns: 1fr auto;
    gap: 2px 10px;
    align-items: center;
    padding: 8px 18px;
    border-top: var(--sse-line) solid var(--sse-rule);
  }
  .edits {
    grid-column: 1;
    font-family: var(--sse-font-mono);
    font-size: 11px;
    color: var(--sse-ink-muted);
  }
  .held .link {
    grid-column: 2;
    grid-row: 1 / span 2;
    min-height: 36px;
    padding: 0 10px;
    font-size: 13px;
  }
  details {
    border-top: var(--sse-line) solid var(--sse-rule);
  }
  summary {
    padding: 8px 18px;
    font-size: 12px;
    color: var(--sse-ink-muted);
    cursor: pointer;
  }
  .note {
    margin: 0;
    padding: 10px 18px;
    border-top: var(--sse-line) solid var(--sse-ink);
    font-family: var(--sse-font-mono);
    font-size: 12px;
    color: var(--sse-accent-ink);
  }
</style>
