<!--
  CT2: what starts a chain of the campaign's own. Opened from a shipped flow or a block ("Make my own"), it names a new
  chain; on a chain already there it changes when it starts. Either way it writes items of the draft change set through
  the one command (`start_chain`), so nothing changes until the Draft card adopts it.
-->
<script lang="ts">
  import { CHAIN_THINGS, chainId, inputsToFeed, numberFacts, type AtomInfo, type ChainAsk, type FlowDoc, type FlowStartsRead } from "../../../ui-contract/src/index.ts";

  let { from, chain, starts: read, onput, onclose }: { from: { id: string; feeds: Pick<FlowDoc, "inputs" | "attach"> | Pick<AtomInfo, "inputs"> }; chain?: FlowDoc; starts: FlowStartsRead; onput: (a: ChainAsk) => void; onclose: () => void } = $props();

  const first = (d: FlowDoc | undefined) => {
    const s = d?.starts?.[0];
    return typeof s === "string" ? { at: s, when: undefined } : { at: s?.at, when: s?.when };
  };
  // svelte-ignore state_referenced_locally
  const was = first(chain);
  // svelte-ignore state_referenced_locally
  let name = $state(from.id.split(".").pop()!.replace(/[-_]/g, " "));
  let starts = $state(was.at ?? "page.built");
  // svelte-ignore state_referenced_locally
  let to = $state(chain?.attach?.to ?? "any");
  // svelte-ignore state_referenced_locally
  let feeds = $state(inputsToFeed(from.feeds, read.reads_as).map((f) => ({ name: f.name, reads: f.reads ?? "" })));
  const facts = numberFacts();
  const missing = $derived(feeds.filter((f) => !f.reads.trim()).map((f) => f.name));

  function put() {
    onput({ id: chain?.id ?? chainId(name), ...(chain ? {} : { from: from.id }), starts, to, reads: Object.fromEntries(feeds.map((f) => [f.name, f.reads.trim()])), ...(was.when ? { when: was.when } : {}) });
    onclose();
  }
</script>

<form class="starts-form" aria-label="What starts this chain" onsubmit={(e) => (e.preventDefault(), missing.length || put())}>
  {#if !chain}<label>Call it <input bind:value={name} data-chain-name autocomplete="off" spellcheck="false" /></label>{/if}
  <label>Starts <select bind:value={starts} data-chain-starts>{#each read.points.filter((p) => p.own) as p (p.id)}<option value={p.id}>{p.words}</option>{/each}</select></label>
  <label>For <select bind:value={to} data-chain-to>{#each CHAIN_THINGS as [id, words] (id)}<option value={id}>{words}</option>{/each}</select></label>
  {#each feeds as f (f.name)}
    <label>{f.name.replace(/_/g, " ")} reads <input bind:value={f.reads} list="chain-facts" data-chain-reads={f.name} placeholder="pick a fact" autocomplete="off" spellcheck="false" /></label>
  {/each}
  <datalist id="chain-facts">
    {#each facts as f (f.id)}<option value={f.id}>{f.words}</option>{/each}
    {#each facts as f (f.id)}<option value="parent.{f.id}">what it circles: {f.words}</option>{/each}
  </datalist>
  <div class="go">
    <button type="submit" disabled={missing.length > 0} data-chain-put>Put it in the draft</button>
    <button type="button" onclick={onclose}>Cancel</button>
    {#if missing.length}<span>Say which fact feeds {missing.join(", ")}.</span>{/if}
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
  .go {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .go button {
    background: transparent;
    cursor: pointer;
  }
  .go button:disabled {
    opacity: 0.5;
    cursor: default;
  }
</style>
