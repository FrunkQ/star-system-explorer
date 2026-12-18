<!-- The frame's tool rail (track UF1; one render engine design 17.9 and 17.10): one slim column over the left edge of
     the picture, in the chart style, the same at every level and desk. The fixed group sits at the top in a fixed order
     (Measure, Home, Postcards) and never changes; what this level, desk or screen brings comes beneath it, never among
     it. Shown by default; the viewer may tuck it away to a small tab for a clear view, and it stays tucked until they
     bring it back (the shell keeps that on the device). -->
<script lang="ts">
  import type { Snippet } from "svelte";

  let {
    tucked,
    ontuck,
    fixed,
    context,
  }: {
    tucked: boolean;
    ontuck: (tucked: boolean) => void;
    /** The fixed group, in its fixed order. */
    fixed: Snippet;
    /** The contextual group: the desk's verbs, a level's or a GM screen's own tools. */
    context?: Snippet;
  } = $props();
</script>

{#if tucked}
  <button type="button" class="tab" data-rail-tab data-chart-overlay aria-label="Show the tools" title="Show the tools" onclick={() => ontuck(false)}>Tools ›</button>
{:else}
  <nav class="rail" aria-label="Tools" data-frame-rail data-chart-overlay>
    <div class="group" role="group" aria-label="Always here" data-rail-fixed>{@render fixed()}</div>
    {#if context}<div class="group context" role="group" aria-label="Here" data-rail-context>{@render context()}</div>{/if}
    <button type="button" class="tuck" aria-label="Tuck the tools away" title="Tuck the tools away for a clear view" onclick={() => ontuck(true)}>‹</button>
  </nav>
{/if}

<style>
  .rail {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 6px;
    background: color-mix(in srgb, var(--sse-ground) 94%, transparent);
    border: var(--sse-line) solid var(--sse-ink);
    border-left: 0;
    border-radius: 0 var(--sse-radius) var(--sse-radius) 0;
  }
  .group {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .context:empty {
    display: none;
  }
  .context {
    padding-top: 6px;
    border-top: var(--sse-line) solid var(--sse-rule);
  }
  .tuck,
  .tab {
    min-height: 32px;
    font: inherit;
    font-size: 13px;
    color: var(--sse-ink-muted);
    background: transparent;
    border: 0;
    cursor: pointer;
  }
  .tab {
    min-height: 44px;
    padding: 0 10px;
    color: var(--sse-ink);
    background: color-mix(in srgb, var(--sse-ground) 90%, transparent);
    border: var(--sse-line) solid var(--sse-ink-muted);
    border-left: 0;
    border-radius: 0 var(--sse-radius) var(--sse-radius) 0;
  }
</style>
