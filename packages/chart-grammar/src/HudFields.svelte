<!-- What is drawn over the picture, and so what goes on a postcard (camera bar, CB1; Alex 10 Dec 2026: "HUD means the
     elements the GM selected... a pop-open box picks which go on the postcard"): the HUD on or off, the view's own
     elements ticked one by one (names, orbit lines, the flight HUD's), the magnetic field (a field, not light, so a
     switch of its own) and the sky behind. The camera bar's HUD box and a postcard's own controls both use this, so
     there is one list. -->
<script lang="ts">
  import Segmented from "./Segmented.svelte";
  import { hudElementTicked, viewOptions, withField, withHudElement, type BandLimits, type ViewChoice, type ViewControlsSpec } from "../../ui-contract/src/index.ts";

  let { spec, choice, onchange, limits = {}, onpicked }: { spec: ViewControlsSpec; choice: ViewChoice; onchange: (c: ViewChoice) => void; limits?: BandLimits; onpicked?: () => void } = $props();
  const o = $derived(viewOptions(spec, choice, limits));
  const skyOffered = $derived(o.skies.some((x) => !x.unavailable));
</script>

<div class="hud-fields" data-hud-fields>
  <div class="field">
    <span class="k" aria-hidden="true">HUD</span>
    <Segmented label="HUD" value={o.shown.hud ? "on" : "off"} options={o.huds} onchange={(v: "off" | "on") => (onpicked?.(), onchange({ ...choice, hud: v === "on" }))} />
  </div>
  {#if spec.hudElements?.length}
    <!-- The HUD's elements (ship flight design 9.1, camera bar CB1): HUD on shows the ticked ones; the ticks are kept while it is off. -->
    <fieldset class="ticks" data-hud-elements class:dim={!o.shown.hud}>
      <legend class="k">HUD shows</legend>
      {#each spec.hudElements as e (e.id)}
        {@const can = e.can ?? true}
        <label class:quiet={can !== true} title={can === true ? e.says : can}>
          <input type="checkbox" data-hud-element={e.id} disabled={can !== true} checked={can === true && hudElementTicked(e, choice)} onchange={(ev) => onchange(withHudElement(choice, e.id, (ev.currentTarget as HTMLInputElement).checked, e.startsOff))} />
          {e.label}
        </label>
      {/each}
    </fieldset>
  {/if}
  {#if o.fields.some((f) => !f.unavailable && f.value === "on")}
    <div class="field" title="Each world's magnetic field drawn round it: a field, not light">
      <span class="k" aria-hidden="true">Magnetic field</span>
      <Segmented label="Field" value={o.fieldOn ? "on" : "off"} options={o.fields} onchange={(v: "off" | "on") => (onpicked?.(), onchange(withField(choice, v === "on")))} />
    </div>
  {/if}
  {#if skyOffered}
    <div class="field" title="The background stars and the galaxy's glow behind the picture">
      <span class="k" aria-hidden="true">Sky</span>
      <Segmented label="Sky" value={o.shown.sky ? "on" : "off"} options={o.skies} onchange={(v: "off" | "on") => (onpicked?.(), onchange({ ...choice, sky: v === "on" }))} />
    </div>
  {/if}
  <p class="never">Dials, guides and buttons are never on a postcard.</p>
</div>

<style>
  .hud-fields {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .field {
    display: flex;
    flex-direction: column;
    gap: 3px;
    align-items: flex-start;
  }
  .k {
    font-family: var(--sse-font-body);
    font-size: 10px;
    letter-spacing: 0.1em;
    text-transform: uppercase;
    color: var(--sse-ink-muted);
  }
  .field :global(.seg) {
    background: var(--sse-ground-raised);
  }
  .field :global(.seg button) {
    height: 28px;
    padding: 0 10px;
    font-size: 12.5px;
  }
  .ticks {
    border: 0;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .ticks legend {
    margin-bottom: 2px;
  }
  .ticks label {
    display: inline-flex;
    gap: 8px;
    align-items: center;
    min-height: 26px;
    cursor: pointer;
  }
  .ticks label.quiet {
    opacity: 0.5;
    cursor: default;
  }
  .ticks.dim label {
    opacity: 0.6;
  }
  .never {
    margin: 0;
    font-size: 11.5px;
    color: var(--sse-ink-muted);
  }
</style>
