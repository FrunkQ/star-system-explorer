<!--
  The players' Lens (one lens design, LN1): the same one control as the view controls' Lens, for the players' chart,
  which paints each mark by its light. One lens per device, kept with the GM's (`lens`). A seat's sensors will filter the
  list (LN7, `BandLimits.seat`); until a seat's instruments are data every band is offered. A press on the chip opens
  it; a press anywhere else, or Escape, closes it.
-->
<script lang="ts">
  import { LensSwitch } from "../../chart-grammar/src/index.ts";
  import { VIEW_BAND_WORDS, viewOptions, type BandLimits, type ViewChoice } from "../../ui-contract/src/index.ts";
  import { PLAYERS_CHART_CONTROLS } from "./players-controls.ts";

  let { choice, onchange, limits = {} }: { choice: ViewChoice; onchange: (c: ViewChoice) => void; limits?: BandLimits } = $props();
  const SPEC = PLAYERS_CHART_CONTROLS;
  const o = $derived(viewOptions(SPEC, choice, limits));
  let open = $state(false);
  let root = $state<HTMLElement | null>(null);
  let chip = $state<HTMLButtonElement | null>(null);
  const uid = $props.id();
  const said = $derived(o.lens.id === "symbols" ? VIEW_BAND_WORDS[o.shown.band] : o.lens.name);
</script>

<svelte:window
  onkeydown={(e) => open && e.key === "Escape" && (e.stopPropagation(), (open = false), chip?.focus())}
  onpointerdown={(e) => open && !root?.contains(e.target as Node) && (open = false)} />

<span class="plens" bind:this={root} data-players-lens={o.lens.id}>
  <button type="button" class="chip" bind:this={chip} aria-expanded={open} aria-controls="{uid}-pop" onclick={() => (open = !open)} title="How the chart is seen: which light paints each mark">Lens: {said} <span aria-hidden="true">▾</span></button>
  {#if open}
    <div class="pop" id="{uid}-pop" role="group" aria-label="The players' lens">
      <LensSwitch spec={SPEC} {choice} {onchange} {limits} onpicked={() => (open = false)} />
    </div>
  {/if}
</span>

<style>
  .plens {
    position: relative;
    display: inline-flex;
  }
  .chip {
    font: inherit;
    color: inherit;
    background: none;
    border: 0;
    padding: 0;
    cursor: pointer;
    min-height: 24px;
  }
  .pop {
    position: absolute;
    bottom: calc(100% + 8px);
    left: 0;
    z-index: 10;
    padding: 10px 12px;
    width: max-content;
    max-width: calc(100vw - 32px);
    background: var(--sse-paper, var(--sse-ground, Canvas));
    color: var(--sse-ink, CanvasText);
    border: var(--sse-line, 1px) solid var(--sse-ink, CanvasText);
    box-shadow: 4px 4px 0 var(--sse-ink, CanvasText);
  }
</style>
