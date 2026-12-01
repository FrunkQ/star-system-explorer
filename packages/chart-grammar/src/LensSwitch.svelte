<!-- The Lens control (one lens design, LN1; Alex 30 Nov 2026): one switch for how the picture is seen, in place of the
     Band switch and the Light control. A row of the common bands, Visible to Mag, then Composite. Pressing the lit one
     again steps through the other lenses in that band (Infrared: Thermal, then Near; Visible: the chart's own colours,
     the eye, a camera, the narrowband palettes; Composite: its presets), as Wireframe's looks cycle. Under it, always,
     the lens in use: its name, how honest its colours are, and what they mean. Composite opens its tick list as before:
     the presets, the bands this view and seat can draw with their colours, at most two on a phone. -->
<script lang="ts">
  import Segmented from "./Segmented.svelte";
  import { COMPOSITE, HONESTY_WORDS, LAYER_COLOURS, VIEW_BANDS, VIEW_BAND_WORDS, compositeLegend, compositePresets, editedMix, lensBand, lensHonesty, lensesInBand, pickLens, presetMix, recolour, toggleLayer, viewOptions, withLens, MINE_LENS, type BandLimits, type BandPick, type ViewBand, type ViewChoice, type ViewControlsSpec } from "../../ui-contract/src/index.ts";

  let { spec, choice, onchange, limits = {}, onpicked }: { spec: ViewControlsSpec; choice: ViewChoice; onchange: (c: ViewChoice) => void; limits?: BandLimits; onpicked?: (band: BandPick) => void } = $props();
  const o = $derived(viewOptions(spec, choice, limits));
  const band = $derived(lensBand(o.lens));
  const mix = $derived(editedMix(choice, o.lens));
  const honesty = $derived(lensHonesty(o.lens));
  const legend = $derived(o.composite ? compositeLegend({ layers: o.layers }, VIEW_BAND_WORDS) : null);
  // What pressing the lit band again would show, so the press is never a surprise.
  const others = $derived(lensesInBand(band, choice.composite).filter((l) => l.id !== o.lens.id && o.lensOk(l)));
  const next = $derived(others.length ? pickLens(spec, choice, band, limits) : null);
  let refused = $state<string | null>(null);
  function press(b: BandPick) {
    refused = null;
    onchange(pickLens(spec, choice, b, limits));
    onpicked?.(b);
  }
  function tick(b: ViewBand) {
    const limit = { can: o.drawable, ...(o.maxLayers !== undefined ? { max: o.maxLayers } : {}) };
    const n = toggleLayer(mix, b, limit);
    if ("refused" in n) return void (refused = n.refused);
    refused = null;
    onchange(withLens(choice, MINE_LENS, n));
  }
  function preset(id: string) {
    if (!presetMix(id)) return;
    refused = null;
    onchange(withLens(choice, id));
  }
</script>

<div class="lens" data-lens-switch data-view-lens={o.lens.id} data-honesty={honesty ?? "symbols"}>
  <div class="field">
    <span class="k" aria-hidden="true">Lens</span>
    <Segmented label="Lens" value={band} options={o.bands} onchange={press} />
  </div>
  <p class="said" data-lens-said>
    <b>{o.lens.name}</b>{#if honesty} · {HONESTY_WORDS[honesty]}{/if}. {o.lens.legend}
    {#if next?.lens && next.lens !== o.lens.id}<span class="again" data-lens-again>Press {band === COMPOSITE ? "Composite" : VIEW_BAND_WORDS[band as ViewBand]} again for {others.find((l) => l.id === next.lens)?.name ?? "the next"}.</span>{/if}
  </p>
  {#if o.composite}
    <div class="mix" role="group" aria-label="Composite: bands laid into one picture" data-composite>
      <div class="presets">
        {#each compositePresets() as p (p.id)}
          <button type="button" class="preset" class:on={o.lens.id === p.id} title={p.why} data-preset={p.id} onclick={() => preset(p.id)}>{p.name}</button>
        {/each}
      </div>
      <ul class="ticks">
        {#each VIEW_BANDS as b (b)}
          {@const layer = mix.layers.find((l) => l.band === b)}
          {@const drawn = o.drawable.includes(b)}
          <li class:quiet={!drawn}>
            <label title={drawn ? undefined : o.bands.find((x) => x.value === b)?.unavailable}>
              <input type="checkbox" checked={!!layer} disabled={!drawn} data-tick={b} onchange={() => tick(b)} />
              <span>{VIEW_BAND_WORDS[b]}</span>
            </label>
            {#if b === "visible"}
              <span class="natural" title="Visible keeps its own colours">actual</span>
            {:else}
              <input type="color" class="swatch" aria-label="{VIEW_BAND_WORDS[b]} colour" value={layer?.colour ?? LAYER_COLOURS[b]} disabled={!layer} onchange={(e) => onchange(withLens(choice, MINE_LENS, recolour(mix, b, (e.currentTarget as HTMLInputElement).value)))} />
            {/if}
          </li>
        {/each}
      </ul>
      {#if refused}<p class="why" role="status" data-composite-refused>{refused}</p>{/if}
      {#if legend}<p class="why" data-composite-legend-in data-mapped={legend.mapped ? "yes" : "no"}>{legend.text}</p>{/if}
    </div>
  {/if}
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
  .mix {
    display: flex;
    flex-direction: column;
    gap: 6px;
    border-top: var(--sse-line) solid var(--sse-ink-faint, var(--sse-ink-muted));
    padding-top: 8px;
  }
  .presets {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
  }
  .preset {
    font: inherit;
    font-size: 12px;
    padding: 2px 8px;
    border: var(--sse-line) solid var(--sse-ink);
    background: var(--sse-ground-raised);
    color: var(--sse-ink);
    cursor: pointer;
  }
  .preset.on {
    background: var(--sse-ink);
    color: var(--sse-on-ink);
  }
  .ticks {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    grid-template-columns: repeat(2, minmax(0, max-content));
    gap: 4px 16px;
    font-size: 12.5px;
  }
  .ticks li {
    display: flex;
    align-items: center;
    gap: 6px;
    justify-content: space-between;
  }
  .ticks li.quiet {
    color: var(--sse-ink-muted);
  }
  .ticks label {
    display: flex;
    align-items: center;
    gap: 5px;
    cursor: pointer;
  }
  .swatch {
    width: 22px;
    height: 18px;
    padding: 0;
    border: var(--sse-line) solid var(--sse-ink);
    background: none;
  }
  .natural {
    font-size: 11px;
    color: var(--sse-ink-muted);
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
