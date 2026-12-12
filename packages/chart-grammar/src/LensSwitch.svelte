<!-- The Lens control (one lens design, LN1; Alex 30 Nov 2026): one switch for how the picture is seen, in place of the
     Band switch and the Light control. A row of the common bands, Visible to Mag, then Composite. Pressing the lit one
     again steps through the other lenses in that band (Infrared: Thermal, then Near; Visible: the chart's own colours,
     the eye, a camera, the narrowband palettes), as Wireframe's looks cycle. Under it, always, the lens in use: its
     name, how honest its colours are, and what they mean. Then the blends (CB3): the built-in composite views and any
     the viewer made or a pack brought, one press each. The tick list that made one unnamed mix per view is gone: a
     blend is made, named and kept in the Workshop's Sensors maker. -->
<script lang="ts">
  import Segmented from "./Segmented.svelte";
  import { COMPOSITE, HONESTY_WORDS, VIEW_BAND_WORDS, blendLenses, compositeLegend, lensBand, lensHonesty, lensesInBand, ownBlend, pickLens, viewOptions, withLens, type BandLimits, type BandPick, type ViewBand, type ViewChoice, type ViewControlsSpec } from "../../ui-contract/src/index.ts";

  let { spec, choice, onchange, limits = {}, onpicked }: { spec: ViewControlsSpec; choice: ViewChoice; onchange: (c: ViewChoice) => void; limits?: BandLimits; onpicked?: (band: BandPick) => void } = $props();
  const o = $derived(viewOptions(spec, choice, limits));
  const band = $derived(lensBand(o.lens));
  const honesty = $derived(lensHonesty(o.lens));
  const legend = $derived(o.composite ? compositeLegend({ layers: o.layers }, VIEW_BAND_WORDS) : null);
  // What pressing the lit band again would show, so the press is never a surprise.
  const others = $derived(lensesInBand(band, choice.blend).filter((l) => l.id !== o.lens.id && o.lensOk(l)));
  const next = $derived(others.length ? pickLens(spec, choice, band, limits) : null);
  // Every blend, built-in first, then a pack's and the viewer's own (choice is read so the list follows a save).
  const blends = $derived((void choice, blendLenses(choice.blend)));
  // Why a blend cannot be drawn here: the Composite entry's reason (a chart, a view not laying layers yet, a seat).
  const blendWhy = $derived(o.bands.find((b) => b.value === COMPOSITE)?.unavailable);
  function press(b: BandPick) {
    onchange(pickLens(spec, choice, b, limits));
    onpicked?.(b);
  }
  function blend(id: string) {
    onchange(withLens(choice, id));
  }
</script>

<div class="lens" data-lens-switch data-view-lens={o.lens.id} data-honesty={honesty ?? "symbols"}>
  <div class="field">
    <span class="k" aria-hidden="true">Lens</span>
    <Segmented label="Lens" value={band} options={o.bands} onchange={press} />
  </div>
  <p class="said" data-lens-said>
    <b>{o.lens.name}</b>{#if honesty}{" · "}{HONESTY_WORDS[honesty]}{/if}. {o.lens.legend}
    {#if next?.lens && next.lens !== o.lens.id}<span class="again" data-lens-again>Press {band === COMPOSITE ? "Composite" : VIEW_BAND_WORDS[band as ViewBand]} again for {others.find((l) => l.id === next.lens)?.name ?? "the next"}.</span>{/if}
  </p>
  <div class="blends" role="group" aria-label="Blends" data-blends>
    <span class="k" aria-hidden="true">Blends</span>
    <div class="row">
      {#each blends as l (l.id)}
        {@const ok = o.lensOk(l)}
        <button type="button" class="blend" class:on={o.lens.id === l.id} class:yours={ownBlend(l) || l.origin === "pack"} disabled={!ok} title={ok ? l.why : (blendWhy ?? "Not drawn here")} aria-pressed={o.lens.id === l.id} data-blend={l.id} data-blend-origin={l.origin ?? "shipped"} onclick={() => blend(l.id)}>{l.name}{#if ownBlend(l)}<small>{" · yours"}</small>{:else if l.origin === "pack"}<small>{" · pack"}</small>{/if}</button>
      {/each}
    </div>
  </div>
  {#if legend}<p class="why" data-composite-legend-in data-mapped={legend.mapped ? "yes" : "no"}>{legend.text}</p>{/if}
</div>

<style>
  .lens {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .field {
    display: flex;
    flex-direction: column;
    gap: 3px;
    min-width: 0;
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
    height: 30px;
    padding: 0 10px;
    font-size: 12.5px;
  }
  .said,
  .why {
    margin: 0;
    font-size: 12px;
    color: var(--sse-ink-muted);
    max-width: 52ch;
    line-height: 1.4;
  }
  .said b {
    color: var(--sse-ink);
    font-weight: 600;
  }
  .again {
    display: block;
    margin-top: 2px;
  }
  .blends {
    display: flex;
    flex-direction: column;
    gap: 3px;
  }
  .row {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
  }
  .blend {
    font: inherit;
    font-size: 12px;
    padding: 2px 8px;
    border: var(--sse-line) solid var(--sse-ink);
    background: var(--sse-ground-raised);
    color: var(--sse-ink);
    cursor: pointer;
  }
  .blend.yours {
    border-style: dashed;
  }
  .blend small {
    color: var(--sse-ink-muted);
  }
  .blend.on {
    background: var(--sse-ink);
    color: var(--sse-on-ink);
  }
  .blend.on small {
    color: inherit;
  }
  .blend:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
  @media (max-width: 760px) {
    .field :global(.seg) {
      overflow-x: auto;
      max-width: 100%;
    }
    .field :global(.seg button) {
      padding: 0 8px;
      flex: none;
    }
  }
</style>
