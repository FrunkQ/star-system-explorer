<!-- The frame's info panel (track UF1; one render engine design 14.11 and 17.9): the card of the one selected thing, in
     the chart style, over the right of the picture. It opens on a selection and closes to a small name tab, so the
     picture has the width; the tab opens it again. Its kind is a small line above its name; its sections follow. A
     level's view fills it; the panel decides where it is and how it opens: over the right edge of the picture, or, on
     a phone, as a sheet from the foot of the picture (17.9), which leaves the top of the picture in sight. -->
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

<div class="at" class:open>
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
</div>

<style>
  .at {
    position: absolute;
    z-index: 2;
    top: 12px;
    right: 12px;
    bottom: 12px;
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    pointer-events: none;
  }
  .at > * {
    pointer-events: auto;
  }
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
  /* A phone: closed, a name tab in the picture's top corner; open, a sheet from its foot, over the rail's tab and the
     scale bar. The page itself never grows, so the chips and the time under the picture stay where they are. */
  @media (max-width: 760px) {
    .tab {
      max-width: 60vw;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .at.open {
      z-index: 6;
      left: 0;
      right: 0;
      bottom: 0;
      justify-content: flex-end;
    }
    .panel {
      width: 100%;
      max-height: 66%;
      border-width: var(--sse-line) 0 0;
      border-radius: 0;
      background: var(--sse-ground);
      box-shadow: 0 -6px 18px rgb(0 0 0 / 0.14);
      overscroll-behavior: contain;
      scroll-padding: 60px 0 16px;
    }
    header {
      position: sticky;
      top: -10px;
      z-index: 1;
      margin: -10px -12px 6px;
      padding: 8px 12px 6px;
      background: var(--sse-ground);
      border-bottom: var(--sse-line) solid var(--sse-rule);
    }
  }
</style>
