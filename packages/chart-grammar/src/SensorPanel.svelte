<!-- The sensor panel (camera bar, CB1; Alex 11 Dec 2026: "show a spectrum extending full size showing which wavelengths
     are shown and how they look on the image... a simple selector opening a more complex panel"). Opened from the
     sensor on the bar. The whole spectrum with the light the sensor takes laid on it (SpectrumStrip, drawn once for the
     panel and the Sensors maker), then the choices: one band (press it again for the next sensor in that band) and the
     blends, the built-in composite views beside the viewer's own (CB3: "the built-in composite views, but additional
     ones could be created"). "Make a new blend" opens the Workshop's Sensors maker on a copy of the sensor in use; a
     blend of the viewer's own has "Edit". The list is the one lens list (view-lenses.json); a seat sees only its own. -->
<script lang="ts">
  import LensSwitch from "./LensSwitch.svelte";
  import SpectrumStrip from "./SpectrumStrip.svelte";
  import { ownBlend, sensorName, type BandLimits, type BandPick, type ViewChoice, type ViewControlsSpec, type ViewLens } from "../../ui-contract/src/index.ts";

  let {
    spec,
    choice,
    onchange,
    limits = {},
    lens,
    onpicked,
    onblend,
  }: {
    spec: ViewControlsSpec;
    choice: ViewChoice;
    onchange: (c: ViewChoice) => void;
    limits?: BandLimits;
    lens: ViewLens;
    onpicked?: (b: BandPick) => void;
    /** Open the Sensors maker: a new blend from this lens, or this blend of the viewer's own to edit. Left out: no maker here (a player's screen, a postcard). */
    onblend?: (ask: { from: string; edit: boolean }) => void;
  } = $props();
  const mine = $derived(ownBlend(lens) || (!!choice.blend && choice.blend.id === lens.id));
</script>

<div class="panel" role="group" aria-label="Sensor" data-sensor-panel data-sensor={lens.id}>
  <p class="title">Sensor: <b data-sensor-name>{sensorName(lens)}</b></p>
  <SpectrumStrip {lens} />
  <LensSwitch {spec} {choice} {onchange} {limits} {onpicked} />
  {#if onblend}
    <div class="make">
      <button type="button" onclick={() => onblend({ from: lens.id, edit: false })} title="Open the Workshop's Sensors maker on a copy of this sensor: name it, choose its light and colours, keep it" data-blend-make>Make a new blend</button>
      {#if mine}<button type="button" onclick={() => onblend({ from: lens.id, edit: true })} title="Change this blend of yours in the Sensors maker" data-blend-edit>Edit {lens.name}</button>{/if}
    </div>
  {/if}
</div>

<style>
  .panel {
    display: flex;
    flex-direction: column;
    gap: 6px;
    width: min(640px, calc(100vw - 32px));
    padding: 12px 14px;
    background: var(--sse-ground);
    color: var(--sse-ink);
    border: var(--sse-line) solid var(--sse-ink);
    box-shadow: 4px 4px 0 var(--sse-ink);
  }
  .title {
    margin: 0;
    font-size: 14px;
  }
  .make {
    display: flex;
    gap: 6px;
    flex-wrap: wrap;
    border-top: var(--sse-line) solid var(--sse-ink-faint, var(--sse-ink-muted));
    padding-top: 8px;
  }
  .make button {
    font: inherit;
    font-size: 12px;
    padding: 3px 10px;
    border: var(--sse-line) solid var(--sse-ink);
    background: var(--sse-ground-raised);
    color: var(--sse-ink);
    cursor: pointer;
  }
  .make button:hover {
    background: var(--sse-ink);
    color: var(--sse-on-ink);
  }
</style>
