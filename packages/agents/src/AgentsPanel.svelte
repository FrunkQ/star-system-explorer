<!--
  Agents (A1): link your own models, keep the keys in this browser, and meet
  Tars, Orac and Minerva. Everything works with no key; each agent says what
  it is waiting for. Every run shows its estimate first and its cost after.
-->
<script lang="ts">
  import { JOBS, PROVIDER_KINDS, memoryStore, listModels, loadAgents, newProvider, readLoaded, saveAgents, type AgentsState, type JobId, type ModelInfo, type Provider, type ProviderKind } from "./agents.ts";

  import OracTab, { type OracHost } from "./OracTab.svelte";
  import MinervaTab, { type MinervaHost } from "./MinervaTab.svelte";
  import TarsTab, { type TarsHost } from "./TarsTab.svelte";

  let { tars, orac, minerva, onchange, describe, ask, tarsAsk }: { tars?: TarsHost; orac?: OracHost; minerva?: MinervaHost; onchange?: (s: AgentsState) => void; describe?: string | null; ask?: string | null; tarsAsk?: string | null } = $props();

  // Settings in "sse4.agents", each key in its own entry (Ovid saves its links without keys).
  const store = (() => {
    try {
      return localStorage ?? memoryStore();
    } catch {
      return memoryStore();
    }
  })();
  let st = $state<AgentsState>(loadAgents(store));
  function save(removed: string[] = []) {
    const snap = $state.snapshot(st) as AgentsState;
    saveAgents(store, snap, removed);
    onchange?.(snap);
  }

  let tab = $state<"link" | "tars" | "orac" | "minerva">("link");
  // Describe on a card (V3 gap 23) opens straight on Minerva with that subject.
  $effect(() => {
    if (describe) tab = "minerva";
  });
  // "Ask Orac to create it" from an editing screen opens straight on Orac with the request written in.
  $effect(() => {
    if (ask) tab = "orac";
    if (tarsAsk) tab = "tars";
  });

  // Adding a provider.
  let kind = $state<ProviderKind>("openrouter");
  let label = $state("");
  let base = $state(PROVIDER_KINDS.openrouter.base);
  let key = $state("");
  let problem = $state("");
  $effect(() => {
    base = PROVIDER_KINDS[kind].base;
    label = PROVIDER_KINDS[kind].label;
  });
  let models = $state<Record<string, ModelInfo[]>>({});
  let checking = $state<string | null>(null);
  async function check(p: Provider) {
    checking = p.id;
    const r = await listModels(p);
    checking = null;
    if (r.ok) {
      models[p.id] = r.models;
      problem = r.models.length ? "" : `${p.label} answered but lists no models.`;
    } else problem = `${p.label}: ${r.message}`;
  }
  async function add(e: SubmitEvent) {
    e.preventDefault();
    const made = newProvider($state.snapshot(st) as AgentsState, kind, label, base, key);
    if ("problem" in made) return void (problem = made.problem);
    const p: Provider = made;
    st.providers.push(p);
    key = "";
    save();
    await check(p);
  }
  function remove(id: string) {
    st.providers = st.providers.filter((p) => p.id !== id);
    for (const j of Object.keys(st.links) as JobId[]) if (st.links[j]?.provider === id) delete st.links[j];
    save([id]);
  }
  async function link(job: JobId, provider: string, model: string) {
    if (!provider || !model) {
      delete st.links[job];
    } else {
      const m = models[provider]?.find((x) => x.id === model);
      st.links[job] = { provider, model, ...(m?.context ? { context: m.context } : {}), ...(m?.price ? { price: m.price } : {}), ...(m?.varies ? { varies: true as const } : {}) };
      // A local model plans with what it is loaded with, never the most it could take.
      const p = st.providers.find((x) => x.id === provider);
      const loaded = p ? await readLoaded($state.snapshot(p) as Provider, model) : null;
      if (loaded && st.links[job]?.model === model) st.links[job]!.loaded = loaded;
    }
    save();
  }
  const today = new Date().toISOString().slice(0, 10);
  const spent = $derived(st.ledger.filter((r) => r.day === today).reduce((a, r) => a + (r.usd ?? 0), 0));
  const runs = $derived(st.ledger.filter((r) => r.day === today).length);
  // Money a provider did not report and no listed price covers stays unknown, never counted as zero.
  const unpriced = $derived(st.ledger.filter((r) => r.day === today && r.ok !== false && r.usd === undefined).length);

  const money = (x: number) => `$${x < 0.01 ? x.toFixed(4) : x.toFixed(2)}`;
</script>

<section class="ag" aria-labelledby="ag-title">
  <h2 id="ag-title">Agents</h2>
  <p class="hint">Bring your own key. Keys stay in this browser: they go only to the provider you name, never to SSE's servers or to players' devices. The app works fully with no agent linked.</p>
  <div class="tabs" role="tablist" aria-label="Agents">
    {#each [["link", "Link models"], ["tars", "Tars"], ["orac", "Orac"], ["minerva", "Minerva"]] as [t, name] (t)}
      <button type="button" role="tab" aria-selected={tab === t} onclick={() => (tab = t as typeof tab)}>{name}</button>
    {/each}
  </div>

  {#if tab === "link"}
    <div role="tabpanel" aria-label="Link models">
      {#if st.providers.length}
        <ul class="providers">
          {#each st.providers as p (p.id)}
            <li data-provider={p.id}>
              <span class="name">{p.label}</span>
              <span class="meta">{p.base}{p.key ? " · key kept in this browser only" : ""}</span>
              <span class="row">
                <button type="button" class="linkbtn" onclick={() => check(p)} disabled={checking === p.id}>{checking === p.id ? "Checking…" : models[p.id] ? `${models[p.id]!.length} models` : "Check"}</button>
                <button type="button" class="linkbtn" onclick={() => remove(p.id)}>Remove</button>
              </span>
            </li>
          {/each}
        </ul>
      {/if}
      <form class="add" onsubmit={add}>
        <h3>Add a provider</h3>
        <label>Kind <select bind:value={kind} aria-label="Provider kind">{#each Object.entries(PROVIDER_KINDS) as [k, v] (k)}<option value={k}>{v.label}</option>{/each}</select></label>
        <p class="hint">{PROVIDER_KINDS[kind].note}</p>
        <label>Name <input bind:value={label} aria-label="Provider name" /></label>
        <label>Address <input bind:value={base} aria-label="Provider address" placeholder="https://…/v1" /></label>
        {#if PROVIDER_KINDS[kind].key !== "none"}
          <label>Key <input type="password" bind:value={key} aria-label="Provider key" autocomplete="off" placeholder={PROVIDER_KINDS[kind].key === "optional" ? "if it needs one" : ""} /></label>
        {/if}
        <button type="submit" class="primary">Add and check</button>
      </form>

      <h3>Jobs</h3>
      <p class="hint">Each job links one model. Measured recommendations per job: not measured yet.</p>
      <table class="jobs">
        <tbody>
          {#each Object.entries(JOBS) as [j, info] (j)}
            {@const l = st.links[j as JobId]}
            <tr data-job={j}>
              <th scope="row">{info.label}{info.agent ? ` (${info.agent})` : ""}</th>
              <td>
                <select aria-label="{info.label} provider" value={l?.provider ?? ""} onchange={(e) => link(j as JobId, e.currentTarget.value, models[e.currentTarget.value]?.[0]?.id ?? "")}>
                  <option value="">Not linked</option>
                  {#each st.providers as p (p.id)}<option value={p.id}>{p.label}</option>{/each}
                </select>
              </td>
              <td>
                {#if l}
                  <input aria-label="{info.label} model" list="models-{l.provider}" value={l.model} onchange={(e) => link(j as JobId, l.provider, e.currentTarget.value)} />
                  <datalist id="models-{l.provider}">{#each models[l.provider] ?? [] as m (m.id)}<option value={m.id}></option>{/each}</datalist>
                {/if}
              </td>
            </tr>
          {/each}
        </tbody>
      </table>
      <p class="row">
        <label>Daily cap, US dollars <input type="number" min="0" step="0.5" value={st.cap_usd ?? ""} aria-label="Daily cap" onchange={(e) => ((st.cap_usd = e.currentTarget.value === "" ? null : Number(e.currentTarget.value)), save())} /></label>
        <span class="meta" data-spent={spent}>Today: {runs} {runs === 1 ? "run" : "runs"}, {money(spent)}{unpriced ? ` (and ${unpriced} with no price given)` : ""}</span>
      </p>
      {#if problem}<p class="problem" role="alert">{problem}</p>{/if}
    </div>
  {:else if tab === "tars"}
    <TarsTab st={$state.snapshot(st) as AgentsState} host={tars} seed={tarsAsk ?? ""} onrow={(r) => (st.ledger.push(r), save())} onhumour={(h) => ((st.humour = h), save())} />
  {:else if tab === "orac"}
    <OracTab st={$state.snapshot(st) as AgentsState} host={orac} seed={ask ?? ""} onrow={(r) => (st.ledger.push(r), save())} />
  {:else}
    <MinervaTab st={$state.snapshot(st) as AgentsState} host={minerva} focus={describe ?? null} onrow={(r) => (st.ledger.push(r), save())} />
  {/if}
</section>

<style>
  .ag {
    font-family: var(--sse-font-body);
    font-size: 14px;
    color: var(--sse-ink);
    max-width: 640px;
  }
  h2,
  h3 {
    margin: 0 0 8px;
    font-family: var(--sse-font-display);
    font-weight: normal;
  }
  h3 {
    margin-top: 16px;
    font-size: 17px;
  }
  .ag :global(.hint),
  .ag :global(.meta) {
    color: var(--sse-ink-muted);
    font-size: 12px;
  }
  .tabs {
    display: flex;
    border-bottom: var(--sse-line) solid var(--sse-rule);
    margin: 10px 0 12px;
  }
  .tabs button {
    border: 0;
    background: transparent;
    min-height: 34px;
    padding: 0 12px;
    font: inherit;
    color: var(--sse-ink-muted);
    cursor: pointer;
  }
  .tabs button[aria-selected="true"] {
    color: var(--sse-ink);
    box-shadow: inset 0 -2px 0 var(--sse-accent);
  }
  .providers {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  .providers li {
    display: grid;
    gap: 2px;
    padding: 6px 0;
    border-bottom: var(--sse-line) solid var(--sse-rule);
  }
  .name {
    font-family: var(--sse-font-display);
    font-style: italic;
    font-size: 16px;
  }
  .row {
    display: flex;
    gap: 14px;
    align-items: center;
    flex-wrap: wrap;
  }
  .add,
  .ag :global(.ask) {
    display: grid;
    gap: 6px;
  }
  .ag :global(input:not([type="range"])),
  .ag :global(select),
  .ag :global(textarea) {
    display: block;
    width: 100%;
    margin-top: 3px;
    min-height: 34px;
    padding: 0 8px;
    border: var(--sse-line) solid var(--sse-ink);
    background: var(--sse-ground);
    color: var(--sse-ink);
    font: inherit;
    box-sizing: border-box;
  }
  .ag :global(textarea) {
    padding: 6px 8px;
  }
  .ag :global(input[type="range"]) {
    accent-color: var(--sse-accent);
  }
  .jobs {
    width: 100%;
    border-collapse: collapse;
  }
  .jobs th,
  .jobs td {
    text-align: left;
    font-weight: normal;
    padding: 4px 8px 4px 0;
  }
  .ag :global(.linkbtn) {
    color: var(--sse-accent);
    font: inherit;
    background: none;
    border: 0;
    padding: 0;
    cursor: pointer;
    text-decoration: underline;
  }
  .ag :global(.primary) {
    justify-self: start;
    height: 38px;
    padding: 0 16px;
    border: var(--sse-line) solid var(--sse-ink);
    background: var(--sse-ink);
    color: var(--sse-on-ink);
    font: inherit;
    cursor: pointer;
  }
  .ag :global(.primary):disabled {
    opacity: 0.45;
    cursor: default;
  }
  .ag :global(.answer) {
    margin: 10px 0;
    padding: 8px 12px;
    border-left: 2px solid var(--sse-accent);
    font-family: var(--sse-font-display);
    font-size: 15px;
    line-height: 1.5;
    white-space: pre-wrap;
  }
  .ag :global(.problem) {
    color: var(--sse-accent-ink);
  }
</style>
