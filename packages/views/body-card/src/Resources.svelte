<!--
  What a world holds that a base or a ship could take (RF1; Alex, 1 Jan 2027: "so we know where to put mining bases").
  Folded until asked for; then each kind of matter with about how much is within reach, "not known" where nothing says,
  and a press lights every world here that has some. The likely sites are on the world's globe (PlanetMap's own switch).
-->
<script lang="ts" module>
  // Opened once, it stays open from world to world, so two worlds can be compared by pressing between them.
  let kept = $state(false);
</script>

<script lang="ts">
  import { amountWords, resourceFamilies, type ViewContext, type WorldResources } from "../../../ui-contract/src/index.ts";

  let { ctx, system, address, label }: { ctx: ViewContext; system: string; address: string; label: string } = $props();

  const ws = $derived(ctx.workspace);
  let held = $state.raw<WorldResources | null>(null);
  let why = $state<string | null>(null);
  const families = $derived(held ? resourceFamilies(held) : []);
  const notes = $derived([...new Set(families.flatMap((f) => f.kinds).filter((k) => !k.out_of_reach && (k.known === false || k.at_least)).map((k) => k.note).filter((n): n is string => !!n))]);

  $effect(() => {
    void ws.revision;
    if (!kept) return;
    const [s, a] = [system, address];
    let live = true;
    void ctx.session.inventory?.(s, a).then((r) => {
      if (!live) return;
      held = r.ok ? (r.worlds[0] ?? null) : null;
      why = r.ok ? null : r.message;
    });
    return () => (live = false);
  });
</script>

{#if ctx.session.inventory && ctx.session.seat.authority === "gm"}
  <section class="holds" aria-label="Resources" data-resources={address}>
    <button type="button" class="fold" aria-expanded={kept} data-resources-open onclick={() => (kept = !kept)}>{kept ? "Hide resources" : "Resources ›"}</button>
    {#if kept}
      {#if why}<p class="quiet" role="alert">{why}</p>
      {:else if !held}<p class="quiet">Counting what {label} holds…</p>
      {:else}
        <p class="quiet">Within reach of digging, pumping or scooping. Press one to light up every world here that has it.</p>
        {#each families as f (f.family)}
          <h4>{f.family}</h4>
          <ul>
            {#each f.kinds as k (k.id)}
              {@const on = ws.litResource === k.id}
              <li><button type="button" class:on aria-pressed={on} disabled={!ctx.lightResource} data-resource={k.id} onclick={() => ctx.lightResource?.(on ? null : k.id)}><span>{k.name ?? k.id}</span><b class:faint={k.held_kg <= 0}>{amountWords(k)}</b></button></li>
            {/each}
          </ul>
        {/each}
        {#each notes as n (n)}<p class="quiet" data-resource-note>{n[0]?.toUpperCase()}{n.slice(1)}.</p>{/each}
      {/if}
    {/if}
  </section>
{/if}

<style>
  .holds {
    margin: 8px 0;
    padding: 0 18px;
    font-size: 14px;
  }
  h4 {
    margin: 8px 0 2px;
    font-size: 13px;
    font-weight: 600;
    color: var(--sse-ink-muted);
  }
  ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  button {
    font: inherit;
    color: var(--sse-ink);
    background: none;
    border: 0;
    cursor: pointer;
  }
  .fold {
    min-height: 32px;
    padding: 0;
    color: var(--sse-accent-ink);
  }
  li button {
    display: flex;
    justify-content: space-between;
    gap: 12px;
    width: 100%;
    min-height: 30px;
    padding: 3px 6px;
    border-left: 2px solid transparent;
    text-align: left;
  }
  li button:hover:not(:disabled) {
    background: var(--sse-ground-raised);
  }
  li button.on {
    border-left-color: var(--sse-accent);
    background: var(--sse-ground-raised);
  }
  b {
    font-weight: 400;
    text-align: right;
  }
  .faint,
  .quiet {
    color: var(--sse-ink-muted);
  }
  .quiet {
    margin: 4px 0;
    font-size: 13px;
  }
  @media (pointer: coarse) {
    button {
      min-height: 44px;
    }
  }
</style>
