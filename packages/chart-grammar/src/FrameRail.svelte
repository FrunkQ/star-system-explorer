<!-- The frame's tool rail (track UF1; one render engine design 17.9 and 17.10): one slim column over the left edge of
     the picture, in the chart style, the same at every level and desk. The fixed group sits at the top in a fixed order
     (Measure, Home, Postcards, Find) and never changes; what this level, desk or screen brings comes beneath it, never among
     it. Shown by default; the viewer may tuck it away to a small tab for a clear view, and it stays tucked until they
     bring it back (the shell keeps that on the device). It is one Tab stop, with the arrows along it (one-stop.ts).
     On a phone (17.9) it is always a small tab, and its tools open as a sheet over the foot of the picture: a press on
     one does it and puts the sheet away. The wide screen's choice to tuck it is left as it was. -->
<script lang="ts">
  import type { Snippet } from "svelte";
  import { oneStop } from "./one-stop.ts";
  import { onPhone } from "./phone.svelte.ts";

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

  let sheet = $state(false);
  let root = $state<HTMLElement | null>(null);
  $effect(() => {
    if (!sheet) return;
    const away = (e: PointerEvent) => root && !root.contains(e.target as Node) && (sheet = false);
    // Escape puts this away and no more: it is taken before the page reads it as a step up a level.
    const esc = (e: KeyboardEvent) => e.key === "Escape" && (e.stopPropagation(), (sheet = false));
    addEventListener("pointerdown", away, true);
    addEventListener("keydown", esc, true);
    return () => {
      removeEventListener("pointerdown", away, true);
      removeEventListener("keydown", esc, true);
    };
  });
  // A tool that opens a list of its own (Bookmarks) keeps the sheet up under it; every other press is the action.
  const pressed = (e: MouseEvent) => {
    const b = (e.target as HTMLElement).closest("button");
    if (b && !b.hasAttribute("aria-expanded") && !b.hasAttribute("aria-haspopup") && b.classList.contains("tool")) sheet = false;
  };
</script>

{#if onPhone()}
  <button type="button" class="tab" data-rail-tab data-chart-overlay aria-expanded={sheet} aria-label="Show the tools" title="Show the tools" onclick={() => (sheet = !sheet)}>Tools ›</button>
  {#if sheet}
    <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions (the buttons inside take the keys; this only hears that one was pressed) -->
    <nav class="rail sheet" bind:this={root} aria-label="Tools" data-frame-rail data-chart-overlay onclick={pressed}>
      <div class="group" role="group" aria-label="Always here" data-rail-fixed>{@render fixed()}</div>
      {#if context}<div class="group context" role="group" aria-label="Here" data-rail-context>{@render context()}</div>{/if}
      <button type="button" class="tuck" aria-label="Tuck the tools away" title="Tuck the tools away" onclick={() => (sheet = false)}>✕</button>
    </nav>
  {/if}
{:else if tucked}
  <button type="button" class="tab" data-rail-tab data-chart-overlay aria-label="Show the tools" title="Show the tools" onclick={() => ontuck(false)}>Tools ›</button>
{:else}
  <div class="rail" role="toolbar" aria-orientation="vertical" aria-label="Tools" data-frame-rail data-chart-overlay use:oneStop={".tool, .tuck"}>
    <div class="group" role="group" aria-label="Always here" data-rail-fixed>{@render fixed()}</div>
    {#if context}<div class="group context" role="group" aria-label="Here" data-rail-context>{@render context()}</div>{/if}
    <button type="button" class="tuck" aria-label="Tuck the tools away" title="Tuck the tools away for a clear view" onclick={() => ontuck(true)}>‹</button>
  </div>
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
  /* The phone's sheet: one row over the foot of the picture, the fixed group first. */
  .rail.sheet {
    position: absolute;
    z-index: 6;
    left: 0;
    right: 0;
    bottom: 0;
    flex-direction: row;
    flex-wrap: wrap;
    align-items: center;
    padding: 10px 12px;
    background: var(--sse-ground);
    border-width: var(--sse-line) 0 0;
    border-radius: 0;
    box-shadow: 0 -6px 18px rgb(0 0 0 / 0.14);
  }
  .sheet .group {
    flex-direction: row;
    flex-wrap: wrap;
  }
  .sheet .context {
    padding: 0 0 0 6px;
    border-top: 0;
    border-left: var(--sse-line) solid var(--sse-rule);
  }
  .sheet .tuck {
    min-width: 44px;
    min-height: 44px;
    margin-left: auto;
  }
</style>
