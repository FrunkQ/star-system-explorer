<!--
  A megastructure in words (MG1): its figures, what it does to each world it reaches, its docks, and the chains of blocks
  that worked it all out, each a press from its page in the block editor. The figures are all the kernel's.
-->
<script lang="ts">
  import type { BuiltForm, ViewSession, Workspace } from "../../../ui-contract/src/index.ts";
  import GroundPlan from "./GroundPlan.svelte";
  import { sayDock, sayForm, sayReach } from "./put-form.ts";

  let { session, form, workspace, thing }: { session: ViewSession; form: BuiltForm; workspace: Workspace; thing?: string } = $props();

  const ground = $derived(form.docks?.find((d) => d.then === "ground")?.at_m ?? 0);
  const reach = $derived(sayReach(form));
  /** "sse.base.built-cable" as a person says it: the cable's chain. */
  const CHAIN: Record<string, string> = { cable: "The pull along it", mirror: "The light it sends", shade: "The light it stops", ring: "Its spin and its floor's light", collector: "Its power and its heat", globe: "Its own pull", level: "What letting go does" };
  const chainName = (id: string) => CHAIN[id.split("built-")[1] ?? ""] ?? id;
</script>

{#if form.stopped}<p class="why" data-form-stopped>{form.stopped}</p>{/if}
<dl data-form-figures>{#each sayForm(form) as f}<dt>{f.name}</dt><dd>{f.words}</dd>{/each}</dl>
{#each form.problems ?? [] as p}<p class="why" data-form-problem>{p}</p>{/each}
<GroundPlan {session} {workspace} {form} {thing} />
{#if reach.length}
  <details open={reach.length < 4}>
    <summary>What it does to {reach.length === 1 ? reach[0]!.name : `${reach.length} worlds`}</summary>
    <dl data-form-reach>{#each reach as w (w.address)}<dt>{w.name}</dt><dd>{w.words}</dd>{/each}</dl>
  </details>
{/if}
{#if form.docks?.length}
  <details>
    <summary>{form.docks.length === 1 ? "Where a ship docks" : `${form.docks.length} places a ship docks`}</summary>
    <dl data-form-docks>{#each form.docks.map((d) => ({ id: d.id, ...sayDock(d, ground) })) as d (d.id)}<dt data-form-dock={d.id}>{d.name}</dt><dd>{d.words}</dd>{/each}</dl>
  </details>
{/if}
{#if form.chains?.length}
  <p class="muted" data-form-chains>Worked out by {#each form.chains as c, i (c)}{i ? ", " : ""}<button type="button" onclick={() => workspace.openFlow(c, thing ? { thing, label: form.name } : {})} title="Open this chain's blocks" data-form-chain={c}>{chainName(c)}</button>{/each}.</p>
{/if}

<style>
  dl {
    display: grid;
    grid-template-columns: max-content 1fr;
    gap: 2px 12px;
    margin: 0;
  }
  dt,
  .muted {
    color: var(--sse-ink-muted);
  }
  dd,
  p {
    margin: 0;
  }
  summary {
    cursor: pointer;
  }
  button {
    padding: 0;
    border: 0;
    background: none;
    color: var(--sse-accent);
    font: inherit;
    cursor: pointer;
    text-decoration: underline;
  }
  .why {
    color: var(--sse-accent);
  }
</style>
