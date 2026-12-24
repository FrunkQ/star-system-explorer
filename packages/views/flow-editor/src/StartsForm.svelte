<!--
  What starts a chain. Three uses, told apart by `mode`:
  "new" names a chain of the campaign's own, made from a shipped flow or a block ("Make my own");
  "own" changes when one that is there starts, and what it sets;
  "shipped" changes the starts of a flow that ships (CT3b).
  Each writes items of the draft change set through one command (`start_chain`, `change_starts`), so nothing changes
  until the Draft card adopts it. The line at the foot is the kernel's: which worlds it would start for.
-->
<script lang="ts" module>
  import type { AtomInfo, FlowDoc } from "../../../ui-contract/src/index.ts";
  /** A flow or a block, as far as this form reads one. */
  export type Feeds = Pick<FlowDoc, "inputs" | "attach" | "publishes"> | Pick<AtomInfo, "inputs" | "outputs">;
  export interface Making {
    mode: "new" | "own" | "shipped";
    id: string;
    feeds: Feeds;
    /** The flow itself, where it is there already. */
    flow?: FlowDoc;
  }
</script>

<script lang="ts">
  import { ASKED, CHAIN_THINGS, WORLD_RESOLVED, chainId, inputsToFeed, numberFacts, type FlowStartsRead, type ViewContext } from "../../../ui-contract/src/index.ts";
  import ConditionRows from "./ConditionRows.svelte";

  let { making, starts: read, seen, ctx, onclose }: { making: Making; starts: FlowStartsRead; seen: readonly string[]; ctx: ViewContext; onclose: () => void } = $props();

  interface Start {
    at: string;
    when?: unknown;
    /** Why its condition does not read yet. */
    why: string | null;
    words?: string;
    gives?: string[];
  }
  // The form is opened anew for each flow, so what it was opened for never changes under it.
  // svelte-ignore state_referenced_locally
  const { mode, id, feeds: from, flow } = making;
  // svelte-ignore state_referenced_locally
  const row = read.flows.find((f) => f.flow === id);
  const first = mode === "new" ? [] : (flow?.starts ?? []).filter((s) => (typeof s === "string" ? s : s.at) !== ASKED);
  let starts = $state.raw<Start[]>(
    first.map((s, i) => ({ ...(typeof s === "string" ? { at: s } : { at: s.at, when: s.when, ...(s.gives?.length ? { gives: s.gives } : {}) }), why: null, ...(row?.starts[i]?.when ? { words: row.starts[i]!.when! } : {}) })),
  );
  // svelte-ignore state_referenced_locally
  if (!starts.length && mode !== "shipped") starts = [{ at: mode === "new" ? "page.built" : WORLD_RESOLVED, why: null }];
  const edit = (i: number, to: Partial<Start>) => (starts = starts.map((s, j) => (j === i ? { ...s, ...to } : s)));

  let name = $state(id.split(".").pop()!.replace(/[-_]/g, " "));
  let to = $state(flow?.attach?.to ?? "any");
  // svelte-ignore state_referenced_locally
  let feeds = $state(inputsToFeed(from, read.reads_as).map((f) => ({ name: f.name, reads: f.reads ?? "" })));
  // What it gives, each by its own name, with the fact it sets (CT3).
  const outs = "publishes" in from ? from.publishes.map((p) => ({ kind: p.kind, name: p.kind.split(".").pop()! })) : from.outputs.map((o) => ({ kind: o.kind, name: o.name }));
  let sets = $state(outs.map((o) => ({ ...o, fact: flow?.attach?.sets?.[o.kind] ?? "" })));
  const facts = numberFacts();
  const readsAs = (kind: string) => read.reads_as?.[kind] ?? kind;

  const atWorlds = $derived(starts[0]?.at === WORLD_RESOLVED);
  const missing = $derived(mode === "shipped" ? [] : feeds.filter((f) => !f.reads.trim()).map((f) => f.name));
  const why = $derived(starts.find((s) => s.why)?.why ?? (missing.length ? `say which fact feeds ${missing.join(", ")}` : null));
  const setting = $derived(mode !== "shipped" && atWorlds ? sets.filter((s) => s.fact.trim()) : []);
  const docs = $derived(starts.map((s) => (s.when || s.gives ? { at: s.at, ...(s.when ? { when: s.when } : {}), ...(s.gives ? { gives: s.gives } : {}) } : s.at)));

  // Which worlds it would start for, asked a moment after the last change.
  let says = $state<string | null>(null);
  let asked = 0;
  $effect(() => {
    const src = ctx.workspace.ownFrom?.();
    const g = ++asked;
    if (!src || !ctx.session.startsPreview || starts.some((s) => s.why)) {
      says = null;
      return;
    }
    const ask = { flow: mode === "new" ? chainId(name) : id, starts: docs, ...(mode === "shipped" ? {} : { to }), ...(setting.length ? { sets: setting.map((s) => s.fact.trim()) } : {}) };
    const t = setTimeout(async () => {
      const from = "system" in src ? { system: src.system, ...(src.at_s === undefined ? {} : { at_s: src.at_s }) } : { things: src.things };
      const r = await ctx.session.startsPreview!({ ...ask, ...from });
      if (g === asked) says = r.ok ? r.says : r.message;
    }, 250);
    return () => clearTimeout(t);
  });

  function put() {
    if (mode === "shipped") ctx.changeStarts?.({ flow: id, starts: docs });
    else {
      const s = starts[0]!;
      ctx.startChain?.({
        id: mode === "own" ? id : chainId(name),
        ...(mode === "own" ? {} : { from: id }),
        starts: s.at,
        to,
        reads: Object.fromEntries(feeds.map((f) => [f.name, f.reads.trim()])),
        ...(s.when ? { when: s.when } : {}),
        ...(setting.length ? { sets: Object.fromEntries(setting.map((x) => [x.name, x.fact.trim()])) } : {}),
      });
    }
    onclose();
  }
</script>

<form class="starts-form" aria-label="What starts this chain" onsubmit={(e) => (e.preventDefault(), why || put())}>
  {#if mode === "new"}<label>Call it <input bind:value={name} data-chain-name autocomplete="off" spellcheck="false" /></label>{/if}
  {#each starts as s, i (i)}
    <label>
      Starts{s.gives ? `, for ${s.gives.map((g) => g.split(".").pop()!.replace(/_/g, " ")).join(", ")}` : ""}
      <select value={s.at} onchange={(e) => edit(i, { at: e.currentTarget.value })} data-chain-starts>
        {#if mode === "shipped"}
          {#each read.points.filter((p) => p.id !== "asked") as p (p.id)}<option value={p.id} disabled={!!row?.not_at?.[p.id]} title={row?.not_at?.[p.id]}>{p.words}{row?.not_at?.[p.id] ? ` (${row.not_at[p.id]})` : ""}</option>{/each}
        {:else}
          {#each read.points.filter((p) => p.own) as p (p.id)}<option value={p.id}>{p.words}</option>{/each}
        {/if}
      </select>
    </label>
    {#if mode === "shipped"}<button type="button" onclick={() => (starts = starts.filter((_, j) => j !== i))}>Take this start away</button>{/if}
    {#if mode !== "shipped" && i === 0}
      <label>For <select bind:value={to} data-chain-to>{#each CHAIN_THINGS as [tid, words] (tid)}<option value={tid}>{words}</option>{/each}</select></label>
    {/if}
    <ConditionRows when={s.when} words={s.words} {seen} id="{id}-{i}" onwhen={(when, w) => edit(i, { when, why: w })} />
  {/each}
  {#if mode === "shipped"}
    {#if !starts.length}<span>It runs only when asked.</span>{/if}
    <button type="button" onclick={() => (starts = [...starts, { at: read.points.find((p) => p.id !== "asked" && !row?.not_at?.[p.id])?.id ?? WORLD_RESOLVED, why: null }])} data-add-start>Add a start</button>
  {:else}
    {#each feeds as f (f.name)}
      <label>{f.name.replace(/_/g, " ")} reads <input bind:value={f.reads} list="chain-facts" data-chain-reads={f.name} placeholder="pick a fact" autocomplete="off" spellcheck="false" /></label>
    {/each}
    {#if atWorlds}
      {#each sets as s (s.kind)}
        <label>Its {s.name.replace(/_/g, " ")} sets <input bind:value={s.fact} list="chain-facts" data-chain-sets={s.name} placeholder="nothing: only shown" autocomplete="off" spellcheck="false" />{#if !s.fact && facts.some((f) => f.id === readsAs(s.kind))}<button type="button" class="fill" onclick={() => (s.fact = readsAs(s.kind))}>Set {facts.find((f) => f.id === readsAs(s.kind))!.words}</button>{/if}</label>
      {/each}
    {/if}
  {/if}
  <datalist id="chain-facts">
    {#each facts as f (f.id)}<option value={f.id}>{f.words}</option>{/each}
    {#each facts as f (f.id)}<option value="parent.{f.id}">what it circles: {f.words}</option>{/each}
  </datalist>
  <div class="go">
    <button type="submit" disabled={!!why} data-chain-put>Put it in the draft</button>
    <button type="button" onclick={onclose}>Cancel</button>
    {#if why}<span>{why[0]!.toUpperCase()}{why.slice(1)}.</span>{:else if says}<span aria-live="polite" data-starts-preview>{says}</span>{/if}
  </div>
</form>

<style>
  .starts-form {
    display: flex;
    flex-wrap: wrap;
    align-items: end;
    gap: 8px 16px;
    flex-basis: 100%;
    padding: 10px 0 2px;
    border-top: var(--sse-line) solid var(--sse-rule);
    font-size: 12px;
  }
  label {
    display: grid;
    gap: 2px;
    color: var(--sse-ink-muted);
  }
  input,
  select,
  button {
    font: inherit;
    font-size: 13px;
    box-sizing: border-box;
    height: 36px;
    padding: 2px 8px;
    border: var(--sse-line) solid var(--sse-ink);
    background: var(--sse-ground-raised);
    color: var(--sse-ink);
  }
  .fill {
    height: auto;
    justify-self: start;
    padding: 2px 6px;
    font-size: 12px;
  }
  .go {
    flex-basis: 100%;
    display: flex;
    align-items: center;
    gap: 8px;
  }
  button {
    background: transparent;
    cursor: pointer;
  }
  button:disabled {
    opacity: 0.5;
    cursor: default;
  }
</style>
