<!-- The spectrum a sensor takes (camera bar CB1, lifted out for CB3 so the sensor panel and the Workshop's Sensors maker
     draw it once): the whole spectrum, short waves to long, with the light the lens takes laid on it in the colour it
     becomes on the picture; visible light up close under it; and what each colour on the picture means. A draft in the
     maker redraws as it is edited, so the strip is the maker's live preview. -->
<script lang="ts">
  import { SPECTRUM_REGIONS, lensSpans, spectrumAt, visibleAt, type ViewLens } from "../../ui-contract/src/index.ts";

  import HeatKey from "./HeatKey.svelte";

  let { lens }: { lens: ViewLens } = $props();
  // Visible's own colours, as a rainbow across 380 to 750 nm, where a layer is laid "natural".
  const RAINBOW = "linear-gradient(90deg,#6a00b8 0,#2a3cff 18%,#00b4ff 30%,#00d060 42%,#f0f000 55%,#ff9000 65%,#ff0000 80%,#7a0000 100%)";
  const paint = (c: string) => (c === "natural" ? RAINBOW : c);
  const spans = $derived(lensSpans(lens));
  const wide = $derived(spans.map((s) => ({ ...s, x: spectrumAt(s.from_m) * 100, w: Math.max(0.6, (spectrumAt(s.to_m) - spectrumAt(s.from_m)) * 100) })));
  const close = $derived(
    spans
      .filter((s) => s.to_m >= 3.8e-7 && s.from_m <= 7.5e-7)
      .map((s) => {
        const a = visibleAt(Math.max(3.8e-7, s.from_m))!;
        const b = visibleAt(Math.min(7.5e-7, s.to_m))!;
        return { ...s, x: a * 100, w: Math.max(0.8, (b - a) * 100) };
      }),
  );
</script>

<div class="spectrum" data-spectrum-strip>
  <div class="k">The whole spectrum, short waves to long</div>
  <div class="strip" data-spectrum>
    {#each SPECTRUM_REGIONS.slice(1) as r (r.name)}<span class="edge" style:left="{spectrumAt(r.from_m) * 100}%"></span>{/each}
    {#each wide as s, i (i)}<span class="take" style:left="{s.x}%" style:width="{s.w}%" style:background={paint(s.colour)} title={s.label} data-spectrum-take></span>{/each}
  </div>
  <div class="ticks" aria-hidden="true">
    {#each SPECTRUM_REGIONS as r, i (r.name)}<span class:low={i % 2 === 1} style:left="{spectrumAt(r.from_m) * 100}%">{r.name}</span>{/each}
  </div>
  <div class="k">Visible light up close, 380 to 750 nm</div>
  <div class="strip close" data-visible-close>
    {#if close.length}
      {#each close as s, i (i)}<span class="take" style:left="{s.x}%" style:width="{s.w}%" style:background={paint(s.colour)} title={s.label}></span>{/each}
    {:else}
      <span class="none">This sensor takes nothing from visible light.</span>
    {/if}
  </div>
  <div class="k">On the picture</div>
  <ul class="legend" data-sensor-legend>
    {#if lens.ramp === "heat"}<li class="heat"><HeatKey /></li>{:else}{#each spans as s, i (i)}<li><span class="sw" style:background={paint(s.colour)}></span>{s.label}{#if s.colour === "natural"}{" "}<i>in its natural colours</i>{/if}</li>{/each}{/if}
    {#if !spans.length}<li>{lens.legend}</li>{/if}
  </ul>
</div>

<style>
  .spectrum {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .k {
    font-size: 10px;
    letter-spacing: 0.1em;
    text-transform: uppercase;
    color: var(--sse-ink-muted);
  }
  .strip {
    position: relative;
    height: 22px;
    background: linear-gradient(90deg, #1b1b22, #2c2c36);
    border: 1px solid var(--sse-ink);
  }
  .strip.close {
    background: #1b1b22;
  }
  .edge {
    position: absolute;
    top: 0;
    bottom: 0;
    width: 1px;
    background: rgba(255, 255, 255, 0.25);
  }
  .take {
    position: absolute;
    top: 2px;
    bottom: 2px;
    min-width: 3px;
    border-radius: 2px;
  }
  .none {
    position: absolute;
    inset: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 11px;
    color: #ccc;
  }
  .ticks {
    position: relative;
    height: 26px;
  }
  .ticks span {
    position: absolute;
    top: 0;
    white-space: nowrap;
    border-left: 1px solid var(--sse-ink-muted);
    font-size: 9.5px;
    line-height: 1.1;
    color: var(--sse-ink-muted);
    padding-left: 3px;
  }
  .ticks span.low {
    top: 13px;
  }
  .legend {
    margin: 0;
    padding: 0;
    list-style: none;
    display: flex;
    flex-direction: column;
    gap: 2px;
    font-size: 12px;
  }
  .sw {
    display: inline-block;
    width: 14px;
    height: 10px;
    margin-right: 6px;
    vertical-align: middle;
    border: 1px solid var(--sse-ink-muted);
  }
  .legend i {
    color: var(--sse-ink-muted);
  }
</style>
