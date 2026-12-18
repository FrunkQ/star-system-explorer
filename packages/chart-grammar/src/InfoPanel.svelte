<!-- The frame's info panel (track UF1; one render engine design 14.11 and 17.9): the card of the one selected thing, in
     the chart style, over the right of the picture. It opens on a selection and closes to a small name tab, so the
     picture has the width; the tab opens it again. Its kind is a small line above its name; its sections follow. A
     level's view fills it; the frame decides where it is and how it opens. -->
<script lang="ts">
  import type { Snippet } from "svelte";

  let {
    kind,
    name,
    open,
    onopen,
    children,
  }: {
    /** What kind of thing it is ("Galaxy", "Ring"). */
    kind: string;
    name: string;
    open: boolean;
    onopen: (open: boolean) => void;
    children: Snippet;
  } = $props();
</script>

{#if open}
  <aside class="panel" aria-label={name} data-info-panel data-chart-overlay>
    <header>
      <div class="title">
        <span class="kind">{kind}</span>
        <h2 class="name">{name}</h2>
      </div>
      <button type="button" class="close" aria-label="Close the card" title="Close the card (it stays a tab)" onclick={() => onopen(false)}>✕</button>
    </header>
    <div class="body">{@render children()}</div>
  </aside>
{:else}
  <button type="button" class="tab" data-panel-tab data-chart-overlay title="Open its card" onclick={() => onopen(true)}>{name} ‹</button>
{/if}

<style>
  .panel {
    width: min(360px, calc(100vw - 32px));
    max-height: 100%;
    box-sizing: border-box;
    overflow: auto;
    padding: 10px 12px 12px;
    background: color-mix(in srgb, var(--sse-ground) 96%, transparent);
    border: var(--sse-line) solid var(--sse-ink);
    border-radius: var(--sse-radius);
    color: var(--sse-ink);
  }
  header {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: 8px;
    margin-bottom: 6px;
  }
  .title {
    min-width: 0;
  }
  .kind {
    display: block;
    font-family: var(--sse-font-mono);
    font-size: 11px;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: var(--sse-ink-muted);
  }
  .name {
    margin: 0;
    font-family: var(--sse-font-display);
    font-size: 22px;
    font-weight: 600;
    line-height: 1.15;
  }
  .close {
    min-width: 44px;
    min-height: 44px;
    font: inherit;
    color: var(--sse-ink);
    background: transparent;
    border: var(--sse-line) solid var(--sse-rule);
    border-radius: var(--sse-radius);
    cursor: pointer;
  }
  .tab {
    min-height: 44px;
    padding: 0 12px;
    font-family: var(--sse-font-display);
    font-size: 16px;
    color: var(--sse-ink);
    background: color-mix(in srgb, var(--sse-ground) 90%, transparent);
    border: var(--sse-line) solid var(--sse-ink-muted);
    border-radius: var(--sse-radius);
    cursor: pointer;
  }
</style>
