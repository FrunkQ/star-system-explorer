<!--
  What a lens's colours mean (one lens design, LN1). The lens itself is chosen in one place, the Lens control in the view
  controls (it replaced the Band switch and the Light control, 30 Nov 2026); this chip only explains it where a lens
  paints the chart's marks: how honest the colours are, what each colour stands for, and, body by body, where each
  body's light comes from. Until the kernel publishes light facts, the light is stubbed from scene facts, and the panel
  says so. Nothing here is a choice, so nothing here is kept.
-->
<script lang="ts">
  import { HONESTY_WORDS, lensRecipe, type ViewLens, type LightDescription } from "../../ui-contract/src/index.ts";

  import HeatKey from "../../chart-grammar/src/HeatKey.svelte";

  let { lens, enhanced = false, lights, missing, names }: { lens: ViewLens; /** The camera's contrast or a filter is on (camera-filters.ts). */ enhanced?: boolean; lights: readonly LightDescription[]; missing: readonly string[]; names: ReadonlyMap<string, string> } = $props();

  const recipe = $derived(lensRecipe(lens));
  const honesty = $derived(enhanced && recipe?.honesty === "actual" ? "actual-enhanced" : recipe?.honesty);
  const stubbed = $derived(lights.filter((l) => l.stubbed));
  let open = $state(false);
  let why = $state<string | null>(null);
  const id = $props.id();
  // The panel opens above its button, never over it, and closes on ×, Escape or a press anywhere else.
  let root = $state<HTMLElement | null>(null);
  let toggle = $state<HTMLButtonElement | null>(null);
  let bottom = $state(44);
  function place() {
    const r = toggle?.getBoundingClientRect();
    if (r) bottom = Math.max(8, innerHeight - r.top + 8);
  }
  function close() {
    open = false;
    toggle?.focus();
  }
</script>

<svelte:window
  onkeydown={(e) => open && e.key === "Escape" && (e.stopPropagation(), close())}
  onpointerdown={(e) => open && !root?.contains(e.target as Node) && (open = false)}
  onresize={() => open && place()} />

{#if recipe}
<span class="light" bind:this={root} data-light={lens.id} data-honesty={honesty} data-stubbed={stubbed.length}>
  <button type="button" class="toggle" bind:this={toggle} aria-expanded={open} aria-controls="{id}-panel" onclick={() => (place(), (open = !open))} title="What the colours mean (choose the lens in the view controls)">
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="12" cy="12" r="4" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2" /></svg>
    Colours: {lens.name}
  </button>
  <span class="chip" data-legend-chip title={recipe.legend}>
    {HONESTY_WORDS[honesty ?? recipe.honesty]}{#if stubbed.length}<span class="stub">&nbsp;· stubbed spectra</span>{/if}
  </span>
  {#if open}
    <div class="panel" id="{id}-panel" role="group" aria-label="What the colours mean" style:bottom="{bottom}px">
      <div class="phead"><span class="k">{lens.name}</span><button type="button" class="pclose" aria-label="Close" data-panel-close onclick={close}>×</button></div>
        <div class="legend" aria-label="What the colours mean">
          <div class="k">What the colours mean</div>
          <p>{recipe.legend}</p>
          {#if recipe.ramp === "heat"}
            <HeatKey />
          {:else if recipe.channels.length}
            <ul class="channels">
              {#each recipe.channels as c}<li><span class="sw" style="background:{c.colour}"></span>{c.label}</li>{/each}
            </ul>
          {/if}
          <p class="note">{recipe.why}</p>
          {#if recipe.mode !== "single"}<p class="note">Each mark shows the colour of its own light, not how bright it is beside its star.</p>{:else}<p class="note">Bodies fainter than the ramp reaches are drawn in ink.</p>{/if}
        </div>
        <div class="k">Where the light comes from</div>
        {#if stubbed.length}
          <p class="note" role="note"><b>Stubbed spectra.</b> Until the kernel publishes light facts, each body's light is built from facts this view already has. Ask any body why.</p>
          <ul class="sources">
            {#each stubbed as l (l.address)}
              <li>
                <span>{names.get(l.address) ?? l.address}</span>
                <button type="button" class="linkbtn" aria-label="Why is {names.get(l.address) ?? l.address} this colour?" onclick={() => (why = why === l.address ? null : l.address)}>why?</button>
                {#if why === l.address}<p class="why">{l.why}</p>{/if}
              </li>
            {/each}
          </ul>
        {/if}
        {#if missing.length}<p class="note">No light known for {missing.join(", ")}: drawn in ink.</p>{/if}
    </div>
  {/if}
</span>
{/if}

<style>
  .light {
    position: relative;
    display: inline-flex;
    align-items: center;
    gap: 8px;
  }
  .toggle,
  .linkbtn {
    font: inherit;
    color: inherit;
    background: none;
    border: 0;
    padding: 0;
    cursor: pointer;
    display: inline-flex;
    gap: 4px;
    align-items: center;
  }
  .toggle {
    min-height: 24px;
  }
  .linkbtn {
    color: var(--sse-accent, currentColor);
    text-decoration: underline;
  }
  .chip {
    font-size: 10px;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    border: 1px solid currentColor;
    padding: 0 4px;
    white-space: nowrap;
  }
  .stub {
    color: var(--sse-accent, currentColor);
  }
  .phead {
    display: flex;
    justify-content: space-between;
    align-items: center;
  }
  .pclose {
    height: auto;
    padding: 0 4px;
    border: none;
    background: none;
    color: inherit;
    font-size: 20px;
    line-height: 1;
    cursor: pointer;
  }
  .panel {
    position: fixed;
    bottom: 44px;
    right: 16px;
    z-index: 10;
    width: min(360px, calc(100vw - 32px));
    max-height: 70vh;
    overflow: auto;
    display: grid;
    gap: 8px;
    padding: 12px 14px;
    background: var(--sse-ground, Canvas);
    color: var(--sse-ink, CanvasText);
    border: var(--sse-line, 1px) solid var(--sse-ink, CanvasText);
    box-shadow: 4px 4px 0 var(--sse-ink, CanvasText);
    font-family: var(--sse-font-body, inherit);
    font-size: 13px;
    text-align: left;
    white-space: normal;
  }
  .k {
    font-size: 11px;
    color: var(--sse-ink-muted, currentColor);
    letter-spacing: 0.06em;
    text-transform: uppercase;
    margin-top: 4px;
  }
  .legend p {
    margin: 2px 0;
    line-height: 1.45;
  }
  .note {
    margin: 0;
    font-size: 12px;
    color: var(--sse-ink-muted, currentColor);
  }
  .channels,
  .sources {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 4px;
  }
  .channels li,
  .sources li {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    align-items: center;
  }
  .sw {
    width: 12px;
    height: 12px;
    border: 1px solid var(--sse-ink, CanvasText);
  }
  .why {
    flex-basis: 100%;
    margin: 2px 0 6px;
    font-size: 12px;
    line-height: 1.45;
  }
</style>
